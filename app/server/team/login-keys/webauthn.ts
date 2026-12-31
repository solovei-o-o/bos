import {createHmac,timingSafeEqual} from 'node:crypto'
import {generateAuthenticationOptions,generateRegistrationOptions,verifyAuthenticationResponse,verifyRegistrationResponse,
  type AuthenticationResponseJSON,type RegistrationResponseJSON} from '@simplewebauthn/server'
import {z} from 'zod'
import {enabled} from './oidc.ts'
import {authorizeMutation,boundMutationBody,privateHeaders} from '../../identity.ts'
import {validTab} from '../../../lib/tab-session.ts'
import type {ResolvedSiteActor} from '../../accounts.ts'
import {fail,forbidden,input,line,parse,sha,type TeamEnv} from '../access.ts'
import {cookie,cookieValue,teamDigest} from '../session.ts'
import {authenticate,seal,unpack} from '../sealed.ts'
import {denial,digest,enroll,find,idFor,list,loginAs,random,recent,remove,stamp,stepUp,supported} from './keys.ts'

const algorithms=[-7,-8]
const duration=120_000
const raw=z.string().regex(/^[A-Za-z0-9_-]+$/).min(1).max(32768)
const base={id:raw.max(1400),rawId:raw.max(1400),type:z.literal('public-key'),
  clientExtensionResults:z.record(z.string(),z.unknown()).default({})}
const sign=z.object({...base,response:z.object({clientDataJSON:raw,authenticatorData:raw,signature:raw,userHandle:raw.max(86)})})
const create=z.object({...base,response:z.object({clientDataJSON:raw,attestationObject:raw})})
const tab=z.string().refine(s=>!s||validTab(s))
const proof=z.string().regex(/^\d{13}\.[\w-]{43}$/)
const language=z.enum(['en','uk','ru','he']).optional()
const requests=z.discriminatedUnion('action',[
  z.object({action:z.literal('start'),label:line(60),language}).strict(),
  z.object({action:z.literal('finish'),label:line(60),nonce:proof,credential:create}).strict(),
  z.object({action:z.literal('remove'),id:z.uuid()}).strict()
])
function challenge(env:TeamEnv,fields:string[]){
  const secret=env.BOS_KEY_SECRET??env.ASTRA_DATA_KEY!
  return createHmac('sha256',Buffer.from(secret,'hex')).update(JSON.stringify(['bOS WebAuthn v1',...fields])).digest()
}
async function consume(db:D1Database,value:Buffer,nonce:string){
  const time=Number(nonce.split('.')[0]),now=Date.now()
  if(!Number.isSafeInteger(time)||time>now+3_000||time+duration<now)throw denial()
  const [,v]=await db.batch([
    db.prepare('DELETE FROM lg_bos_key_challenges WHERE hash IN (SELECT hash FROM lg_bos_key_challenges WHERE expires<? LIMIT 50)').bind(now),
    db.prepare('INSERT INTO lg_bos_key_challenges(hash,expires) VALUES(?,?) ON CONFLICT DO NOTHING').bind(sha(value.toString('hex')),time+duration+10000)
  ])
  if(!v.meta.changes)throw denial()
}
const realm=(env:TeamEnv)=>env.ASTRA_OFFICE_SOURCE===false?'C':'W'
function handle(env:TeamEnv,actor:ResolvedSiteActor,rp:string){
  return Buffer.concat([Buffer.from(realm(env)),Buffer.from(authenticate(env,['key-handle',actor.workspaceId,rp],stamp(actor)),'hex').subarray(0,31)])
}
function checkClient(client:string){
  const c=parse(z.object({crossOrigin:z.literal(false).optional(),topOrigin:z.never().optional()}),JSON.parse(Buffer.from(client,'base64url').toString()))
  if(c.crossOrigin)throw denial()
}
const issue=()=>Date.now()+'.'+random()
const name=(state:string)=>'__Host-yud-'+state.slice(0,16)
// A WKWebView without an associated domain uses the system browser's
// authentication sheet. The browser receives only the authenticator options.
// It cannot sign in or enroll a credential without the initiating session.
export const share='/api/team/auth/passkey/open'
const relayEnv=(env:TeamEnv)=>({ASTRA_DATA_KEY:env.BOS_KEY_SECRET||env.ASTRA_DATA_KEY})
const relayScope=(origin:string)=>['passkey','sheet/v1',origin]
function relay(env:TeamEnv,url:URL,lang:z.infer<typeof language>,kind:'get'|'create',options:unknown){
  if(!lang)return {}
  const key=random()
  const value=JSON.stringify({key,options,kind,nonce:issue()})
  const ticket=seal(relayEnv(env),relayScope(url.origin),value)
  return {relay:{ticket,key,lang}}
}
export const begin='/api/team/auth/passkey/begin',finish='/api/team/auth/passkey/finish'
export async function authenticateKey(request:Request,env:TeamEnv){
  const url=new URL(request.url),db=env.DB
  if(request.method!=='POST'||!db||!supported(env,url))throw forbidden()
  authorizeMutation(request,env,65536)
  const req=await boundMutationBody(request,65536)
  if(url.pathname===share){
    const {ticket}=await input(req,z.object({ticket:z.string().regex(/^ym1\.[A-Za-z0-9_-]{48,38000}$/)}).strict())
    try{
      const data=JSON.parse(unpack(relayEnv(env),relayScope(url.origin),ticket))
      await consume(db,challenge(env,['sheet',url.origin,ticket]),data.nonce)
      return Response.json({kind:data.kind,key:data.key,options:data.options},{headers:privateHeaders})
    }catch{throw denial()}
  }
  if(url.pathname===begin){
    const p=await input(req,z.object({tab,language}).strict())
    const nonce=issue(),key=challenge(env,['get',url.origin,p.tab,nonce])
    const options=await generateAuthenticationOptions({rpID:url.hostname,userVerification:'required',challenge:new Uint8Array(key),timeout:100000})
    return Response.json({options,...relay(env,url,p.language,'get',options)},{headers:{...privateHeaders,'Set-Cookie':cookie(name(options.challenge),nonce,120)}})
  }
  const p=await input(req,z.object({tab,credential:sign}).strict())
  const state=url.searchParams.get('state')??''
  if(!/^[\w-]{43}$/.test(state)||url.searchParams.getAll('state').length!==1)throw denial()
  const nonce=cookieValue(req,name(state))
  if(!proof.safeParse(nonce).success)throw denial()
  const key=challenge(env,['get',url.origin,p.tab,nonce])
  if(!timingSafeEqual(Buffer.from(state),Buffer.from(key.toString('base64url'))))throw denial()
  await consume(db,key,nonce)
  let session:string
  try{
    const v=p.credential
    if(v.id!==v.rawId||!v.response.userHandle)throw denial()
    checkClient(v.response.clientDataJSON)
    const {row,data}=await find(env,'passkey',url.hostname,v.id)
    const c=data.credential
    if(!c||c.id!==v.id||c.handle!==v.response.userHandle||Buffer.from(c.handle,'base64url')[0]!==realm(env).charCodeAt(0))throw denial()
    const check=await verifyAuthenticationResponse({response:v as AuthenticationResponseJSON,expectedChallenge:state,
      expectedOrigin:url.origin,expectedRPID:url.hostname,requireUserVerification:true,
      credential:{id:c.id,publicKey:new Uint8Array(Buffer.from(c.publicKey,'base64url')),counter:row.counter}})
    if(!check.verified||!check.authenticationInfo.userVerified||
      (check.authenticationInfo.credentialDeviceType==='multiDevice')!==c.multi)throw denial()
    session=await loginAs(env,row,check.authenticationInfo.newCounter)
  }catch{throw denial()}
  const headers=new Headers(privateHeaders)
  headers.append('Set-Cookie',session)
  headers.append('Set-Cookie',cookie(name(state),'',0))
  return Response.json({ok:true},{headers})
}
async function status(req:Request,env:TeamEnv,a:ResolvedSiteActor,url:URL){
  const domain=url.hostname
  if(!supported(env,url)||a.mobileGrant)return {enabled:false as const}
  const db=env.DB!
  const active=await db.prepare('SELECT subject FROM lg_team_sessions WHERE hash=? AND expires>?')
    .bind(teamDigest(req)??'',Date.now()).first<string>('subject')
  const keys=(await list(env,a)).map(k=>({id:k.id,provider:k.provider,active:k.id===active,label:k.data.label,
    domain:k.provider==='passkey'?k.data.rp:'',created:k.created_at,lastUse:k.last_use,multi:k.data.credential?.multi}))
  const fresh=await recent(req,db,a)
  await a.validate(db)
  return {enabled:true as const,domain,keys,fresh,services:enabled(env,url),
    ...a.appRole==='owner'&&env.BOS_ICLOUD_OWNER_EMAIL?{icloud:env.BOS_ICLOUD_OWNER_EMAIL}:undefined}
}
export type KeyInfo=Awaited<ReturnType<typeof status>>
export async function manageKeys(req:Request,env:TeamEnv,a:ResolvedSiteActor){
  const url=new URL(req.url),db=env.DB!
  if(req.method==='GET')return status(req,env,a,url)
  if(!supported(env,url)||a.mobileGrant)throw forbidden()
  authorizeMutation(req,env,65536)
  const p=await input(await boundMutationBody(req,65536),requests)
  if(p.action==='remove')return remove(req,env,a,p.id)
  await stepUp(req,db,a)
  const userID=handle(env,a,url.hostname)
  const nonce=p.action==='start'?issue():p.nonce
  const key=challenge(env,['create',url.origin,digest(req),stamp(a),p.label,nonce,userID.toString('base64url')])
  if(p.action==='start'){
    const existing=await list(env,a)
    const excludeCredentials=existing.flatMap(k=>k.data.rp===url.hostname&&k.data.credential?[{id:k.data.credential.id}]:[])
    if(excludeCredentials.length>=12)throw fail(409,'maximum','Видаліть невикористаний ключ, щоб додати новий.')
    const options=await generateRegistrationOptions({rpName:'Workspace bOS',rpID:url.hostname,userID:new Uint8Array(userID),
      userName:a.label||p.label,userDisplayName:a.label||p.label,timeout:100000,challenge:new Uint8Array(key),attestationType:'none',
      authenticatorSelection:{residentKey:'required',requireResidentKey:true,userVerification:'required'},supportedAlgorithmIDs:algorithms,excludeCredentials})
    return {options,nonce,...relay(env,url,p.language,'create',options)}
  }
  try{
    const v=p.credential
    if(v.id!==v.rawId)throw forbidden()
    checkClient(v.response.clientDataJSON)
    const check=await verifyRegistrationResponse({response:v as RegistrationResponseJSON,expectedChallenge:key.toString('base64url'),
      expectedOrigin:url.origin,expectedRPID:url.hostname,requireUserPresence:true,requireUserVerification:true,supportedAlgorithmIDs:algorithms})
    if(!check.verified||!check.registrationInfo.userVerified||check.registrationInfo.credential.id!==v.id)throw forbidden()
    await consume(db,key,nonce)
    const {credential,credentialBackedUp,credentialDeviceType}=check.registrationInfo
    const id=await enroll(env,a,'passkey',idFor(env,'passkey',url.hostname,v.id),{label:p.label,rp:url.hostname,
      credential:{handle:userID.toString('base64url'),id:credential.id,publicKey:Buffer.from(credential.publicKey).toString('base64url'),
        multi:credentialDeviceType==='multiDevice',backed:credentialBackedUp}},credential.counter)
    return {ok:true,id}
  }catch{throw fail(409,'passkey','Не вдалося підтвердити ключ. Спробуйте знову.')}
}
