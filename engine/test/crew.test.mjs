import test from 'node:test'
import assert from 'node:assert/strict'
import {rooms,id} from './rooms.mjs'
async function setup(t){
  const {a,owner,member}=await rooms(t)
  const call=async(person,body,status=200)=>{
    const r=await a.query('/api/bos/crew',{headers:{cookie:person.cookie},body})
    assert.equal(r.status,status,[r.data?.code,r.status,body?.action])
    return r.data
  }
  const join=async(body,status=200)=>{
    const r=await a.query('/api/bos/crew-join',{body})
    assert.equal(r.status,status,[r.data?.code,r.status,body.action])
    return r.data
  }
  const open=async(login,password,status=200)=>{
    const r=await a.query('/api/leadgen/auth/login',{body:{login,password}})
    assert.equal(r.status,status,r.data?.code)
    return {cookie:r.cookie}
  }
  const invite=async(track='meta',login='sam@example.test')=>{
    const o=(await call(owner)).options.find(x=>x.track===track)
    assert.ok(o,track)
    const input={action:'invite',track,project:o.project,source:o.source,name:'Sam TEST',login}
    const r=await call(owner,input)
    assert.equal(new URL(r.link).origin,a.origin)
    const token=new URL(r.link).hash.slice(1)
    assert.equal(token.length,43)
    return {id:r.id,token,input}
  }
  return {a,owner,member,call,invite,join,open}
}
test('An invite is single-use and owner-approved. Buyer can use only assigned ad channel, not Finance',async t=>{
  const {a,owner,call,invite,join,open}=await setup(t)
  const r=await invite(),{token,input}=r
  assert.equal((await join({action:'info',token})).track,'meta')
  assert.equal((await call(owner,input,409)).code,'seat_exists')
  assert.doesNotMatch(JSON.stringify(await call(owner)),new RegExp(token))
  const login=input.login,password=id(),credential={action:'claim',token,login,password}
  await join({...credential,login:'attacker@example.test'},403)
  await join({...credential,password:'SHORT'},422)
  await join({...credential,grant:'owner'},422)
  await join({token,action:'openai'},403)
  const result=await join(credential)
  await join(credential,404)
  assert.equal(a.db.prepare('SELECT count(*) n FROM lg_members WHERE id=?').get(r.id).n,0)
  const code=result.code
  assert.match(code,/^\d{8}$/)
  const activate={action:'activate',id:r.id,code}
  await call(owner,{...activate,code:code==='12345678'?'12345679':'12345678'},409)
  const ready=await call(owner,activate)
  assert.equal(ready.home,'/crm?view=aio')
  await call(owner,activate,404)
  const staff=await open(login,password)
  await call(staff,undefined,403)
  const get=path=>a.query(path,{headers:{cookie:staff.cookie}})
  assert.equal((await get('/api/bos/finance')).status,403)
  assert.equal((await get('/api/bos/finance?mine=1')).status,200)
  assert.equal((await get('/api/leadgen/buying/campaigns?channel=meta')).status,200)
  assert.equal((await get('/api/leadgen/buying/campaigns?channel=google')).status,403)
  assert.equal((await get('/api/bos/core')).data.owner,false)
  assert.equal((await get('/api/bos/core')).data.finance,undefined)
  assert.equal(a.db.prepare('SELECT COUNT(*) n FROM lg_buyer_channel_members WHERE member_id=?').get(r.id).n,1)
})
test('Cancellation, expiration, transfer and contact conflicts fail closed. Finance gets no traffic grant',async t=>{
  const {a,owner,call,invite,join,open}=await setup(t)
  let r=await invite('finance')
  await call(owner,{action:'revoke',id:r.id})
  await join({action:'info',token:r.token},404)
  r=await invite()
  a.db.prepare('UPDATE bos_crew_invites SET expires=1 WHERE id=?').run(r.id)
  await join({action:'info',token:r.token},404)
  r=await invite()
  a.db.prepare('UPDATE lg_sources SET active=0 WHERE id=?').run(r.input.source)
  await join({action:'info',token:r.token},404)
  await call(owner,{action:'revoke',id:r.id})
  r=await invite('finance')
  const {login}=r.input,password=id()
  const result=await join({action:'claim',token:r.token,login,password})
  const activate={action:'activate',id:r.id,code:result.code}
  const both=await Promise.all([1,2].map(()=>a.query('/api/bos/crew',{headers:{cookie:owner.cookie},body:activate})))
  assert.deepEqual(both.map(r=>r.status).sort(),[200,404])
  const finance=await open(login,password)
  assert.equal((await a.query('/api/bos/finance',{headers:{cookie:finance.cookie}})).status,200)
  assert.equal((await a.query('/api/leadgen/buying/campaigns?channel=meta',{headers:{cookie:finance.cookie}})).status,403)
  await call(owner,r.input,409)
  await call(owner,{...r.input,login:a.input.email},409)
  await call(owner,{...r.input,track:'owner',login:'test2@example.test'},422)
  assert.equal(a.db.prepare('SELECT COUNT(*) n FROM lg_members WHERE id=? AND app_role=?').get(r.id,'finance').n,1)
})

test('Verified OpenAI identity can claim exactly one invited email and project with PKCE (offline issuer)',async t=>{
  const {invite,a}=await setup(t)
  const {joinCrew,finishCrew}=await import('../dist/runtime/crew.mjs')
  const {generateKeyPairSync,createHash,createSign}=await import('node:crypto')
  const {token,id:seat,input}=await invite()
  const origin='https://workspace.example.test',provider='https://auth.openai.com',client='test-client'
  const env={...a.current.env,BOS_OPENAI_CLIENT_ID:client,BOS_OPENAI_AUTH_METHOD:'none',LEADGEN_CUSTOM_ORIGIN:origin}
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048})
  const jwk={...publicKey.export({format:'jwk'}),kid:'test-signature',use:'sig',alg:'RS256'}
  const json=v=>Buffer.from(JSON.stringify(v)).toString('base64url')
  const config={issuer:provider,authorization_endpoint:provider+'/api/accounts/authorize',
    token_endpoint:provider+'/api/accounts/oauth/token',jwks_uri:provider+'/.well-known/jwks.json'}
  const workspace=a.db.prepare('SELECT workspace_id FROM lg_owner_chatgpt_identity').get().workspace_id
  let claims,challenge,checked=0
  t.mock.method(globalThis,'fetch',async(url,o)=>{
    if(url===provider+'/.well-known/openid-configuration')return Response.json(config)
    if(url===config.jwks_uri)return Response.json({keys:[jwk]})
    assert.equal(url,config.token_endpoint)
    assert.equal(createHash('sha256').update(o.body.get('code_verifier')).digest('base64url'),challenge)
    checked++
    const now=Math.floor(Date.now()/1000)
    const data=json({alg:'RS256',kid:jwk.kid})+'.'+json({iss:provider,sub:'synthetic-sub',aud:client,iat:now,exp:now+300,...claims})
    return Response.json({id_token:data+'.'+createSign('RSA-SHA256').update(data).sign(privateKey).toString('base64url')})
  })
  const flow=async patch=>{
    const out=await joinCrew(new Request(origin+'/api/bos/crew-join',{method:'POST',headers:{origin},body:JSON.stringify({action:'openai',token})}),env,workspace)
    const url=new URL((await out.json()).url)
    assert.equal(url.searchParams.get('code_challenge_method'),'S256')
    assert.ok(!url.href.includes(input.login)&&!url.href.includes(token))
    challenge=url.searchParams.get('code_challenge')
    claims={email:input.login,email_verified:true,nonce:url.searchParams.get('nonce'),...patch}
    const state=url.searchParams.get('state'),cookie=out.headers.get('set-cookie').split(';')[0]
    const complete=()=>finishCrew(new Request(origin+'/team-auth/openai?code=sample&state='+state,{headers:{cookie}}),env,workspace)
    const response=await complete()
    assert.match((await complete()).headers.get('location'),/denied/)
    return response
  }
  for(const patch of [{email:'other@example.test'},{email_verified:false},{nonce:'unrelated'}]){
    assert.match((await flow(patch)).headers.get('location'),/denied/)
    assert.equal(a.db.prepare('SELECT COUNT(*) n FROM lg_members WHERE id=?').get(seat).n,0)
  }
  const response=await flow({})
  assert.equal(checked,4)
  assert.equal(response.headers.get('location'),'/crm?view=aio')
  const cookie=response.headers.getSetCookie().find(c=>c.includes('leadgen_session')).split(';')[0]
  assert.equal((await a.query('/api/leadgen/buying/campaigns?channel=meta',{headers:{cookie}})).status,200)
  assert.equal((await a.query('/api/bos/finance',{headers:{cookie}})).status,403)
  assert.equal(a.db.prepare('SELECT count(*) n FROM lg_password_credentials WHERE member_id=?').get(seat).n,0)
  assert.equal(a.db.prepare("SELECT count(*) n FROM lg_bos_login_keys WHERE seat=? AND provider='openai'").get(seat).n,1)
})

test('An invitation receipt discloses only its own activation and cannot replace a code, link or login',async t=>{
  const {a,owner,invite,join,call}=await setup(t)
  const issue=async login=>{
    const {id,token}=await invite('assistant',login)
    const claim=await join({action:'claim',login,password:id+'-test-password',token})
    assert.match(claim.ticket,/^[a-zA-Z0-9_-]{43}$/)
    assert.notEqual(claim.ticket,token)
    return {id,token,...claim}
  }
  const first=await issue('first@example.test'),second=await issue('second@example.test')
  const read=ticket=>join({action:'watch',ticket})
  assert.deepEqual(await read(first.ticket),{state:'waiting'})
  assert.deepEqual(await read(first.token),{state:'unavailable'})
  await join({action:'watch',ticket:first.ticket,id:second.id},422)
  await join({action:'watch',ticket:first.code},422)
  await join({action:'info',token:first.ticket},404)
  await call(owner,{action:'activate',id:first.id,code:first.ticket},422)
  assert.deepEqual(await read(first.ticket),{state:'waiting'})
  await call(owner,{action:'activate',id:first.id,code:first.code})
  assert.deepEqual(await read(second.ticket),{state:'waiting'})
  await call(owner,{action:'revoke',id:second.id})
  assert.deepEqual(await read(second.ticket),{state:'closed'})
  const result=await a.query('/api/bos/crew-join',{body:{action:'watch',ticket:first.ticket}})
  assert.equal(result.status,200)
  assert.ok(!result.cookie)
  assert.deepEqual(result.data,{state:'active'})
  assert.doesNotMatch(JSON.stringify(await call(owner)),new RegExp(first.ticket))
  const {claimStatus,watchClaim}=await import('../dist/runtime/invite-watch.mjs')
  const expire=watchClaim(a.db,'another',{id:first.id,expires:Date.now()-1})
  assert.equal(claimStatus(a.db,'another',expire),'unavailable')
  assert.equal(claimStatus(a.db,'other',first.ticket),'unavailable')
  assert.equal(claimStatus({},'other',first.ticket),'unavailable')
})
