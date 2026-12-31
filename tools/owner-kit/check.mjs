// Release QA on a freshly built, trusted local kit. Only the scratch
// directory is changed. No provider, network, interactive setup or port.
import {strict as assert} from 'node:assert'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {appendFileSync,constants,cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {verifiedFiles} from '../../engine/verify.mjs'
import {profile,machine} from '../../engine/runtime/x/catalog.mjs'

const [input,...extra]=process.argv.slice(2)
const pin=process.env.BOS_RELEASE_PIN
assert.ok(!extra.length&&input&&pin,'Set BOS_RELEASE_PIN and pass a trusted, unpacked kit for this computer.')
const kit=resolve(input)
const {status}=verifiedFiles(pin,join(kit,'Server'))
assert.ok(status.verifiedPin)
process.umask(0o077)
const root=mkdtempSync(join(tmpdir(),'bos-check-'))
try{
  const path=join(root,'bOS X'),home=join(root,'private'),host=machine()
  const asset=JSON.parse(readFileSync(join(kit,'AI','ORIGINS.json'),'utf8'))[0].file
  assert.ok([profile('4b').file,profile('9b').file].includes(asset))
  for(const entry of ['Open bOS.command','start.mjs','AI','Server','Runtimes/'+host]){
    cpSync(join(kit,entry),join(path,entry),{recursive:true,mode:constants.COPYFILE_FICLONE,errorOnExist:true,force:false})
  }
  function probe(args,expected,description,profile=home,privateFile){
    const res=spawnSync('/bin/bash',['Open bOS.command',...args],{cwd:path,encoding:'utf8',timeout:120000,
      env:{PATH:'/usr/bin:/bin',HOME:root,BOS_OFFLINE_HOME:profile,BOS_PRIVATE_CONNECTORS_FILE:privateFile}})
    assert.ifError(res.error)
    assert.equal(res.status,expected,description+': '+res.stderr)
    assert.match(res.stdout+res.stderr,description)
  }
  const offline=existsSync(join(path,'AI',asset))
  probe(['--check'],0,offline?/Files verified/:/Starter verified/)
  const privateFile=join(root,'services.json')
  probe(['--check'],1,/outside the kit/,home,join(path,'services.json'))
  probe(['--check'],1,/BOS_PRIVATE_CONNECTORS_FILE/,home,privateFile)
  writeFileSync(privateFile,JSON.stringify({gitea:{host:'repo.company.example',ipv4:'10.0.4.11'}}),{mode:0o600})
  probe(['--check'],0,offline?/Files verified/:/Starter verified/,home,privateFile)
  probe(['--prepare','--check'],1,/prepare must run on its own/)
  probe(['--check'],1,/outside the installer/,join(path,'office'))
  probe(['--team','--check'],1,/company HTTPS/)
  assert.ok(!existsSync(home))
  mkdirSync(home,{mode:0o700})
  writeFileSync(join(home,'original'),'untouched')
  probe(['--terminal'],1,/new private directory/)
  assert.deepEqual(readdirSync(home),['original'])
  assert.equal(readFileSync(join(home,'original'),'utf8'),'untouched')
  const alternate=join(root,'other-edition')
  mkdirSync(alternate,{mode:0o700})
  const model=asset===profile('4b').file?'9b':'4b'
  writeFileSync(join(alternate,'local-profile.json'),JSON.stringify({
    host:'127.0.0.1',origin:'https://127.0.0.1:8463',port:8463,model
  }),{mode:0o600})
  probe(['--terminal'],1,/Use the original Qwen edition/,alternate)
  assert.ok(!existsSync(join(alternate,'ai')))
  writeFileSync(join(path,'AI',asset),'partial')
  probe(['--check'],1,/missing or damaged/)
  appendFileSync(join(path,'start.mjs'),'\n')
  probe(['--check'],1,/Check the original kit: start.mjs/)
  assert.ok(!existsSync(join(path,'office')))
  console.log('Verified',status.release,host,offline?'ready offline':'starter','and seven closed failure paths. Original untouched.')
}finally{rmSync(root,{recursive:true,force:true})}
