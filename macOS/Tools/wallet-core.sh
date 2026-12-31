#!/bin/bash
# Sourced by the release and by isolated native tests. The standalone Swift
# package for 4.11.2 only ships iOS slices. The project's CocoaPods archive
# includes the static C library and headers for macOS as well.
wallet_core_flags() {
  local tmp="$1" arch="$2"
  local version=4.11.2
  local hash=3aee3bb57e2ba639b67161de4eed0041669f72b43a9e2b560eb748ef61a133b9
  local cache="${ASTRA_TOOLS:-../.cache/toolchains}/wallet-$version"
  local location="$cache/twc.tar.xz"
  local url="https://github.com/trustwallet/wallet-core/releases/download/$version/TrustWalletCore-$version.tar.xz"
  mkdir -p "$cache" "$tmp/Wallet"
  if [ ! -f "$location" ];then
    curl -fSsL --proto '=https' --proto-redir '=https' --retry 2 --max-time 240 -o "$tmp/kit" "$url"
    echo "$hash  $tmp/kit" | shasum -a 256 -c -
    mv "$tmp/kit" "$location"
  fi
  echo "$hash  $location" | shasum -a 256 -c -
  tar xf "$location" -C "$tmp/Wallet" ./License ./include ./WalletCoreCommon.xcframework/"$arch"
  flags+=(-import-objc-header Tools/WalletCore.h -I "$tmp/Wallet/include" -F "$tmp/Wallet/WalletCoreCommon.xcframework/$arch" -framework WalletCoreCommon -lc++)
}
