"""Single process worker. Job states are persisted and cancellation is cooperative."""

from __future__ import annotations
import time
import numpy as np
from . import store, models
from .geometry import separate
from .pointcloud import CloudError, MAX_POINTS


def run(root, job_id, options):
    job = store.get(root, "jobs", job_id)
    if not job or job["cancel_requested"]:
        store.patch_job(root, job_id, status="cancelled", stage="cancelled")
        return
    store.patch_job(root, job_id, status="running", stage="loading", progress=0.08)
    try:
        sid = job["scene_id"]
        d = store.directory(root, sid)
        a = store.arrays(root, sid)
        if job["kind"] == "segment":
            store.patch_job(root, job_id, stage="geometry", progress=0.25)
            labels, ground, plane, flags = separate(a["points"], **options)
            if store.get(root, "jobs", job_id)["cancel_requested"]:
                store.patch_job(root, job_id, status="cancelled", stage="cancelled")
                return
            # Segmentation changes invalidate derived per-instance results. Sources are never removed.
            for p in d.glob("instance_*_*.npz"):
                p.unlink()
            store.patch_job(root, job_id, stage="saving", progress=0.90)
            meta = store.refresh(root, sid, labels, flags, plane)
            meta.pop("model_results", None)
            meta.pop("imported_results", None)
            if plane is None:
                meta.pop("ground_plane", None)
            meta["segmentation"] = {
                "provider": "geometry_cpu",
                "parameters": options,
                "ground_plane": plane,
                "ground_points": int(ground.sum()),
                "timestamp": time.time(),
            }
            store.record(root, "scenes", sid, meta)
        else:
            labels = np.load(d / "instance_ids.npy", allow_pickle=False)
            mask = labels == job["instance_id"]
            if not mask.any():
                raise CloudError("instance_not_found", "Requested instance does not exist.")
            points = a["points"][mask]
            ids = a["point_ids"][mask]
            stage = "observed"
            if job["kind"] == "parts" and options.get("source_stage") == "completed":
                path = d / f"instance_{job['instance_id']}_completed.npz"
                if not path.exists():
                    raise CloudError(
                        "stage_not_available", "No completed point cloud is available."
                    )
                with np.load(path, allow_pickle=False) as c:
                    points = c["positions"].copy()
                    ids = c["point_ids"].copy()
                stage = "completed"
            store.patch_job(root, job_id, stage="inference", progress=0.30)
            prediction, cfg = models.predict(job["kind"], points, ids)
            if store.get(root, "jobs", job_id)["cancel_requested"]:
                store.patch_job(root, job_id, status="cancelled", stage="cancelled")
                return
            if job["kind"] == "completion":
                p = np.asarray(
                    prediction["positions"] if isinstance(prediction, dict) else prediction,
                    dtype=np.float64,
                )
                if (
                    p.ndim != 2
                    or p.shape[1] != 3
                    or not 0 < len(p) <= MAX_POINTS
                    or not np.isfinite(p).all()
                ):
                    raise CloudError(
                        "invalid_model_output",
                        "Completion provider must return finite Nx3 world-metre positions.",
                    )
                np.savez_compressed(
                    d / f"instance_{job['instance_id']}_completed.npz",
                    positions=p,
                    point_ids=np.full(len(p), -1, dtype=np.int64),
                )
                oldparts = d / f"instance_{job['instance_id']}_parts.npz"
                if oldparts.exists():
                    oldparts.unlink()
            else:
                parts = np.asarray(
                    prediction["part_ids"] if isinstance(prediction, dict) else prediction
                )
                if (
                    parts.shape != (len(points),)
                    or not np.isfinite(parts).all()
                    or np.any(parts != np.rint(parts))
                    or np.any((parts < 0) | (parts > 8))
                ):
                    raise CloudError(
                        "invalid_model_output",
                        "Part IDs must be integers 0–8 with one ID per source point.",
                    )
                np.savez_compressed(
                    d / f"instance_{job['instance_id']}_parts.npz",
                    positions=points,
                    point_ids=ids,
                    part_ids=parts.astype(np.int32),
                    source_stage=np.array(stage),
                )
            meta = store.refresh(root, sid)
            for invalidated in (
                [
                    f"{job['instance_id']}_completed",
                    f"{job['instance_id']}_completion",
                    f"{job['instance_id']}_parts",
                ]
                if job["kind"] == "completion"
                else [f"{job['instance_id']}_parts"]
            ):
                meta.get("imported_results", {}).pop(invalidated, None)
                meta.get("model_results", {}).pop(invalidated, None)
            meta.setdefault("model_results", {})[f"{job['instance_id']}_{job['kind']}"] = {
                "version": cfg.get("version"),
                "provider": cfg["entrypoint"],
                "source_stage": stage,
                "checkpoint_sha256": cfg["checkpoint_sha256"],
                "label_schema": cfg.get("label_schema", "goat_parts_0_to_8_unspecified")
                if job["kind"] == "parts"
                else None,
                "provider_input_points": len(points),
                "output_points": len(parts) if job["kind"] == "parts" else len(p),
                "timestamp": time.time(),
            }
            store.record(root, "scenes", sid, meta)
        store.patch_job(
            root, job_id, status="completed", stage="completed", progress=1.0, result_scene_id=sid
        )
    except CloudError as e:
        store.patch_job(
            root, job_id, status="failed", stage="failed", error={"code": e.code, "message": str(e)}
        )
    except Exception as e:
        store.patch_job(
            root,
            job_id,
            status="failed",
            stage="failed",
            error={"code": "processing_failed", "message": str(e)[:300]},
        )
