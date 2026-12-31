import {randomBytes} from 'node:crypto'
import {z} from 'zod'
import {panelDestination,panelDocument} from '../../lib/native-window.ts'
import {destinations} from '../../lib/team-navigation.ts'
import {resolveSiteActor} from '../accounts.ts'
import {privateHeaders} from '../identity.ts'
import {passwordSessionDigest} from '../password-auth.ts'
import {context,forbidden,input,json,unavailable,type Team,type TeamEnv} from './access.ts'
import {sha,teamCookie,teamDigest} from './session.ts'
import type {Desk} from './index.ts'

const grantLife=30_000
const windowLife=90*60_000
const proofPattern=/^[a-f0-9]{64}$/
const requestSchema=z.union([
  z.object({path:z.string().min(1).max(240),language:z.enum(['uk','ru','en','he']),guide:z.boolean().optional()}).strict(),
  z.object({close:z.string().regex(proofPattern)}).strict(),
])
type ReadDesk=(t:Team,env:TeamEnv)=>Promise<Desk>
type WindowGrant={mode:'sso'|'password';workspace_id:string;member_id:string;user_id:string;member_revision:number;
  profile_revision:number;path:string;section:string|null;language:string}
const token=()=>randomBytes(32).toString('hex')

function checkOrigin(req:Request,env:TeamEnv){
  const url=new URL(req.url)
  // The original office keeps its first-party rule. The two isolated
  // replicas opt in only from a verified envelope with a live access check.
  const replica=env.ASTRA_MOBILE_ORIGIN===url.origin&&env.LEADGEN_CUSTOM_ORIGIN===url.origin&&
    typeof env.BOS_CONFIRM_ACTOR==='function'
  if(env.ASTRA_TEAM_GATEWAY!=='8.0.0'||env.ASTRA_INTERNAL_REVIEW==='1'||url.search||
    !(replica||url.origin==='https://workspace.invalid'&&[env.LEADGEN_CUSTOM_ORIGIN,env.LEADGEN_SITE_ORIGIN].includes(url.origin)))
    throw unavailable()
}
const launchDigest=(env:TeamEnv,value:string)=>env.ASTRA_MOBILE_ORIGIN
  ?sha('astra/window/v2/'+env.ASTRA_MOBILE_ORIGIN+'/'+value):sha(value)
async function target(t:Team,env:TeamEnv,readDesk:ReadDesk,path:string,guide=false){
  const desk=await readDesk(t,env)
  const page=panelDestination(destinations(t.actor,{...desk,review:!!desk.reviewScope}),desk.rooms,path,guide)
  if(!page)throw forbidden()
  return page
}

// POST uses the authenticated native client's normal mutation checks.
// Only the native HTTP stack can read Set-Cookie, never page JavaScript.
// A proof can open one panel. It cannot be used as a workspace session.
export async function nativeWindow(req:Request,t:Team,env:TeamEnv,readDesk:ReadDesk){
  checkOrigin(req,env)
  const {db,actor,workspace,key,fence}=t
  const mode=actor.authMethod==='password'?'password':'sso'
  const parent=mode==='password'?passwordSessionDigest(req):teamDigest(req)
  if(!parent)throw forbidden()
  const data=await input(req,requestSchema)
  await t.validate()
  if('close' in data){
    await db.prepare('DELETE FROM lg_astra_windows WHERE workspace_id=? AND parent=? AND proof=?')
      .bind(workspace,parent,launchDigest(env,data.close)).run()
    return json({closed:true})
  }
  const page=await target(t,env,readDesk,data.path,data.guide)
  const ticket=token(),proof=launchDigest(env,ticket),ms=Date.now()
  const parentTable=mode==='sso'?'lg_team_sessions':'lg_password_sessions'
  const column=mode==='sso'?'hash':'token_hash'
  const expiry=mode==='sso'?'expires':'expires_at'
  const [,saved]=await db.batch([
    db.prepare('DELETE FROM lg_astra_windows WHERE expires<=?').bind(ms),
    db.prepare(`INSERT INTO lg_astra_windows(proof,workspace_id,member_id,user_id,member_revision,profile_revision,
        mode,parent,path,language,section,expires)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,min(?,s.${expiry}) FROM ${parentTable} s
      WHERE s.${column}=? AND s.workspace_id=? AND s.${expiry}>?
      AND NOT EXISTS(SELECT 1 FROM lg_astra_windows w WHERE w.child=s.${column})
      AND (SELECT count(*) FROM lg_astra_windows w WHERE w.parent=s.${column})<6
      AND ${fence.sql}`).bind(proof,workspace,key,actor.userId,actor.membershipRevision??0,t.revision,
        mode,parent,page.href,data.language,data.guide?page.id:null,ms+grantLife,parent,workspace,ms,...fence.values),
  ])
  if(!saved.meta.changes)throw forbidden()
  await t.validate()
  return Response.json({ok:true},{headers:{...privateHeaders,
    'Set-Cookie':'__Host-astra_launch='+ticket+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=30'}})
}

// A non-redirecting native WebView GET carries the one-time header. The
// initial document sets a scoped HttpOnly cookie from the same HTTPS origin.
// Never put the parent cookie, the child secret or the proof into a URL.
export async function enterWindow(req:Request,env:TeamEnv,readDesk:ReadDesk){
  checkOrigin(req,env)
  const {DB:db}=env,header=req.headers.get('x-astra-panel')??''
  if(!db||req.method!=='GET'||!proofPattern.test(header))throw forbidden()
  const proof=launchDigest(env,header),ms=Date.now()
  const grant=await db.prepare(`SELECT mode,workspace_id,member_id,user_id,member_revision,profile_revision,path,language,section
    FROM lg_astra_windows WHERE proof=? AND child IS NULL AND expires>?`).bind(proof,ms).first<WindowGrant>()
  if(!grant)throw forbidden()
  const sso=grant.mode==='sso',secret=(sso?'sso.':'')+token(),child=sha(secret)
  const shared=` FROM lg_astra_windows w JOIN ${sso?'lg_team_sessions':'lg_password_sessions'} s
    ON s.${sso?'hash':'token_hash'}=w.parent AND w.workspace_id=s.workspace_id
    WHERE w.proof=? AND w.child IS NULL AND w.expires>? AND s.${sso?'expires':'expires_at'}>?`
  const insert=sso?`INSERT INTO lg_team_sessions(hash,workspace_id,member_id,user_id,revision,provider,expires,email,subject)
    SELECT ?,s.workspace_id,s.member_id,s.user_id,s.revision,s.provider,min(s.expires,?),s.email,s.subject`:
    `INSERT INTO lg_password_sessions(token_hash,workspace_id,member_id,version,expires_at)
    SELECT ?,s.workspace_id,s.member_id,s.version,min(s.expires_at,?)`
  const expires=sso?'SELECT expires FROM lg_team_sessions WHERE hash=?':'SELECT expires_at FROM lg_password_sessions WHERE token_hash=?'
  const [created,claimed]=await db.batch([
    db.prepare(insert+shared).bind(child,ms+windowLife,proof,ms,ms),
    db.prepare(`UPDATE lg_astra_windows SET child=?,expires=(${expires}) WHERE proof=? AND child IS NULL AND changes()=1`)
      .bind(child,child,proof),
  ])
  if(!created.meta.changes||!claimed.meta.changes)throw forbidden()
  try{
    const check=new Request(req.url,{headers:{cookie:teamCookie+'='+secret}})
    const actor=await resolveSiteActor(check,env),t=await context(db,actor,env)
    if(t.workspace!==grant.workspace_id||actor.userId!==grant.user_id||t.key!==grant.member_id||
       (actor.membershipRevision??0)!==grant.member_revision||t.revision!==grant.profile_revision)throw forbidden()
    if(env.BOS_CONFIRM_ACTOR&&!await env.BOS_CONFIRM_ACTOR(t.owner?'owner':t.key,actor.userId))throw forbidden()
    const page=await target(t,env,readDesk,grant.path,!!grant.section)
    if(grant.section&&grant.section!==page.id)throw forbidden()
    await t.validate()
    // A public selector independent of the session secret. This also lets
    // Android expire just this cookie without reading the WebView cookie jar.
    const slot=sha('astra/v1/slot/'+header).slice(0,32),nonce=randomBytes(16).toString('hex')
    const html=panelDocument({slot,path:page.href,language:grant.language,section:grant.section},nonce)
    return new Response(html,{headers:{...privateHeaders,
      'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer',
      'Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
      'Set-Cookie':teamCookie+'-'+slot+'='+secret+'; Path=/; Secure; HttpOnly; SameSite=Strict',
    }})
  }catch(error){
    await db.prepare('DELETE FROM lg_astra_windows WHERE proof=? AND child=?').bind(proof,child).run()
    throw error
  }
}
