"""Contract tests for real geometry, row conservation and honest model availability."""

from __future__ import annotations
import io, json, time, zipfile
from pathlib import Path
import numpy as np
import pytest
from fastapi.testclient import TestClient
from backend.app import create_app
from backend import store
from backend.pointcloud import parse_cloud, coordinate_transform, ply_bytes, CloudError
from backend.geometry import separate, ground_mask
from backend.demo import scene, goat
from backend.worker import run


def wait(client, job):
    for _ in range(500):
        j = client.get("/api/jobs/" + job["id"]).json()
        if j["status"] in ["completed", "failed", "cancelled"]:
            return j
        time.sleep(0.02)
    pytest.fail("Task did not finish within contract-test timeout.")


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.delenv("GOAT3D_MODEL_MANIFEST", raising=False)
    monkeypatch.delenv("GOAT3D_MAX_INSTANCES", raising=False)
    with TestClient(create_app(tmp_path / "runtime")) as c:
        yield c


def upload_geometry_fixture(client, count=3):
    # Internal contract fixture only; it is not exposed as an application example.
    points, colors = scene(count)
    response = client.post(
        "/api/scenes", files={"file": ("contract-fixture.ply", ply_bytes(points, colors=colors))}
    )
    assert response.status_code == 200
    return response.json()


@pytest.mark.parametrize("count", [3, 6, 12])
def test_internal_geometry_fixtures_conserve_every_row(count):
    p, _ = scene(count)
    labels, ground, plane, flags = separate(p)
    assert len(np.unique(labels[labels > 0])) == count
    assert len(labels) == len(p)
    assert ground.sum() > 10000
    assert np.array_equal(ground, labels == 0)
    assert plane is not None
    # Removing metadata/colors changes nothing: geometry inference reads only XYZ.
    assert np.array_equal(labels, separate(p.copy())[0])


def test_single_goat_without_floor_has_no_zero_plane_fallback():
    p = goat(np.random.default_rng(1))
    p[:, 2] += 7.3
    ground, plane, flags = ground_mask(p)
    assert not ground.any()
    assert plane is None
    assert flags == ["ground_not_found"]
    labels, _, _, _ = separate(p, remove_ground=False)
    assert len(np.unique(labels[labels > 0])) == 1


def test_sixteen_groups_survive_default_budget_and_explicit_limit_never_truncates():
    rng = np.random.default_rng(3)
    p = np.concatenate([rng.normal(0, 0.01, (100, 3)) + [i, 0, 1] for i in range(16)])
    labels, _, _, _ = separate(p, remove_ground=False)
    assert len(labels) == len(p)
    assert set(labels) == set(range(1, 17))
    with pytest.raises(CloudError, match="No groups were discarded") as e:
        separate(p, remove_ground=False, max_instances=15)
    assert e.value.code == "instance_limit_exceeded"


@pytest.mark.parametrize("unit,scale", [("m", 1), ("cm", 0.01), ("mm", 0.001)])
@pytest.mark.parametrize("axis", ["z", "y", "-y"])
def test_explicit_transform_roundtrip(unit, scale, axis):
    p = np.array([[0.1234567890123, -2.34567890123, 3.14], [5.5, 6.6, 7.7]])
    q, t = coordinate_transform(p, unit, axis)
    inv = np.array(t["world_to_source"])
    assert np.max(np.abs(q @ inv[:3, :3].T - p)) < 2e-15
    assert np.isclose(np.linalg.det(np.array(t["source_to_world"])[:3, :3]), scale**3)


def test_ply_ascii_little_and_big_endian_exact():
    p = np.array([[0.123456789012345, 2.0, 3.0], [4.0, 5.0, 6.0]])
    c = np.array([[13, 21, 99], [200, 205, 210]], dtype=np.uint8)
    data = ply_bytes(p, np.array([0, 1]), c, part_ids=np.array([2, 5]))
    q, cc, parts = parse_cloud(data, "s.ply")
    assert np.array_equal(q, p)
    assert np.array_equal(c, cc)
    assert np.array_equal(parts, [2, 5])
    be_header = b"ply\nformat binary_big_endian 1.0\nelement vertex 2\nproperty double x\nproperty double y\nproperty double z\nend_header\n"
    assert np.array_equal(parse_cloud(be_header + p.astype(">f8").tobytes(), "x.ply")[0], p)
    ascii_ply = b"ply\nformat ascii 1.0\nelement vertex 2\nproperty double x\nproperty double y\nproperty double z\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n1 2 3\n4 5 6\n3 0 1 0\n"
    assert np.array_equal(parse_cloud(ascii_ply, "x.ply")[0], [[1, 2, 3], [4, 5, 6]])


def test_pcd_binary_ascii_and_explicit_compressed_rejection():
    h = b"# .PCD\nVERSION .7\nFIELDS x y z rgb\nSIZE 4 4 4 4\nTYPE F F F U\nCOUNT 1 1 1 1\nWIDTH 2\nHEIGHT 1\nPOINTS 2\nDATA "
    p = np.array(
        [(1.0, 2.0, 3.0, 0x112233), (4.0, 5.0, 6.0, 0x445566)],
        dtype=[("x", "<f4"), ("y", "<f4"), ("z", "<f4"), ("rgb", "<u4")],
    )
    xyz, c, _ = parse_cloud(h + b"binary\n" + p.tobytes(), "x.pcd")
    assert np.array_equal(xyz, [[1, 2, 3], [4, 5, 6]])
    assert np.array_equal(c, [[17, 34, 51], [68, 85, 102]])
    xyz2, c2, _ = parse_cloud(h + b"ascii\n1 2 3 1122867\n4 5 6 4478310\n", "x.pcd")
    assert np.array_equal(xyz, xyz2) and np.array_equal(c, c2)
    with pytest.raises(CloudError) as e:
        parse_cloud(h + b"binary_compressed\n", "x.pcd")
    assert e.value.code == "unsupported_encoding"


def test_upload_rejects_nonfinite_and_never_uses_extra_label_column(client):
    r = client.post("/api/scenes", files={"file": ("bad.xyz", b"1 2 nan\n")})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "nonfinite_coordinates"
    a = client.post(
        "/api/scenes",
        files={"file": ("labelled.txt", b"1 2 3 99\n4 5 6 5\n")},
        data={"unit": "cm", "up_axis": "-y"},
    ).json()
    assert a["instances"] == [] and a["point_count"] == 2
    q = client.get(f"/api/scenes/{a['id']}/points").json()
    assert np.allclose(q["positions"], [[0.01, 0.03, -0.02], [0.04, 0.06, -0.05]])
    assert q["point_ids"] == [0, 1]


def test_api_segment_export_all_points_and_missing_models(client):
    assert client.get("/api/health").json()["max_instances"] == 256
    a = upload_geometry_fixture(client)
    sid = a["id"]
    assert a["instances"] == []
    j = wait(client, client.post(f"/api/scenes/{sid}/segment", json={}).json())
    assert j["status"] == "completed", j
    a = client.get(f"/api/scenes/{sid}").json()
    assert len(a["instances"]) == 3
    assert a["measurement_status"] == "not_implemented"
    for endpoint in ["complete", "parts"]:
        r = client.post(f"/api/scenes/{sid}/instances/1/{endpoint}", json={})
        assert r.status_code == 409
        assert r.json()["detail"]["code"] == "model_not_configured"
    out = client.get(f"/api/scenes/{sid}/export")
    assert out.status_code == 200
    with zipfile.ZipFile(io.BytesIO(out.content)) as z:
        metadata = json.loads(z.read("metadata.json"))
        assert metadata["point_count"] == a["point_count"]
        pts, _, _ = parse_cloud(z.read("observed.ply"), "observed.ply")
        original, _, _ = parse_cloud(z.read("original_coordinates.ply"), "original.ply")
        assert len(pts) == a["point_count"] and np.array_equal(pts, original)
        assert len([x for x in z.namelist() if x.endswith("_observed.ply")]) == 3
    assert client.get("/api/scenes/not-a-uuid").status_code == 404


def test_import_parts_requires_actual_ids_and_alignment(client):
    a = upload_geometry_fixture(client)
    sid = a["id"]
    assert (
        wait(client, client.post(f"/api/scenes/{sid}/segment", json={}).json())["status"]
        == "completed"
    )
    p = np.array(client.get(f"/api/scenes/{sid}/points?instance_id=1").json()["positions"])
    route = f"/api/scenes/{sid}/instances/1/results"
    bad = client.post(route, files={"file": ("parts.ply", ply_bytes(p))}, data={"stage": "parts"})
    assert bad.status_code == 422 and bad.json()["detail"]["code"] == "invalid_parts"
    fixture_ids = np.ones(len(p), dtype=np.int32)
    ok = client.post(
        route,
        files={"file": ("parts.ply", ply_bytes(p, part_ids=fixture_ids))},
        data={"stage": "parts"},
    )
    assert ok.status_code == 200 and ok.json()["instances"][0]["stages"]["parts"]
    assert ok.json()["imported_results"]["1_parts"]["inference_executed"] is False
    parts = client.get(f"/api/scenes/{sid}/points?instance_id=1&stage=parts").json()
    assert parts["part_ids"] == fixture_ids.tolist()
    assert (
        parts["point_ids"]
        == client.get(f"/api/scenes/{sid}/points?instance_id=1").json()["point_ids"]
    )


def test_queued_cancellation_never_loads_or_processes_sources(tmp_path):
    j = store.new_job(tmp_path, "does-not-exist", "segment")
    store.patch_job(tmp_path, j["id"], cancel_requested=True)
    run(str(tmp_path), j["id"], {})
    assert store.get(tmp_path, "jobs", j["id"])["status"] == "cancelled"


def test_configured_provider_contract_and_regeneration_provenance(tmp_path, monkeypatch):
    # A declared test provider exercises dispatch/serialization only, not model accuracy.
    mod = tmp_path / "contract_provider_fixture.py"
    mod.write_text(
        'import numpy as np\ndef complete(points_xyz_m,point_ids,checkpoint,config):\n assert len(point_ids)==len(points_xyz_m)\n return {"positions":points_xyz_m+np.array([0.,0.,config["offset"]])}\ndef parts(points_xyz_m,point_ids,checkpoint,config):\n return {"part_ids":np.ones(len(points_xyz_m),dtype=int)}\n'
    )
    checkpoint = tmp_path / "fixture.checkpoint"
    checkpoint.write_bytes(b"contract fixture, not model weights")
    manifest = {
        k: {
            "entrypoint": f"contract_provider_fixture:{fn}",
            "checkpoint": str(checkpoint),
            "config": {"offset": 0.01},
            "version": "contract-test",
        }
        for k, fn in [("completion", "complete"), ("parts", "parts")]
    }
    path = tmp_path / "models.json"
    path.write_text(json.dumps(manifest))
    monkeypatch.setenv("GOAT3D_MODEL_MANIFEST", str(path))
    monkeypatch.syspath_prepend(str(tmp_path))
    xyz = np.random.default_rng(88).normal(0, 0.01, (100, 3)) + [0, 0, 1]
    with TestClient(create_app(tmp_path / "runtime")) as c:
        sid = c.post("/api/scenes", files={"file": ("fixture.ply", ply_bytes(xyz))}).json()["id"]
        assert (
            wait(c, c.post(f"/api/scenes/{sid}/segment", json={"remove_ground": False}).json())[
                "status"
            ]
            == "completed"
        )
        assert all(m["status"] == "available" for m in c.get("/api/models").json()["models"])
        j = wait(c, c.post(f"/api/scenes/{sid}/instances/1/complete", json={}).json())
        assert j["status"] == "completed", j
        observed = c.get(f"/api/scenes/{sid}/points?instance_id=1").json()
        completed = c.get(f"/api/scenes/{sid}/points?instance_id=1&stage=completed").json()
        assert np.allclose(
            np.array(completed["positions"]) - np.array(observed["positions"]), [0, 0, 0.01]
        )
        assert all(x == -1 for x in completed["point_ids"])
        assert completed["source"] == "generated"
        j = wait(
            c,
            c.post(
                f"/api/scenes/{sid}/instances/1/parts", json={"source_stage": "completed"}
            ).json(),
        )
        assert j["status"] == "completed", j
        meta = c.get(f"/api/scenes/{sid}").json()
        assert meta["instances"][0]["stages"]["parts"]
        assert meta["model_results"]["1_parts"]["source_stage"] == "completed"
        import hashlib

        assert (
            meta["model_results"]["1_parts"]["checkpoint_sha256"]
            == hashlib.sha256(checkpoint.read_bytes()).hexdigest()
        )
        assert str(checkpoint) not in json.dumps(meta["model_results"])
        assert meta["model_results"]["1_parts"]["provider_input_points"] == len(
            completed["positions"]
        )

        assert (
            wait(c, c.post(f"/api/scenes/{sid}/segment", json={"remove_ground": False}).json())[
                "status"
            ]
            == "completed"
        )
        meta = c.get(f"/api/scenes/{sid}").json()
        assert "model_results" not in meta and "imported_results" not in meta
        assert (
            not meta["instances"][0]["stages"]["parts"]
            and not meta["instances"][0]["stages"]["completed"]
        )


def test_source_colors_preserved_after_segmentation_and_instance_colors_are_distinct(client):
    rng = np.random.default_rng(501)
    p = np.concatenate(
        [rng.normal(0, 0.01, (60, 3)) + [0, 0, 1], rng.normal(0, 0.01, (60, 3)) + [1, 0, 1]]
    )
    source_colors = rng.integers(0, 256, size=(len(p), 3), dtype=np.uint8)
    sid = client.post(
        "/api/scenes", files={"file": ("colored.ply", ply_bytes(p, colors=source_colors))}
    ).json()["id"]
    before = client.get(f"/api/scenes/{sid}/points?color_mode=source").json()
    assert np.array_equal(np.rint(np.array(before["colors"]) * 255).astype(np.uint8), source_colors)
    assert (
        wait(
            client, client.post(f"/api/scenes/{sid}/segment", json={"remove_ground": False}).json()
        )["status"]
        == "completed"
    )
    after = client.get(f"/api/scenes/{sid}/points?color_mode=source").json()
    instances = client.get(f"/api/scenes/{sid}/points?color_mode=instances").json()
    default = client.get(f"/api/scenes/{sid}/points").json()
    assert after["point_ids"] == before["point_ids"] == instances["point_ids"]
    assert after["positions"] == before["positions"] == instances["positions"]
    assert after["colors"] == before["colors"]
    assert after["instance_ids"] == instances["instance_ids"]
    assert set(after["instance_ids"]) == {1, 2}
    assert instances["colors"] != after["colors"]
    assert instances["colors"] == default["colors"]
    assert client.get(f"/api/scenes/{sid}/points?color_mode=invalid").status_code == 422


def test_min_cluster_points_parameter_is_effective_below_thirty():
    rng = np.random.default_rng(602)
    p = np.concatenate(
        [rng.normal(0, 0.003, (20, 3)) + [0, 0, 1], rng.normal(0, 0.003, (80, 3)) + [1, 0, 1]]
    )
    keep, _, _, _ = separate(p, remove_ground=False, min_points=12)
    skip, _, _, _ = separate(p, remove_ground=False, min_points=30)
    assert set(keep[keep > 0]) == {1, 2}
    assert set(skip[skip > 0]) == {1}
    assert np.count_nonzero(skip < 0) == 20


def test_examples_offer_only_local_scans_and_unknown_count_is_not_guessed(client, tmp_path, monkeypatch):
    # The application must not create fallback animals, including through a direct URL.
    monkeypatch.setattr("backend.app.ROOT", tmp_path / "software")
    assert client.get("/api/examples").json() == {"examples": []}
    local = tmp_path / "software/data/local_samples"
    local.mkdir(parents=True)
    np.savez(local / "operator_scan.npz", points=np.array([[0., 0., 1.], [1., 0., 1.]]))
    examples = client.get("/api/examples").json()["examples"]
    assert len(examples) == 1
    assert examples[0]["kind"] == "local_scan"
    assert examples[0]["count"] is None
    assert not any(item["id"].startswith("procedural_") for item in examples)
    loaded = client.post("/api/examples/local_operator_scan/load")
    assert loaded.status_code == 200 and loaded.json()["point_count"] == 2
    for name in ["procedural_3", "procedural_6", "procedural_15"]:
        response = client.post(f"/api/examples/{name}/load")
        assert response.status_code == 404
        assert response.json()["detail"]["code"] == "example_not_found"


def test_configured_instance_budget_applies_to_requests_and_all_sixteen_groups(tmp_path, monkeypatch):
    monkeypatch.setenv("GOAT3D_MAX_INSTANCES", "32")
    rng = np.random.default_rng(1024)
    points = np.concatenate([rng.normal(0., .01, (60, 3)) + [i, 0., 1.] for i in range(16)])
    with TestClient(create_app(tmp_path / "runtime")) as client:
        assert client.get("/api/health").json()["max_instances"] == 32
        sid = client.post("/api/scenes", files={"file": ("sixteen-groups.ply", ply_bytes(points))}).json()["id"]
        rejected = client.post(f"/api/scenes/{sid}/segment", json={"max_instances": 33})
        assert rejected.status_code == 422
        assert rejected.json()["detail"]["code"] == "invalid_parameters"
        job = wait(client, client.post(f"/api/scenes/{sid}/segment", json={"remove_ground": False}).json())
        assert job["status"] == "completed", job
        result = client.get(f"/api/scenes/{sid}").json()
        assert len(result["instances"]) == 16
        assert sum(item["point_count"] for item in result["instances"]) == len(points)
        assert result["segmentation"]["parameters"]["max_instances"] == 32
        assert result["point_count"] == len(points)


@pytest.mark.parametrize("value", ["0", "1025", "invalid"])
def test_invalid_service_instance_budget_fails_configuration(tmp_path, monkeypatch, value):
    monkeypatch.setenv("GOAT3D_MAX_INSTANCES", value)
    with pytest.raises(ValueError, match="GOAT3D_MAX_INSTANCES"):
        create_app(tmp_path / "runtime")
