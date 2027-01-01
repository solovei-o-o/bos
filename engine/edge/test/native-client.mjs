// Synthetic native authorization client shared by the API and browser tests.
import {strict as assert} from 'node:assert'
import {randomBytes,createHash} from 'node:crypto'
import {response} from './dot-client.mjs'
import {edgeHost} from './harness.mjs'

const path='/api/bos/dot-live'
const random=()=>randomBytes(32).toString('base64url')
const local='http://127.0.0.1:55372/callback'
const app={client_name:'Codex',application_type:'native',redirect_uris:[local],grant_types:['authorization_code','refresh_token'],
  response_types:['code'],scope:'focus:read offline_access',token_endpoint_auth_method:'none'}
const register=(f,data=app)=>f.mf.dispatchFetch(edgeHost+'/oauth/register',{method:'POST',
  headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
const signed=async (f,armed=false)=>{
  const opened=await f.request('owner',path,{op:armed?'codex-status':'codex-open'})
  assert.equal(opened.connected,false)
  assert.ok(opened.pending>Date.now()&&opened.pending<=Date.now()+600000)
  const client=await response(await register(f),201)
  const verifier=random(),state=random()
  const data=new URLSearchParams({response_type:'code',client_id:client.client_id,redirect_uri:local,scope:app.scope,
    resource:edgeHost+'/mcp',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'})
  const start=(request=data)=>f.mf.dispatchFetch(edgeHost+'/authorize?'+request,{redirect:'manual'})
  const login=await start()
  assert.equal(login.status,303)
  const ref=new URL(login.headers.get('location')).searchParams.get('connectDot')
  const cookie=login.headers.get('set-cookie').split(';')[0]
  assert.ok(ref&&cookie)
  return {ref,state,verifier,client,start,url:login.headers.get('location'),async finish(redirect){
    const next=redirect||(await f.request('owner',path,{op:'allow',ref,local:true})).next
    assert.equal(new URL(next).origin,edgeHost)
    return f.mf.dispatchFetch(next,{headers:{Cookie:cookie},redirect:'manual'})
  }}
}
const token=(f,params)=>f.mf.dispatchFetch(edgeHost+'/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(params)})
const native=async(f,flow,redirect)=>{
  const done=await flow.finish(redirect)
  assert.equal(done.status,303)
  const target=new URL(done.headers.get('location'))
  assert.equal(target.searchParams.get('iss'),edgeHost)
  assert.equal(target.origin+target.pathname,local)
  assert.equal(target.searchParams.get('state'),flow.state)
  const grant=await response(await token(f,{grant_type:'authorization_code',code_verifier:flow.verifier,
    redirect_uri:local,code:target.searchParams.get('code'),client_id:flow.client.client_id,resource:edgeHost+'/mcp'}))
  assert.ok(grant.access_token&&grant.refresh_token)
  const access=await response(await token(f,{grant_type:'refresh_token',refresh_token:grant.refresh_token,client_id:flow.client.client_id}))
  return (method,params={})=>f.mf.dispatchFetch(edgeHost+'/mcp',{method:'POST',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+access.access_token},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})
}

export {path,local,app,register,signed,native}
