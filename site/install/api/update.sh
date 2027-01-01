#!/bin/bash
# Root-owned operator entry point. Only check and apply make network requests.
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[ "$(id -u)" = 0 ] && [ "$#" = 1 ] || { echo 'sudo bos-x-update check|apply|rollback|status|verify'; exit 64; }
case "$1" in check|apply|rollback|status|verify) ;; *) exit 64 ;; esac
base=/opt/bos-x
cd "$base"
exec 9>/run/bos-x-update.lock
flock -n 9 || { echo 'Maintenance is already running.'; exit 75; }
# Both files live outside the office and are root-owned.
. /etc/bos-x/office.env
. ./current/pin.env
node="$base/node"
before=$BOS_RELEASE_PIN
valid(){ [[ "$1" =~ ^[0-9a-f]{64}$ ]]; }
valid "$before"
[ "$(readlink current)" = "releases/$before" ]
export BOS_RELEASE_PIN BOS_HOME
export BOS_BIND BOS_PORT BOS_ORIGIN BOS_TLS_CERT_FILE BOS_TLS_KEY_FILE
verify(){
  valid "$1"
  [ "$(cat "releases/$1/pin.env")" = "BOS_RELEASE_PIN=$1" ]
  "$node" "$base/server/verify.mjs" --pin "$before" >/dev/null
  "$node" --input-type=module -e '
    import {inspect} from "./server/verify.mjs";
    import {layout,root} from "./server/runtime/care/channel.mjs";
    const dir=process.argv[1]
    if(!inspect(process.argv[2],dir).verifiedPin||layout(dir)!==layout(root))process.exit(1)' "$base/releases/$1/server" "$1"
}
office(){
  local pin="$1"; shift
  local vars=("HOME=$BOS_HOME" "BOS_HOME=$BOS_HOME" "BOS_RELEASE_PIN=$pin" "BOS_ORIGIN=$BOS_ORIGIN"
    "BOS_BIND=$BOS_BIND" "BOS_PORT=$BOS_PORT" "BOS_TLS_CERT_FILE=$BOS_TLS_CERT_FILE" "BOS_TLS_KEY_FILE=$BOS_TLS_KEY_FILE")
  local var
  for var in BOS_BACKUP_HOURS BOS_BACKUP_KEEP BOS_REPLICA_DIR BOS_BACKUP_DIR BOS_CARE_KEY_FILE BOS_UPDATE_CHECK; do
    if [ -n "${!var:-}" ]; then vars+=("$var=${!var}"); fi
  done
  runuser -u bosx -- env -i "PATH=$PATH" "${vars[@]}" "$node" "$base/releases/$pin/server/launch.mjs" "$@"
}
# The OS curl may lack the TLS group required by the office. Use the
# bundled runtime on the new server and also check its actual browser code.
ready(){
  runuser -u bosx -- env -i "PATH=$PATH" "$node" --input-type=module - "$BOS_ORIGIN" "$BOS_TLS_CERT_FILE" <<'BOS_READY'
// The root-owned updater runs this probe as the same unprivileged user
// as the office. Connect only to loopback, even for static 1:1 NAT.
import {request} from "node:https"
import {isIPv4} from "node:net"
import {checkServerIdentity} from "node:tls"
import {X509Certificate,createHash} from "node:crypto"
import {readFileSync} from "node:fs"
import assert from "node:assert/strict"
async function probe(){
  const [origin,fullchain]=process.argv.slice(2)
  const {hostname}=new URL(origin)
  assert(isIPv4(hostname)&&origin==="https://"+hostname)
  const peer=readFileSync(fullchain)
  const expected=new X509Certificate(peer)
  assert(expected.checkIP(hostname))
  const {entry,index}=JSON.parse(readFileSync("./server/runtime/web.json","utf8"))
  assert(/^\/assets\/bos-main-[\w-]+\.js$/.test(entry))
  const code=index[entry.slice(1)].id
  const signal=AbortSignal.timeout(6000)
  async function get(path,max){
    const res=await new Promise((ok,fail)=>{
      const req=request({
        host:"127.0.0.1",port:443,method:"GET",path,agent:false,signal,servername:"",
        headers:{"Host":hostname,"Accept-Encoding":"identity"},
        rejectUnauthorized:true,ca:peer,allowPartialTrustChain:true,minVersion:"TLSv1.3",ecdhCurve:"X25519MLKEM768",
        checkServerIdentity:(_,cert)=>checkServerIdentity(hostname,cert)
      },ok)
      req.once("error",fail)
      req.end()
    })
    assert(res.socket.authorized&&res.socket.getPeerCertificate().fingerprint256===expected.fingerprint256)
    assert.equal(res.statusCode,200)
    const parts=[]
    let count=0
    for await(const part of res){
      count+=part.length
      assert(count<=max)
      parts.push(part)
    }
    assert(res.complete)
    return Buffer.concat(parts)
  }
  const health=JSON.parse(await get("/_health",2048))
  assert.equal(health.ready,true)
  assert.equal(health.workspace,"bOS")
  const bytes=await get(entry,4194304)
  assert.equal(createHash("sha384").update(bytes).digest("base64"),code)
}
try{await probe()}catch(err){
  if(err.code!=="ECONNREFUSED")console.error("bOS HTTPS readiness:",/^[A-Z_0-9]{2,52}$/.test(err.code)?err.code:"not ready")
  process.exitCode=1
}
BOS_READY
}
verify "$before"
case "$1" in
  check) exec "$node" server/launch.mjs update check ;;
  status|verify) office "$before" care "$1"; exit ;;
esac
[ -f "$BOS_HOME/service.json" ] && [ -f "$BOS_HOME/office/installation" ] || { echo 'Finish office activation before switching versions.'; exit 65; }
next=
stopped=0
stage="$base/releases/.stage-$$"
replace(){
  ln -s "releases/$1" "$2.next-$$"
  mv -Tf "$2.next-$$" "$2"
}
cleanup(){
  local result=$?
  trap - EXIT INT TERM
  if [ "$stopped" = 1 ]; then
    echo 'Update incomplete. Restoring the previous server.' >&2
    systemctl stop bos-x.service || true
    replace "$before" current
    systemctl start bos-x.service
  fi
  if [ -d "$stage" ]; then rm -rf -- "$stage"; fi
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
if [ "$1" = apply ]; then
  "$node" server/launch.mjs update stage "$stage"
  next=$(cat "$stage/pin")
  valid "$next"
  if [ ! -e "releases/$next" ]; then
    printf 'BOS_RELEASE_PIN=%s\n' "$next" >"$stage/pin.env"
    chmod -R u+rwX,go+rX,go-w "$stage"
    mv -T "$stage" "releases/$next"
  fi
else
  previous=$(readlink previous) || { echo 'No previous release saved.'; exit 65; }
  next=${previous#releases/}
  [ "$previous" = "releases/$next" ]
fi
[ "$next" != "$before" ]
verify "$next"
stopped=1
systemctl stop bos-x.service
office "$before" care backup
office "$before" care verify
office "$next" doctor >/dev/null
replace "$next" current
systemctl start bos-x.service
for step in {1..30}; do
  if systemctl is-active --quiet bos-x.service && ready; then
    replace "$before" previous
    stopped=0
    echo 'New version is serving verified HTTPS traffic.'
    exit 0
  fi
  sleep 2
done
echo 'The new office did not pass its HTTPS, certificate and browser bundle checks.' >&2
exit 1
