"""Deterministic display sampling; stored geometry and inference remain full resolution."""

from __future__ import annotations

import numpy as np


def _quotas(counts: np.ndarray, budget: int) -> np.ndarray:
    """Share a bounded budget without letting a large group consume small groups."""
    counts = np.asarray(counts, dtype=np.int64)
    budget = min(int(budget), int(counts.sum()))
    quotas = np.zeros(len(counts), dtype=np.int64)
    if budget <= 0:
        return quotas
    # The public API has limit>=100 and at most15 candidate instances. Keep
    # a useful minimum per group before allocating the remainder by sqrt(size).
    base = min(8, budget // len(counts))
    quotas[:] = np.minimum(counts, base)
    remaining = budget - int(quotas.sum())
    while remaining:
        available = np.flatnonzero(quotas < counts)
        if not len(available):
            break
        weights = np.sqrt(counts[available].astype(float))
        ideal = remaining * weights / weights.sum()
        extra = np.minimum(counts[available] - quotas[available], np.floor(ideal).astype(int))
        if extra.sum() == 0:
            order = np.argsort(-ideal, kind="stable")
            chosen = available[order[:remaining]]
            quotas[chosen] += 1
            remaining -= len(chosen)
        else:
            quotas[available] += extra
            remaining -= int(extra.sum())
    return quotas


def _sample_group(points: np.ndarray, rows: np.ndarray, budget: int) -> np.ndarray:
    if budget <= 0:
        return np.empty(0, dtype=np.int64)
    if len(rows) <= budget:
        return rows
    p = points[rows]
    # These are observed display extrema, not predicted anatomical landmarks.
    # Keeping them helps thin/extreme geometry survive a lower preview density.
    extrema = np.array(
        [rows[np.argmin(p[:, axis])] for axis in (2, 0, 1)]
        + [rows[np.argmax(p[:, axis])] for axis in (2, 0, 1)],
        dtype=np.int64,
    )
    extrema = np.array(list(dict.fromkeys(extrema.tolist())), dtype=np.int64)[:budget]
    remaining = np.setdiff1d(rows, extrema, assume_unique=True)
    take = budget - len(extrema)
    if take:
        chosen = remaining[np.linspace(0, len(remaining) - 1, take, dtype=np.int64)]
        return np.concatenate([extrema, chosen])
    return extrema


def preview_indices(
    points: np.ndarray,
    labels: np.ndarray | None,
    parts: np.ndarray | None,
    limit: int,
) -> np.ndarray:
    """Return unique, sorted original rows for a display-only preview.

    Existing predicted instance membership (or supplied part-result IDs) guides
    display density only. No labels are inferred here and no source is changed.
    Unsegmented clouds use uniform source-order sampling over the entire cloud.
    """
    n = len(points)
    if limit < 1:
        raise ValueError("Preview point limit must be positive.")
    if n <= limit:
        return np.arange(n, dtype=np.int64)
    if parts is not None:
        groups = [np.flatnonzero(parts == k) for k in np.unique(parts)]
        quotas = _quotas(np.array([len(g) for g in groups]), limit)
    elif labels is not None and np.any(labels > 0):
        groups = [np.flatnonzero(labels == k) for k in np.unique(labels[labels > 0])]
        background = [np.flatnonzero(labels == k) for k in np.unique(labels[labels <= 0])]
        background_budget = min(sum(map(len, background)), limit // 10)
        quotas = _quotas(np.array([len(g) for g in groups]), limit - background_budget)
        if background:
            quotas = np.concatenate(
                [quotas, _quotas(np.array([len(g) for g in background]), background_budget)]
            )
            groups.extend(background)
    else:
        return np.linspace(0, n - 1, limit, dtype=np.int64)
    return np.sort(
        np.concatenate([_sample_group(points, rows, int(q)) for rows, q in zip(groups, quotas)])
    )
