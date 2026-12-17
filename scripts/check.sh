#!/usr/bin/env bash
set -euo pipefail
GOAT3D_REPO_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$GOAT3D_REPO_DIR"
if [[ ! -x .venv/bin/python ]]; then
  echo 'Create .venv and install backend/requirements.txt first; see README.md.' >&2
  exit 1
fi
if [[ ! -d frontend/node_modules ]]; then
  echo 'Run npm --prefix frontend ci first.' >&2
  exit 1
fi
if ! .venv/bin/python -c 'import pytest,httpx' >/dev/null 2>&1; then
  echo 'Install development dependencies: .venv/bin/python -m pip install -r backend/requirements-dev.txt' >&2
  exit 1
fi
.venv/bin/python -m pytest tests/ -q
npm --prefix frontend run build
printf '\nBackend tests and frontend production build passed. / 后端测试及前端构建通过。\n'
