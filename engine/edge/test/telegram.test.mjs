import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomBytes,randomUUID} from 'node:crypto'
import {fixture} from './harness.mjs'

const secret=()=>randomBytes(32).toString('base64url')
const actor=id=>({id,first_name:'QA',is_bot:false})
const chat=id=>({type:'private',id})
const msg=(id,text,n)=>({message_id:n,from:actor(id),chat:chat(id),date:Math.floor(Date.now()/1000),text})
const path='/api/team/telegram'
const raw=readFileSync(new URL('../../telegram/worker.mjs',import.meta.url),'utf8')
test('one managed bot · two private Workers · Telegram pairing, sync, consent, idempotent reply and token rotation',async t=>{
  const id=1111111111,member=456707
  const master='2200000000:'+secret(),hook=secret()
  let child=id+':'+secret(),bot,updates=[],out=[],calls=0
  const api=async req=>{
    assert.equal(req.method,'POST')
    assert.equal(new URL(req.url).origin,'https://api.telegram.org')
    const [,key,op]=new URL(req.url).pathname.split('/'),data=await req.json()
    const result=value=>Response.json({ok:true,result:value})
    if(key==='bot'+master&&op==='getManagedBotToken'&&data.user_id===id){calls++;return result(child)}
    if(key!=='bot'+child)return new Response(null,{status:401})
    if(op==='getMe')return result(bot)
    if(op==='getWebhookInfo')return result({url:'',pending_update_count:0})
    if(op==='getUpdates')return result(updates.filter(x=>x.update_id>=data.offset))
    if(op==='sendMessage'){
      out.push(data)
      return result({...msg(data.chat_id,data.text,41),from:bot})
    }
    return new Response(null,{status:403})
  }
  const lab=await fixture({
    outboundService:()=>new Response(null,{status:403}),
    serviceBindings:{BOT_MANAGER:{name:'manager',entrypoint:'BotManager'}},
    services:[{name:'manager',modules:[{type:'ESModule',path:'manager.mjs',contents:raw}],
      compatibilityDate:'2026-12-21',compatibilityFlags:['nodejs_compat'],
      durableObjects:{REGISTRY:{className:'Registry',useSQLite:true}},
      bindings:{BOS_MANAGER_BOT:master,BOS_MANAGER_WEBHOOK:hook,BOS_MANAGER_NAME:'synthetic_manager_bot',BOS_MANAGER_SEAL:secret()},
      outboundService:api}]
  })
  t.after(lab.close)
  await lab.all()
  const upstream=await lab.mf.getWorker('manager')
  const broker=(await lab.mf.getBindings('company')).BOT_MANAGER
  const push=async (event,code=204,auth=hook)=>{
    const r=await upstream.fetch('https://manager.invalid/updates',{method:'POST',
      headers:{'Content-Type':'application/json','X-Telegram-Bot-Api-Secret-Token':auth},body:JSON.stringify(event)})
    assert.equal(r.status,code)
  }
  const rq=(...params)=>lab.request(...params)
  const read=()=>rq('owner',path)
  const reserve=()=>rq('owner',path,{action:'managed_start'})
  assert.equal((await read()).manager.stage,'available')
  assert.equal((await rq('buyer',path)).manager,undefined)
  await rq('buyer',path,{action:'managed_start'},403)
  await rq('finance',path,{action:'managed_start'},403)
  await Promise.all([reserve(),reserve()])
  const initial=await read()
  const verify=initial.manager.url
  await reserve()
  assert.equal((await read()).manager.url,verify)
  const command=new URL(verify).searchParams.get('start')
  const event={update_id:1,message:msg(member,'/start '+command,1)}
  await push(event,403,'invalid')
  await push({...event,message:{...event.message,chat:{type:'group',id:987}}})
  assert.equal((await read()).manager.stage,'verify')
  await push(event)
  const slot=(await read()).manager
  assert.equal(slot.stage,'create')
  assert.ok(slot.url.includes('/newbot/synthetic_manager_bot/'+slot.handle))
  bot={username:slot.handle,id,is_bot:true,first_name:'Test'}
  const ready={update_id:3,managed_bot:{user:actor(member),bot}}
  await push({...ready,update_id:2,managed_bot:{user:actor(321),bot}})
  assert.equal((await read()).manager.stage,'create')
  await push(ready)
  await push(ready)
  assert.equal((await read()).manager.stage,'ready')
  const other=await broker.office('b'.repeat(64),'reserve')
  assert.equal(other.stage,'verify')
  assert.notEqual(other.url,verify)
  assert.equal((await broker.child('b'.repeat(64),id,'getMe',{})).ok,false)
  assert.equal(calls,0)
  const attach={action:'managed_accept',handle:slot.handle}
  await rq('buyer',path,attach,403)
  await rq('owner',path,attach)
  await rq('owner',path,attach,403)
  const live=await read()
  assert.equal(live.managed,true)
  assert.equal(live.bot,slot.handle)
  assert.equal(JSON.stringify(live).includes(child),false)
  assert.equal(calls,1)
  await rq('owner',path,{action:'managed_start'},403)
  const personal=await rq('buyer',path,{action:'pair'})
  const attachCode=new URL(personal.url).searchParams.get('start')
  updates.push({update_id:7,message:msg(808,'/start '+attachCode,7)})
  const expireLease=()=>new Promise(resolve=>setTimeout(resolve,6100))
  await expireLease()
  const pending=await rq('buyer',path,{action:'sync'})
  assert.ok(pending.candidate)
  await rq('buyer',path,{action:'confirm',ticket:pending.candidate.ticket})
  const room=(await rq('buyer',path)).rooms[0]
  updates.push({update_id:8,message:msg(808,'Synthetic question',8)})
  child=id+':'+secret()
  await push({...ready,update_id:4})
  await expireLease()
  const inbox=await rq('buyer',path,{action:'sync',room:room.id})
  assert.equal(inbox.lines.at(-1).text,'Synthetic question')
  assert.equal((await read()).rooms.length,0)
  const send={action:'send',id:randomUUID(),text:'Synthetic answer',room:room.id,epoch:room.epoch,reply:inbox.lines.at(-1).id}
  await rq('buyer',path,send)
  await rq('buyer',path,send)
  assert.equal(out.length,1)
  assert.equal(out[0].chat_id,808)
  assert.equal(out[0].reply_parameters.message_id,8)
  assert.ok(calls>=2)
  await rq('owner',path,{action:'disconnect',stamp:live.stamp})
  await reserve()
  assert.equal((await read()).manager.handle,slot.handle)
  await push({...ready,update_id:5,managed_bot:{user:actor(321),bot}})
  assert.equal((await read()).manager.stage,'held')
  await rq('owner',path,attach,409)
})
