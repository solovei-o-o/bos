import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {nativeStart,nativeReturn,marker} from '../dist/runtime/native.mjs'
import {tenant} from './tenant.mjs'
test('Native callback pins exact origin, state, provider and purpose. Browser sheet has no workspace session.',async()=>{
  const env={ASTRA_DATA_KEY:randomBytes(32).toString('hex')},site='https://staff.example.test'
  const flow=async(provider='https://accounts.google.com/o/oauth2/v2/auth',kind='google',host=site)=>{
    const state=randomBytes(32).toString('base64url')
    const url=provider+'?'+new URLSearchParams({state,redirect_uri:host+'/team-auth/'+kind})
    const start=new Request(site+'/api/team/auth/start',{headers:{'User-Agent':marker}})
    return {state,url,r:await nativeStart(start,Response.json({url},{headers:{'Set-Cookie':'TEST=example; HttpOnly; Secure'}}),env)}
  }
  const google='https://accounts.google.com/o/oauth2/v2/auth'
  assert.equal((await flow(google,'apple')).r.status,403)
  assert.equal((await flow(google,'google','https://fake.test')).r.status,403)
  assert.equal((await flow('https://fake.test/authorize')).r.status,403)
  for(const [base,p] of [[google,'google'],['https://appleid.apple.com/auth/authorize','apple'],
    ['https://slack.com/oauth/v2/authorize','slack'],['https://auth.openai.com/api/accounts/authorize','openai']]){
    const {state,url,r}=await flow(base,p)
    assert.equal(r.status,200)
    assert.match(r.headers.get('set-cookie'),/HttpOnly/)
    const {url:handoff}=await r.json()
    assert.ok(!handoff.includes(state)&&!handoff.includes('TEST'))
    const get=(u,cookie='')=>nativeReturn(new Request(u,{headers:{cookie}}),env)
    assert.equal(get(handoff.replace(site,'https://fake.test')).status,403)
    assert.equal(get(handoff+'xx').status,403)
    const open=get(handoff),cookie=open.headers.get('set-cookie').split(';')[0]
    assert.equal(open.headers.get('location'),url)
    assert.ok(!cookie.includes('TEST'))
    const path='/team-auth/'+p+'?state='+state
    const finish=site+path+'&code=TEST'
    assert.equal(get(finish),null)
    assert.equal(get(finish+'&state='+state,cookie).status,403)
    assert.equal(get(finish+'&code=duplicate',cookie).status,403)
    assert.equal(get(finish,cookie+'A').status,403)
    assert.equal(get(finish,cookie).headers.get('location'),'workspaceboslocal://login'+path+'&code=TEST')
  }
})
test('Loopback desktop does not offer an external auth sheet that cannot verify a private certificate',async t=>{
  const a=await tenant(t,{},'localhost')
  const query='/api/team/auth/options'
  assert.equal((await a.query(query)).data.passkey,true)
  assert.equal((await a.query(query,{headers:{'User-Agent':marker}})).data.passkey,undefined)
})
