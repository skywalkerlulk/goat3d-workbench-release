"""Trusted local Python providers. No checkpoint or remote inference is bundled."""

from __future__ import annotations
import importlib, json, os, hashlib
from functools import lru_cache
from pathlib import Path
from .pointcloud import CloudError
from .environment import setting


def manifest():
    name = setting("GOAT3D_MODEL_MANIFEST")
    if not name:
        return {}
    try:
        value = json.loads(Path(name).read_text())
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def config(kind):
    cfg = manifest().get(kind, {})
    if not isinstance(cfg, dict):
        return None
    if (
        not cfg.get("entrypoint")
        or not cfg.get("checkpoint")
        or not Path(cfg["checkpoint"]).is_file()
    ):
        return None
    return cfg


def capabilities():
    models = [
        {
            "id": "instance",
            "status": "available",
            "provider": "geometry_cpu",
            "description": "Ground detection and spatial clustering; touching animals can remain merged.",
            "version": "1.0",
        }
    ]
    for kind in ["completion", "parts"]:
        cfg = config(kind)
        models.append(
            {
                "id": kind,
                "status": "available" if cfg else "not_configured",
                "provider": cfg.get("entrypoint") if cfg else None,
                "version": cfg.get("version") if cfg else None,
                "description": "Trusted local model provider; checkpoint required.",
            }
        )
    return {"models": models}


@lru_cache(maxsize=16)
def _checkpoint_hash(path, size, modified_ns):
    """Cache by file identity/version; never expose a private checkpoint path."""
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def predict(kind, points, point_ids):
    cfg = config(kind)
    if cfg is None:
        raise CloudError("model_not_configured", f"{kind} model checkpoint is not configured.")
    try:
        stat = Path(cfg["checkpoint"]).stat()
        actual_hash = _checkpoint_hash(
            str(Path(cfg["checkpoint"]).resolve()), stat.st_size, stat.st_mtime_ns
        )
        if cfg.get("checkpoint_sha256") and cfg["checkpoint_sha256"] != actual_hash:
            raise CloudError(
                "checkpoint_hash_mismatch",
                "Checkpoint SHA256 does not match its configured version.",
            )
        cfg = {**cfg, "checkpoint_sha256": actual_hash}
        mod, name = cfg["entrypoint"].rsplit(":", 1)
        func = getattr(importlib.import_module(mod), name)
        return func(
            points_xyz_m=points.copy(),
            point_ids=point_ids.copy(),
            checkpoint=cfg["checkpoint"],
            config=cfg.get("config", {}),
        ), cfg
    except CloudError:
        raise
    except Exception as e:
        raise CloudError("model_execution_failed", str(e)[:300]) from e
