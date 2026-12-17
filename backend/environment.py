"""Goat3D settings, with compatibility for earlier installations."""

import os


def setting(name, default=None):
    """An explicitly set Goat3D value takes precedence, including an empty one."""
    if name in os.environ:
        return os.environ[name]
    legacy = "SHEEP3D_" + name.removeprefix("GOAT3D_")
    return os.environ.get(legacy, default)
