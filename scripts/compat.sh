# Shared by the launcher and configuration tests; compatible with macOS Bash.
goat3d_setting() {
  if printenv "$1" >/dev/null 2>&1; then
    printenv "$1"
  elif printenv "SHEEP3D_${1#GOAT3D_}" >/dev/null 2>&1; then
    printenv "SHEEP3D_${1#GOAT3D_}"
  else
    printf '%s\n' "$2"
  fi
}

goat3d_cached_hash() {
  if [[ -f "$1" && "$(cat "$1")" == "$3" ]]; then
    return 0
  fi
  if [[ -f "$2" && ( "$(cat "$2")" == "$3" || "$(cat "$2")" == "${4:-$3}" ) ]]; then
    printf '%s\n' "$3" > "$1"
    return 0
  fi
  return 1
}
