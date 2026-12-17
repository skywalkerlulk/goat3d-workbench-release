"""Keep operator settings out of isolated software contracts."""

import os
import pytest


@pytest.fixture(autouse=True)
def isolated_operator_settings(monkeypatch):
    for name in list(os.environ):
        if name.startswith(("GOAT3D_", "SHEEP3D_")):
            monkeypatch.delenv(name)
