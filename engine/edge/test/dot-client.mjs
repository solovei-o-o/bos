import {strict as assert} from 'node:assert'
import {randomBytes,createHash} from 'node:crypto'
import {edgeHost} from './harness.mjs'

const fallback='https://chatgpt.com/connector_platform_oauth_redirect'
const path='/api/bos/dot-live'
const random=()=>randomBytes(32).toString('base64url')
export async function response(r,status=200){
 const raw=await r.text()
 if(r.status!==status)throw Error('HTTP '+r.status+' instead of '+status+' '+raw.slice(0,200))
 return raw?JSON.parse(raw):{}
}
export async function connect(f,who='owner',callback=fallback,alreadyEnrolled=false,assist=false){
 const dispatch=(route,init)=>f.mf.dispatchFetch(edgeHost+route,init)
 const reg=uri=>dispatch('/oauth/register',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({client_name:'ChatGPT',redirect_uris:[uri],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']})})
 const info=await response(await dispatch('/.well-known/oauth-protected-resource/mcp'))
 assert.equal(info.resource,edgeHost+'/mcp')
 const discovery=await response(await dispatch('/.well-known/oauth-authorization-server'))
 assert.equal(discovery.authorization_response_iss_parameter_supported,true)
 assert.equal(discovery.issuer,edgeHost)
 assert.equal(discovery.registration_endpoint,edgeHost+'/oauth/register')
 if(!alreadyEnrolled)assert.equal((await reg(callback)).status,400)
 assert.equal((await f.call('buyer',path,{op:'enroll'})).status,403)
 assert.equal((await f.request('owner',path,{op:'enroll'})).endpoint,info.resource)
 assert.equal((await reg('https://example.test/')).status,400)
 const c=await response(await reg(callback),201)
 const verifier=random(),state=random()
 const data=new URLSearchParams({response_type:'code',client_id:c.client_id,redirect_uri:callback,scope:assist?'focus:read dot:assist offline_access':'focus:read offline_access',
   state,resource:info.resource,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'})
 const login=await dispatch('/authorize?'+data,{redirect:'manual'})
 assert.equal(login.status,303)
 const ref=new URL(login.headers.get('location')).searchParams.get('connectDot')
 const cookie=login.headers.get('set-cookie').split(';')[0]
 assert.ok(ref&&cookie)
 const details=await f.request(who,path,{op:'inspect',ref})
 const extra=assist?{assist:true}:{}
 assert.deepEqual(details,{name:'ChatGPT',host:'chatgpt.com',scope:'focus:read',...extra})
 // A cached read-only consent screen must not issue an expanded token.
 assert.equal((await f.call(who,path,{op:'allow',ref,...(assist?{}:{assist:true})})).status,403)
 const {next}=await f.request(who,path,{op:'allow',ref,...extra})
 assert.equal((await f.mf.dispatchFetch(next)).status,403)
 const finish=()=>f.mf.dispatchFetch(next,{headers:{Cookie:cookie},redirect:'manual'})
 const done=await finish()
 assert.equal(done.status,303)
 assert.equal((await finish()).status,403)
 const target=new URL(done.headers.get('location'))
 assert.equal(target.searchParams.get('iss'),discovery.issuer)
 assert.equal(target.origin+target.pathname,callback)
 assert.equal(target.searchParams.get('state'),state)
 const exchange=async init=>dispatch('/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:c.client_id,...init}).toString()})
 const token=await response(await exchange({grant_type:'authorization_code',code_verifier:verifier,redirect_uri:callback,code:target.searchParams.get('code')}))
 assert.ok(token.access_token&&token.refresh_token)
 const access=await response(await exchange({grant_type:'refresh_token',refresh_token:token.refresh_token}))
 const call=(method,params,accept='application/json')=>dispatch('/mcp',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+access.access_token,Accept:accept},
   body:JSON.stringify({method,jsonrpc:'2.0',id:10,params})})
 return call
}
