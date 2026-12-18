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
scratch="$base/node_modules/mac-$mode"
mkdir -p "$scratch"
app="$scratch/Workspace bOS.app"
if [[ -e "$app" ]];then mv "$app" "$(mktemp -d "$scratch/previous.XXXXXX")/";fi
root="$app/Contents"
assets="$root/Resources"
workspace="$assets/Workspace"
mkdir -p "$root/MacOS" "$workspace/mac" "$root/Helpers"
cp ../macOS/Window/Info.plist "$root/"
version="$(/usr/bin/plutil -extract CFBundleShortVersionString raw "$root/Info.plist")"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$version" == "$(node -p "require('./package.json').version")" ]]
cp "../macOS/work-chat.mjs" "$assets/"
if [[ "$mode" == test ]];then
  /usr/libexec/PlistBuddy -c 'Set :CFBundleIdentifier app.workspace.bos.standalone.qa' "$root/Info.plist"
  /usr/libexec/PlistBuddy -c 'Delete :CFBundleURLTypes' "$root/Info.plist"
fi
plutil -lint "$root/Info.plist"
cp "$nodebin" "$root/Helpers/node"
cp "$(dirname "$(dirname "$nodebin")")/LICENSE" "$assets/Node-LICENSE.txt"
cp ../macOS/{paired,mirror,core-session}.mjs "$assets/"
cp ../macOS/frontier-mcp.mjs "$assets/"
mkdir -p "$assets/Plugins"
cp -R ../plugins/{app-server.mjs,guide.md,setup.mjs,marketplace} "$assets/Plugins/"
cp src/{demo,showcase,demo-seed,demo-finance,demo-intake}.mjs "$workspace/mac/"
mkdir -p "$workspace/instructions"
cp dist/instructions/check-receipt.mjs "$workspace/instructions/"
cp -R dist/runtime dist/web dist/package.json dist/verify.mjs "$workspace/"
if [[ -f dist/THIRD-PARTY-NOTICES.txt ]];then cp dist/THIRD-PARTY-NOTICES.txt "$assets/";fi
lib=better-sqlite3-multiple-ciphers
mkdir -p "$workspace/node_modules/$lib/prebuilds"
cp -R node_modules/"$lib"/{lib,LICENSE,package.json} "$workspace/node_modules/$lib/"
addon="$workspace/node_modules/$lib/prebuilds/darwin-arm64.node"
cp "node_modules/$lib/prebuilds/darwin-arm64.node" "$addon"
xcrun swiftc -O -target arm64-apple-macos14.0 src/Keyring.swift -o "$workspace/mac/Keyring"
codesign --force --sign - --timestamp=none "$workspace/mac/Keyring"
codesign --force --sign - --timestamp=none "$addon"
bash ../tools/node-mac.sh --verify "$root/Helpers/node"
cd ../macOS
flags=(-swift-version 5 -target arm64-apple-macos14.0 -parse-as-library)
if [[ ! -f "$scratch/Astra.icns" ]] || [[ App/Artwork.swift -nt "$scratch/Astra.icns" ]];then
  xcrun swiftc "${flags[@]}" App/Models.swift App/Artwork.swift Tools/Icons.swift -o "$scratch/icons"
  "$scratch/icons" "$scratch"
  iconutil -c icns -o "$scratch/Astra.icns" "$scratch/Astra.iconset"
fi
cp "$scratch/Astra.icns" "$assets/"
node Tools/daily-words.mjs "$assets/strings.json"
source Tools/wallet-core.sh
wallet_core_flags "$scratch" macos-arm64_x86_64
cp "$scratch/Wallet/License" "$assets/WalletCore-LICENSE.txt"
win=("$PWD"/Window/*.swift "$base"/src/{Site,Service}.swift)
if [[ "$mode" == test ]];then
  cp "$base/test/chat-fixture.mjs" "$assets/"
  # The isolated test bundle must never address an employee's running office.
  sed 's/8864/18865/g;s/30000 + (getuid() % 10000)/18867/g' "$base/src/Site.swift" > "$scratch/Site.swift"
  sed -i '' 's/8864/18865/g;s/30000 + (process.getuid() % 10000)/18867/g' "$workspace/runtime/desktop.mjs" "$assets/frontier-mcp.mjs"
  win=("$PWD"/Window/*.swift "$scratch/Site.swift" "$base/src/Service.swift")
  flags+=(-D BOS_TEST -Onone)
  win+=("$base/test/Native.swift" "$base/test/Startup.swift" "$base"/src/{Launch,Setup}.swift)
else
  flags+=(-O)
  win+=("$base"/src/{Launch,Setup}.swift)
fi
win+=("$base"/src/{Showcase,ShowcaseView}.swift)
xcrun swiftc "${flags[@]}" -j 3 App/Models.swift App/Artwork.swift "${win[@]}" -o "$root/MacOS/WorkspaceBOS"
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
  exec "$root/MacOS/WorkspaceBOS"
fi
archive="Workspace-bOS-$version-macOS-arm64.zip"
if [[ -e "$scratch/$archive" ]];then mv "$scratch/$archive" "$(mktemp -d "$scratch/previous.XXXXXX")/";fi
ditto -c -k --norsrc --keepParent "$app" "$scratch/$archive"
# Multiple releases can coexist here. Never pass older builds as zip members.
(cd "$scratch" && unzip -tq "$archive" && shasum -a 256 "$archive" > macOS.sha256 && shasum -a 256 -c macOS.sha256)
