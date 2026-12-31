import test from 'node:test'
import assert from 'node:assert/strict'
import {id,rooms} from './rooms.mjs'

const locker=(a,caller)=>async(action,params={},status=200)=>{
  const r=await a.query('/api/bos/locker',{headers:{cookie:caller.cookie},body:{action,requestId:id(),...params}})
  assert.equal(r.status,status,action+' '+String(r.data?.code??''))
  return r.data
}
test('Personal work passwords are isolated and every reveal is authenticated, audited and bound to its row',async t=>{
  const {a,owner,member,start,configure}=await rooms(t)
  const read=locker(a,owner),proof=a.input.password
  const buyer=await member('affiliate','Roman'),second=locker(a,buyer)
  const box={app:'adspower',label:'Synthetic heading',login:'test-identity@vault.example',secret:id()}
  await configure()
  const g=await start()
  await locker(a,g)('list',{},401)
  await read('create',{...box,proof:'incorrect'},403)
  await read('create',{...box,proof,recipient:buyer.member},422)
  await read('create',{...box,proof})
  const labels=await read('list')
  assert.equal(labels.available,true)
  assert.equal(labels.items.length,1)
  assert.equal(labels.items[0].label,box.label)
  assert(!JSON.stringify(labels).includes(box.login)&&!JSON.stringify(labels).includes(box.secret))
  const entry={id:labels.items[0].id,revision:1}
  assert.equal((await second('list')).items.length,0)
  await second('reveal',{...entry,proof:buyer.credentials.password},409)
  const found=await read('reveal',{...entry,proof})
  assert.deepEqual(found,{login:box.login,secret:box.secret})
  const snapshot=()=>JSON.stringify(['bos_work_locks','bos_work_lock_log','bos_work_secrets','bos_work_events']
    .map(table=>a.db.prepare('SELECT * FROM '+table).all()))
  for(const s of [proof,box.label,box.login,box.secret,'adspower'])assert(!snapshot().includes(s))
  const current=id()
  await read('rotate',{...box,...entry,proof,secret:current})
  await read('reveal',{...entry,proof},409)
  entry.revision++
  assert.equal((await read('reveal',{...entry,proof})).secret,current)
  await read('create',{...box,proof})
  const db=a.db,other=db.prepare('SELECT box FROM bos_work_secrets WHERE id<>?').get(entry.id)
  db.prepare('UPDATE bos_work_secrets SET box=? WHERE id=?').run(other.box,entry.id)
  await read('reveal',{...entry,proof},409)
  await read('remove',{...entry,proof})
  assert.equal((await read('list')).items.length,1)
  assert.equal((await read('list')).log[0].action,'remove')
})
test('An administrator resetting a login cannot unlock an existing vault with the new password',async t=>{
  const {a,owner,member}=await rooms(t)
  const actor=await member('manager','Mira'),old=actor.credentials.password,login=actor.credentials.email
  const box={app:'aio',label:'Synthetic',login:'tester@vault.example',secret:id()}
  const my=locker(a,actor)
  await my('create',{...box,proof:old})
  const row=(await my('list')).items[0]
  const proof=id()
  const reset=await a.query('/api/leadgen/access/members/'+actor.member+'/password',{method:'PUT',headers:{cookie:owner.cookie},body:{login,password:proof}})
  assert.equal(reset.status,200)
  await my('list',{},401)
  const session=await a.query('/api/leadgen/auth/login',{body:{login,password:proof}})
  const read=locker(a,session)
  assert.equal((await read('list')).changed,true)
  const fields={id:row.id,revision:row.revision,proof}
  await read('reveal',fields,409)
  await read('rebind',{proof,previous:id()},403)
  await read('rebind',{proof,previous:old})
  assert.equal((await read('list')).changed,false)
  assert.equal((await read('reveal',fields)).secret,box.secret)
  a.db.prepare("UPDATE lg_members SET status='inactive' WHERE id=?").run(actor.member)
  await read('list',{},401)
})
