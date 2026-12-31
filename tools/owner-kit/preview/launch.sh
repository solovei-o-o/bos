#!/bin/bash
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
unset NODE_OPTIONS NODE_PATH NODE_EXTRA_CA_CERTS NODE_USE_SYSTEM_CA NODE_TLS_REJECT_UNAUTHORIZED PERL5OPT PERL5LIB CDPATH
cd -P -- "$(dirname -- "$0")"
die() { printf '%s\n' "$1" >&2; exit 1; }
[[ "$(uname -s)-$(uname -m)" == Darwin-arm64 ]] || die 'Для перегляду потрібен Mac з Apple Silicon.'
[[ -x '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' ]] || die 'Для перегляду потрібен Google Chrome.'
office="../bOS-X/Company"
node="$office/Runtimes/darwin-arm64/node"
check_preview_asset() {
  test -f "$1" && test ! -L "$1" || die "Перевірте файл $1"
  sum=$(shasum -a 256 < "$1")
  test "${sum%% *}" = "$2" || die "Відновіть файл із перевіреного комплекту $1"
}
check_preview_asset "$node" @@ENGINE@@
check_preview_asset "$office/Server/verify.mjs" @@VERIFY@@
check_preview_asset SHA256SUMS @@INDEX@@
shasum -a 256 -c SHA256SUMS >/dev/null || die 'Файли перегляду змінилися.'
"$node" "$office/Server/verify.mjs" --pin '@@PIN@@' >/dev/null
options=()
case "${1:-}" in
  --review) options+=(--review); shift; test -n "${BOS_EVIDENCE:-}" || die 'Set your QA output folder.' ;;
  --check) printf '%s\n' 'Комплект для перегляду перевірено.'; exit ;;
esac
case "${1:-}" in
  --counters) shift ;;
  --on-device) options+=(--on-device); shift ;;
  "") if (( $(sysctl -n hw.memsize) >= 17179869184 )); then options+=(--on-device);fi ;;
  *) die 'Параметри запуску --counters або --on-device.' ;;
esac
test "$#" = 0 || die 'Перевірте параметри запуску.'
exec /usr/bin/env -i HOME="$HOME" TMPDIR="${TMPDIR:-/tmp}" PATH="$PATH" LANG="${LANG:-en_US.UTF-8}" BOS_EVIDENCE="${BOS_EVIDENCE:-}" "$node" lab/rehearse.mjs ${options[@]+"${options[@]}"}
