"""Lossless source-row ingestion and explicit, reversible coordinate conversion."""

from __future__ import annotations

import io
from pathlib import Path
import numpy as np

MAX_POINTS = 2_000_000


class CloudError(ValueError):
    def __init__(self, code: str, message: str):
        self.code = code
        super().__init__(message)


_PLY_TYPES = {
    "char": "i1",
    "int8": "i1",
    "uchar": "u1",
    "uint8": "u1",
    "short": "i2",
    "int16": "i2",
    "ushort": "u2",
    "uint16": "u2",
    "int": "i4",
    "int32": "i4",
    "uint": "u4",
    "uint32": "u4",
    "float": "f4",
    "float32": "f4",
    "double": "f8",
    "float64": "f8",
}


def _ply(data):
    stream = io.BytesIO(data)
    if stream.readline().strip() != b"ply":
        raise CloudError("invalid_ply", "Missing PLY magic header.")
    fmt = None
    count = None
    fields = []
    current = None
    first = None
    lines = 0
    while True:
        line = stream.readline()
        lines += 1
        if not line or lines > 1000:
            raise CloudError("invalid_ply", "Missing PLY end_header.")
        tok = line.decode("ascii").strip().split()
        if not tok:
            continue
        if tok[0] == "format":
            fmt = tok[1]
        elif tok[0] == "element":
            current = tok[1]
            if first is None:
                first = current
            if current == "vertex":
                count = int(tok[2])
        elif tok[0] == "property" and current == "vertex":
            if tok[1] == "list":
                raise CloudError(
                    "unsupported_encoding", "PLY vertex list properties are unsupported."
                )
            if tok[1] not in _PLY_TYPES:
                raise CloudError("unsupported_encoding", "Unsupported PLY vertex scalar type.")
            fields.append((tok[2], _PLY_TYPES[tok[1]]))
        elif tok[0] == "end_header":
            break
    names = [x[0] for x in fields]
    if first != "vertex" or count is None or not all(k in names for k in ["x", "y", "z"]):
        raise CloudError("invalid_ply", "PLY must start with scalar XYZ vertex data.")
    if not 0 < count <= MAX_POINTS:
        raise CloudError("point_limit", f"Maximum {MAX_POINTS} points per scene.")
    if len(names) != len(set(names)):
        raise CloudError("invalid_ply", "Duplicate PLY vertex property.")
    if fmt == "ascii":
        raw = b"".join(stream.readline() for _ in range(count))
        a = np.loadtxt(io.BytesIO(raw), ndmin=2, dtype=float)
        if a.shape != (count, len(fields)):
            raise CloudError("invalid_ply", "PLY vertex row count or column count mismatch.")
        values = {k: a[:, i] for i, k in enumerate(names)}
    elif fmt in ["binary_little_endian", "binary_big_endian"]:
        endian = "<" if fmt == "binary_little_endian" else ">"
        dtype = np.dtype([(n, endian + t) for n, t in fields])
        raw = stream.read(count * dtype.itemsize)
        if len(raw) != count * dtype.itemsize:
            raise CloudError("invalid_ply", "Truncated binary PLY vertex data.")
        a = np.frombuffer(raw, dtype=dtype, count=count)
        values = {k: a[k] for k in names}
    else:
        raise CloudError(
            "unsupported_encoding", "PLY format must be ASCII or binary little/big endian."
        )
    xyz = np.column_stack([values[k] for k in ["x", "y", "z"]]).astype(float)
    ck = (
        ["red", "green", "blue"]
        if all(k in names for k in ["red", "green", "blue"])
        else ["r", "g", "b"]
    )
    colors = np.column_stack([values[k] for k in ck]) if all(k in names for k in ck) else None
    return xyz, colors, values.get("part_id")


def _pcd(data: bytes):
    stream = io.BytesIO(data)
    header = {}
    while True:
        line = stream.readline()
        if not line or len(header) > 40:
            raise CloudError("invalid_pcd", "PCD header is missing DATA.")
        if line.startswith(b"#") or not line.strip():
            continue
        tokens = line.decode("ascii", errors="strict").strip().split()
        header[tokens[0].upper()] = tokens[1:]
        if tokens[0].upper() == "DATA":
            break
    fields = header.get("FIELDS", header.get("FIELD", []))
    if not all(x in fields for x in ["x", "y", "z"]):
        raise CloudError("invalid_pcd", "PCD must contain x, y and z fields.")
    sizes = list(map(int, header.get("SIZE", ["4"] * len(fields))))
    types = header.get("TYPE", ["F"] * len(fields))
    counts = list(map(int, header.get("COUNT", ["1"] * len(fields))))
    if not (len(fields) == len(sizes) == len(types) == len(counts)):
        raise CloudError("invalid_pcd", "PCD field metadata lengths disagree.")
    points = int(
        header.get(
            "POINTS",
            [str(int(header.get("WIDTH", ["0"])[0]) * int(header.get("HEIGHT", ["1"])[0]))],
        )[0]
    )
    if not 0 < points <= MAX_POINTS:
        raise CloudError("point_limit", f"Point count must be between 1 and {MAX_POINTS}.")
    encoding = header["DATA"][0].lower()
    if encoding == "binary_compressed":
        raise CloudError(
            "unsupported_encoding",
            "Compressed PCD is not supported. Export as PCD binary/ASCII or PLY.",
        )
    values = {}
    if encoding == "ascii":
        a = np.loadtxt(stream, dtype=np.float64, ndmin=2)
        if a.shape != (points, sum(counts)):
            raise CloudError("invalid_pcd", "PCD point rows do not match the header.")
        offset = 0
        for name, count in zip(fields, counts):
            values[name] = a[:, offset] if count == 1 else a[:, offset : offset + count]
            offset += count
    elif encoding == "binary":
        dt = []
        for name, size, typ, count in zip(fields, sizes, types, counts):
            base = {"F": "f", "U": "u", "I": "i"}.get(typ)
            if not base or size not in [1, 2, 4, 8] or (base == "f" and size not in [4, 8]):
                raise CloudError("invalid_pcd", "Unsupported PCD binary field type.")
            dt.append(
                (name, f"<{base}{size}", (count,)) if count != 1 else (name, f"<{base}{size}")
            )
        dtype = np.dtype(dt)
        payload = stream.read()
        if len(payload) != points * dtype.itemsize:
            raise CloudError("invalid_pcd", "PCD binary payload length does not match the header.")
        a = np.frombuffer(payload, dtype=dtype, count=points)
        values = {name: a[name] for name in fields}
    else:
        raise CloudError("unsupported_encoding", "PCD DATA must be ascii or binary.")
    xyz = np.column_stack([values[k] for k in ["x", "y", "z"]]).astype(np.float64)
    colors = None
    if all(k in values for k in ["r", "g", "b"]):
        colors = np.column_stack([values[k] for k in ["r", "g", "b"]])
    elif "rgb" in values or "rgba" in values:
        k = "rgb" if "rgb" in values else "rgba"
        packed = np.asarray(values[k])
        typ = types[fields.index(k)]
        packed = packed.astype("<f4").view("<u4") if typ == "F" else packed.astype("<u4")
        colors = np.column_stack([(packed >> 16) & 255, (packed >> 8) & 255, packed & 255])
    return xyz, colors, values.get("part_id")


def parse_cloud(data: bytes, filename: str):
    suffix = Path(filename).suffix.lower()
    parts = None
    try:
        if suffix == ".ply":
            xyz, colors, parts = _ply(data)
        elif suffix == ".pcd":
            xyz, colors, parts = _pcd(data)
        elif suffix in [".txt", ".xyz"]:
            decoded = data.decode("utf-8-sig")
            first = next(
                (x for x in decoded.splitlines() if x.strip() and not x.lstrip().startswith("#")),
                "",
            )
            a = np.loadtxt(
                io.StringIO(decoded),
                delimiter="," if "," in first else None,
                ndmin=2,
                dtype=np.float64,
            )
            if a.shape[1] < 3:
                raise CloudError("invalid_columns", "Point cloud needs at least three XYZ columns.")
            xyz = a[:, :3]
            colors = a[:, 3:6] if a.shape[1] == 6 else None
        else:
            raise CloudError("unsupported_format", "Supported point clouds: PLY, PCD, TXT and XYZ.")
    except CloudError:
        raise
    except Exception as exc:
        raise CloudError(
            "invalid_pointcloud", f"Cannot read point cloud: {str(exc)[:180]}"
        ) from exc
    if xyz.ndim != 2 or xyz.shape[1] != 3 or not 0 < len(xyz) <= MAX_POINTS:
        raise CloudError("point_limit", f"Expected between 1 and {MAX_POINTS} XYZ points.")
    if not np.isfinite(xyz).all():
        raise CloudError(
            "nonfinite_coordinates",
            "XYZ contains NaN or infinity. No points were silently removed.",
        )
    if colors is not None:
        colors = np.asarray(colors, dtype=np.float64)
        if colors.shape != xyz.shape or not np.isfinite(colors).all():
            colors = None
        else:
            if colors.max(initial=0) <= 1:
                colors = colors * 255
            colors = np.clip(np.rint(colors), 0, 255).astype(np.uint8)
    return np.ascontiguousarray(xyz, dtype=np.float64), colors, parts


def coordinate_transform(points, unit="m", up_axis="z"):
    scale = {"m": 1.0, "cm": 0.01, "mm": 0.001}.get(unit)
    rotations = {
        "z": np.eye(3),
        "y": np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0.0]]),
        "-y": np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.0]]),
    }
    if scale is None or up_axis not in rotations:
        raise CloudError("invalid_coordinates", "Choose units m/cm/mm and up-axis z/y/-y.")
    t = np.eye(4)
    t[:3, :3] = rotations[up_axis] * scale
    return points @ t[:3, :3].T, {
        "source_unit": unit,
        "source_up_axis": up_axis,
        "source_to_world": t.tolist(),
        "world_to_source": np.linalg.inv(t).tolist(),
        "world_unit": "m",
        "world_up_axis": "z",
    }


def ply_bytes(points, point_ids=None, colors=None, instance_ids=None, part_ids=None, origin=None):
    fields = [("x", "<f8"), ("y", "<f8"), ("z", "<f8")]
    if point_ids is not None:
        fields.append(("source_index", "<i4"))
    if colors is not None:
        fields.extend([(k, "u1") for k in ["red", "green", "blue"]])
    if instance_ids is not None:
        fields.append(("instance_id", "<i4"))
    if part_ids is not None:
        fields.append(("part_id", "<i4"))
    if origin is not None:
        fields.append(("is_generated", "u1"))
    a = np.empty(len(points), dtype=fields)
    for i, k in enumerate(["x", "y", "z"]):
        a[k] = points[:, i]
    if point_ids is not None:
        a["source_index"] = point_ids
    if colors is not None:
        for i, k in enumerate(["red", "green", "blue"]):
            a[k] = colors[:, i]
    if instance_ids is not None:
        a["instance_id"] = instance_ids
    if part_ids is not None:
        a["part_id"] = part_ids
    if origin is not None:
        a["is_generated"] = origin
    types = {"f8": "double", "i4": "int", "u1": "uchar"}
    header = (
        "ply\nformat binary_little_endian 1.0\ncomment Goat3D Workbench; source_index=-1 for generated points\nelement vertex "
        + str(len(a))
        + "\n"
    )
    for n, dt in fields:
        header += "property " + types[np.dtype(dt).str.lstrip("<>|=")] + " " + n + "\n"
    return (header + "end_header\n").encode("ascii") + a.tobytes()
