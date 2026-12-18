#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
bash tools/node-mac.sh --verify "$(node -p process.execPath)"
for folder in app engine site site/rehearsal;do
  (cd "$folder"; npm ci --ignore-scripts --prefer-offline --no-audit --no-fund)
done
(cd app && npm run typecheck)
node engine/build.mjs
node site/rehearsal/build.mjs --self-hosted
node --test --test-concurrency=1 engine/test/{protection,lab,model-profile,finance,paired-day}.test.mjs
node --test plugins/test/*.test.mjs
[[ "$1" != check ]] || exit 0
if [[ "$1" == demo || "$1" == build ]];then bash engine/build-showcase.sh release;fi
if [[ "$1" == office || "$1" == build ]];then bash engine/build-mac.sh release;fi
[[ "$1" != build ]] || { echo "Ready in $PWD/engine/node_modules/{showcase-release,mac-release}";exit 0; }
case "$1" in
 demo) artifact='showcase-release/bOS Demo.app';;
 office) artifact='mac-release/Workspace bOS.app';;
 *) exit 2;;
esac
origin="$PWD/engine/node_modules/$artifact"
dest="$HOME/Applications/${artifact##*/}"
test -d "$origin"
/usr/bin/codesign --verify --deep --strict "$origin"
if [[ -e "$dest" || -L "$dest" || -L "$HOME/Applications" ]]; then
  printf 'Existing app or custom folder kept. New build: %s\n' "$origin"
  exit 0
fi
mkdir -p "$HOME/Applications"
stage="$(mktemp -d "$HOME/Applications/.bos-XXXXXXXX")"
trap 'rm -rf "$stage"' EXIT
/usr/bin/ditto "$origin" "$stage/app"
/usr/bin/codesign --verify --deep --strict "$stage/app"
mv -n "$stage/app" "$dest"
[[ ! -d "$stage/app" ]]
/usr/bin/open "$dest"
