import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {fixture} from './harness.mjs'
import {office} from './preview.mjs'
const path='/api/team/auth/start',links='/api/bos/connectors',enroll='/api/bos/step-up'
const proof='Synthetic private proof '+randomUUID()
const save=async(f,id,fields,expect=200)=>{
  const {revision}=await f.request('owner',links)
  const result=await f.request('owner',links,{id,action:'save',revision,fields,password:proof},expect)
  if(expect!==200)return
  const read=await f.request('owner',links)
  assert.notEqual(read.revision,revision)
  assert.equal(read.revision,result.revision)
  assert.equal(read.providers.find(k=>k.id===id).configured,true)
  for(const v of Object.values(fields))assert.ok(!JSON.stringify(read).includes(v))
}

test('A personal vault and provider settings survive separate signed requests. Staff policy uses only an approved HTTPS page',async t=>{
  const f=await office()
  t.after(()=>f.dispose())
  const {request,call}=f
  assert.equal((await request('owner',enroll)).configured,false)
  await request('owner',enroll,{confirm:true,proof})
  assert.equal((await request('owner',enroll)).configured,true)
  assert.equal((await request('buyer',enroll)).configured,false)
  assert.equal((await request('owner','/api/bos/protection')).lock,true)
  const locker=(actor,action,fields={},code=200)=>request(actor,'/api/bos/locker',{action,requestId:randomUUID(),...fields},code)
  const entry={login:'fixture@example.org',secret:randomUUID()}
  await locker('owner','create',{proof,...entry,app:'aio',label:'Test profile'})
  const list=await locker('owner','list')
  assert.ok(!JSON.stringify(list).includes(entry.secret))
  assert.equal((await locker('buyer','list')).items.length,0)
  assert.deepEqual(await locker('owner','reveal',{proof,id:list.items[0].id,revision:1}),entry)
  const custom='https://www.example.org/docs'
  await save(f,'browser',{BOS_CUSTOM_URLS:custom})
  const page=await call('owner','/crm?view=suite')
  assert.equal(page.status,200)
  assert.equal(page.headers.get('Cache-Control'),'private, no-store')
  assert.ok(page.headers.get('Content-Security-Policy').includes(custom))
  assert.ok(page.headers.get('Content-Security-Policy').includes('https://app.aio.tech'))
  assert.ok(page.headers.get('Content-Security-Policy').includes('https://cloud.adspower.com/dashboard/'))
  const guest=await call('owner','/client')
  assert.ok(!guest.headers.get('Content-Security-Policy').includes('adspower.com'))
  assert.ok(!guest.headers.get('Content-Security-Policy').includes('https://app.aio.tech'))
  assert.ok(!guest.headers.get('Content-Security-Policy').includes('wss://relay.walletconnect.org'))
  await save(f,'wallet',{TEAM_REOWN_PROJECT_ID:'a'.repeat(32)})
  assert.ok((await call('finance','/crm?view=wallets')).headers.get('Content-Security-Policy').includes('wss://relay.walletconnect.org'))
})

test('Only optional service grants use a scoped callback. No second login, cookies or session headers can cross seats',async t=>{
  const f=await fixture()
  t.after(f.close)
  await f.all()
  const {request,call}=f
  await request('owner',enroll,{confirm:true,proof})
  const google={TEAM_GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',TEAM_GOOGLE_CLIENT_SECRET:randomUUID(),TEAM_GOOGLE_DOMAIN:'fixture.example.org',TEAM_GOOGLE_OWNER_EMAIL:'boss@fixture.example.org'}
  await save(f,'google',google)
  await save(f,'slack',{BOS_SLACK_TEAM_ID:'T12345',BOS_SLACK_CLIENT_ID:'12345.12345',BOS_SLACK_CLIENT_SECRET:'A'.repeat(32)})
  for(const provider of ['chatgpt','google','apple','openai']){
    for(const purpose of ['login','link'])await request('owner',path,{provider,purpose,tab:''},403)
  }
  for(const [provider,purpose] of [['google','calendar'],['google','mail'],['google','docs'],['slack','messages']]){
    const r=await call('owner',path,{provider,purpose,tab:''},{Cookie:'private=never-forward; __Host-leadgen_session=invalid'})
    assert.equal(r.status,200)
    const url=new URL((await r.json()).url)
    const state=url.searchParams.get('state')
    assert.equal(url.origin,provider==='google'?'https://accounts.google.com':'https://slack.com')
    if(provider==='google')assert.equal(url.searchParams.get('code_challenge_method'),'S256')
    assert.ok(!url.href.includes(google.TEAM_GOOGLE_CLIENT_SECRET))
    const line=r.headers.get('Set-Cookie')
    assert.match(line,/^__Host-bos-consent-[\w-]{16}=1\.[A-Za-z0-9_.-]+; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=600$/)
    assert.ok(!r.headers.has('X-bOS-Consent'))
    const query='/team-auth/'+provider+'?state='+state+'&error=access_denied'
    const Cookie=line.split(';')[0]
    const denied='/crm?view=profile&connect=denied'
    for(const opts of [['buyer',Cookie],['owner',''],['owner',Cookie+'; '+Cookie]]){
      assert.equal((await call(opts[0],query,undefined,{Cookie:opts[1]})).headers.get('Location'),denied)
    }
    const cb=await call('owner',query,undefined,{Cookie})
    assert.equal(cb.status,303)
    assert.match(cb.headers.get('Set-Cookie'),/Max-Age=0$/)
    assert.equal(cb.headers.get('Location'),provider==='google'?'/crm?view='+purpose+'&connect=denied':'/crm?view=chat&mode=slack&slack=denied')
    if(provider==='google')assert.equal((await call('owner',query,undefined,{Cookie})).headers.get('Location'),denied)
  }
})
