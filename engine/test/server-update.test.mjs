import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {existsSync,mkdtempSync,mkdirSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {inventory,input,inspect} from '../dist/verify.mjs'
import {stage} from '../dist/runtime/care/admin.mjs'
import {root,digest,layout,installed} from '../dist/runtime/care/channel.mjs'

test('prepare a new signed kit without touching the old office, discard invalid releases',async t=>{
  const work=mkdtempSync(join(tmpdir(),'bos-check-update-'))
  t.after(()=>rmSync(work,{force:true,recursive:true}))
  const folder='Workspace-bOS-99.0.0',name=join(work,folder)
  const env={BOS_HOME:join(work,'office')},to=join(work,'incoming')
  mkdirSync(join(name,'runtime'),{recursive:true})
  const meta={name:'workspace-bos',version:'99.0.0'}
  writeFileSync(join(name,'package.json'),JSON.stringify(meta))
  writeFileSync(join(name,'runtime/schema.json'),readFileSync(join(root,'runtime/schema.json')))
  writeFileSync(join(name,'launch.mjs'),"throw Error('must never execute')")
  const {publicKey,privateKey}=generateKeyPairSync('ml-dsa-65')
  const der=publicKey.export({format:'der',type:'spki'})
  const manifest={name:meta.name,version:1,release:meta.version,files:inventory(name)}
  const proof={algorithm:'ML-DSA-65',spki:der.toString('base64'),manifest,signature:sign(null,input(manifest),privateKey).toString('base64')}
  writeFileSync(join(name,'PROOF.json'),JSON.stringify(proof)+'\n')
  const archive=()=>execFileSync('/usr/bin/tar',['-czf','-',folder],{cwd:work,env:{PATH:'/usr/bin:/bin',COPYFILE_DISABLE:'1'}})
  const data=archive()
  const entry={version:meta.version,releasePin:digest(der),bytes:data.length,sha256:digest(data),schema:layout(name),sameSchema:true}
  const download=async(path,limit)=>{assert.equal(path,'bin/'+entry.sha256+'.tar.gz');assert.equal(limit,data.length);return data}
  await assert.rejects(stage({...entry,version:installed},to,env,download))
  await assert.rejects(stage({...entry,sameSchema:false},to,env,download))
  await assert.rejects(stage(entry,join(env.BOS_HOME,'next'),env,download))
  await assert.rejects(stage({...entry,releasePin:'f'.repeat(64)},to,env,download))
  await assert.rejects(stage(entry,to,env,()=>data.subarray(0,-1)))
  assert.equal(existsSync(to),false)
  const result=await stage(entry,to,env,download)
  assert.ok(result.staged&&result.verified)
  assert.equal(inspect(entry.releasePin,join(to,'server')).release,meta.version)
  await assert.rejects(stage(entry,to,env,download))
  assert.ok(existsSync(join(to,'server/PROOF.json')))
  writeFileSync(join(name,'launch.mjs'),'unexpected')
  const tampered=archive(),other=join(work,'modified')
  await assert.rejects(stage({...entry,sha256:digest(tampered),bytes:tampered.length},other,env,()=>tampered))
  assert.equal(existsSync(other),false)
  assert.equal(existsSync(env.BOS_HOME),false)
})
