import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,mkdirSync,rmSync,existsSync,readdirSync,writeFileSync,linkSync,symlinkSync,chmodSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {keyfile} from '../dist/runtime/credentials.mjs'
import {read,save,Safe,Store} from '../dist/runtime/secure.mjs'
import {status,write,init,configure} from '../dist/runtime/instance.mjs'
import {backup} from '../dist/runtime/archive.mjs'
import {publicFor,encapsulate,decapsulate} from '../dist/runtime/core.mjs'

process.umask(0o077)
function temp(t){
  const base=mkdtempSync(join(tmpdir(),'bos-synthetic-'))
  t.after(()=>rmSync(base,{recursive:true,force:true}))
  return base
}
const company=()=>({company:'TEST · private files',email:'test@example.test',password:randomBytes(32).toString('hex')})

test('Hybrid TLS configuration is boolean at setup, maintenance and reopen',async t=>{
  const base=temp(t),dir=join(base,'company'),key=randomBytes(32)
  for(const input of ['true','false',1,null,{}]){
    await assert.rejects(init(dir,key,{...company(),strictHybrid:input}))
    assert.equal(existsSync(dir),false)
  }
  await init(dir,key,{...company(),strictHybrid:true})
  const c=status(dir,key)
  assert.equal(c.strictHybrid,true)
  assert.throws(()=>configure(dir,key,{strictHybrid:'false'}))
  assert.equal(status(dir,key).strictHybrid,true)
  assert.throws(()=>write(dir,key,{...c,strictHybrid:1}))
  configure(dir,key,{strictHybrid:false})
  assert.equal(status(dir,key).strictHybrid,false)
})

test('Private files stay bounded and refuse links, relaxed permissions and duplicate creation',t=>{
  const base=temp(t),p=join(base,'secret'),raw=randomBytes(32)
  save(p,raw)
  assert.deepEqual(read(p,32),raw)
  assert.throws(()=>read(p,31))
  assert.throws(()=>read(p,NaN))
  assert.throws(()=>save(p,randomBytes(32)))
  assert.deepEqual(read(p,32),raw)
  if(process.platform==='win32')return
  chmodSync(p,0o640)
  assert.throws(()=>read(p,32))
  chmodSync(p,0o600)
  symlinkSync(p,join(base,'symlink'))
  assert.throws(()=>read(join(base,'symlink')))
  linkSync(p,join(base,'alias'))
  assert.throws(()=>read(p))
})

test('Failed writes do not leave a partial key or replacement',t=>{
  const base=temp(t),dir=join(base,'folder')
  mkdirSync(dir)
  assert.throws(()=>save(join(base,'broken'),{}))
  assert.throws(()=>save(dir,randomBytes(64),true))
  assert.deepEqual(readdirSync(base),['folder'])
})

test('Resolved storage locations keep secrets and backups outside the company even via a directory alias',
  {skip:process.platform==='win32'},async t=>{
  const base=temp(t),dir=join(base,'company'),master=randomBytes(32),recovery=randomBytes(32)
  await init(dir,master,company())
  const privateDir=join(dir,'files')
  mkdirSync(privateDir)
  const alias=join(base,'alias')
  symlinkSync(dir,alias,'dir')
  writeFileSync(join(privateDir,'test-only'),master,{mode:0o600})
  save(join(base,'master'),master)
  assert.deepEqual(keyfile(join(base,'master'),dir),master)
  assert.deepEqual(keyfile(join(base,'master'),join(base,'new','destination')),master)
  assert.throws(()=>keyfile(join(alias,'files','test-only'),dir),/outside/)
  assert.throws(()=>keyfile(join(dir,'files','test-only'),alias),/outside/)
  const location=join(alias,'files','snapshot')
  assert.throws(()=>backup(dir,master,location,recovery),/outside/)
  assert.equal(existsSync(location),false)
})

test('A closed store never writes with an erased key, including an in-flight body',async t=>{
  const base=temp(t),key=randomBytes(32),salt='TEST'
  const box=new Safe(key,salt,'test')
  const good=box.wrap('a','TEST')
  assert.equal(box.unwrap('a',good).toString(),'TEST')
  box.close()
  box.close()
  assert.throws(()=>box.wrap('a','TEST'))
  assert.throws(()=>box.unwrap('a',good))
  const bucket=new Store(base,key,salt)
  await bucket.put('p','TEST')
  const before=readdirSync(base)
  const pending=bucket.put('pending',new Uint8Array([1,2,3]))
  bucket.close()
  bucket.close()
  await assert.rejects(pending)
  await assert.rejects(bucket.put('p','n'))
  await assert.rejects(bucket.get('p'))
  await assert.rejects(bucket.delete('p'))
  assert.deepEqual(readdirSync(base),before)
  const restored=new Store(base,key,salt)
  try{assert.equal(await (await restored.get('p')).text(),'TEST')}finally{restored.close()}
})

test('The byte-array KEM API preserves prior records and never erases a caller-owned seed',()=>{
  const bytes=randomBytes(32),hex=bytes.toString('hex'),key=publicFor(hex)
  assert.equal(publicFor(bytes),key)
  const sealed=encapsulate(key,'test-purpose')
  assert.deepEqual(decapsulate(bytes,sealed.enc,'test-purpose'),sealed.key)
  assert.deepEqual(decapsulate(hex,sealed.enc,'test-purpose'),sealed.key)
  assert.equal(bytes.toString('hex'),hex)
  assert.throws(()=>publicFor(bytes.subarray(1)))
  assert.throws(()=>publicFor(new Uint8Array(33)))
})
