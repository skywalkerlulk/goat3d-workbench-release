# Contributing

## Local checks

From the repository root, install the dependencies described in the README and run:

```bash
.venv/bin/python -m pip install -r backend/requirements-dev.txt
./scripts/check.sh
```

Keep numerical work and model imports in the backend or an inference worker. Keep language strings translatable, dispose of 3D resources, and avoid creating a separate WebGL canvas for every animal thumbnail.

The backend lockfile records the tested Python3.12 runtime. Its pinned NumPy and SciPy packages require Python3.12 or newer. Keep `backend/requirements.lock` and the frontend `package-lock.json` consistent with any dependency changes.

## Reporting a problem

Provide the software version, operating system, browser, file format, units, up-axis and reproducible steps. Include the task error code or a cropped screenshot. Share a minimal file only if you have permission to redistribute it; uploaded livestock scans and checkpoints are not included in the repository by default.

For geometry failures, distinguish ground-removal errors, one animal splitting into fragments, and adjacent animals merging. For model failures, report the provider version, configuration and checkpoint checksum.

## Changes

Keep import/export and original-point mapping intact. Model outputs must remain distinct from observations. A new measurement module needs a declared coordinate frame, units, source stage and validation evidence before its results can be presented as body measurements.

## Publishing a release

Review the tracked-file list, dependency licences and documentation screenshots. Keep `data/`, local configuration, model weights and runtime results out of the source archive. Publish large checkpoint files separately with checksums and their own licence. Update the README with actual release URLs only after those resources exist.

The initial source package does not claim a paper acceptance, publication DOI, SOTA result or general real-farm accuracy.
