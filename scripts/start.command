#!/usr/bin/env bash
set -euo pipefail
GOAT3D_SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
exec /bin/bash "$GOAT3D_SCRIPT_DIR/start.sh"
