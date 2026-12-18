#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
base="$PWD"
mode="${1:-release}"
[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]]
nodebin="$(node -p process.execPath)"
bash ../tools/node-mac.sh --verify "$nodebin"
case "$mode" in
  test|release) ;;
  *) exit 1 ;;
esac
scratch="$base/node_modules/showcase-$mode"
mkdir -p "$scratch"
app="$scratch/bOS Demo.app"
if [[ -e "$app" ]]; then mv "$app" "$(mktemp -d "$scratch/previous.XXXXXX")/";fi
root="$app/Contents"
assets="$root/Resources"
workspace="$assets/Workspace"
mkdir -p "$root/MacOS" "$workspace/mac" "$root/Helpers"
cp ../macOS/Window/Info.plist "$root/"
edit(){ /usr/libexec/PlistBuddy -c "$1" "$root/Info.plist"; }
edit "Set :CFBundleIdentifier app.workspace.bos.demo.$mode"
edit 'Set :CFBundleDisplayName bOS Demo'
edit 'Set :CFBundleName bOS Demo'
edit 'Set :CFBundleExecutable Demo'
edit 'Delete :CFBundleURLTypes'
edit 'Delete :NSCameraUsageDescription'
edit 'Delete :NSMicrophoneUsageDescription'
version="$(/usr/bin/plutil -extract CFBundleShortVersionString raw "$root/Info.plist")"
[[ "$version" == "$(node -p "require('./package.json').version")" && "$version" == "$(node -p "require('./dist/package.json').version")" ]]
plutil -lint "$root/Info.plist"
cp "$nodebin" "$root/Helpers/node"
cp "$(dirname "$(dirname "$nodebin")")/LICENSE" "$assets/Node-LICENSE.txt"
cp src/{showcase,demo-seed,demo-finance,demo-intake}.mjs "$workspace/mac/"
mkdir -p "$workspace/instructions"
cp dist/instructions/check-receipt.mjs "$workspace/instructions/"
cp -R dist/runtime dist/web dist/package.json "$workspace/"
cp dist/THIRD-PARTY-NOTICES.txt "$assets/"
lib=better-sqlite3-multiple-ciphers
mkdir -p "$workspace/node_modules/$lib/prebuilds"
cp -R node_modules/"$lib"/{lib,LICENSE,package.json} "$workspace/node_modules/$lib/"
addon="$workspace/node_modules/$lib/prebuilds/darwin-arm64.node"
cp "node_modules/$lib/prebuilds/darwin-arm64.node" "$addon"
codesign --force --sign - --timestamp=none "$addon"
bash ../tools/node-mac.sh --verify "$root/Helpers/node"
flags=(-swift-version 5 -target arm64-apple-macos14.0 -parse-as-library)
if [[ ! -f "$scratch/Astra.icns" ]] || [[ ../macOS/App/Artwork.swift -nt "$scratch/Astra.icns" ]];then
  xcrun swiftc "${flags[@]}" ../macOS/App/Models.swift ../macOS/App/Artwork.swift ../macOS/Tools/Icons.swift -o "$scratch/icons"
  "$scratch/icons" "$scratch"
  iconutil -c icns -o "$scratch/Astra.icns" "$scratch/Astra.iconset"
fi
cp "$scratch/Astra.icns" "$assets/"
flags+=(-D BOS_SHOWCASE)
if [[ "$mode" == test ]];then
  flags+=(-D BOS_REHEARSAL -Onone test/Rehearsal.swift)
else
  flags+=(-O)
fi
xcrun swiftc "${flags[@]}" -j 3 ../macOS/Window/WorkReplies.swift src/{Showcase,ShowcaseApp,ShowcaseView,Site}.swift -o "$root/MacOS/Demo"
# Only immutable program files ship in this bundle. The build's restrictive
# umask must not block a second Mac login from reading an installed copy.
if [[ "$mode" == release ]];then
  /bin/chmod -R u+rwX,go+rX,go-w "$app"
fi
codesign --force --sign - --timestamp=none "$app"
if [[ "$mode" == release ]];then
  /bin/chmod -R u+rwX,go+rX,go-w "$app"
fi
codesign --verify --verbose --deep --strict "$app"
if [[ "$mode" == test ]];then
  ulimit -c 0
  exec "$root/MacOS/Demo"
fi
