// Manual compatibility check, with an authenticated previous release. No
// production data directory, real accounts, copied keys or remote endpoints.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {generateKeyPairSync,randomBytes,randomUUID} from 'node:crypto'
import {inspect} from '../verify.mjs'
import {rooms} from './rooms.mjs'
import {open} from '../dist/runtime/instance.mjs'
import {doctor,restore,backup} from '../dist/runtime/archive.mjs'
import {protection} from '../dist/runtime/protection.mjs'

import {assistant} from './mcp-test-client.mjs'

import current from '../package.json' with {type:'json'}
const earlier=process.env.BOS_PREVIOUS_RELEASE||'8.0.0'
const recent=new Map([
  ['8.4.1','5b1964cb127a955a8f152f8ebe673bca840acddf789adf4014bd31f2bcbaef3e'],
  ['10.0.0','4598aaa6567fc979b8c5c9adf5d0fb2a3f8f647892b25bff66a95c9c78753f15'],
  ['10.1.0','e82b4af964f18a433f94db1260c69f238f24a06286a0d299806a0d326e0b42d2'],
])
const legacy=earlier==='6.4.0'
test(`${earlier} → ${current.version} keeps encrypted messages, permissions, agent and attachments. Recovery retires former access.`,async t=>{
  assert.ok(recent.has(earlier)||legacy||earlier==='6.4.1'||earlier==='6.4.2'||earlier==='6.5.0'||earlier==='8.0.0','Choose a supported previous release')
  assert.ok(process.env.BOS_PREVIOUS_DIST,'Set BOS_PREVIOUS_DIST to the verified unpacked server')
  const base=resolve(process.env.BOS_PREVIOUS_DIST)
  const build=process.env.BOS_PREVIOUS_BUILD||(process.env.BOS_PREVIOUS_CHANNEL==='site'?'6501':'6504')
  const builds=new Map([
    ['6500','f6b6bdde62cec82a4c3db2bc5c564b969ffb77b1610283537c3efe71e0240476'],
    ['6501','410972aa944a339ce679b2cf5192d9fdb03e76da23817ed37f6bcdf2d9db4c42'],
    ['6502','3340b7f31157160cf12df453b5c369c816dff8ee97dfad5b0e0a8cd9ca365225'],
    ['6503','679037843633d148bb7a0e9e36b5ca0aaa6215efc588cb7b74092ae720f9015f'],
    ['6504','04e6bc42b6e8b511d67e70bfca8995775af3e634ff8e42ee73a492017ef9797c']
  ])
  if(earlier==='6.5.0')assert.ok(builds.has(build),'Choose a verified previous build')
  const pin=recent.has(earlier)?recent.get(earlier):earlier==='8.0.0'?'29de3bc9e488d65b3c4a3e2f1a86d2ba534a156663f24b8ae2f4dc8f4bba7161':
    earlier==='6.5.0'?builds.get(build):legacy?'b0b5240c729d12ebbe67763959b999cef46f23018394845d15acb3abf266948d':
    earlier==='6.4.1'?'a4e82e419c9588c5a0fc9fde75da7475731356cd6d60f936bed20b7044135019':
    '91ac00b4a827146f4af6558a880e54c0af932dc66b4b40708a66e8bd63027dee'
  assert.equal(inspect(pin,base).release,earlier)
  const load=id=>import(pathToFileURL(join(base,'runtime',id+'.mjs')))
  const previous={...await load('instance'),...await load('http'),...await load('archive')}
  const {a,owner,member,start,configure}=await rooms(t,{strictHybrid:true,previous})
  await configure()
  const original=await member('manager','First'),other=await member('manager','Other')
  const visitor=await start(),room=visitor.room
  const before=a.current.c.id,cert=a.current.c.tls.cert
  await original('assign',{room,leadRevision:1,manager:original.uid})
  await original('note',{room,text:'TEST team only'})
  await original('personal',{room,revision:0,text:'TEST private draft'})
  await original('message',{room,text:'TEST confirmed time'})
  const draft=await owner('draft',{room,revision:0,title:'TEST',body:'TEST agreement before upgrade',file:null})
  const paper=await owner('issue',{room,revision:1,replace:null,confirm:true,preview:draft.preview})
  await visitor('sign',{...paper,name:'TEST visitor',consent:true,confirm:true,strokes:[]})
  await visitor('message',{text:'TEST open question before upgrade'})
  const waitingSince=a.db.prepare("SELECT at FROM bos_events WHERE room=? AND kind='message' ORDER BY seq DESC LIMIT 1").get(room).at
  const savedReceipt=(await visitor('document',{id:paper.id})).receipt.signature
  const control=body=>a.query('/api/team/frontier',{headers:{cookie:owner.cookie},body})
  const agent=legacy?undefined:await assistant(a)
  const code=agent?.code??'BOS1.mcp.'+generateKeyPairSync('ed25519').publicKey.export({format:'jwk'}).x
  assert.equal((await control({action:'allow',code,areas:['work'],allowReview:false,minutes:5})).status,200)
  const name='private/TEST-before-upgrade',content=randomBytes(730931)
  await a.current.env.BUCKET.put(name,content)
  const folder=mkdtempSync(join(tmpdir(),'bos-upgrade-'))
  const reserve=randomBytes(32),fresh=randomBytes(32)
  t.after(()=>{reserve.fill(0);fresh.fill(0);rmSync(folder,{recursive:true,force:true})})
  const snapshot=join(folder,'before.bos'),recovered=join(folder,'recovered')
  await a.stop()
  assert.equal(previous.backup(a.dir,a.root,snapshot,reserve).verifiedObjects,1)
  await a.start()
  const check=async instance=>{
    assert.equal(instance.c.id,before)
    const health=doctor(instance,true)
    assert.equal(health.integrity,true)
    assert.equal(health.verifiedReceipts,1)
    assert.equal(protection(instance).ok,true)
    assert.equal(protection(instance).mode,'required')
    const file=await instance.env.BUCKET.get(name)
    assert.ok(Buffer.from(await file.arrayBuffer()).equals(content))
  }
  await check(a.current)
  assert.equal(a.current.c.tls.cert,cert)
  const finance=body=>a.query('/api/bos/finance',{headers:{cookie:owner.cookie},body})
  const opening=await finance()
  assert.equal(opening.status,200)
  assert.equal(opening.data.accounts.length,0)
  assert.equal(opening.data.demo,false)
  assert.equal((await finance({action:'account',requestId:randomUUID(),ref:'TEST-initial',peer:'TEST liquid',currency:'USD',
    day:new Date().toISOString().slice(0,10),node:'core',amount:31542})).status,200)
  assert.equal((await finance()).data.core.cash,31542)
  assert.equal((await control()).data.grants[0].protocol,legacy?'BOS1':'BOS2')
  if(agent){
    await agent.call('bos_my_day')
    assert.equal((await control()).data.grants[0].uses,1)
  }
  assert.ok((await visitor('document',{id:paper.id})).receipt.signature===savedReceipt)
  const state=await visitor('state')
  assert.match(JSON.stringify(state),/TEST confirmed time/)
  assert.doesNotMatch(JSON.stringify(state),/team only|private draft/)
  const waiting=async seat=>(await seat('list',{group:'waiting'})).cases.map(c=>[c.id,c.waitingSince])
  assert.deepEqual(await waiting(original),[[room,waitingSince]])
  assert.deepEqual(await waiting(other),[])
  const history=await original('state',{room})
  assert.match(JSON.stringify(history),/TEST team only/)
  assert.match(JSON.stringify(history),/TEST private draft/)
  await other('state',{room},404)
  await owner('assign',{room,manager:other.uid,leadRevision:history.case.leadRevision})
  await original('state',{room},404)
  assert.deepEqual(await waiting(original),[])
  assert.deepEqual(await waiting(other),[[room,waitingSince]])
  await other('message',{room,text:'TEST after upgrade'})
  assert.deepEqual(await waiting(owner),[])
  assert.doesNotMatch(JSON.stringify(await other('state',{room})),/TEST private draft/)
  assert.match(JSON.stringify(await visitor('state')),/TEST after upgrade/)
  await a.stop()
  assert.equal(backup(a.dir,a.root,join(folder,'current.bos'),reserve).verifiedObjects,1)
  const restoredNow=join(folder,'after')
  assert.equal(restore(restoredNow,fresh,join(folder,'current.bos'),reserve).verifiedObjects,1)
  const after=open(restoredNow,fresh)
  try{
    await check(after)
    const db=after.env.DB.handle
    assert.equal(db.prepare("SELECT sum(delta) n FROM bos_fin_lines WHERE code='cash'").get().n,31542)
    assert.equal(db.prepare("SELECT sum(delta_minor) n FROM lg_corporate_cash_movements").get().n,31542)
    assert.throws(()=>db.prepare("UPDATE bos_fin_legs SET delta=100").run(),/append_only/)
  }finally{after.close()}
  assert.equal(restore(recovered,fresh,snapshot,reserve).verifiedObjects,1)
  const saved=open(recovered,fresh)
  try{
    await check(saved)
    assert.notEqual(saved.c.tls.cert,cert)
    const db=saved.env.DB.handle
    for(const table of ['lg_password_sessions','bos_guest_sessions'])
      assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0)
    assert.equal(db.prepare('SELECT COUNT(*) n FROM ym_frontier_grants WHERE closed IS NULL').get().n,0)
    assert.equal(db.prepare('SELECT COUNT(*) n FROM bos_rooms WHERE id=?').get(room).n,1)
  }finally{saved.close()}
})
