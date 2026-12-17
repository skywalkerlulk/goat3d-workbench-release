#!/usr/bin/env bash
set -euo pipefail

GOAT3D_REPO_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$GOAT3D_REPO_DIR"
source "$GOAT3D_REPO_DIR/scripts/compat.sh"

if ! command -v npm >/dev/null 2>&1; then
  echo 'npm was not found. Install a current Node.js LTS release first. / 请先安装 Node.js LTS。' >&2
  exit 1
fi

if [[ ! -x .venv/bin/python ]]; then
  GOAT3D_BOOTSTRAP_PYTHON="$(goat3d_setting GOAT3D_PYTHON '')"
  if [[ -z "$GOAT3D_BOOTSTRAP_PYTHON" ]]; then
    for GOAT3D_CANDIDATE in python3.12 python3.13 python3.14 python3; do
      if command -v "$GOAT3D_CANDIDATE" >/dev/null 2>&1; then
        GOAT3D_BOOTSTRAP_PYTHON="$(command -v "$GOAT3D_CANDIDATE")"
        break
      fi
    done
  fi
  if [[ -z "$GOAT3D_BOOTSTRAP_PYTHON" ]]; then
    echo 'Python >=3.12 was not found. Set GOAT3D_PYTHON to your interpreter.' >&2
    exit 1
  fi
  "$GOAT3D_BOOTSTRAP_PYTHON" -c 'import sys; assert sys.version_info >= (3, 12), "Python >=3.12 is required"'
  "$GOAT3D_BOOTSTRAP_PYTHON" -m venv .venv
fi

.venv/bin/python -c 'import sys; assert sys.version_info >= (3, 12), "Python >=3.12 is required by the locked NumPy/SciPy environment"'

GOAT3D_REQUIREMENTS_HASH="$(.venv/bin/python -c 'import hashlib,pathlib; print(hashlib.sha256(pathlib.Path("backend/requirements.lock").read_bytes()).hexdigest())')"
if ! goat3d_cached_hash .venv/.goat3d-requirements.sha256 .venv/.sheep3d-requirements.sha256 "$GOAT3D_REQUIREMENTS_HASH"; then
  .venv/bin/python -m pip install -r backend/requirements.lock
  printf '%s\n' "$GOAT3D_REQUIREMENTS_HASH" > .venv/.goat3d-requirements.sha256
fi

GOAT3D_FRONTEND_HASH="$(.venv/bin/python -c 'import hashlib,pathlib; print(hashlib.sha256(pathlib.Path("frontend/package-lock.json").read_bytes()).hexdigest())')"
GOAT3D_LEGACY_FRONTEND_HASH="$(.venv/bin/python -c 'import hashlib,pathlib; content=pathlib.Path("frontend/package-lock.json").read_bytes().replace(b"goat3d-workbench-frontend",b"sheep3d-workbench-frontend"); print(hashlib.sha256(content).hexdigest())')"
if ! goat3d_cached_hash frontend/node_modules/.goat3d-lock.sha256 frontend/node_modules/.sheep3d-lock.sha256 "$GOAT3D_FRONTEND_HASH" "$GOAT3D_LEGACY_FRONTEND_HASH"; then
  npm --prefix frontend ci
  printf '%s\n' "$GOAT3D_FRONTEND_HASH" > frontend/node_modules/.goat3d-lock.sha256
fi

export GOAT3D_API_PORT="$(goat3d_setting GOAT3D_API_PORT 8000)"
export GOAT3D_UI_PORT="$(goat3d_setting GOAT3D_UI_PORT 5173)"
export GOAT3D_DEV_API_TARGET="$(goat3d_setting GOAT3D_DEV_API_TARGET "http://127.0.0.1:${GOAT3D_API_PORT}")"
export GOAT3D_DATA_DIR="$(goat3d_setting GOAT3D_DATA_DIR data/runtime)"

exec .venv/bin/python - <<'PY'
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import time
import urllib.request

root = Path.cwd()
api_port = int(os.environ['GOAT3D_API_PORT'])
ui_port = int(os.environ['GOAT3D_UI_PORT'])
if api_port == ui_port:
    sys.exit('API and frontend need different ports. / 前后端端口不能相同。')
for port in (api_port, ui_port):
    try:
        with socket.socket() as probe:
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            probe.bind(('127.0.0.1', port))
    except OSError:
        sys.exit(f'Port {port} is already in use. Stop the existing service or choose another port. / 端口已占用。')

data_dir = Path(os.environ['GOAT3D_DATA_DIR']).expanduser().resolve()
data_dir.mkdir(parents=True, exist_ok=True)
os.environ['GOAT3D_DATA_DIR'] = str(data_dir)
children = []
health_client = urllib.request.build_opener(urllib.request.ProxyHandler({}))

def stop(signum, frame):
    raise KeyboardInterrupt

signal.signal(signal.SIGINT, stop)
signal.signal(signal.SIGTERM, stop)
try:
    api = subprocess.Popen(
        [sys.executable, '-m', 'uvicorn', 'backend.app:app', '--host', '127.0.0.1', '--port', str(api_port)],
        cwd=root, start_new_session=True,
    )
    children.append(api)
    ready = False
    for _ in range(100):
        if api.poll() is not None:
            raise RuntimeError('The backend exited during startup. / 后端启动失败。')
        try:
            with health_client.open(f'http://127.0.0.1:{api_port}/api/health', timeout=1) as response:
                ready = response.status == 200
            if ready:
                break
        except Exception:
            time.sleep(0.2)
    if not ready:
        raise RuntimeError('The backend did not become ready. / 后端未能就绪。')
    ui = subprocess.Popen(
        ['npm', 'run', 'dev', '--', '--host', '127.0.0.1', '--port', str(ui_port), '--strictPort'],
        cwd=root / 'frontend', start_new_session=True,
    )
    children.append(ui)
    print(f'\nGoat3D Workbench  http://127.0.0.1:{ui_port}', flush=True)
    print(f'API documentation   http://127.0.0.1:{api_port}/docs', flush=True)
    print('Press Ctrl+C to stop both services. / 按 Ctrl+C 停止前后端。\n', flush=True)
    while True:
        for child in children:
            if child.poll() is not None:
                raise RuntimeError(f'A service exited with code {child.returncode}.')
        time.sleep(0.5)
except KeyboardInterrupt:
    pass
except Exception as exc:
    print(str(exc), file=sys.stderr)
    sys.exit(1)
finally:
    # Each group was created by this launcher; existing unrelated servers are never killed.
    for child in reversed(children):
        if child.poll() is None:
            try:
                os.killpg(child.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
    for child in reversed(children):
        try:
            child.wait(timeout=5)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            child.wait()
PY
