import {z} from 'zod'
import {authenticate,hasKey} from './sealed.ts'
import {membershipFence,type ResolvedSiteActor as Actor} from '../accounts.ts'
import {normalizedEmail} from '../identity.ts'
import {conflict,forbidden,input,isCompanyEmail,memberEmail,memberKey,now,sha,type TeamEnv} from './access.ts'
import {canRequest,myRequest,proposeGoogle} from './google-requests.ts'
import {googleConfigured} from './google.ts'
import {cookieValue,teamCookie} from './session.ts'

type Provider='google'|'chatgpt'
type Pin={email:string|null;subject:string|null}
type ProviderState={provider:Provider;stamp:string;address:string;proof:string;disconnected:number}
// Rotate the guard on every connect and disconnect. A tab holding a stale
// confirmation may not undo a later link to the same Google/ChatGPT subject.
const epoch=`coalesce((SELECT stamp FROM lg_team_provider_state WHERE workspace_id=? AND member_id=? AND provider=?),'')=?`
const saveState=`INSERT INTO lg_team_provider_state(workspace_id,member_id,provider,stamp,address,proof,created_at,disconnected)
  SELECT ?,?,?,?,?,?,?,? WHERE changes()=1 ON CONFLICT(workspace_id,member_id,provider) DO UPDATE SET
    stamp=excluded.stamp,address=excluded.address,proof=excluded.proof,created_at=excluded.created_at,disconnected=excluded.disconnected`
const unlink=z.object({provider:z.enum(['google','chatgpt']),action:z.literal('unlink'),version:z.string().regex(/^[0-9a-f]{64}$/)}).strict()

// Always resolve both addresses from the current roster. A value supplied
// by a browser is never an identity and can never select a different member.
async function record(db:D1Database,a:Actor,env:TeamEnv){
  await a.validate(db)
  const w=a.workspaceId,k=memberKey(a),owner=k==='@owner'
  if(!k||a.mobileGrant)throw forbidden()
  const [email,native,google,states,grants]=await Promise.all([
    memberEmail(db,w,k,env),
    owner?db.prepare('SELECT email,subject FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND email=? AND subject=?')
      .bind(w,normalizedEmail(env.LEADGEN_OWNER_EMAIL)??'',a.userId).first<Pin>():
      db.prepare("SELECT chatgpt_email AS email,chatgpt_subject AS subject FROM lg_members WHERE workspace_id=? AND id=? AND status='active' AND user_id=?")
        .bind(w,k,a.userId).first<Pin>(),
    db.prepare('SELECT email,subject FROM lg_team_google WHERE workspace_id=? AND member_id=?').bind(w,k).first<Pin>(),
    db.prepare('SELECT provider,address,proof,stamp,disconnected FROM lg_team_provider_state WHERE workspace_id=? AND member_id=?').bind(w,k).all<ProviderState>(),
    db.prepare(`SELECT r.purpose FROM lg_team_grants r JOIN lg_team_google g
      ON g.workspace_id=r.workspace_id AND g.member_id=r.member_id AND g.subject=r.subject
      WHERE r.workspace_id=? AND r.member_id=? ORDER BY r.purpose`).bind(w,k).all<{purpose:string}>(),
  ])
  if(!native)throw forbidden()
  function pin(provider:Provider,email:string|null,subject:string|null){
    const state=states.results.find(r=>r.provider===provider)
    const linked=!!(email&&subject&&!state?.disconnected)
    const version=sha(JSON.stringify([w,k,a.userId,a.membershipRevision??0,provider,email,subject,state?.stamp??null]))
    return {provider,email,subject,linked,state,version,protected:provider===a.authMethod||owner&&provider==='chatgpt'}
  }
  const address=email&&isCompanyEmail(email,env)?email:null
  return {w,k,owner,google:pin('google',address,address===google?.email?google.subject:null),
    chatgpt:pin('chatgpt',native.email,native.subject),grants:grants.results.map(r=>r.purpose)}
}

export async function accountInfo(db:D1Database,a:Actor,env:TeamEnv,token:string){
  const data=await record(db,a,env)
  const providers=([data.google]).map(p=>({
    provider:p.provider,email:p.email,linked:p.linked,version:p.version,
    active:a.authMethod===p.provider,protected:p.protected,
    configured:p.provider==='google'?googleConfigured(env):!!env.TEAM_CHATGPT_SITE&&env.TEAM_CHATGPT_SITE===env.LEADGEN_SITE_ORIGIN,
    canUnlink:p.linked&&!p.protected&&!!token,
    grants:p.provider==='google'&&p.linked?data.grants:[],
  }))
  await a.validate(db)
  const googleRequest=token?await myRequest(db,a,env,data.google):undefined
  await a.validate(db)
  return {providers,canVerify:!!token,method:a.authMethod??null,googleRequest}
}
export type AccountInfo=Awaited<ReturnType<typeof accountInfo>>

const sessionProof=(version:string,token:string)=>sha(JSON.stringify(['link',version,sha(token)]))
export async function linkProof(db:D1Database,a:Actor,env:TeamEnv,token:string,provider:Provider){
  const pin=(await record(db,a,env))[provider]
  if(!token||(!pin.email&&!(provider==='google'&&canRequest(a,env,pin))))throw forbidden()
  return sessionProof(pin.version,token)
}

// The signed marker is only minted by a live, pinned ChatGPT founder.
// A Google mailbox, a password or a copied directory row is insufficient.
function ownerStamp(env:TeamEnv,w:string,user:string,address:string,subject:string,nonce:string){
  return nonce+'.'+authenticate(env,['office.owner.google.v1',w,user,nonce],JSON.stringify([address,subject,env.TEAM_GOOGLE_CLIENT_ID]))
}
export async function ownerGoogleLinked(env:TeamEnv,w:string,user:string){
  const email=env.TEAM_GOOGLE_OWNER_EMAIL?.trim().toLowerCase()
  if(!env.DB||!hasKey(env)||!email||!env.TEAM_GOOGLE_CLIENT_ID||env.ASTRA_OFFICE_SOURCE!==true)return false
  const row=await env.DB.prepare(`SELECT s.stamp,s.address,s.proof,g.subject FROM lg_team_provider_state s
    JOIN lg_team_google g ON g.workspace_id=s.workspace_id AND g.member_id=s.member_id
    JOIN lg_owner_chatgpt_identity p ON p.workspace_id=s.workspace_id AND p.subject=?
    WHERE s.workspace_id=? AND s.member_id='@owner' AND s.provider='google' AND s.disconnected=0 AND g.email=?`)
    .bind(user,w,email).first<{stamp:string;address:string;proof:string;subject:string}>()
  return !!row&&row.address===sha(email)&&row.proof===sha(row.subject)&&
    row.stamp===ownerStamp(env,w,user,email,row.subject,row.stamp.split('.')[0])
}

// Completing a challenge never changes the logged-in actor, the membership
// revision, project grants, or the user's original CRM ID.
export async function finishLink(db:D1Database,a:Actor,env:TeamEnv,token:string,proof:string|null,provider:Provider,email:string,subject:string){
  const data=await record(db,a,env),{w,k}=data
  const p=data[provider],state=p.state,fence=membershipFence(a)
  if(!token||!subject||sessionProof(p.version,token)!==proof)throw forbidden()
  if(provider==='google'&&canRequest(a,env,p)) {
    await proposeGoogle(db,a,env,email,subject)
    return 'requested'
  }
  if(p.email!==email||p.subject&&p.subject!==subject)throw forbidden()
  if(state?.disconnected&&state.address===sha(email)&&state.proof!==sha(subject))throw forbidden()
  const batch:D1PreparedStatement[]=[]
  const guard=`${fence.sql} AND ${epoch}`
  const args=[...fence.values,w,k,provider,state?.stamp??'']
  if(provider==='google'){
    if(!isCompanyEmail(email,env))throw forbidden()
    // Roster e-mails may not alias another member or an owner login.
    if(!data.owner&&[env.LEADGEN_OWNER_EMAIL,env.TEAM_GOOGLE_OWNER_EMAIL].some(addr=>normalizedEmail(addr)===email))throw forbidden()
    batch.push(db.prepare(`INSERT INTO lg_team_google(workspace_id,member_id,email,subject,created_at)
      SELECT ?,?,?,?,? WHERE ${guard}
      AND NOT EXISTS(SELECT 1 FROM lg_members m LEFT JOIN lg_team_profiles p ON p.workspace_id=m.workspace_id AND p.member_id=m.id
        WHERE m.workspace_id=? AND m.status='active' AND m.id<>?
        AND lower(CASE WHEN p.member_id IS NULL THEN m.email ELSE p.google_email END)=?)
      AND (?=1 OR EXISTS(SELECT 1 FROM lg_members m LEFT JOIN lg_team_profiles p ON p.workspace_id=m.workspace_id AND p.member_id=m.id
        WHERE m.workspace_id=? AND m.id=? AND lower(CASE WHEN p.member_id IS NULL THEN m.email ELSE p.google_email END)=?))
      ON CONFLICT(workspace_id,member_id) DO UPDATE SET subject=excluded.subject
      WHERE email=excluded.email AND subject=excluded.subject`)
      .bind(w,k,email,subject,now(),...args,w,k,email,+data.owner,w,k,email))
  }else if(data.owner){
    if(a.userId!==subject||p.subject!==subject)throw forbidden()
    batch.push(db.prepare('UPDATE lg_owner_chatgpt_identity SET email=email WHERE workspace_id=? AND email=? AND subject=? AND '+guard)
      .bind(w,email,subject,...args))
  }else{
    batch.push(db.prepare(`UPDATE lg_members SET chatgpt_subject=? WHERE workspace_id=? AND id=? AND chatgpt_email=?
      AND (chatgpt_subject IS NULL OR chatgpt_subject=?) AND ${guard}
      AND NOT EXISTS(SELECT 1 FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND subject=?)
      AND NOT EXISTS(SELECT 1 FROM lg_members WHERE workspace_id=? AND id<>? AND (user_id=? OR chatgpt_subject=?))`)
      .bind(subject,w,k,email,subject,...args,w,subject,w,k,subject,subject))
  }
  batch.push(db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
    SELECT ?,?,?,?,?,'{}',? WHERE changes()=1`).bind(crypto.randomUUID(),w,a.userId,'team.link.'+provider,k,now()))
  let witness:string=crypto.randomUUID()
  if(provider==='google'&&data.owner&&env.BOS_OWNER_PIN&&env.TEAM_GOOGLE_OWNER_EMAIL){
    if(!env.ASTRA_OFFICE_SOURCE||a.authMethod!=='chatgpt'||!env.BOS_OWNER_PIN(a.userId,a.email?.toLowerCase()??'')||
      email!==env.TEAM_GOOGLE_OWNER_EMAIL.trim().toLowerCase())throw forbidden()
    witness=ownerStamp(env,w,a.userId,email,subject,witness)
  }
  batch.push(db.prepare(saveState).bind(w,k,provider,witness,sha(email),sha(subject),now(),0))
  try{
    const [bound]=await db.batch(batch)
    if(!bound.meta.changes)throw conflict()
  }catch(e){if(/UNIQUE/.test(String(e)))throw forbidden();throw e}
  await a.validate(db)
}

export async function identity(req:Request,db:D1Database,a:Actor,env:TeamEnv){
  const token=cookieValue(req,teamCookie)
  if(req.method==='GET')return accountInfo(db,a,env,token)
  const {provider,version}=await input(req,unlink)
  const data=await record(db,a,env),{w,k}=data,p=data[provider]
  if(!token||p.protected||!p.linked||!p.email||!p.subject)throw forbidden()
  if(version!==p.version)throw conflict()
  const fence=membershipFence(a)
  const guard={sql:fence.sql+' AND '+epoch,values:[...fence.values,w,k,provider,p.state?.stamp??'']}
  const stamp=crypto.randomUUID()
  const remove=provider==='google'?db.prepare(`DELETE FROM lg_team_google WHERE workspace_id=? AND member_id=? AND subject=? AND email=? AND ${guard.sql}`):
    db.prepare(`UPDATE lg_members SET chatgpt_subject=NULL WHERE workspace_id=? AND id=? AND chatgpt_subject=? AND chatgpt_email=? AND ${guard.sql}`)
  // The stamp limits all further cleanup to this transaction's successful
  // removal, even if a different tab is simultaneously linking an account.
  const check='EXISTS(SELECT 1 FROM lg_team_provider_state WHERE disconnected=1 AND workspace_id=? AND member_id=? AND provider=? AND stamp=?)'
  const args=[w,k,provider,stamp]
  const [done]=await db.batch([
    remove.bind(w,k,p.subject,p.email,...guard.values),
    db.prepare(saveState).bind(...args,sha(p.email),sha(p.subject),now(),1),
    db.prepare('DELETE FROM lg_team_sessions WHERE workspace_id=? AND member_id=? AND provider=? AND '+check).bind(w,k,provider,...args),
    db.prepare('DELETE FROM lg_team_login_state WHERE member_id=? AND provider=? AND '+check).bind(k,provider,...args),
    db.prepare('DELETE FROM '+(provider==='google'?'lg_team_grants':'lg_mobile_dot_grants')+' WHERE workspace_id=? AND member_id=? AND '+check).bind(w,k,...args),
    db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
      SELECT ?,?,?,?,?,'{}',? WHERE ${check}`).bind(crypto.randomUUID(),w,a.userId,'team.unlink.'+provider,k,now(),...args),
  ])
  if(!done.meta.changes)throw conflict()
  return accountInfo(db,a,env,token)
}
