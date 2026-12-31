#!/usr/bin/env bash
# Run only against your disposable Docker host. Never mount an office, keys or socket.
set -euo pipefail
umask 077
: "${BOS_ARCHIVE_SHA256:?Set the independently verified server archive SHA-256}"
: "${BOS_RELEASE_PIN:?Pin the server release key fingerprint}"
[[ "${BOS_LAB_DISPOSABLE:-}" = yes && $# = 1 && -f "$1" ]]
[[ "$BOS_ARCHIVE_SHA256" =~ ^[a-f0-9]{64}$ && "$BOS_RELEASE_PIN" =~ ^[a-f0-9]{64}$ ]]
[[ "$(sha256sum <"$1" | cut -d' ' -f1)" = "$BOS_ARCHIVE_SHA256" ]]
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
tar --no-same-owner --no-same-permissions -C "$tmp" -xzf "$1"
roots=("$tmp"/Workspace-bOS-*)
[[ ${#roots[@]} = 1 && -d "${roots[0]}/docker" ]]
cd "${roots[0]}"
[[ $(stat -c '%a' docker) = 700 && $(stat -c '%a' docker/run.mjs) = 600 ]]
docker build --network=none --iidfile "$tmp/image" --build-arg BOS_RELEASE_PIN \
  -f docker/Dockerfile .
image="$(cat "$tmp/image")"
[[ "$image" =~ ^sha256:[a-f0-9]{64}$ ]]
[[ "$(docker image inspect --format '{{.Config.User}}' "$image")" = node ]]
flags=(--rm --read-only --network=none --cap-drop=ALL --security-opt=no-new-privileges=true)
docker run "${flags[@]}" -e BOS_RELEASE_PIN "$image" help >/dev/null
# Kubernetes and Compose may run under a different non-root UID.
docker run "${flags[@]}" --user 23001:23001 -e BOS_RELEASE_PIN "$image" help >/dev/null
if docker run "${flags[@]}" --user 23001:23001 -e "BOS_RELEASE_PIN=$(printf '%064d' 0)" "$image" help >"$tmp/refused" 2>&1; then
  echo 'Unexpectedly accepted a different release key.' >&2
  exit 1
fi
grep -Fq 'signature or file verification failed' "$tmp/refused"
echo 'Verified private extraction, non-root startup for two UIDs and rejection of a wrong release pin.'
