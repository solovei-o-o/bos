#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
source ./native-build.sh
native_begin "${1:-release}" mac "Workspace bOS.app"
# Bundle the web and desktop message rules once for all native helpers.
../app/node_modules/.bin/esbuild ../macOS/core-session.mjs --bundle --platform=node --format=esm --outfile="$assets/core-session.mjs"
if [[ "$mode" == test ]];then
  edit_plist 'Set :CFBundleIdentifier app.workspace.bos.standalone.qa'
  edit_plist 'Delete :CFBundleURLTypes'
fi
native_runtime
cp ../macOS/{work-chat,paired,mirror}.mjs "$assets/"
# In the application the installer sits beside the native helpers.
sed "s|from '../plugins/app-server.mjs'|from './Plugins/app-server.mjs'|" ../macOS/codex-transport.mjs > "$assets/codex-transport.mjs"
node company-connector.mjs "$(cd "$assets" && pwd)/frontier-mcp.mjs"
mkdir -p "$assets/Plugins"
cp -R ../plugins/{app-server.mjs,guide.md,setup.mjs,marketplace} "$assets/Plugins/"
cp src/demo.mjs "$workspace/mac/"
cp dist/verify.mjs "$workspace/"
xcrun swiftc -O -target arm64-apple-macos14.0 src/Keyring.swift -o "$workspace/mac/Keyring"
codesign --force --sign - --timestamp=none "$workspace/mac/Keyring"
cd ../macOS
node Tools/daily-words.mjs "$assets/strings.json"
source Tools/wallet-core.sh
wallet_core_flags "$stage" macos-arm64_x86_64
cp "$stage/Wallet/License" "$assets/WalletCore-LICENSE.txt"
win=("$PWD"/Window/*.swift "$base"/src/{Site,Service}.swift)
if [[ "$mode" == test ]];then
  cp "$base/test/chat-fixture.mjs" "$assets/"
  # The isolated test bundle must never address an employee's running office.
  sed 's/8864/18865/g;s/30000 + (getuid() % 10000)/18867/g' "$base/src/Site.swift" > "$stage/Site.swift"
  sed -i '' 's/8864/18865/g;s/30000 + (process.getuid() % 10000)/18867/g' "$workspace/runtime/desktop.mjs" "$assets/frontier-mcp.mjs"
  win=("$PWD"/Window/*.swift "$stage/Site.swift" "$base/src/Service.swift")
  flags+=(-D BOS_TEST -Onone)
  win+=("$base/test/Native.swift" "$base/test/Startup.swift")
else
  flags+=(-O)
fi
win+=("$base"/src/{Launch,Setup,Showcase,ShowcaseView}.swift)
xcrun swiftc "${flags[@]}" -j 3 App/Models.swift App/Artwork.swift "${win[@]}" -o "$root/MacOS/WorkspaceBOS"
native_finish
if [[ "$mode" == test ]]; then exit 0; fi
archive="Workspace-bOS-$version-macOS-arm64.zip"
ditto -c -k --norsrc --keepParent "$app" "$stage/$archive"
unzip -tq "$stage/$archive"
if [[ -e "$scratch/$archive" ]];then mv "$scratch/$archive" "$(mktemp -d "$scratch/previous.XXXXXX")/";fi
mv "$stage/$archive" "$scratch/$archive"
# Multiple releases can coexist here. Never pass older builds as zip members.
(cd "$scratch" && shasum -a 256 "$archive" > macOS.sha256 && shasum -a 256 -c macOS.sha256)
