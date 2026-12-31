#!/bin/bash
# Keep the server and its runtime in this directory. The working directory,
# state, operator profiles and client configuration remain separate.
set -euo pipefail
umask 077
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
node="$here/runtime/node"
die() { printf '%s\n' "$1" >&2; exit 1; }
case "$here" in *:*) die 'Choose a path without a colon.' ;; esac
[ "$(uname -s)-$(uname -m)" = '@platform@' ] || die 'This kit is for a different operating system or processor.'
[ -f "$node" ] && [ -x "$node" ] && [ ! -L "$node" ] || die 'Check the bundled runtime and its permissions.'
if [ -x /usr/bin/shasum ]; then
  sum=$(/usr/bin/shasum -a 256 < "$node")
else
  sum=$(/usr/bin/sha256sum < "$node")
fi
[ "${sum%% *}" = '@node-id@' ] || die 'The Node binary does not match the expected release.'
pin='@release-pin@'
[ "${BOS_RELEASE_PIN:-$pin}" = "$pin" ] || die 'The release fingerprint differs from BOS_RELEASE_PIN.'
export BOS_RELEASE_PIN="$pin"
unset NODE_OPTIONS NODE_PATH
root="$here/workspace"
case "${1:-}" in
  verify) exec "$node" "$root/verify.mjs" --pin "$pin" ;;
  agent)
    shift
    "$node" "$root/verify.mjs" --pin "$pin" >/dev/null
    exec "$node" "$root/agents/run.mjs" "$@" ;;
  *) exec "$node" "$root/launch.mjs" "$@" ;;
esac
