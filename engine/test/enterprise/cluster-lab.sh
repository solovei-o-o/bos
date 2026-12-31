#!/usr/bin/env bash
# Run only from a disposable Linux K3s node with a disposable kubeconfig.
# Permissions: synthetic namespaces, Services, PVCs, Secrets and test Pods.
# This intentionally exercises failures and leaves its namespaces for diagnosis.
set -euo pipefail
umask 077
: "${BOS_LAB_CONTEXT:?Name your disposable context}"
: "${BOS_LAB_IMAGE:?Use a verified test image pinned by digest}"
: "${BOS_RELEASE_PIN:?Pin the extracted test server in the current folder}"
[[ "${BOS_LAB_DISPOSABLE:-}" = yes && -d runtime/cluster && -f launch.mjs ]]
[[ "$(kubectl config current-context)" = "$BOS_LAB_CONTEXT" ]]
node verify.mjs --pin "$BOS_RELEASE_PIN"
CTX="$BOS_LAB_CONTEXT"
runner="$(cd "$(dirname "$0")" && pwd)/cluster-workload.mjs"
[[ -f "$runner" ]]
here="$(mktemp -d)"
export QA_FOLDER="$here/store" BOS_RECOVERY_FILE="$here/backup/key"
mkdir "$QA_FOLDER" "$here/backup"
export NS="bos-qa-$(openssl rand -hex 7)"
base="$NS"
echo "Synthetic namespaces $NS and $NS-copy. Operator material in $here"
for n in "$base" "$base-copy"; do
  existing="$(kubectl --context "$CTX" get namespace "$n" --ignore-not-found -o name)"
  [[ -z "$existing" ]]
done
k(){
  [[ "$NS" = "$base" || "$NS" = "$base-copy" ]] || return 1
  kubectl --context "$CTX" -n "$NS" "$@"
}
proc(){ node launch.mjs cluster "$@"; }
profile="$QA_FOLDER/profile"
run(){ node "$runner" "$1"; }
cert(){
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days "$2" \
    -subj '/CN=studio.example.test' -addext 'subjectAltName=DNS:studio.example.test' \
    -keyout "$QA_FOLDER/$1.key" -out "$QA_FOLDER/$1.crt" 2>/dev/null
}
cert site 3
export QA_PASS="$(openssl rand -hex 21)"
node -e 'const e=process.env
console.log(JSON.stringify({company:"SYNTHETIC",providers:["openrouter"],email:"owner@example.test",password:e.QA_PASS,
 namespace:e.NS,origin:"https://studio.example.test",pin:e.BOS_RELEASE_PIN,image:e.BOS_LAB_IMAGE,certFile:e.QA_FOLDER+"/site.crt",
 keyFile:e.QA_FOLDER+"/site.key",pullSecret:e.BOS_CLUSTER_PULL_FILE?"registry-read":undefined}))' | proc init "$profile"
proc plan "$profile" > "$QA_FOLDER/plan"
if grep -qE 'PRIVATE KEY|"kind": "Secret"|owner@example.test|dockerconfigjson' "$QA_FOLDER/plan"; then exit 1;fi
proc apply "$profile" "$CTX"
proc check "$profile" "$CTX"
echo OFFICE_READY
ipOffice(){ k get svc bos-office -o jsonpath='{.spec.clusterIP}'; }
export QA_OFFICE="$(ipOffice)"
run start
echo STUDIO_TESTED
k scale deployment/bos-worker --replicas=0
k wait --for=delete pod -l app.kubernetes.io/component=worker --timeout=45s
(for i in {1..75};do if test -f "$QA_FOLDER/qa-parallel"; then break; fi; sleep .1; done
 k scale deployment/bos-worker --replicas=2) & resume=$!
run parallel
wait "$resume"
echo PARALLEL_VERIFIED
k scale deployment/bos-redis --replicas=0
k wait --for=delete pod -l app.kubernetes.io/component=redis --timeout=45s
run fallback
echo DEGRADED_MODE_VERIFIED
k scale deployment/bos-redis --replicas=1
k rollout status deployment/bos-redis --timeout=60s
k delete pod bos-pg-0 --wait=true --timeout=90s
k rollout status statefulset/bos-pg --timeout=100s
k delete pod bos-office-0 --wait=true --timeout=90s
k rollout status statefulset/bos-office --timeout=100s
proc check "$profile" "$CTX"
run durable
echo RESTART_VERIFIED
cert next 9
cp "$profile" "$QA_FOLDER/previous"
rotate(){
  node -e 'const folder=process.env.QA_FOLDER
  console.log(JSON.stringify({certFile:folder+"/next.crt",keyFile:folder+"/"+process.argv[1]+".key"}))' "$1" | proc renew "$profile" "$CTX"
}
if rotate site;then exit 2;fi
test ! -e "$profile.renewing"
# If the disposable kubectl wrapper offers a one-shot interruption marker,
# exercise a failed application midway through key rotation and resume.
if [[ "${BOS_LAB_INTERRUPT:-}" = yes ]]; then
  touch "$QA_FOLDER/qa-once"
  if rotate next;then exit 2;fi
  test -e "$profile.renewing"
  test ! -e "$QA_FOLDER/qa-once"
  echo '{}'|proc renew "$profile" "$CTX"
else
  rotate next
fi
test ! -e "$profile.renewing"
if proc check "$QA_FOLDER/previous" "$CTX";then exit 2;fi
test -z "$(k get secret bos-office --ignore-not-found -o name)"
test -z "$(k get secret bos-pg --ignore-not-found -o name)"
cp "$QA_FOLDER/next.crt" "$QA_FOLDER/site.crt"
proc check "$profile" "$CTX"
run renew
echo ROTATION_VERIFIED
node -e 'console.log(JSON.stringify({workers:3,pin:process.env.BOS_RELEASE_PIN,image:process.env.BOS_LAB_IMAGE}))' |proc update "$profile" "$CTX"
test "$(k get deployment bos-worker -o jsonpath='{.status.readyReplicas}')" = 3
echo SCALING_VERIFIED
test -z "$(k get secret bos-first-use --ignore-not-found -o name)"
test "$(k exec bos-pg-0 -- psql -U postgres -d bos -Atc "select count(*) from bos.records where position('SYNTHETIC'::bytea in body)>0;")" = 0
test "$(k exec bos-pg-0 -- psql -U postgres -d bos -Atc 'select count(*) from bos.records;')" -gt 3
archive="$here/backup/snapshot"
proc snapshot "$profile" "$archive" "$CTX"
proc verify "$profile" "$archive"
echo SNAPSHOT_OK
cp -r "$archive" "$here/backup/broken"
truncate -s -1 "$here/backup/broken/postgres.bos"
if proc verify "$profile" "$here/backup/broken";then exit 2;fi
echo REJECTED_CORRUPT
test -z "$(k get secret bos-recovery --ignore-not-found -o name)"
# Keep the test within a 5 GB memory limit.
k scale deployment/bos-models statefulset/bos-office deployment/bos-worker statefulset/bos-pg deployment/bos-redis --replicas=0
k wait --for=delete pod --all --timeout=90s
export NS="$base-copy"
if [[ -n "${BOS_CLUSTER_PULL_FILE:-}" ]];then
  if BOS_CLUSTER_PULL_FILE= proc restore "$profile" "$archive" "$CTX" "$NS" "$QA_FOLDER/recovered";then exit 2;fi
  test ! -e "$QA_FOLDER/recovered"
  test -z "$(k get namespace "$NS" --ignore-not-found -o name)"
fi
proc restore "$profile" "$archive" "$CTX" "$NS" "$QA_FOLDER/recovered"
proc check "$QA_FOLDER/recovered" "$CTX"
export QA_OFFICE="$(ipOffice)"
run recovered
echo RECOVERY_VERIFIED
echo CLUSTER_WORKLOAD_VERIFIED
