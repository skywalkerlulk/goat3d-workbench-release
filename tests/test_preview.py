"""Display-density contracts: small instances survive while source data stay intact."""

import hashlib
import io
import zipfile

import numpy as np
from fastapi.testclient import TestClient

from backend import store
from backend.app import create_app
from backend.pointcloud import parse_cloud
from backend.preview import preview_indices


def test_unequal_instances_and_background_remain_bounded_and_represented():
    labels = np.concatenate(
        [np.zeros(40000, dtype=int), np.ones(8000, dtype=int), np.full(40, 2), np.full(6, 3)]
    )
    points = np.random.default_rng(40).normal(size=(len(labels), 3))
    points[40020, 2] = -9.0  # A visible extremity of the large predicted instance.
    before = points.copy()
    take = preview_indices(points, labels, None, 1000)
    assert len(take) == 1000
    assert len(np.unique(take)) == 1000 and np.all(np.diff(take) > 0)
    assert set(labels[take]) == {0, 1, 2, 3}
    assert np.count_nonzero(labels[take] == 0) <= 100
    assert 40020 in take
    assert np.array_equal(take, preview_indices(points, labels, None, 1000))
    assert np.array_equal(points, before)


def test_fifteen_instances_include_very_small_candidates():
    counts = np.array([1, 3, 5, 9, 20, 50, 80, 100, 150, 200, 300, 500, 700, 900, 1200])
    labels = np.concatenate(
        [np.repeat(np.arange(1, 16), counts), np.zeros(5000, dtype=int), np.full(100, -1)]
    )
    points = np.random.default_rng(15).normal(size=(len(labels), 3))
    take = preview_indices(points, labels, None, 300)
    assert len(take) <= 300
    assert set(labels[take][labels[take] > 0]) == set(range(1, 16))
    assert np.count_nonzero(labels[take] <= 0) <= 30
    assert len(np.unique(take)) == len(take)


def test_part_preview_retains_sparse_part_results_without_inventing_points():
    parts = np.concatenate(
        [np.zeros(5000, dtype=int), np.ones(4000, dtype=int), np.full(2, 5), np.full(1, 8)]
    )
    points = np.random.default_rng(8).normal(size=(len(parts), 3))
    take = preview_indices(points, np.ones(len(parts), dtype=int), parts, 100)
    assert len(take) == 100
    assert set(parts[take]) == {0, 1, 5, 8}
    assert np.count_nonzero(parts[take] == 5) == 2
    assert np.count_nonzero(parts[take] == 8) == 1
    assert np.all((take >= 0) & (take < len(points)))


def test_unsegmented_cloud_uniformly_covers_the_whole_source_order():
    points = np.arange(6000, dtype=float).reshape(-1, 3)
    labels = np.full(len(points), -1)
    take = preview_indices(points, labels, None, 100)
    assert np.array_equal(take, np.linspace(0, len(points) - 1, 100, dtype=np.int64))
    assert take[0] == 0 and take[-1] == len(points) - 1


def test_full_and_empty_previews_preserve_original_order():
    points = np.random.default_rng(1).normal(size=(30, 3))
    assert np.array_equal(preview_indices(points, None, None, 100), np.arange(30))
    assert preview_indices(np.empty((0, 3)), None, None, 100).shape == (0,)


def test_api_preview_rows_and_full_export_are_independent(tmp_path):
    data_root = tmp_path / "runtime"
    points = np.random.default_rng(2).normal(size=(5000, 3))
    colors = np.random.default_rng(3).integers(0, 256, size=(5000, 3), dtype=np.uint8)
    meta = store.create(data_root, "preview contract", points, colors)
    sid = meta["id"]
    labels = np.concatenate([np.zeros(4000, dtype=int), np.ones(970, dtype=int), np.full(30, 2)])
    store.refresh(data_root, sid, labels)
    directory = store.directory(data_root, sid)
    before = {
        name: hashlib.sha256((directory / name).read_bytes()).hexdigest()
        for name in ["source.npz", "instance_ids.npy"]
    }
    with TestClient(create_app(data_root)) as client:
        response = client.get(f"/api/scenes/{sid}/points?limit=100&color_mode=source")
        assert response.status_code == 200
        preview = response.json()
        assert preview["total"] == 5000 and preview["sampled"]
        assert preview["preview_sampling"] == "instance_balanced"
        rows = np.asarray(preview["point_ids"])
        assert len(rows) == 100
        assert np.array_equal(np.asarray(preview["positions"]), points[rows])
        assert np.array_equal(np.asarray(preview["instance_ids"]), labels[rows])
        assert np.array_equal(
            np.rint(np.asarray(preview["colors"]) * 255).astype(np.uint8), colors[rows]
        )
        exported = client.get(f"/api/scenes/{sid}/export")
        assert exported.status_code == 200
        with zipfile.ZipFile(io.BytesIO(exported.content)) as z:
            observed, _, _ = parse_cloud(z.read("observed.ply"), "observed.ply")
            assert np.array_equal(observed, points)
            original, _, _ = parse_cloud(z.read("original_coordinates.ply"), "original.ply")
            assert np.array_equal(original, points)
    assert before == {
        name: hashlib.sha256((directory / name).read_bytes()).hexdigest() for name in before
    }
