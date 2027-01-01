// Assemble strictly from a reviewed, signed office, unmodified Node archives,
// pinned GGUF and upstream CPU archives. Never copy a working office.
import {mkdirSync,mkdtempSync,renameSync,rmSync,readFileSync,writeFileSync,constants,copyFileSync,chmodSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {execFileSync} from 'node:child_process'
import {strict as assert} from 'node:assert'
import {platforms,editions} from './platforms.mjs'
import {fingerprint,verifiedFiles} from '../../engine/verify.mjs'
import {inspectFile} from '../../engine/runtime/x/files.mjs'
import {profile,runtime} from '../../engine/runtime/x/catalog.mjs'

const [server,archives,ai,output,...rest]=process.argv.slice(2).map(p=>resolve(p))
const pin=process.env.BOS_RELEASE_PIN
assert.ok(!rest.length&&output&&pin,'Set BOS_RELEASE_PIN. Pass server directory, Node archive folder, model and engine cache, new target.')
const signed=verifiedFiles(pin,server)
const id=process.env.BOS_OWNER_STARTER
assert.ok(!id||platforms.includes(id))
const targets=id?[id]:platforms
const edition=process.env.BOS_OWNER_EDITION||'4b'
assert.ok(editions.includes(edition))
const rows=[profile(edition),...targets.map(runtime)]
const source=file=>readFileSync(join(import.meta.dirname,file))
process.umask(0o077)
const put=(name,data,mode=0o600)=>{
  const path=join(output,name)
  mkdirSync(dirname(path),{mode:0o700,recursive:true})
  writeFileSync(path,data,{flag:'wx',mode})
}
mkdirSync(output,{mode:0o700})
for(const name of signed.names)put('Server/'+name,signed.read(name))
verifiedFiles(pin,join(output,'Server'))
const launcher=source('start.mjs').toString('utf8')
assert.ok(launcher.includes("const webTarget=null,model='4b'"))
const script=Buffer.from(launcher.replace("const webTarget=null,model='4b'",
  'const webTarget='+JSON.stringify(id??null)+',model='+JSON.stringify(edition)))
const hashes={PIN:pin,ENTRY:fingerprint(script),VERIFY:fingerprint(signed.read('verify.mjs'))}
mkdirSync(join(output,'Runtimes'))
const staging=mkdtempSync(join(dirname(output),'.assemble-'))
try{
  for(const id of targets){
    const from=join(staging,id)
    const archive=join(archives,'node-v24.24.0-'+id+'.tar.gz')
    const info=JSON.parse(execFileSync(process.execPath,[join(output,'Server','launch.mjs'),'portable',archive,from],{
      env:{PATH:'/usr/bin:/bin',BOS_RELEASE_PIN:pin},encoding:'utf8'}))
    assert.equal(info.target,id)
    assert.equal(info.pin,pin)
    assert.equal(info.executable,fingerprint(readFileSync(join(from,'runtime/node'))))
    hashes[id.toUpperCase().replace('-','_')]=info.executable
    renameSync(join(from,'runtime'),join(output,'Runtimes',id))
  }
}finally{rmSync(staging,{recursive:true,force:true})}
mkdirSync(join(output,'AI'))
if(!id)for(const row of rows){
  const from=join(ai,row.file),to=join(output,'AI',row.file)
  assert.ok(await inspectFile(from,row),'Check '+row.file)
  copyFileSync(from,to,constants.COPYFILE_EXCL|constants.COPYFILE_FICLONE)
  chmodSync(to,0o600)
  assert.ok(await inspectFile(to,row))
}
put('AI/ORIGINS.json',JSON.stringify(rows,null,2)+'\n')
put('start.mjs',script)
const guide=source('README.md').toString('utf8')
const display=edition.toUpperCase()
const transfer=(edition==='4b'?'2.73':'5.65')
const instructions=guide.replaceAll('Qwen 4B','Qwen '+display).replaceAll('Qwen3.5 4B','Qwen3.5 '+display)
  .replaceAll('7 ГБ',rows[0].ram+' ГБ').replaceAll('2,73 ГБ',transfer.replace('.',',')+' ГБ')
  .replaceAll('2.73 GB',transfer+' GB')
for(const expected of ['Qwen '+display,'Qwen3.5 '+display,rows[0].ram+' ГБ',transfer+' GB',transfer.replace('.',',')+' ГБ'])
  assert.ok(instructions.includes(expected),'Review local instructions for '+edition)
if(edition==='9b')assert.doesNotMatch(instructions,/\b4B\b|\b7 ГБ|\b2[.,]73\b/)
put('README.md',instructions)
let opener=source('open.sh').toString('utf8')
if(id)opener=opener.split('\n').filter(line=>!line.includes('; digest=@@')||line.includes('host='+id+';')).join('\n')
for(const [field,value] of Object.entries(hashes)){
  assert.match(value,/^[a-f0-9]{64}$/)
  assert.ok(opener.includes('@@'+field+'@@'))
  opener=opener.replace('@@'+field+'@@',value)
}
assert.ok(!opener.includes('@@'))
execFileSync('/bin/bash',['-n'],{input:opener})
put('Open bOS.command',opener,0o700)
console.log(JSON.stringify({version:signed.status.release,targets,profile:rows[0].id,launcher:fingerprint(opener)}))
