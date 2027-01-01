import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,rmSync,symlinkSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {sign,generateKeyPairSync} from 'node:crypto'
import {supported as portable} from '../../tools/verify-kit.mjs'
import {inventory,fingerprint,inspect,input,supported,verifiedFiles} from '../verify.mjs'

process.umask(0o077)

test('Runtime floor matches the release engines range',()=>{
  for(const ok of [supported,portable]){
    for(const v of ['24.24.0','24.25.1','26.15.1','26.16.0','27.0.0'])assert.equal(ok(v),true)
    for(const v of ['24.22.3','25.12.1','26.14.9','26.15.0','27.0.0-rc.1','26.15',''])assert.equal(ok(v),false)
  }
})
function synthetic(t){
  const root=mkdtempSync(join(tmpdir(),'bos-proof-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const p={name:'workspace-bos',version:'8.0.0'}
  writeFileSync(join(root,'package.json'),JSON.stringify(p))
  writeFileSync(join(root,'TEST'),'safe test')
  const {publicKey,privateKey}=generateKeyPairSync('ml-dsa-65')
  const der=publicKey.export({type:'spki',format:'der'})
  const manifest={name:p.name,version:1,release:p.version,files:inventory(root)}
  const proof={algorithm:'ML-DSA-65',spki:der.toString('base64'),manifest,signature:sign(null,input(manifest),privateKey).toString('base64')}
  const set=(edit={},suffix='\n')=>writeFileSync(join(root,'PROOF.json'),JSON.stringify({...proof,...edit})+suffix)
  set()
  return {root,proof,set,pin:fingerprint(der)}
}

test('Portable copies are limited to the exact proof and cannot absorb later files or edits',t=>{
  const {root,pin}=synthetic(t)
  const {names,read,status}=verifiedFiles(pin,root)
  assert.equal(status.files,2)
  assert.deepEqual(names,['TEST','package.json','PROOF.json'])
  const copy=read('TEST')
  writeFileSync(join(root,'private'),'TEST foreign file')
  assert.throws(()=>read('private'))
  assert.throws(()=>read('../private'))
  const proof=read('PROOF.json')
  writeFileSync(join(root,'PROOF.json'),'TEST different')
  assert.deepEqual(read('PROOF.json'),proof)
  writeFileSync(join(root,'TEST'),Buffer.alloc(copy.length,1))
  assert.throws(()=>read('TEST'))
})

test('A pinned release requires an exact key. Only an omitted pin permits a labeled integrity-only check',t=>{
  const {root,pin}=synthetic(t)
  assert.equal(inspect(pin,root).verifiedPin,true)
  assert.equal(inspect(undefined,root).verifiedPin,false)
  for(const p of ['0'.repeat(64),null,false,'',pin+' '])assert.throws(()=>inspect(p,root))
})

test('Signed release credentials have one canonical representation and reject unbound metadata',t=>{
  const {root,proof,set,pin}=synthetic(t)
  for(const edit of [{signature:proof.signature+'='},{spki:proof.spki+'\n'},{release:'other'},
    {signature:proof.signature.slice(4)},{manifest:{...proof.manifest,release:'other'}}]){
    set(edit)
    assert.throws(()=>inspect(pin,root))
  }
  set({},' \n')
  assert.throws(()=>inspect(pin,root))
  set()
  assert.equal(inspect(pin,root).files,2)
})

test('Every server file is checked before launch, including unexpected additions and links',t=>{
  const {root,pin}=synthetic(t)
  writeFileSync(join(root,'extra'),'TEST')
  assert.throws(()=>inspect(pin,root))
  rmSync(join(root,'extra'))
  writeFileSync(join(root,'TEST'),'new value')
  assert.throws(()=>inspect(pin,root))
  rmSync(join(root,'TEST'))
  assert.throws(()=>inspect(pin,root))
  if(process.platform!=='win32'){
    symlinkSync('package.json',join(root,'TEST'))
    assert.throws(()=>inspect(pin,root))
  }
})
