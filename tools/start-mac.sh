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
if (( $(/usr/bin/sw_vers -productVersion | /usr/bin/cut -d. -f1) < 14 )); then
  echo 'bOS requires macOS 14 or later. You can also use the browser demo.' >&2
  exit 2
fi
# The Swift driver can crash before compilation with a long or non-ASCII
# TMPDIR. Use the per-user Darwin temporary directory for the build tools.
system_temp="$(/usr/bin/getconf DARWIN_USER_TEMP_DIR)"
[[ -n "$system_temp" && -d "$system_temp" && -O "$system_temp" && -w "$system_temp" ]] ||
  { echo 'Cannot use your macOS temporary directory.' >&2;exit 1; }
export TMPDIR="$system_temp"
if ! /usr/bin/xcrun --find swiftc >/dev/null 2>&1; then
  echo 'Install Apple Command Line Tools with xcode-select --install and retry.'
  exit 1
fi
# A personal clone should be outside any other organization's repository.
[[ -d .git && ! -L .git && "$(git rev-parse --show-toplevel)" == "$root" ]] ||
  { echo 'Open a bOS Git checkout. See docs/START.md for the source archive.' >&2;exit 1; }
[[ -z "$(git status --porcelain=v1 --untracked-files=all)" ]] ||
  { echo 'The checkout contains changes. Preserve and review them before building.' >&2;exit 1; }
echo '[1/5] Checking the Mac toolchain and pinned Node.js runtime'
exec bash tools/node-mac.sh bash tools/assemble-mac.sh "$mode"
