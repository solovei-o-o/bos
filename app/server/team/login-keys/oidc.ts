import {createHash} from 'node:crypto'
import {importPKCS8,SignJWT,createLocalJWKSet,jwtVerify,type JSONWebKeySet} from 'jose'
import {z} from 'zod'
import {resolveSiteActor} from '../../accounts.ts'
import {deniedResponse,privateHeaders} from '../../identity.ts'
import {forbidden,memberKey,parse,sha,type TeamEnv} from '../access.ts'
import {cookie,cookieValue,teamCookie} from '../session.ts'
import {providerJson,providerOptions} from '../provider.ts'
import {seal,unpack} from '../sealed.ts'
import {enroll,find,type KeyRow,idFor,loginAs,random,stamp,stepUp,supported} from './keys.ts'

type Kind='apple'|'openai'
const apple='https://appleid.apple.com',openai='https://auth.openai.com'
export const isFederated=(p:string):p is Kind=>p==='apple'||p==='openai'
const id=(env:TeamEnv,p:Kind)=>p==='apple'?env.BOS_APPLE_SERVICE_ID!:env.BOS_OPENAI_CLIENT_ID!
const identifier=(env:TeamEnv,p:Kind)=>JSON.stringify([p==='apple'?apple:openai,id(env,p)])
const method=(env:TeamEnv)=>env.BOS_OPENAI_AUTH_METHOD||(env.BOS_OPENAI_CLIENT_SECRET?'client_secret_basic':'none')
export function enabled(env:TeamEnv,url:URL){
  const ready=supported(env,url)
  const loginApple=ready&&url.hostname.includes('.')&&/^[a-zA-Z0-9.-]{3,255}$/.test(env.BOS_APPLE_SERVICE_ID??'')&&
    [env.BOS_APPLE_TEAM_ID,env.BOS_APPLE_KEY_ID].every(v=>/^[A-Z0-9]{10}$/.test(v??''))&&
    (env.BOS_APPLE_KEY??'').includes('-----BEGIN PRIVATE KEY-----')
  const loginOpenAI=ready&&!env.TEAM_CHATGPT_SITE&&/^[\w.-]{4,255}$/.test(env.BOS_OPENAI_CLIENT_ID??'')&&
    (method(env)==='none'?!env.BOS_OPENAI_CLIENT_SECRET:
      ['client_secret_post','client_secret_basic'].includes(method(env))&&!!env.BOS_OPENAI_CLIENT_SECRET)
  return {...loginApple&&{apple:true},...loginOpenAI&&{openai:true}}
}
const validators={
  apple:z.object({issuer:z.literal(apple),authorization_endpoint:z.literal(apple+'/auth/authorize'),
    token_endpoint:z.literal(apple+'/auth/token'),jwks_uri:z.literal(apple+'/auth/keys')}),
  openai:z.object({issuer:z.literal(openai),authorization_endpoint:z.literal(openai+'/api/accounts/authorize'),
    token_endpoint:z.literal(openai+'/api/accounts/oauth/token'),jwks_uri:z.literal(openai+'/.well-known/jwks.json')})
}
async function call(endpoint:string,init:RequestInit={}){
  return providerJson(await fetch(endpoint,{...providerOptions,...init,signal:AbortSignal.timeout(11000)}),96_000)
}
async function discover(p:Kind){
  const host=p==='apple'?apple:openai
  // Exact HTTPS endpoints, no automatic redirects or token delivery to
  // user-provided hosts or a changed discovery endpoint.
  return validators[p].parse(await call(host+'/.well-known/openid-configuration'))
}
const callback=(url:URL,p:Kind)=>url.origin+'/team-auth/'+p
const stateName=(v:string)=>'__Host-yud-'+v.slice(0,16)
const aad=(env:TeamEnv,p:Kind,url:URL,state:string)=>['link/oidc/v1',identifier(env,p),url.origin,state]
export async function beginFederated(req:Request,env:TeamEnv,p:Kind,purpose:'link'|'login',tab:string,inviteDigest?:string){
  const db=env.DB!,url=new URL(req.url)
  if(!enabled(env,url)[p])throw forbidden()
  const data=await discover(p)
  const state=random(),browser=random(),nonce=random(),verifier=random()
  let member=null,session=null,identity=null
  if(inviteDigest){
    if(p!=='openai'||purpose!=='login'||tab||!/^[0-9a-f]{64}$/.test(inviteDigest))throw forbidden()
    member='@invited'
    session=inviteDigest
  }
  if(purpose==='link'){
    const actor=await resolveSiteActor(req,env)
    await stepUp(req,db,actor)
    member=memberKey(actor)
    session=sha(cookieValue(req,teamCookie))
    identity=stamp(actor)
  }
  const encrypted=seal(env,aad(env,p,url,state),JSON.stringify({verifier,nonce,identity,tab,purpose,member,session}))
  await db.batch([
    db.prepare('DELETE FROM lg_team_login_state WHERE state IN (SELECT state FROM lg_team_login_state WHERE expires<=? LIMIT 100)').bind(Date.now()),
    db.prepare(`INSERT INTO lg_team_login_state(state,origin,tab,browser,verifier,nonce,provider,purpose,member_id,session,expires)
      VALUES(?,?,?,?,?,'sealed',?,?,?,?,?)`).bind(sha(state),url.origin,tab,sha(browser),encrypted,p,purpose,member,session,Date.now()+360000)
  ])
  const params=new URLSearchParams({client_id:id(env,p),redirect_uri:callback(url,p),response_type:'code',response_mode:'query',state,nonce})
  // No Apple contact scopes. A private relay email is never a workspace
  // identifier. SIWC requests an identity only, no model or offline scopes.
  if(p==='openai'){
    params.set('scope','openid profile email')
    params.set('code_challenge',createHash('sha256').update(verifier).digest('base64url'))
    params.set('code_challenge_method','S256')
  }
  return Response.json({url:data.authorization_endpoint+'?'+params},{headers:{...privateHeaders,'Set-Cookie':cookie(stateName(state),browser,360)}})
}
async function appleSecret(env:TeamEnv){
  const key=await importPKCS8(env.BOS_APPLE_KEY!.replace(/\\n/g,'\n'),'ES256')
  const at=Math.floor(Date.now()/1000)
  return new SignJWT({}).setProtectedHeader({alg:'ES256',kid:env.BOS_APPLE_KEY_ID!})
    .setIssuer(env.BOS_APPLE_TEAM_ID!).setAudience(apple).setSubject(id(env,'apple')).setIssuedAt(at).setExpirationTime(at+240).sign(key)
}
const encode=(value:string)=>new URLSearchParams({v:value}).toString().slice(2)
async function identity(env:TeamEnv,url:URL,p:Kind,code:string,verifier:string,nonce:string){
  const data=await discover(p),client=id(env,p)
  const headers=new Headers({'Content-Type':'application/x-www-form-urlencoded'})
  const body=new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:callback(url,p),client_id:client})
  if(p==='apple')body.set('client_secret',await appleSecret(env))
  else{
    body.set('code_verifier',verifier)
    if(method(env)==='client_secret_basic')headers.set('Authorization','Basic '+Buffer.from(encode(client)+':'+encode(env.BOS_OPENAI_CLIENT_SECRET!)).toString('base64'))
    else if(method(env)==='client_secret_post')body.set('client_secret',env.BOS_OPENAI_CLIENT_SECRET!)
  }
  const {id_token}=z.object({id_token:z.string().max(20000)}).parse(await call(data.token_endpoint,{method:'POST',headers,body}))
  const keys=await call(data.jwks_uri) as JSONWebKeySet
  const {payload}=await jwtVerify(id_token,createLocalJWKSet(keys),{
    issuer:data.issuer,audience:client,algorithms:['RS256'],requiredClaims:['exp','iat','sub','nonce'],maxTokenAge:600,clockTolerance:10
  })
  if(!payload.sub||payload.sub.length>512||payload.nonce!==nonce||payload.azp!==undefined&&payload.azp!==client||
    Array.isArray(payload.aud)&&payload.aud.length>1&&payload.azp!==client)throw forbidden()
  return {sub:payload.sub,email:payload.email_verified===true&&typeof payload.email==='string'?payload.email.trim().toLowerCase():null}
}
type Row={verifier:string;purpose:string;member_id:string|null;session:string|null;tab:string}
type Join=(hash:string,verifiedEmail:string,reference:string,rp:string)=>{key:KeyRow;home:string}
export async function finishFederated(req:Request,env:TeamEnv,p:Kind,join?:Join){
  const url=new URL(req.url),db=env.DB!
  const state=url.searchParams.get('state')??'',name=stateName(state)
  if(req.method!=='GET'||!enabled(env,url)[p]||!/^[\w-]{43}$/.test(state)||url.searchParams.getAll('state').length!==1)return deniedResponse(forbidden())
  const redirect=(path:string,auth?:string)=>{
    const headers=new Headers({...privateHeaders,Location:path,'Referrer-Policy':'no-referrer'})
    headers.append('Set-Cookie',cookie(name,'',0))
    if(auth)headers.append('Set-Cookie',auth)
    return new Response(null,{status:303,headers})
  }
  let profile=''
  try{
    const browser=cookieValue(req,name)
    if(!browser)throw forbidden()
    const record=await db.prepare(`DELETE FROM lg_team_login_state WHERE state=? AND origin=? AND provider=? AND browser=?
      AND expires>? RETURNING verifier,purpose,member_id,session,tab`)
      .bind(sha(state),url.origin,p,sha(browser),Date.now()).first<Row>()
    if(!record)throw forbidden()
    const flow=parse(z.object({purpose:z.enum(['login','link']),tab:z.string(),verifier:z.string(),nonce:z.string(),
      member:z.string().nullable(),session:z.string().nullable(),identity:z.string().nullable()}),
      JSON.parse(unpack(env,aad(env,p,url,state),record.verifier)))
    if(flow.tab!==record.tab||flow.purpose!==record.purpose||flow.member!==record.member_id||flow.session!==record.session)throw forbidden()
    const code=url.searchParams.get('code')
    const checked=async()=>{
      const token=cookieValue(req,teamCookie+(flow.tab?'-'+flow.tab:''))
      if(!token||sha(token)!==flow.session)throw forbidden()
      const check=new Request(url.origin+'/api/team/identity',{headers:{cookie:teamCookie+'='+token}})
      if(env.BOS_VERIFY_SESSION&&!await env.BOS_VERIFY_SESSION(check))throw forbidden()
      const actor=await resolveSiteActor(check,env)
      if(stamp(actor)!==flow.identity||memberKey(actor)!==flow.member)throw forbidden()
      await stepUp(check,db,actor)
      profile=actor.role==='supervisor'?'/supervisor?account=1':'/crm?view=profile&pane=links'
      return actor
    }
    if(flow.purpose==='link')await checked()
    if(!code||code.length>4096||url.searchParams.has('error')||url.searchParams.getAll('code').length!==1)throw forbidden()
    const {sub,email}=await identity(env,url,p,code,flow.verifier,flow.nonce)
    const ref=identifier(env,p)
    if(flow.purpose==='login'&&flow.member==='@invited'){
      if(!join||p!=='openai'||!email||!flow.session||flow.tab)throw forbidden()
      const {key,home}=join(flow.session,email,idFor(env,p,ref,sub),ref)
      return redirect(home,await loginAs(env,key,0))
    }
    if(flow.purpose==='link'){
      const a=await checked()
      await enroll(env,a,p,idFor(env,p,ref,sub),{label:p==='apple'?'Apple':'ChatGPT',rp:ref})
      return redirect(profile+'&linked='+p)
    }
    const {row}=await find(env,p,ref,sub)
    return redirect('/crm',await loginAs(env,row,0,flow.tab))
  }catch{return redirect(profile?profile+'&connect=denied':'/crm?signin=denied')}
}
