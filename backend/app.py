"""FastAPI entry point: python -m uvicorn backend.app:app --port 8000."""

from __future__ import annotations
from concurrent.futures import ProcessPoolExecutor
from contextlib import asynccontextmanager
import io, json, os, time, uuid, zipfile
from pathlib import Path
import multiprocessing

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import store, demo, models
from .pointcloud import CloudError, parse_cloud, coordinate_transform, ply_bytes, MAX_POINTS
from .worker import run
from .preview import preview_indices
from .environment import setting

ROOT = Path(__file__).resolve().parents[1]
MAX_UPLOAD_BYTES = 128 * 1024 * 1024
PART_COLORS = np.array(
    [
        [157, 162, 166],
        [181, 130, 96],
        [177, 151, 99],
        [111, 156, 139],
        [125, 145, 180],
        [147, 125, 159],
        [113, 160, 162],
        [166, 142, 117],
        [151, 161, 108],
    ],
    dtype=np.uint8,
)


class SegmentOptions(BaseModel):
    remove_ground: bool = True
    eps: float = Field(0.10, ge=0.015, le=0.5)
    min_points: int = Field(12, ge=1, le=1000)
    max_instances: int | None = Field(None, ge=1, le=1024)


class ModelOptions(BaseModel):
    source_stage: str = "observed"


def create_app(data_dir=None):
    try:
        max_instances = int(setting("GOAT3D_MAX_INSTANCES", "256"))
    except ValueError as exc:
        raise ValueError("GOAT3D_MAX_INSTANCES must be an integer from 1 to 1024.") from exc
    if not 1 <= max_instances <= 1024:
        raise ValueError("GOAT3D_MAX_INSTANCES must be an integer from 1 to 1024.")
    data_root = (
        Path(data_dir or setting("GOAT3D_DATA_DIR", ROOT / "data/runtime"))
        .expanduser()
        .resolve()
    )

    @asynccontextmanager
    async def lifespan(app):
        store.connection(data_root).close()
        with store.connection(data_root) as c:
            rows = c.execute("SELECT id,metadata FROM jobs").fetchall()
        for id, raw in rows:
            j = json.loads(raw)
            if j["status"] in ["queued", "running"]:
                store.patch_job(
                    data_root,
                    id,
                    status="failed",
                    stage="failed",
                    error={
                        "code": "server_restarted",
                        "message": "Server restarted before this task finished. Please retry.",
                    },
                )
        app.state.pool = None
        yield
        if app.state.pool:
            app.state.pool.shutdown(wait=False, cancel_futures=True)

    app = FastAPI(title="Goat3D Workbench", version="0.4.3", lifespan=lifespan)
    app.state.data_root = data_root
    app.state.max_instances = max_instances
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
        ],
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )

    def scene_or_404(sid):
        try:
            uuid.UUID(sid)
        except ValueError:
            raise HTTPException(
                404, detail={"code": "scene_not_found", "message": "Scene not found."}
            )
        meta = store.get(data_root, "scenes", sid)
        if not meta:
            raise HTTPException(
                404, detail={"code": "scene_not_found", "message": "Scene not found."}
            )
        return meta

    def instance_or_404(sid, iid):
        meta = scene_or_404(sid)
        if not any(i["id"] == iid for i in meta["instances"]):
            raise HTTPException(
                404,
                detail={
                    "code": "instance_not_found",
                    "message": "Instance not found. Run segmentation first.",
                },
            )
        return meta

    def submit(sid, kind, options, iid=None):
        job = store.new_job(data_root, sid, kind, iid)
        if getattr(app.state, "pool", None) is None:
            app.state.pool = ProcessPoolExecutor(
                max_workers=1, mp_context=multiprocessing.get_context("spawn")
            )
        try:
            app.state.pool.submit(run, str(data_root), job["id"], options)
        except Exception:
            store.patch_job(
                data_root,
                job["id"],
                status="failed",
                stage="failed",
                error={"code": "worker_unavailable", "message": "Worker could not be started."},
            )
            return store.get(data_root, "jobs", job["id"])
        return job

    def load_stage(sid, iid, stage, color_mode="instances"):
        a = store.arrays(data_root, sid)
        d = store.directory(data_root, sid)
        labels = np.load(d / "instance_ids.npy", allow_pickle=False)
        if stage == "observed":
            mask = np.ones(len(labels), dtype=bool) if iid is None else labels == iid
            points = a["points"][mask]
            ids = a["point_ids"][mask]
            sub = labels[mask]
            colors = a.get("colors")
            colors = (
                colors[mask].copy()
                if colors is not None
                else np.tile([70, 74, 80], (len(points), 1)).astype(np.uint8)
            )
            if color_mode == "instances" and iid is None and (labels > 0).any():
                colors[sub <= 0] = [191, 196, 193]
                for k in np.unique(sub[sub > 0]):
                    colors[sub == k] = demo.PALETTE[(int(k) - 1) % 15]
            return points, ids, colors, None, sub
        if iid is None:
            raise HTTPException(
                422,
                detail={
                    "code": "instance_required",
                    "message": "Select one instance for a model result.",
                },
            )
        path = d / f"instance_{iid}_{stage}.npz"
        if not path.exists():
            raise HTTPException(
                404,
                detail={
                    "code": "stage_not_available",
                    "message": f"No {stage} result is available.",
                },
            )
        with np.load(path, allow_pickle=False) as z:
            points = z["positions"].copy()
            ids = z["point_ids"].copy()
            part = z["part_ids"].copy() if "part_ids" in z else None
        colors = (
            PART_COLORS[part]
            if part is not None
            else np.tile(demo.PALETTE[(iid - 1) % 15], (len(points), 1))
        )
        return points, ids, colors, part, np.full(len(points), iid, dtype=np.int32)

    @app.exception_handler(CloudError)
    async def cloud_error_handler(request, exc):
        from fastapi.responses import JSONResponse

        return JSONResponse(
            status_code=422, content={"detail": {"code": exc.code, "message": str(exc)}}
        )

    @app.get("/api/health")
    def health():
        return {
            "status": "ok",
            "version": app.version,
            "max_instances": max_instances,
            "max_points": MAX_POINTS,
            "max_upload_bytes": MAX_UPLOAD_BYTES,
        }

    @app.get("/api/models")
    def model_list():
        return models.capabilities()

    @app.get("/api/examples")
    def examples():
        items = []
        local = ROOT / "data/local_samples"
        if local.exists():
            for p in sorted(local.glob("*.npz")):
                metadata = {}
                try:
                    metadata = json.loads(p.with_suffix(".json").read_text())
                except (OSError, ValueError):
                    pass
                if not isinstance(metadata, dict):
                    metadata = {}
                name_en = metadata.get("name_en", "Local scan example")
                if not isinstance(name_en, str):
                    name_en = "Local scan example"
                name_en = name_en.replace("sheep", "goats").replace("Sheep", "Goats")
                count = metadata.get("count")
                if not isinstance(count, int) or isinstance(count, bool) or count < 1:
                    count = None
                items.append(
                    {
                        "id": "local_" + p.stem,
                        "name_zh": metadata.get("name_zh", "本地真实扫描示例"),
                        "name_en": name_en,
                        "count": count,
                        "kind": "local_scan",
                    }
                )
        return {"examples": items}

    @app.post("/api/examples/{eid}/load")
    def load_example(eid: str):
        if eid.startswith("local_"):
            stem = eid.removeprefix("local_")
            if not stem or any(
                x not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"
                for x in stem
            ):
                raise HTTPException(
                    404, detail={"code": "example_not_found", "message": "Example not found."}
                )
            path = ROOT / "data/local_samples" / f"{stem}.npz"
            if path.exists():
                with np.load(path, allow_pickle=False) as a:
                    p = np.asarray(a["points"], dtype=np.float64)
                    c = a["colors"].copy() if "colors" in a else None
                if (
                    p.ndim != 2
                    or p.shape[1] != 3
                    or not 0 < len(p) <= MAX_POINTS
                    or not np.isfinite(p).all()
                ):
                    raise CloudError("invalid_example", "Invalid local example coordinates.")
                if c is not None:
                    if c.max(initial=0) <= 1:
                        c = c * 255
                    c = np.clip(c, 0, 255).astype(np.uint8)
                return store.create(
                    data_root,
                    stem,
                    p,
                    c,
                    kind="local_scan",
                    extra={"example_id": eid, "labels_used_for_segmentation": False},
                )
        raise HTTPException(
            404, detail={"code": "example_not_found", "message": "Example not found."}
        )

    @app.post("/api/scenes")
    def upload(file: UploadFile = File(...), unit: str = Form("m"), up_axis: str = Form("z")):
        raw = file.file.read(MAX_UPLOAD_BYTES + 1)
        if len(raw) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                413, detail={"code": "upload_too_large", "message": "Maximum upload is 128 MiB."}
            )
        original, colors, _ = parse_cloud(raw, file.filename or "")
        points, transform = coordinate_transform(original, unit, up_axis)
        meta = store.create(
            data_root,
            Path(file.filename or "Point cloud").name,
            points,
            colors,
            original_points=original,
            transform=transform,
        )
        (store.directory(data_root, meta["id"]) / "original_upload.bin").write_bytes(raw)
        meta["original_filename"] = Path(file.filename or "pointcloud.xyz").name
        store.record(data_root, "scenes", meta["id"], meta)
        return meta

    @app.get("/api/scenes/{sid}")
    def scene(sid: str):
        return scene_or_404(sid)

    @app.get("/api/scenes/{sid}/points")
    def points(
        sid: str,
        instance_id: int | None = None,
        stage: str = "observed",
        limit: int = Query(200000, ge=100, le=400000),
        color_mode: str = "instances",
    ):
        meta = scene_or_404(sid)
        if color_mode not in ["instances", "source"]:
            raise HTTPException(
                422,
                detail={
                    "code": "invalid_color_mode",
                    "message": "Choose instances or source colours.",
                },
            )
        if stage not in ["observed", "completed", "parts"]:
            raise HTTPException(
                422,
                detail={"code": "invalid_stage", "message": "Choose observed, completed or parts."},
            )
        if instance_id is not None:
            instance_or_404(sid, instance_id)
        p, ids, col, parts, labels = load_stage(sid, instance_id, stage, color_mode)
        total = len(p)
        take = preview_indices(p, labels, parts, limit)
        out = {
            "positions": p[take].tolist(),
            "colors": (col[take] / 255.0).tolist(),
            "point_ids": ids[take].tolist(),
            "instance_ids": labels[take].tolist(),
            "total": total,
            "source": "demo"
            if meta["kind"] == "procedural"
            else (
                "generated"
                if stage == "completed" or (stage == "parts" and (ids < 0).all())
                else "observed"
            ),
            "sampled": total > limit,
            "preview_sampling": "full"
            if total <= limit
            else "part_balanced"
            if parts is not None
            else "instance_balanced"
            if np.any(labels > 0)
            else "uniform",
        }
        if parts is not None:
            out["part_ids"] = parts[take].tolist()
        return out

    @app.post("/api/scenes/{sid}/segment")
    def segment(sid: str, options: SegmentOptions):
        scene_or_404(sid)
        requested_limit = options.max_instances
        if requested_limit is not None and requested_limit > max_instances:
            raise HTTPException(
                422,
                detail={
                    "code": "invalid_parameters",
                    "message": f"Requested instance budget exceeds the service limit of {max_instances}.",
                },
            )
        effective = options.model_dump(exclude_none=True)
        effective["max_instances"] = requested_limit if requested_limit is not None else max_instances
        return submit(sid, "segment", effective)

    @app.post("/api/scenes/{sid}/instances/{iid}/complete")
    def complete(sid: str, iid: int, options: ModelOptions | None = None):
        instance_or_404(sid, iid)
        if models.config("completion") is None:
            raise HTTPException(
                409,
                detail={
                    "code": "model_not_configured",
                    "message": "Configure a completion checkpoint before running inference.",
                },
            )
        return submit(sid, "completion", {}, iid)

    @app.post("/api/scenes/{sid}/instances/{iid}/parts")
    def parts(sid: str, iid: int, options: ModelOptions | None = None):
        instance_or_404(sid, iid)
        if models.config("parts") is None:
            raise HTTPException(
                409,
                detail={
                    "code": "model_not_configured",
                    "message": "Configure a part-segmentation checkpoint before running inference.",
                },
            )
        opts = (options or ModelOptions()).model_dump()
        if opts["source_stage"] not in ["observed", "completed"]:
            raise HTTPException(
                422,
                detail={
                    "code": "invalid_stage",
                    "message": "Part segmentation source is observed or completed.",
                },
            )
        return submit(sid, "parts", opts, iid)

    @app.post("/api/scenes/{sid}/instances/{iid}/results")
    def import_result(
        sid: str,
        iid: int,
        file: UploadFile = File(...),
        stage: str = Form(...),
        source_stage: str = Form("observed"),
    ):
        instance_or_404(sid, iid)
        if stage not in ["completed", "parts"]:
            raise CloudError("invalid_stage", "Result stage must be completed or parts.")
        raw = file.file.read(MAX_UPLOAD_BYTES + 1)
        if len(raw) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                413, detail={"code": "upload_too_large", "message": "Maximum upload is 128 MiB."}
            )
        p, _, part_ids = parse_cloud(raw, file.filename or "")
        d = store.directory(data_root, sid)
        if stage == "completed":
            np.savez_compressed(
                d / f"instance_{iid}_completed.npz",
                positions=p,
                point_ids=np.full(len(p), -1, dtype=np.int64),
            )
            old = d / f"instance_{iid}_parts.npz"
            if old.exists():
                old.unlink()
        else:
            if source_stage not in ["observed", "completed"]:
                raise CloudError("invalid_stage", "Parts source is observed or completed.")
            original, ids, _, _, _ = load_stage(sid, iid, source_stage)
            if p.shape != original.shape or not np.allclose(p, original, atol=1e-8, rtol=0):
                raise CloudError(
                    "part_alignment_mismatch",
                    "Parts result XYZ must match the chosen source point-for-point in world metres.",
                )
            if (
                part_ids is None
                or np.any(~np.isfinite(part_ids))
                or np.any(part_ids != np.rint(part_ids))
                or np.any((part_ids < 0) | (part_ids > 8))
            ):
                raise CloudError(
                    "invalid_parts", "Parts result needs integer part_id properties in range 0–8."
                )
            np.savez_compressed(
                d / f"instance_{iid}_parts.npz",
                positions=original,
                point_ids=ids,
                part_ids=part_ids.astype(np.int32),
                source_stage=np.array(source_stage),
            )
        meta = store.refresh(data_root, sid)
        invalidated = (
            [f"{iid}_completed", f"{iid}_completion", f"{iid}_parts"]
            if stage == "completed"
            else [f"{iid}_parts"]
        )
        for key in invalidated:
            meta.get("model_results", {}).pop(key, None)
            meta.get("imported_results", {}).pop(key, None)
        meta.setdefault("imported_results", {})[f"{iid}_{stage}"] = {
            "filename": Path(file.filename or "").name,
            "source_stage": source_stage,
            "timestamp": time.time(),
            "frame": "world_metres",
            "inference_executed": False,
        }
        store.record(data_root, "scenes", sid, meta)
        return meta

    @app.get("/api/jobs/{jid}")
    def job(jid: str):
        j = store.get(data_root, "jobs", jid)
        if not j:
            raise HTTPException(404, detail={"code": "job_not_found", "message": "Task not found."})
        return j

    @app.post("/api/jobs/{jid}/cancel")
    def cancel(jid: str):
        j = job(jid)
        if j["status"] in ["queued", "running"]:
            return store.patch_job(
                data_root,
                jid,
                cancel_requested=True,
                status="cancelled" if j["status"] == "queued" else j["status"],
                stage="cancel_requested",
            )
        return j

    @app.get("/api/scenes/{sid}/export")
    def export(sid: str, instance_id: int | None = None):
        meta = scene_or_404(sid)
        d = store.directory(data_root, sid)
        if instance_id is not None:
            instance_or_404(sid, instance_id)
        p, ids, col, _, labels = load_stage(sid, instance_id, "observed")
        blob = io.BytesIO()
        with zipfile.ZipFile(blob, "w", compression=zipfile.ZIP_DEFLATED) as z:
            z.writestr(
                "observed.ply",
                ply_bytes(p, ids, col, labels, origin=np.zeros(len(p), dtype=np.uint8)),
            )
            a = store.arrays(data_root, sid)
            mask = (
                np.ones(len(a["points"]), dtype=bool)
                if instance_id is None
                else np.load(d / "instance_ids.npy", allow_pickle=False) == instance_id
            )
            z.writestr(
                "original_coordinates.ply",
                ply_bytes(a["original_points"][mask], a["point_ids"][mask]),
            )
            targets = (
                meta["instances"]
                if instance_id is None
                else [i for i in meta["instances"] if i["id"] == instance_id]
            )
            for inst in targets:
                k = inst["id"]
                for stage in ["completed", "parts"]:
                    if (d / f"instance_{k}_{stage}.npz").exists():
                        pp, ii, cc, parts, ll = load_stage(sid, k, stage)
                        z.writestr(
                            f"instances/{k:02d}_{stage}.ply",
                            ply_bytes(pp, ii, cc, ll, parts, (ii < 0).astype(np.uint8)),
                        )
                if instance_id is None:
                    pp, ii, cc, parts, ll = load_stage(sid, k, "observed")
                    z.writestr(
                        f"instances/{k:02d}_observed.ply",
                        ply_bytes(pp, ii, cc, ll, origin=np.zeros(len(pp), dtype=np.uint8)),
                    )
            metadata = dict(meta)
            metadata["export"] = {
                "selected_instance": instance_id,
                "source_index_definition": "Original upload row index; -1 for generated/imported completion points.",
                "observed_world_frame": "metres, Z up",
                "original_coordinates_frame": "original uploaded units and axes",
                "label_convention": {
                    "background": 0,
                    "unassigned": -1,
                    "instances": "positive integers",
                },
                "parts_schema": "0 unknown; 1 head/neck; 2 chest; 3 abdomen; 4 rump; 5 legs (five-class mode) or leg-slot1; 6–8 optional exchangeable leg slots",
                "measurements_implemented": False,
            }
            z.writestr("metadata.json", json.dumps(metadata, ensure_ascii=False, indent=2))
        blob.seek(0)
        return StreamingResponse(
            blob,
            media_type="application/zip",
            headers={
                "Content-Disposition": f'attachment; filename="goat3d-{sid[:8]}'
                + (f"-{instance_id:02d}" if instance_id else "")
                + '.zip"'
            },
        )

    return app


app = create_app()
