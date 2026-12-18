#!/bin/bash
# Run from reviewed source. Does not change system settings, buy domains,
# write a provider credential or grant access to a company.
set -euo pipefail
umask 077
root="$(cd "$(dirname "$0")/.." && pwd -P)"
cd "$root"
mode="${1:-demo}"
case "$mode" in
  demo|office|check|build) ;;
  *) echo 'Usage: bash tools/start-mac.sh [demo|office|check|build]' >&2;exit 2;;
esac
[[ "$#" -le 1 && "$(/usr/bin/uname -sm)" == 'Darwin arm64' ]] || { echo 'Mac with Apple Silicon required';exit 2; }
if ! /usr/bin/xcrun --find swiftc >/dev/null 2>&1; then
  echo 'Install Apple Command Line Tools with xcode-select --install and retry.'
  exit 1
fi
# A personal clone should be outside any other organization's repository.
[[ -d .git && ! -L .git && "$(git rev-parse --show-toplevel)" == "$root" ]] ||
  { echo 'Open a bOS Git checkout. See docs/START.md for the source archive.' >&2;exit 1; }
[[ -z "$(git status --porcelain=v1 --untracked-files=all)" ]] ||
  { echo 'The checkout contains changes. Preserve and review them before building.' >&2;exit 1; }
exec bash tools/node-mac.sh bash tools/assemble-mac.sh "$mode"
