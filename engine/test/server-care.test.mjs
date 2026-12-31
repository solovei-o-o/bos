import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,generateKeyPairSync,sign} from 'node:crypto'
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync,renameSync,existsSync,symlinkSync,chmodSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {init,open} from '../dist/runtime/instance.mjs'
import {lock} from '../dist/runtime/lock.mjs'
import {restore,verifyBackup,doctor} from '../dist/runtime/archive.mjs'
import {profile,entries,makeSnapshot} from '../dist/runtime/care/snapshots.mjs'
import {validateChannel,digest,message,installed,newer} from '../dist/runtime/care/channel.mjs'

process.umask(0o077)
async function office(t){
  const base=mkdtempSync(join(tmpdir(),'bos-care-')),root=randomBytes(32)
  const home=join(base,'server'),dir=join(home,'office'),keys=join(home,'keys'),mirror=join(base,'external')
  mkdirSync(keys,{recursive:true})
  mkdirSync(mirror)
  writeFileSync(join(keys,'master'),root)
  const env={BOS_HOME:home,BOS_REPLICA_DIR:mirror,BOS_BACKUP_KEEP:'2'}
  await init(dir,root,{company:'QA archive',email:'qa@example.test',password:randomBytes(24).toString('hex')})
  const unlock=lock(dir),instance=open(dir,root)
  t.after(()=>{instance.close();unlock();root.fill(0);rmSync(base,{recursive:true,force:true})})
  return {base,home,dir,env,mirror,instance,p:profile(dir,env)}
}

test('online copies recover an exact point in time, keep two verified generations and protect unrelated files',async t=>{
  const {base,p,instance}=await office(t)
  const marker=join(p.vault,'manual.bos')
  writeFileSync(marker,'untouched')
  await instance.env.BUCKET.put('important.pdf','before the snapshot')
  const job=makeSnapshot(instance,p)
  await instance.env.BUCKET.put('important.pdf','after the snapshot')
  const result=await job
  assert.ok(result.verified&&result.mirrored&&result.objects===1&&result.pruned)
  const recovery=readFileSync(p.recovery)
  const original=join(p.vault,entries(p.vault)[0])
  assert.equal(verifyBackup(original,recovery).archiveVerified,true)
  assert.equal(readFileSync(original).includes('before the snapshot'),false)
  const dest=join(base,'recovered')
  const next=randomBytes(32)
  restore(dest,next,original,recovery)
  const restored=open(dest,next)
  try{
    assert.equal(doctor(restored,true).verifiedObjects,1)
    assert.equal(await (await restored.env.BUCKET.get('important.pdf')).text(),'before the snapshot')
    assert.notEqual(restored.c.tls.cert,instance.c.tls.cert)
  }finally{restored.close()}
  for(let n=0;n<2;n++)await makeSnapshot(instance,p)
  assert.equal(entries(p.vault).length,2)
  assert.equal(existsSync(original),false)
  assert.deepEqual(entries(p.mirror),entries(p.vault))
  assert.equal(readFileSync(marker,'utf8'),'untouched')
  assert.equal(readdirSync(p.state).some(n=>n.startsWith('snapshot-')),false)
  const last=entries(p.vault)
  rmSync(p.recovery)
  await assert.rejects(makeSnapshot(instance,p))
  assert.equal(existsSync(p.recovery),false)
  writeFileSync(p.recovery,randomBytes(32))
  await assert.rejects(makeSnapshot(instance,p))
  assert.deepEqual(entries(p.vault),last)
})
test('unmounted destination, aliased paths and invalid retention do not destroy any copy',async t=>{
  const {p,dir,env,instance,mirror,base}=await office(t)
  assert.throws(()=>profile(dir,{...env,BOS_BACKUP_KEEP:'1'}))
  assert.throws(()=>profile(dir,{...env,BOS_BACKUP_HOURS:'0'}))
  assert.throws(()=>profile(dir,{...env,BOS_BACKUP_DIR:dir}))
  const link=join(base,'alias')
  symlinkSync(dir,link)
  assert.throws(()=>profile(dir,{...env,BOS_BACKUP_DIR:link}))
  await makeSnapshot(instance,p)
  renameSync(mirror,mirror+'.off')
  const result=await makeSnapshot(instance,p)
  assert.ok(result.verified&&!result.mirrored&&!existsSync(mirror))
  const files=entries(p.vault)
  chmodSync(p.recovery,0o644)
  await assert.rejects(makeSnapshot(instance,p))
  assert.deepEqual(entries(p.vault),files)
})

test('authority rejects altered, replayed, unsigned and unavailable release metadata',()=>{
  const keys=generateKeyPairSync('ml-dsa-65')
  const spki=keys.publicKey.export({format:'der',type:'spki'})
  const pin=digest(spki)
  const entry={channel:'stable',version:installed,created:Date.now(),bytes:789,releasePin:'b'.repeat(64),sha256:'c'.repeat(64),schema:'d'.repeat(64)}
  const envelope={spki:spki.toString('base64'),entry,signature:sign(null,message(entry),keys.privateKey).toString('base64')}
  assert.deepEqual(validateChannel(envelope,installed,pin),entry)
  assert.equal(newer('10.11.0','10.9.9'),true)
  assert.throws(()=>validateChannel(envelope))
  assert.throws(()=>validateChannel(envelope,'999.0.0',pin))
  assert.throws(()=>validateChannel({...envelope,entry:{...entry,bytes:123}},installed,pin))
  assert.throws(()=>validateChannel({...envelope,signature:''},installed,pin))
  assert.throws(()=>validateChannel(envelope,installed,pin,Date.now()-400000))
})

import {maintain,verifyLatest,localReport} from '../dist/runtime/care/service.mjs'
import {rooms} from './rooms.mjs'
test('daily scheduler deduplicates jobs, alerts only on change and does not send telemetry in offline mode',async t=>{
  const {p,instance,env,mirror,dir}=await office(t)
  let calls=0
  const channel=async()=>{if(++calls===1)throw Error('offline');return {version:'99.0.0',sameSchema:true}}
  const events=[]
  const care=maintain(instance,env,{notify:e=>events.push(e),channel,schedule:false})
  await Promise.all([care.tick(),care.tick()])
  await care.tick()
  assert.equal(calls,0)
  assert.equal(care.view().count,1)
  assert.ok(care.view().verified)
  assert.ok(verifyLatest(dir,env).mirror)
  renameSync(mirror,mirror+'.off')
  care.health();care.health()
  assert.equal(events.filter(x=>x.code==='replica'&&x.active).length,1)
  renameSync(mirror+'.off',mirror)
  care.health()
  assert.equal(events.filter(x=>x.code==='replica'&&!x.active).length,1)
  assert.equal(await care.trigger('check'),false)
  assert.ok(care.view().active.includes('channel'))
  assert.ok(await care.trigger('check'))
  assert.deepEqual(care.view().active,['upgrade'])
  assert.deepEqual(localReport(dir,env).active,['upgrade'])
  assert.equal(await care.trigger('wrong'),null)
  rmSync(p.recovery)
  assert.equal(await care.trigger('backup'),false)
  assert.ok(care.view().active.includes('key')&&care.view().active.includes('backup'))
  assert.equal(care.view().count,1)
  await care.close()
  assert.equal(care.trigger('backup'),null)
})
test('care diagnostics, backup requests and release checks only allow the owner on the original origin',async t=>{
  const {a,owner,member}=await rooms(t)
  const controller=await member('finance')
  const home=mkdtempSync(join(tmpdir(),'bos-care-http-'))
  const env={BOS_HOME:home}
  mkdirSync(join(home,'keys'),{mode:0o700})
  writeFileSync(join(home,'keys','master'),a.root,{mode:0o600})
  const care=maintain(a.current,env,{schedule:false,notify:()=>{}})
  const url='/api/bos/care'
  const headers={cookie:owner.cookie}
  try{
    assert.equal((await a.query(url)).status,401)
    for(const body of [undefined,{action:'backup'},{action:'check'}]){
      assert.equal((await a.query(url,{headers:{cookie:controller.cookie},body})).status,403)
    }
    assert.equal((await a.query(url+'?details=1',{headers})).status,400)
    assert.equal((await a.query(url,{headers:{...headers,origin:'https://example.test'},body:{action:'backup'}})).status,403)
    assert.equal((await a.query(url,{headers,body:{action:'update'}})).status,400)
    assert.equal((await a.query(url,{headers,body:{action:'backup',dir:home}})).status,400)
    const result=await a.query(url,{headers,body:{action:'backup'}})
    assert.equal(result.status,202)
    assert.equal(result.data.run,'backup')
    assert.equal((await a.query(url,{headers,body:{action:'backup'}})).status,409)
    await care.close()
    const info=await a.query(url,{headers})
    assert.equal(info.status,200)
    assert.equal(info.data.count,1)
    assert.match(info.h['cache-control'],/no-store/)
    for(const term of [home,a.dir,a.input.email,a.input.company,a.input.password,a.root.toString('hex'),'SECRET','fingerprint','master']){
      assert.equal(info.raw.includes(term),false)
    }
  }finally{await care.close();rmSync(home,{recursive:true,force:true})}
})
