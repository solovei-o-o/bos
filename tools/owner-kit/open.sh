#!/bin/bash
# Generated for one verified desktop / private server kit.
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
unset NODE_OPTIONS NODE_PATH NODE_EXTRA_CA_CERTS NODE_USE_SYSTEM_CA NODE_TLS_REJECT_UNAUTHORIZED
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
cd "$here"
die() { printf '%s\n' "$1" >&2; exit 1; }
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) host=darwin-arm64; digest=@@DARWIN_ARM64@@ ;;
  Linux-aarch64|Linux-arm64) host=linux-arm64; digest=@@LINUX_ARM64@@ ;;
  Linux-x86_64) host=linux-x64; digest=@@LINUX_X64@@ ;;
  *) die "Use Apple Silicon or Ubuntu 24.04 on x64 or ARM64." ;;
esac
check_file() {
  test -f "$1" && test ! -L "$1" || die "Missing file: $1"
  if test -x /usr/bin/shasum; then sum=$(/usr/bin/shasum -a 256 < "$1")
  else sum=$(/usr/bin/sha256sum < "$1"); fi
  test "${sum%% *}" = "$2" || die "Check the original kit: $1"
}
node="Runtimes/$host/node"
check_file "$node" "$digest"
check_file "start.mjs" @@ENTRY@@
check_file "Server/verify.mjs" @@VERIFY@@
export BOS_RELEASE_PIN=@@PIN@@
test -x "$node" || die "Unpack the original archive preserving Unix permissions."
"$node" Server/verify.mjs --pin "$BOS_RELEASE_PIN" >/dev/null
exec "$node" start.mjs "$@"
