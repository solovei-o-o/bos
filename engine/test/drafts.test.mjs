import test from 'node:test'
import assert from 'node:assert/strict'
import {makeConversationDrafts} from '../../app/components/service/conversation-drafts.ts'
import {rooms,id} from './rooms.mjs'

test('Only sealed, authenticated drafts are parked. Newer edits, expiry and key removal win over in-flight reads',async t=>{
  const vault=makeConversationDrafts(),other=makeConversationDrafts(),text='TEST private '+id(),since=Date.now()
  const encrypt=crypto.subtle.encrypt.bind(crypto.subtle),observed=[]
  t.mock.method(crypto.subtle,'encrypt',async(opts,key,bytes)=>{
    const cipher=await encrypt(opts,key,bytes)
    observed.push({opts,key,bytes,cipher})
    return cipher
  })
  vault.save('A',{text})
  assert.equal((await vault.load('A')).text,text)
  assert.equal(await other.load('A'),undefined)
  assert.equal(await vault.load('B'),undefined)
  const record=observed[0]
  assert.ok(!Buffer.from(record.cipher).includes(text))
  assert.ok(record.bytes.every(x=>x===0))
  assert.equal(record.key.extractable,false)
  assert.equal(record.key.algorithm.name,'AES-GCM')
  assert.equal(record.key.algorithm.length,256)
  assert.equal(record.opts.iv.length,12)
  const altered=new Uint8Array(record.cipher)
  altered[1]^=1
  assert.equal(await vault.load('A'),undefined)
  vault.save('A',{text,request:{id:'a',key:'a'}})
  const pending=vault.load('A')
  vault.save('A',{text:'new',request:{id:'b',key:'b'}})
  vault.remove('A','a')
  assert.equal(await pending,undefined)
  assert.equal((await vault.load('A')).text,'new')
  assert.equal(new Set(observed.map(x=>x.opts.iv.toString())).size,observed.length)
  const reading=vault.load('A')
  vault.clear()
  assert.equal(await reading,undefined)
  assert.equal(await vault.load('A'),undefined)
  vault.save('A',{text})
  assert.equal((await vault.load('A')).text,text)
  assert.notEqual(observed.at(-1).key,record.key)
  for(let i=1;i<=24;i++)vault.save('room'+i,{text})
  assert.equal(await vault.load('A'),undefined)
  assert.equal((await vault.load('room24')).text,text)
  t.mock.method(Date,'now',()=>since+31*60000)
  assert.equal(await vault.load('room24'),undefined)
  vault.clear()
})
test('The lookup handle is scoped to current staff session and case. Returning a key to a customer never opens it',async t=>{
  const {a,owner,configure,start}=await rooms(t)
  await configure()
  const client=await start(),another=await start('Blue TEST'),room=client.room
  const handle=async()=> (await owner('state',{room})).self.composer
  const current=await handle()
  assert.match(current,/^[a-zA-Z0-9_-]{43}$/)
  assert.equal((await client('state')).self.composer,undefined)
  assert.notEqual((await owner('state',{room:another.room})).self.composer,current)
  await client('message',{text:'TEST private room'})
  assert.equal(await handle(),current)
  const session=await a.query('/api/leadgen/auth/login',{body:{login:a.input.email,password:a.input.password}})
  const r=await a.query('/api/bos/clients',{headers:{cookie:session.cookie},body:{action:'state',room}})
  assert.equal(r.status,200)
  assert.notEqual(r.data.self.composer,current)
  const access=disabled=>owner('access',{room,revision:a.db.prepare('SELECT revision FROM bos_rooms WHERE id=?').get(room).revision,disabled})
  await access(true)
  assert.equal(await handle(),undefined)
  await access(false)
  assert.notEqual(await handle(),current)
})
