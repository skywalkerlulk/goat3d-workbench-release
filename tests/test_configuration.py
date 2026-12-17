"""Brand migration keeps existing operator settings and installations usable."""

import json
from pathlib import Path
import subprocess

from backend.app import create_app
from backend.environment import setting
from backend import models


def test_environment_aliases_and_explicit_primary_value(monkeypatch):
    monkeypatch.setenv("SHEEP3D_MODEL_MANIFEST", "old.json")
    assert setting("GOAT3D_MODEL_MANIFEST") == "old.json"
    monkeypatch.setenv("GOAT3D_MODEL_MANIFEST", "new.json")
    assert setting("GOAT3D_MODEL_MANIFEST") == "new.json"
    monkeypatch.setenv("GOAT3D_MODEL_MANIFEST", "")
    assert setting("GOAT3D_MODEL_MANIFEST") == ""


def test_backend_keeps_legacy_data_directory_and_capacity(tmp_path, monkeypatch):
    monkeypatch.setenv("SHEEP3D_DATA_DIR", str(tmp_path / "existing"))
    monkeypatch.setenv("SHEEP3D_MAX_INSTANCES", "32")
    app = create_app()
    assert app.state.data_root == tmp_path / "existing"
    assert app.state.max_instances == 32
    monkeypatch.setenv("GOAT3D_DATA_DIR", str(tmp_path / "current"))
    monkeypatch.setenv("GOAT3D_MAX_INSTANCES", "64")
    current = create_app()
    assert current.state.data_root == tmp_path / "current"
    assert current.state.max_instances == 64
    assert current.title == "Goat3D Workbench"


def test_provider_manifest_compatibility(tmp_path, monkeypatch):
    old, new = tmp_path / "old.json", tmp_path / "new.json"
    old.write_text(json.dumps({"completion": {"version": "old"}}))
    new.write_text(json.dumps({"parts": {"version": "new"}}))
    monkeypatch.setenv("SHEEP3D_MODEL_MANIFEST", str(old))
    assert models.manifest() == {"completion": {"version": "old"}}
    monkeypatch.setenv("GOAT3D_MODEL_MANIFEST", str(new))
    assert models.manifest() == {"parts": {"version": "new"}}


def shell(command, **settings):
    import os
    env = os.environ.copy()
    env.update(settings)
    helper = Path(__file__).resolve().parents[1] / "scripts/compat.sh"
    return subprocess.run(["/bin/bash", "-c", 'source "$1"; ' + command, "compat-test", str(helper)],
                          env=env, text=True, capture_output=True, check=True).stdout.strip()


def test_launcher_legacy_settings_and_primary_precedence():
    assert shell("goat3d_setting GOAT3D_API_PORT 8000", SHEEP3D_API_PORT="8123") == "8123"
    assert shell("goat3d_setting GOAT3D_API_PORT 8000", SHEEP3D_API_PORT="8123", GOAT3D_API_PORT="8124") == "8124"
    assert shell("goat3d_setting GOAT3D_PYTHON fallback", SHEEP3D_PYTHON="old-python", GOAT3D_PYTHON="") == ""


def test_installation_markers_migrate_without_reinstalling(tmp_path):
    old, new = tmp_path / "old-marker", tmp_path / "new-marker"
    old.write_text("same-dependencies-before-package-rename\n")
    result = shell('goat3d_cached_hash "$NEW" "$OLD" "$CURRENT" "$PREVIOUS"; cat "$NEW"',
                   NEW=str(new), OLD=str(old), CURRENT="current-hash",
                   PREVIOUS="same-dependencies-before-package-rename")
    assert result == "current-hash"
    assert old.read_text() == "same-dependencies-before-package-rename\n"
