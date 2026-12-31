// Owner-issued links for a single new buyer, finance or project coordination seat. Receiving a
// link alone never signs anyone in. The two paths need either the exact
// verified OpenAI address or a separate, explicit owner check.
import {crewHome,buyerChannels,containsCredential,newPasswordVerifier,requireFreshLogin,federation,
  beginFederated,finishFederated,initialOpenAIKey} from './core.mjs'
import {claimStatus,watchClaim} from './invite-watch.mjs'
import {employee} from './work/events.mjs'
import {digest,token,isToken,uid,isId,one,permit,rate,requireThat,validates,single} from './rooms/base.mjs'
import {logOperation} from './suite.mjs'
import {randomBytes} from 'node:crypto'

const expiry=86400000
const email=v=>typeof v==='string'&&v.length<=100&&/^[a-z0-9][a-z0-9._+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(v)
const answer=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}})
const proof=(id,code)=>digest('join:'+id+':'+code)
const standard=()=>({ok:true})
export function crewSchema(db){
  db.exec(`CREATE TABLE IF NOT EXISTS bos_crew_invites(
    workspace TEXT NOT NULL,id TEXT PRIMARY KEY,token_hash TEXT UNIQUE,creator TEXT NOT NULL,
    login TEXT NOT NULL,name TEXT NOT NULL,track TEXT NOT NULL,project TEXT,source TEXT,
    created INTEGER NOT NULL,expires INTEGER NOT NULL,used INTEGER,member TEXT,
    salt TEXT,verifier TEXT,version TEXT,code_hash TEXT,attempts INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS bos_inv_expiry ON bos_crew_invites(workspace,expires);
    CREATE UNIQUE INDEX IF NOT EXISTS bos_inv_live ON bos_crew_invites(workspace,login) WHERE used IS NULL;`)
}
function options(db,w){
  const rows=db.prepare(`SELECT b.channel_id track,p.id project,p.name title,s.id source
    FROM lg_buyer_channel_sources b JOIN lg_sources s ON s.workspace_id=b.workspace_id AND s.id=b.source_id AND s.project_id=b.project_id
    JOIN lg_projects p ON p.workspace_id=b.workspace_id AND p.id=s.project_id
    JOIN lg_teams t ON t.workspace_id=b.workspace_id AND t.id=s.team_id
    WHERE b.workspace_id=? AND s.active=1 AND t.active=1 AND p.active=1 ORDER BY p.name,b.channel_id`).all(w)
  const tracks=rows.filter(r=>buyerChannels.some(c=>c.id===r.track)).map(r=>({...r,label:buyerChannels.find(c=>c.id===r.track).name}))
  return [...tracks,{track:'finance',label:'bOS Finance',project:null,source:null,title:''},
    {track:'assistant',label:'Project Manager',project:null,source:null,title:''}]
}
const findScope=(db,w,row)=>options(db,w).find(x=>x.track===row.track&&x.project===row.project&&x.source===row.source)
const mayIssue=(db,w,login,env)=>{
  const used=db.prepare(`SELECT 1 FROM lg_members WHERE workspace_id=? AND (lower(email)=? OR lower(chatgpt_email)=?)
    UNION ALL SELECT 1 FROM lg_password_credentials WHERE workspace_id=? AND lower(login)=?
    UNION ALL SELECT 1 FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND lower(email)=? LIMIT 1`).get(w,login,login,w,login,w,login)
  requireThat(!used&&![env.LEADGEN_OWNER_EMAIL,env.TEAM_GOOGLE_OWNER_EMAIL].some(s=>s?.toLowerCase()===login),409,'seat_exists')
  requireThat(db.prepare('SELECT COUNT(*) n FROM lg_members WHERE workspace_id=?').get(w).n<500,409,'seat_limit')
}
function resolve(db,w,hash){
  const row=db.prepare('SELECT * FROM bos_crew_invites WHERE workspace=? AND token_hash=? AND expires>? AND used IS NULL').get(w,hash,Date.now())
  requireThat(row&&findScope(db,w,row),404,'invite_unavailable')
  return row
}
function issue(db,w,env,row,loginKey){
  const now=Date.now(),at=new Date(now).toISOString()
  const {login,creator,track,name,id}=row
  const role=track==='finance'?'finance':track==='assistant'?'project_manager':'affiliate'
  const actorId='member/'+id
  requireThat(findScope(db,w,row)&&row.expires>now&&!row.used,409,'invite_unavailable')
  requireThat(db.prepare('SELECT 1 FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND subject=?').get(w,creator),409,'invite_unavailable')
  mayIssue(db,w,login,env)
  requireThat(db.prepare(`UPDATE bos_crew_invites SET used=?,member=?,token_hash=NULL,salt=NULL,verifier=NULL,
    version=NULL,code_hash=NULL WHERE workspace=? AND id=? AND used IS NULL AND expires>?`).run(now,id,w,id,now).changes===1,409,'invite_unavailable')
  // The internal contact starts unlinked. No implicit Google, Sites or
  // ChatGPT mapping may be created by a typed login.
  db.prepare(`INSERT INTO lg_members(id,workspace_id,email,name,app_role,status,user_id,project_ids_json,last_mutation_id,created_by,created_at,updated_at)
    VALUES(?,?,?,?,?,'active',?,?,?,?,?,?)`)
    .run(id,w,id+'@accounts.invalid',name,role,actorId,JSON.stringify(row.project?[row.project]:[]),uid(),creator,at,at)
  if(role==='affiliate')db.prepare('INSERT INTO lg_buyer_channel_members VALUES(?,?,?)').run(w,track,id)
  if(loginKey){
    const k=loginKey
    requireThat(k.seat===id&&k.provider==='openai')
    db.prepare(`INSERT INTO lg_bos_login_keys(workspace_id,id,seat,stamp,provider,reference,box,created_at,counter)
      VALUES(?,?,?,?,?,?,?,?,0)`).run(w,k.id,id,k.stamp,k.provider,k.reference,k.box,k.created_at)
  }else{
    requireThat(row.salt&&row.verifier&&row.version&&row.code_hash)
    db.prepare('INSERT INTO lg_password_credentials(workspace_id,member_id,login,salt,verifier,version) VALUES(?,?,?,?,?,?)')
      .run(w,id,login,row.salt,row.verifier,row.version)
  }
  logOperation(db,{workspaceId:w,appRole:role,userId:actorId,label:name},'bos.invite.join')
  return {home:crewHome(role==='project_manager'?'assistant':role),member:id}
}
export function finishCrew(req,env,w){
  const db=env.DB.handle
  return finishFederated(req,env,'openai',(hash,email,reference,rp)=>db.transaction(()=>{
    const row=resolve(db,w,hash)
    permit(row.login===email)
    const key=initialOpenAIKey(env,row.id,'member/'+row.id,rp,reference)
    return {key,...issue(db,w,env,row,key)}
  }).immediate())
}
function codeForSeat(){
  // Rejection sampling for a uniform 8-digit confirmation code.
  const limit=100000000,base=4294967296
  let n
  do{n=randomBytes(4).readUInt32BE(0)}while(n>=base-base%limit)
  return String(n%limit).padStart(8,'0')
}
function claim(db,w,row,credential){
  const code=codeForSeat()
  const {salt,verifier,version}=credential
  requireThat(db.prepare(`UPDATE bos_crew_invites SET token_hash=NULL,salt=?,verifier=?,version=?,code_hash=?
    WHERE workspace=? AND id=? AND used IS NULL AND token_hash=? AND expires>?`)
    .run(salt,verifier,version,proof(row.id,code),w,row.id,row.token_hash,Date.now()).changes===1,409,'invite_unavailable')
  return {code,id:row.id,expires:row.expires}
}
export async function joinCrew(req,env,w){
  const db=env.DB.handle,url=new URL(req.url)
  permit(!env.BOS_LOCAL_REHEARSAL&&req.method==='POST'&&req.headers.get('origin')===url.origin&&!url.search)
  const b=await req.json().catch(()=>null)
  if(b?.action==='watch'){
    requireThat(validates(b,['action','ticket'])&&isToken(b.ticket))
    return answer({state:claimStatus(db,w,b.ticket)})
  }
  requireThat(validates(b,['action','token','login','password'])&&isToken(b.token))
  const row=resolve(db,w,digest(b.token))
  rate({db,person:row.id},'join',12)
  if(b.action==='info'){
    const name=db.prepare("SELECT title FROM lg_core_nodes WHERE workspace_id=? AND id='core'").get(w).title
    return answer({company:name,track:row.track,expires:row.expires,openai:!!federation(env,url).openai})
  }
  if(b.action==='openai'){
    permit(federation(env,url).openai)
    return beginFederated(req,env,'openai','login','',row.token_hash)
  }
  requireThat(b.action==='claim'&&typeof b.password==='string'&&b.password.length>=16&&b.password.length<=128&&b.password.trim().length>=16,422,'password_length')
  permit(row.login===b.login)
  const credentials=await newPasswordVerifier(b.password)
  const receipt=db.transaction(()=>claim(db,w,row,credentials)).immediate()
  return answer({...receipt,ticket:watchClaim(db,w,receipt)})
}

export async function crewApi(req,env){
  const url=new URL(req.url),db=env.DB.handle,b=req.method==='POST'?await req.json().catch(()=>null):null
  const t=await employee(req,env),{actor,workspace:w}=t
  permit(t.owner&&!actor.mobileGrant)
  requireThat(!url.search&&one(req.method,['GET','POST']),405,'method')
  const demo=env.BOS_LOCAL_REHEARSAL===true
  if(req.method==='GET'){
    const pending=db.prepare(`SELECT id,name,login,track,project,source,expires,(code_hash IS NOT NULL) claimed
      FROM bos_crew_invites WHERE workspace=? AND creator=? AND used IS NULL AND expires>? ORDER BY created DESC`)
      .all(w,actor.userId,Date.now())
    return answer({pending,options:options(db,w),demo,openai:!demo&&!!federation(env,url).openai,local:['localhost','127.0.0.1'].includes(url.hostname)})
  }
  requireThat(b&&typeof b.action==='string')
  rate({db,person:actor.userId},'crew',40)
  // Issuing and approving access need a recent, personal owner login.
  if(!demo&&b.action!=='revoke')await requireFreshLogin(req,env.DB,actor)
  return db.transaction(()=>{
    permit(db.prepare('SELECT 1 WHERE '+t.fence.sql).get(...t.fence.values))
    const now=Date.now()
    db.prepare('DELETE FROM bos_crew_invites WHERE workspace=? AND (expires<=? OR used IS NOT NULL)').run(w,now)
    if(b.action==='invite'){
      const id=uid(),raw=token(),expires=now+expiry
      requireThat(validates(b,['action','name','login','track','project','source']))
      const scope=findScope(db,w,b)
      requireThat(scope,422,'invalid_scope')
      const name=demo?(scope.track==='finance'?'Sam · DEMO':'Ari · DEMO'):b.name
      const login=demo?'demo-'+id.slice(0,12)+'@company.example':b.login
      requireThat(single(name,80)&&!containsCredential(name)&&!/[<>\p{Cf}]/u.test(name)&&email(login),422,'invalid_contact')
      mayIssue(db,w,login,env)
      requireThat(!db.prepare('SELECT 1 FROM bos_crew_invites WHERE workspace=? AND login=?').get(w,login),409,'seat_exists')
      requireThat(db.prepare('SELECT COUNT(*) n FROM bos_crew_invites WHERE workspace=?').get(w).n<100,409,'seat_limit')
      db.prepare(`INSERT INTO bos_crew_invites(workspace,id,token_hash,creator,login,name,track,project,source,created,expires)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(w,id,digest(raw),actor.userId,login,name,scope.track,scope.project,scope.source,now,expires)
      logOperation(db,actor,'bos.invite.create')
      if(demo){
        const sample=claim(db,w,resolve(db,w,digest(raw)),{salt:'disabled',verifier:'disabled',version:uid()})
        return answer({...sample,demo:true})
      }
      return answer({id,expires,link:url.origin+'/crm?join#'+raw})
    }
    requireThat(validates(b,['action','id','code'])&&isId(b.id)&&one(b.action,['revoke','activate']))
    const row=db.prepare('SELECT * FROM bos_crew_invites WHERE workspace=? AND creator=? AND id=? AND used IS NULL').get(w,actor.userId,b.id)
    requireThat(row,404,'invite_unavailable')
    if(b.action==='revoke'){
      db.prepare('DELETE FROM bos_crew_invites WHERE workspace=? AND id=?').run(w,b.id)
      logOperation(db,actor,'bos.invite.revoke')
      return answer(standard())
    }
    requireThat(row.code_hash&&typeof b.code==='string'&&/^\d{8}$/.test(b.code),422,'invalid_confirmation')
    if(proof(row.id,b.code)!==row.code_hash){
      if(row.attempts>=4)db.prepare('DELETE FROM bos_crew_invites WHERE workspace=? AND id=?').run(w,row.id)
      else db.prepare('UPDATE bos_crew_invites SET attempts=attempts+1 WHERE workspace=? AND id=?').run(w,row.id)
      return answer({code:row.attempts>=4?'invite_unavailable':'invalid_confirmation'},409)
    }
    const result=issue(db,w,env,row)
    logOperation(db,actor,'bos.invite.activate')
    return answer({...result,demo,track:row.track})
  }).immediate()
}
