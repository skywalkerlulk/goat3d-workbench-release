"""Conservative ground detection and geometry-only instance proposals.

Clustering separates spatially disconnected objects; it does not identify anatomy or
resolve arbitrary contact. All original rows remain in storage, including noise.
"""

from __future__ import annotations
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from .pointcloud import CloudError


def ground_mask(points, threshold=0.008):
    n = len(points)
    empty = np.zeros(n, dtype=bool)
    if n < 100:
        return empty, None, ["ground_not_found"]
    rng = np.random.default_rng(77)
    subset = points if n <= 40000 else points[rng.choice(n, 40000, replace=False)]
    low = subset[subset[:, 2] <= np.quantile(subset[:, 2], 0.20)]
    if len(low) < 50:
        return empty, None, ["ground_not_found"]
    best = None
    best_count = 0
    for _ in range(100):
        a, b, c = low[rng.choice(len(low), 3, replace=False)]
        normal = np.cross(b - a, c - a)
        norm = np.linalg.norm(normal)
        if norm < 1e-9:
            continue
        normal /= norm
        if abs(normal[2]) < 0.985:
            continue
        if normal[2] < 0:
            normal = -normal
        offset = -float(normal @ a)
        mask = np.abs(subset @ normal + offset) < threshold
        count = np.count_nonzero(mask)
        if count > best_count:
            best_count = count
            best = (normal, offset)
    if best is None or best_count < max(50, int(len(subset) * 0.025)):
        return empty, None, ["ground_not_found"]
    normal, offset = best
    mask = np.abs(points @ normal + offset) < threshold
    footprint = np.ptp(points[mask, :2], axis=0)
    scene_footprint = np.ptp(points[:, :2], axis=0)
    if np.any(footprint < np.maximum(0.08, scene_footprint * 0.20)):
        return empty, None, ["ground_not_found"]
    # Four isolated hoof patches can be coplanar; they are not a ground surface.
    planar_xy = points[mask, :2]
    cells = np.minimum(
        ((planar_xy - planar_xy.min(axis=0)) / np.maximum(footprint, 1e-12) * 8).astype(int), 7
    )
    if len(np.unique(cells, axis=0)) < 28:
        return empty, None, ["ground_not_found"]
    # The low, near-horizontal plane is accepted only with broad spatial support.
    return mask, [*normal.tolist(), offset], []


def separate(points, remove_ground=True, eps=0.10, min_points=12, max_instances=256):
    if not 0.015 <= eps <= 0.5 or not 1 <= min_points <= 1000 or not 1 <= max_instances <= 1024:
        raise CloudError(
            "invalid_parameters",
            "eps must be 0.015–0.5m, min_points 1–1000 and max_instances 1–1024.",
        )
    flags = []
    ground = np.zeros(len(points), dtype=bool)
    plane = None
    if remove_ground:
        ground, plane, flags = ground_mask(points)
    rows = np.flatnonzero(~ground)
    labels = np.full(len(points), -1, dtype=np.int32)
    labels[ground] = 0
    if len(rows) == 0:
        return labels, ground, plane, flags + ["no_foreground"]
    xyz = points[rows]
    voxel = max(eps / 3, 0.012)
    _, first, inverse = np.unique(
        np.floor(xyz / voxel).astype(np.int64), axis=0, return_index=True, return_inverse=True
    )
    sample = xyz[first]
    if len(sample) > 180000:
        raise CloudError(
            "geometry_size_limit",
            "Too many occupied voxels. Increase clustering radius or reduce scene size.",
        )
    tree = cKDTree(sample)
    # Cluster the voxel graph. min_points is validated against original rows, not voxel count.
    pairs = tree.query_pairs(eps, output_type="ndarray")
    if len(pairs):
        a = np.concatenate([pairs[:, 0], pairs[:, 1]])
        b = np.concatenate([pairs[:, 1], pairs[:, 0]])
        graph = coo_matrix(
            (np.ones(len(a), dtype=bool), (a, b)), shape=(len(sample), len(sample))
        ).tocsr()
        _, sample_labels = connected_components(graph, directed=False)
    else:
        sample_labels = np.arange(len(sample))
    raw_labels = sample_labels[inverse]
    ids, counts = np.unique(raw_labels, return_counts=True)
    # Tiny appendages remain noise until their proximity to a substantial core is established.
    eligible = ids[counts >= min_points]
    if len(eligible) > max_instances:
        raise CloudError(
            "instance_limit_exceeded",
            f"Found {len(eligible)} spatial groups; limit is {max_instances}. Adjust the radius or crop the scene. No groups were discarded.",
        )
    if len(eligible) == 0:
        return labels, ground, plane, flags + ["no_instances_found"]
    centres = np.array([xyz[raw_labels == k].mean(axis=0) for k in eligible])
    order = np.lexsort((centres[:, 1], centres[:, 0]))
    newlabels = np.full(len(xyz), -1, dtype=np.int32)
    for j, k in enumerate(eligible[order], 1):
        newlabels[raw_labels == k] = j
    uncertain = newlabels < 0
    if uncertain.any():
        known = np.flatnonzero(~uncertain)
        distance, nearest = cKDTree(xyz[known]).query(xyz[uncertain], workers=1)
        attach = distance <= eps * 1.35
        unresolved = np.flatnonzero(uncertain)
        newlabels[unresolved[attach]] = newlabels[known[nearest[attach]]]
    labels[rows] = newlabels
    if np.count_nonzero(labels < 0):
        flags.append("unassigned_points_retained")
    if len(eligible) == 1:
        flags.append("single_group_contact_not_resolved")
    flags.append("geometry_candidates_not_identity_certification")
    return labels, ground, plane, flags
