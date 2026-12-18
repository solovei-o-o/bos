#!/bin/bash
# Local build dependency. No system installer and no shell profile edits.
set -euo pipefail
umask 077
case "$(uname -sm)" in 'Darwin arm64') ;; *) echo 'Apple Silicon required' >&2; exit 1 ;; esac
root="$(cd "$(dirname "$0")/.." && pwd -P)"
home="$root/.cache/toolchains"
name=node-v24.24.0-darwin-arm64
archive=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14
binary=83f766c7d54f39f0f8f99bf6ae4364c1db505399c2fb270155d3d975d2789c37
verify() {
  [[ -f "$1" && ! -L "$1" ]]
  printf '%s  %s\n' "$binary" "$1" | /usr/bin/shasum -a 256 -c - >/dev/null
  /usr/bin/codesign --verify --strict -R='anchor apple generic and certificate leaf[subject.OU] = "HX7739G8FX"' "$1"
}
if [[ "${1:-}" == --verify ]]; then
  [[ "$#" == 2 ]]
  verify "$2"
  exit
fi
if [[ $# -lt 1 ]]; then
  echo 'bash tools/node-mac.sh COMMAND [ARGUMENTS...]' >&2
  exit 2
fi
mkdir -p "$home"
[[ ! -L "$home/$name" ]]
if [[ ! -d "$home/$name" ]]; then
  scratch="$(mktemp -d "$home/node-XXXXXXXX")"
  trap 'rm -r "$scratch"' EXIT
  if [[ -f "$home/$name.tar.gz" ]];then
    cp "$home/$name.tar.gz" "$scratch/archive"
  else
    /usr/bin/curl -fLsS --retry 2 --max-time 240 --proto '=https' --proto-redir '=https' \
      "https://nodejs.org/dist/v24.24.0/$name.tar.gz" -o "$scratch/archive"
  fi
  (cd "$scratch" && printf '%s  archive\n' "$archive" | /usr/bin/shasum -a 256 -c - >/dev/null && /usr/bin/tar -xzf archive)
  verify "$scratch/$name/bin/node"
  [[ ! -e "$home/$name" ]]
  mv "$scratch/$name" "$home/$name"
  rm -r "$scratch"
  trap - EXIT
fi
verify "$home/$name/bin/node"
export PATH="$home/$name/bin:$PATH"
exec "$@"
