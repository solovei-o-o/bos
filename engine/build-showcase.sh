#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
source ./native-build.sh
native_begin "${1:-release}" showcase "bOS Demo.app"
edit_plist "Set :CFBundleIdentifier app.workspace.bos.demo.$mode"
edit_plist 'Set :CFBundleDisplayName bOS Demo'
edit_plist 'Set :CFBundleName bOS Demo'
edit_plist 'Set :CFBundleExecutable Demo'
edit_plist 'Delete :CFBundleURLTypes'
edit_plist 'Delete :NSCameraUsageDescription'
edit_plist 'Delete :NSMicrophoneUsageDescription'
native_runtime
flags+=(-D BOS_SHOWCASE)
if [[ "$mode" == test ]];then
  flags+=(-D BOS_REHEARSAL -Onone test/Rehearsal.swift)
else
  flags+=(-O)
fi
xcrun swiftc "${flags[@]}" -j 3 ../macOS/Window/WorkReplies.swift src/{Showcase,ShowcaseApp,ShowcaseView,Site}.swift -o "$root/MacOS/Demo"
native_finish
