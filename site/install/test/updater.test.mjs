import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,readFileSync,readlinkSync,symlinkSync,mkdirSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

// Exercise the actual switch and trap, replacing systemd, runuser and Node
// and their filesystem roots. No host configuration or network is touched.
const before='a'.repeat(64),next='b'.repeat(64)
const source=readFileSync(new URL('../api/update.sh',import.meta.url),'utf8')
function sandbox(t){
 const base=mkdtempSync(join(tmpdir(),'bos-x-switch-'))
 t.after(()=>rmSync(base,{recursive:true,force:true}))
 const save=(name,data,mode=0o600)=>writeFileSync(join(base,name),data,{mode})
 mkdirSync(join(base,'office'),{recursive:true})
 save('office/installation','synthetic')
 save('service.json','{}')
 save('office.env','BOS_HOME="'+base+'"\nBOS_ORIGIN=https://office.test\nBOS_BIND=127.0.0.1\nBOS_PORT=443\nBOS_TLS_CERT_FILE=fixture\nBOS_TLS_KEY_FILE=fixture\n')
 mkdirSync(join(base,'releases',before,'server'),{recursive:true})
 save('releases/'+before+'/pin.env','BOS_RELEASE_PIN='+before+'\n')
 symlinkSync('releases/'+before,join(base,'current'))
 symlinkSync('current/server',join(base,'server'))
 save('node',`#!/bin/bash
if [[ "$*" == *"update stage"* ]]; then
  mkdir -p "$4/server"
  echo ${next} >"$4/pin"
fi
exit 0
`,0o700)
 save('run.sh',source.replace('/opt/bos-x',base).replace('/etc/bos-x/office.env',base+'/office.env')
   .replace('/run/bos-x-update.lock',base+'/lock').replace('export PATH=',`
function id(){ echo 0; }
function flock(){ return 0; }
function runuser(){
  echo "$*" | tail -c 100 >>actions
  if [[ "$*" == *" --input-type=module - https://office.test fixture" ]]; then
    cat >/dev/null
    [ "$FAIL" != health ]
    return
  fi
  [[ "$*" != *"care backup"* || "$FAIL" != backup ]]
}
function systemctl(){
  echo "$1" >>actions
  if [ "$1" = start ]; then echo running >state; fi
  if [ "$1" = stop ]; then echo stopped >state; fi
}
function sleep(){ :; }
function mv(){
  if [ "$1" = -Tf ]; then
    "${process.execPath}" -e "require('fs').renameSync(process.argv[1],process.argv[2])" "$2" "$3"
  else
    command mv "$2" "$3"
  fi
}
export PATH=`))
 return {path:name=>readlinkSync(join(base,name)),base,run:(op,fail='')=>{
   const result=spawnSync('/bin/bash',['run.sh',op],{cwd:base,env:{FAIL:fail,PATH:'/usr/bin:/bin'},encoding:'utf8',timeout:12000})
   assert.equal(result.status===0,!fail,result.stderr+' '+result.stdout)
   assert.equal(readFileSync(join(base,'state'),'utf8').trim(),'running')
   return readFileSync(join(base,'actions'),'utf8')
 }}
}
test('updater only switches a stopped service after verification, and rollback switches the pin with it',t=>{
  const {path,run}=sandbox(t)
  const log=run('apply')
  assert.match(log,/stop[\s\S]+care backup[\s\S]+care verify[\s\S]+doctor[\s\S]+start/)
  assert.equal(path('current'),'releases/'+next)
  assert.match(log,/--input-type=module - https:\/\/office.test fixture/)
  assert.equal(path('previous'),'releases/'+before)
  run('rollback')
  assert.equal(path('current'),'releases/'+before)
  assert.equal(path('previous'),'releases/'+next)
})
for(const failure of ['backup','health'])test('keep the old server after a failed '+failure+' check',t=>{
 const {path,base,run}=sandbox(t)
 const log=run('apply',failure)
 assert.equal(path('current'),'releases/'+before)
 assert.equal(existsSync(join(base,'previous')),false)
 if(failure==='backup')assert.doesNotMatch(log,/doctor/)
})
