# Shared by the Mac workspace and the deliberately isolated demo.
# Call from engine/ with errexit enabled. Build in a private directory until
# validation is complete. A failed test must leave the previous bundle intact.
native_cleanup() {
  if [[ -n "${stage:-}" ]]; then rm -rf -- "$stage"; fi
  rm -f -- "$scratch/.build.pid"
}

native_begin() {
  base="$PWD"
  mode="$1"
  name="$3"
  [[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]]
  case "$2:$mode" in mac:test|mac:release|showcase:test|showcase:release) ;; *) return 1 ;; esac
  nodebin="$(node -p process.execPath)"
  bash ../tools/node-mac.sh --verify "$nodebin"
  scratch="$base/node_modules/$2-$mode"
  mkdir -p "$scratch"
  if ! /usr/bin/shlock -p "$$" -f "$scratch/.build.pid"; then
    echo "$name ($mode) is already building" >&2
    return 1
  fi
  stage=''
  trap native_cleanup EXIT
  trap 'exit 130' INT TERM
  stage="$(mktemp -d "$scratch/stage.XXXXXX")"
  app="$stage/$name"
  root="$app/Contents"
  assets="$root/Resources"
  workspace="$assets/Workspace"
  mkdir -p "$root/MacOS" "$workspace/mac" "$root/Helpers"
  cp ../macOS/Window/Info.plist "$root/"
  version="$(/usr/bin/plutil -extract CFBundleShortVersionString raw "$root/Info.plist")"
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$version" == "$(node -p "require('./package.json').version")" &&
     "$version" == "$(node -p "require('./dist/package.json').version")" ]]
}

edit_plist() { /usr/libexec/PlistBuddy -c "$1" "$root/Info.plist"; }

native_runtime() {
  local lib=better-sqlite3-multiple-ciphers addon
  plutil -lint "$root/Info.plist"
  cp "$nodebin" "$root/Helpers/node"
  cp "$(dirname "$(dirname "$nodebin")")/LICENSE" "$assets/Node-LICENSE.txt"
  bash ../tools/node-mac.sh --verify "$root/Helpers/node"
  cp src/{showcase,preview-runtime,demo-seed,demo-finance,demo-intake}.mjs "$workspace/mac/"
  mkdir -p "$workspace/instructions"
  cp dist/instructions/check-receipt.mjs "$workspace/instructions/"
  cp -R dist/runtime dist/web dist/package.json "$workspace/"
  cp dist/THIRD-PARTY-NOTICES.txt "$assets/"
  mkdir -p "$workspace/node_modules/$lib/prebuilds"
  cp -R node_modules/"$lib"/{lib,LICENSE,package.json} "$workspace/node_modules/$lib/"
  addon="$workspace/node_modules/$lib/prebuilds/darwin-arm64.node"
  cp "node_modules/$lib/prebuilds/darwin-arm64.node" "$addon"
  codesign --force --sign - --timestamp=none "$addon"
  flags=(-swift-version 5 -target arm64-apple-macos14.0 -parse-as-library)
  local icon="$scratch/Astra.icns" source
  for source in ../macOS/{App/Models,App/Artwork,Tools/Icons}.swift; do
    if [[ ! -f "$icon" || "$source" -nt "$icon" ]]; then
      xcrun swiftc "${flags[@]}" ../macOS/{App/Models,App/Artwork,Tools/Icons}.swift -o "$stage/icons"
      "$stage/icons" "$stage"
      iconutil -c icns -o "$icon" "$stage/Astra.iconset"
      break
    fi
  done
  cp "$icon" "$assets/"
}

native_finish() {
  local binary id previous output="$scratch/$name"
  # Only immutable assets ship. Other Mac profiles must be able to read a release.
  if [[ "$mode" == release ]]; then chmod -R u+rwX,go+rX,go-w "$app"; fi
  codesign --force --sign - --timestamp=none "$app"
  if [[ "$mode" == release ]]; then chmod -R u+rwX,go+rX,go-w "$app"; fi
  codesign --verify --verbose --deep --strict "$app"
  binary="$(plutil -extract CFBundleExecutable raw "$root/Info.plist")"
  if [[ "$mode" == test ]]; then
    ulimit -c 0
    "$root/MacOS/$binary"
  fi

  previous=''
  if [[ -e "$output" || -L "$output" ]]; then
    [[ -d "$output" && ! -L "$output" ]]
    if lsof -t "$output/Contents/MacOS/$binary" >/dev/null 2>&1; then
      echo "Quit the running $name build before replacing it." >&2
      return 1
    fi
    if [[ "$mode" == test ]]; then
      # Only replace a signed disposable test bundle of the same application.
      id="$(plutil -extract CFBundleIdentifier raw "$root/Info.plist")"
      [[ "$id" == app.workspace.bos.standalone.qa || "$id" == app.workspace.bos.demo.test ]]
      [[ "$(plutil -extract CFBundleIdentifier raw "$output/Contents/Info.plist")" == "$id" ]]
      codesign --verify --deep --strict "$output"
    fi
    previous="$(mktemp -d "$scratch/previous.XXXXXX")"
    mv "$output" "$previous/"
  fi
  if ! mv "$app" "$output"; then
    if [[ -n "$previous" ]]; then mv "$previous/$name" "$output"; fi
    return 1
  fi
  app="$output"
  if [[ "$mode" == test && -n "$previous" ]]; then
    rm -rf -- "$previous/$name"
    rmdir "$previous"
  fi
}
