"""Prepare ignored, local-only examples from an explicitly supplied source roster.

No source data are redistributed by this repository. Uses only A-grade train
sources, retains every point and records each rigid placement and original row.
"""

from pathlib import Path
import argparse
import hashlib
import json
import numpy as np
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.pointcloud import parse_cloud


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--roster", type=Path, required=True)
    parser.add_argument(
        "--output", type=Path, default=Path(__file__).resolve().parents[1] / "data/local_samples"
    )
    args = parser.parse_args()
    records = [
        x
        for x in json.loads(args.roster.read_text())["records"]
        if x["split"] == "train" and x["package_grade"] == "A"
    ][:6]
    args.output.mkdir(parents=True, exist_ok=True)
    for count in [3, 6]:
        centres = (
            [(-0.8, -0.55), (0.65, -0.25), (-0.1, 0.75)]
            if count == 3
            else [(-1.1, -0.9), (0.2, -0.7), (1.15, 0.2), (0, 1), (-0.9, 0.5), (0.9, 1.15)]
        )
        points, colours, source_rows, source_scan, placements = [], [], [], [], []
        angles = [0.25, 1.4, -0.8, 2.5, -1.5, 0.6]
        for index, (source, xy) in enumerate(zip(records[:count], centres)):
            path = Path(source["aligned_path"])
            raw = path.read_bytes()
            assert hashlib.sha256(raw).hexdigest() == source["aligned_sha256"]
            xyz, _, _ = parse_cloud(raw, path.name)
            assert len(xyz) == source["point_count"] == source["retained_point_count"]
            assert not source["cleaning_performed"]
            theta = angles[index]
            rot = np.array(
                [[np.cos(theta), -np.sin(theta), 0], [np.sin(theta), np.cos(theta), 0], [0, 0, 1]]
            )
            translation = np.array([xy[0], xy[1], -xyz[:, 2].min() + 0.003])
            placed = xyz @ rot.T + translation
            points.append(placed)
            colours.append(np.tile(np.array([0.22, 0.24, 0.27]), (len(xyz), 1)))
            source_rows.append(np.arange(len(xyz), dtype=np.int64))
            source_scan.append(np.full(len(xyz), index, dtype=np.int16))
            placements.append(
                {
                    "scan_id": source["scan_id"],
                    "aligned_sha256": source["aligned_sha256"],
                    "rotation": rot.tolist(),
                    "translation": translation.tolist(),
                    "scale": 1,
                    "points": len(xyz),
                }
            )
        rng = np.random.default_rng(2909)
        floor = np.column_stack(
            [
                rng.uniform(-1.7, 1.7, 14000),
                rng.uniform(-1.7, 1.7, 14000),
                rng.normal(0, 0.0004, 14000),
            ]
        )
        points.append(floor)
        colours.append(np.tile([0.80, 0.80, 0.82], (len(floor), 1)))
        source_rows.append(np.full(len(floor), -1, dtype=np.int64))
        source_scan.append(np.full(len(floor), -1, dtype=np.int16))
        target = args.output / f"real_scans_{count}.npz"
        np.savez_compressed(
            target,
            points=np.concatenate(points),
            colors=np.concatenate(colours).astype(np.float32),
            source_point_ids=np.concatenate(source_rows),
            source_scan_index=np.concatenate(source_scan),
        )
        target.with_suffix(".json").write_text(
            json.dumps(
                {
                    "id": target.stem,
                    "name_zh": f"本地扫描 · {count}只羊",
                    "name_en": f"Local scans · {count} goats",
                    "kind": "local_scan",
                    "count": count,
                    "redistribution": "local-only; ignored by Git",
                    "description": "Rigid placement of existing scans with a generated floor. Not a synchronized real multi-animal capture; no completion or segmentation ground truth is supplied.",
                    "placements": placements,
                },
                ensure_ascii=False,
                indent=2,
            )
        )
        print(target.name, len(np.concatenate(points)), target.stat().st_size)


if __name__ == "__main__":
    main()
