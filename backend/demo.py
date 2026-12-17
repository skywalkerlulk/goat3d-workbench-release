"""Redistributable procedural fixtures. Illustrations, never model results."""

from __future__ import annotations
import numpy as np

PALETTE = np.array(
    [
        [20, 115, 230],
        [224, 121, 49],
        [19, 160, 164],
        [149, 97, 201],
        [214, 90, 115],
        [82, 150, 63],
        [73, 101, 189],
        [184, 132, 36],
        [186, 92, 171],
        [49, 139, 178],
        [160, 94, 67],
        [115, 98, 167],
        [74, 152, 126],
        [189, 109, 83],
        [104, 123, 148],
    ],
    dtype=np.uint8,
)


def _ellipsoid(rng, centre, radii, n):
    v = rng.normal(size=(n, 3))
    v /= np.linalg.norm(v, axis=1, keepdims=True)
    return v * np.array(radii) + np.array(centre)


def _tube(rng, a, b, radius, n):
    a, b = np.array(a, dtype=float), np.array(b, dtype=float)
    d = b - a
    d /= np.linalg.norm(d)
    v = np.cross(d, [0, 0, 1.0])
    if np.linalg.norm(v) < 0.1:
        v = np.cross(d, [0, 1.0, 0])
    v /= np.linalg.norm(v)
    w = np.cross(d, v)
    t = rng.random(n)
    phi = rng.random(n) * 2 * np.pi
    return a + t[:, None] * (b - a) + radius * (np.cos(phi)[:, None] * v + np.sin(phi)[:, None] * w)


def goat(rng):
    chunks = [
        _ellipsoid(rng, [0, 0, 0.67], [0.49, 0.20, 0.28], 2400),
        _ellipsoid(rng, [0.35, 0, 0.83], [0.20, 0.13, 0.29], 750),
        _ellipsoid(rng, [0.53, 0, 1.06], [0.18, 0.10, 0.12], 550),
        _ellipsoid(rng, [0.65, 0, 1.03], [0.15, 0.065, 0.065], 300),
        _ellipsoid(rng, [0.46, 0.14, 1.06], [0.09, 0.07, 0.024], 130),
        _ellipsoid(rng, [0.46, -0.14, 1.06], [0.09, 0.07, 0.024], 130),
        _tube(rng, [-0.45, 0, 0.79], [-0.59, 0, 0.94], 0.025, 140),
    ]
    for x in [-0.30, 0.30]:
        for y in [-0.125, 0.125]:
            knee = [x + (0.025 if x < 0 else -0.025), y, 0.26]
            hoof = [x + (0.04 if x < 0 else -0.01), y, 0.045]
            chunks += [
                _tube(rng, [x, y, 0.53], knee, 0.036, 340),
                _tube(rng, knee, hoof, 0.023, 300),
                _ellipsoid(rng, hoof, [0.049, 0.035, 0.035], 130),
            ]
    for y in [-0.058, 0.058]:
        chunks += [_tube(rng, [0.49, y, 1.13], [0.43, y * 1.4, 1.30], 0.016, 130)]
    p = np.concatenate(chunks)
    return p + rng.normal(0, 0.001, p.shape)


def scene(count=3):
    rng = np.random.default_rng(6100 + count)
    columns = 3 if count > 6 else 2
    pts = []
    colors = []
    for i in range(count):
        p = goat(rng)
        angle = [-0.30, 0.72, -0.92, 0.22, 1.34, -0.50][i % 6]
        c, s = np.cos(angle), np.sin(angle)
        p[:, :2] = p[:, :2] @ np.array([[c, s], [-s, c]])
        p[:, :2] += [(i % columns) * 1.85, (i // columns) * 1.7]
        pts.append(p)
        colors.append(np.tile(PALETTE[i], (len(p), 1)))
    p = np.concatenate(pts)
    col = np.concatenate(colors)
    lo = p.min(axis=0) - [0.5, 0.5, 0]
    hi = p.max(axis=0) + [0.5, 0.5, 0]
    n = 12000 if count <= 6 else 24000
    floor = np.column_stack(
        [rng.uniform(lo[0], hi[0], n), rng.uniform(lo[1], hi[1], n), rng.normal(0, 0.0005, n)]
    )
    p = np.concatenate([p, floor])
    col = np.concatenate([col, np.tile([194, 199, 195], (n, 1))])
    p[:, :2] -= (lo[:2] + hi[:2]) / 2
    return p, col
