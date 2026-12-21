#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
bash tools/node-mac.sh --verify "$(node -p process.execPath)"
echo '[2/5] Installing locked packages without third-party install scripts'
for folder in app engine site site/rehearsal;do
  (cd "$folder"; npm ci --ignore-scripts --prefer-offline --no-audit --no-fund)
done
echo '[3/5] Checking types and building the office and synthetic demo'
(cd app && npm run typecheck)
node engine/build.mjs
node site/rehearsal/build.mjs --self-hosted
echo '[4/5] Testing access, isolation, finance and the ChatGPT connection flow'
node --test --test-concurrency=1 tools/uniqueness.test.mjs tools/workflows.test.mjs engine/test/{single-schema,protection,lab,model-profile,finance,lead-brief,paired-day}.test.mjs engine/managed/test/ledger-migration.test.mjs
node --test plugins/test/*.test.mjs
if [[ "$1" == check ]];then echo '[5/5] Checks complete. No installation requested.';exit 0;fi
echo '[5/5] Compiling and checking the Mac application'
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
