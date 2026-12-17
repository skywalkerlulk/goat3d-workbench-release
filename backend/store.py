"""Local immutable source arrays, editable derived results and SQLite task metadata."""

from __future__ import annotations
import json, sqlite3, time, uuid
from pathlib import Path
import numpy as np
from .demo import PALETTE


def connection(root):
    root = Path(root)
    root.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(root / "workbench.sqlite", timeout=30)
    c.execute("PRAGMA journal_mode=WAL")
    c.execute("CREATE TABLE IF NOT EXISTS scenes (id TEXT PRIMARY KEY, metadata TEXT NOT NULL)")
    c.execute("CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, metadata TEXT NOT NULL)")
    return c


def record(root, table, id, value):
    assert table in ["scenes", "jobs"]
    with connection(root) as c:
        c.execute(
            f"INSERT OR REPLACE INTO {table} VALUES (?,?)",
            (id, json.dumps(value, ensure_ascii=False, allow_nan=False)),
        )


def get(root, table, id):
    assert table in ["scenes", "jobs"]
    with connection(root) as c:
        r = c.execute(f"SELECT metadata FROM {table} WHERE id=?", (id,)).fetchone()
    return json.loads(r[0]) if r else None


def directory(root, id):
    # UUIDs, never user filenames, select filesystem locations.
    uuid.UUID(id)
    return Path(root) / "scenes" / id


def arrays(root, id):
    with np.load(directory(root, id) / "source.npz", allow_pickle=False) as a:
        return {k: a[k] for k in a.files}


def create(
    root,
    name,
    points,
    colors=None,
    original_points=None,
    transform=None,
    kind="uploaded",
    extra=None,
):
    id = str(uuid.uuid4())
    d = directory(root, id)
    d.mkdir(parents=True)
    p = np.asarray(points, dtype=np.float64)
    args = {
        "points": p,
        "original_points": p if original_points is None else original_points,
        "point_ids": np.arange(len(p), dtype=np.int64),
    }
    if colors is not None:
        args["colors"] = np.asarray(colors, dtype=np.uint8)
    np.savez_compressed(d / "source.npz", **args)
    np.save(d / "instance_ids.npy", np.full(len(p), -1, dtype=np.int32))
    meta = {
        "id": id,
        "name": name,
        "point_count": len(p),
        "bounds": [p.min(axis=0).tolist(), p.max(axis=0).tolist()],
        "instances": [],
        "unit": "m",
        "up_axis": "z",
        "quality_flags": [],
        "kind": kind,
        "created_at": time.time(),
        "transform": transform
        or {
            "source_to_world": np.eye(4).tolist(),
            "world_to_source": np.eye(4).tolist(),
            "source_unit": "m",
            "source_up_axis": "z",
        },
        "measurements": None,
        "sections": [],
        "landmarks": [],
        "weight_estimate": None,
        "measurement_status": "not_implemented",
        "extra": extra or {},
    }
    if kind == "procedural":
        meta["quality_flags"].append("procedural_illustration_not_a_scan_or_prediction")
    record(root, "scenes", id, meta)
    return meta


def refresh(root, id, labels=None, flags=None, plane=None):
    meta = get(root, "scenes", id)
    d = directory(root, id)
    a = arrays(root, id)
    if labels is not None:
        np.save(d / "instance_ids.npy", labels)
    else:
        labels = np.load(d / "instance_ids.npy", allow_pickle=False)
    instances = []
    for iid in sorted(int(i) for i in np.unique(labels) if i > 0):
        q = a["points"][labels == iid]
        col = PALETTE[(iid - 1) % len(PALETTE)]
        instances.append(
            {
                "id": iid,
                "point_count": len(q),
                "bounds": [q.min(axis=0).tolist(), q.max(axis=0).tolist()],
                "color": "#" + "".join(f"{x:02x}" for x in col),
                "quality_flags": [],
                "stages": {
                    "observed": True,
                    "completed": (d / f"instance_{iid}_completed.npz").exists(),
                    "parts": (d / f"instance_{iid}_parts.npz").exists(),
                },
                "measurements": None,
                "sections": [],
                "landmarks": [],
                "weight_estimate": None,
                "measurement_status": "not_implemented",
            }
        )
    meta["instances"] = instances
    if flags is not None:
        retained = [x for x in meta["quality_flags"] if x.startswith("procedural_")]
        meta["quality_flags"] = retained + flags
    if plane is not None:
        meta["ground_plane"] = plane
    meta["ground_point_count"] = int(np.count_nonzero(labels == 0))
    meta["unassigned_point_count"] = int(np.count_nonzero(labels < 0))
    record(root, "scenes", id, meta)
    return meta


def patch_job(root, id, **kw):
    with connection(root) as c:
        c.execute("BEGIN IMMEDIATE")
        row = c.execute("SELECT metadata FROM jobs WHERE id=?", (id,)).fetchone()
        if row is None:
            return None
        j = json.loads(row[0])
        j.update(kw)
        j["updated_at"] = time.time()
        c.execute(
            "UPDATE jobs SET metadata=? WHERE id=?",
            (json.dumps(j, ensure_ascii=False, allow_nan=False), id),
        )
    return j


def new_job(root, scene_id, kind, instance_id=None):
    id = str(uuid.uuid4())
    j = {
        "id": id,
        "scene_id": scene_id,
        "instance_id": instance_id,
        "kind": kind,
        "status": "queued",
        "progress": 0.0,
        "stage": "queued",
        "created_at": time.time(),
        "updated_at": time.time(),
        "result_scene_id": None,
        "error": None,
        "cancel_requested": False,
    }
    record(root, "jobs", id, j)
    return j
