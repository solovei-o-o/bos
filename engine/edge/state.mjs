import {seatRoles,version} from '../managed/seats.mjs'
import {currentTables} from '../runtime/schema-compat.mjs'
import {objectResult} from '../runtime/object-result.mjs'
import {createHmac,randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {database} from './sqlite.mjs'
import schema from 'bos:schema'
import {productSchema,startSales} from '../runtime/suite.mjs'
import {teamSignals} from '../runtime/team-signals.mjs'
import {boundedBody} from './bridge.mjs'
import {workspace,seedCompany} from '../runtime/seed-company.mjs'
export {workspace}
const identity=p=>p.role==='owner'?'bos.'+p.id:'member/'+p.id
const alias=p=>p.id+'@seats.invalid'
const hmac=(key,...parts)=>createHmac('sha256',key).update(JSON.stringify(parts)).digest()
const requireState=ok=>{if(!ok)throw Object.assign(Error('No longer current'),{status:403})}
const partSize=256*1024
export class Objects{
  constructor(handle,key){this.db=handle;this.key=key}
  id(name){
    if(!name||typeof name!=='string'||name.length>650)throw Error('Invalid name')
    return hmac(this.key,'file',name).toString('hex')
  }
  async put(name,input){
    const bytes=await boundedBody(new Response(input),8*1024*1024)
    const iv=randomBytes(12),id=this.id(name)
    const cipher=createCipheriv('aes-256-gcm',this.key,iv)
    cipher.setAAD(Buffer.from(id))
    const data=Buffer.concat([iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()])
    this.db.transaction(()=>{
      this.db.prepare('DELETE FROM bos_edge_blob WHERE id=?').run(id)
      const stmt=this.db.prepare('INSERT INTO bos_edge_blob VALUES(?,?,?)')
      for(let i=0;i<data.length;i+=partSize)stmt.run(id,i,data.subarray(i,i+partSize))
    })()
    return {key:name,size:bytes.length}
  }
  async get(name){
    const id=this.id(name)
    const rows=this.db.prepare('SELECT chunk FROM bos_edge_blob WHERE id=? ORDER BY offset').all(id)
    if(!rows.length)return null
    const data=Buffer.concat(rows.map(r=>Buffer.from(r.chunk)))
    const cipher=createDecipheriv('aes-256-gcm',this.key,data.subarray(0,12))
    cipher.setAAD(Buffer.from(id))
    cipher.setAuthTag(data.subarray(-16))
    const bytes=Buffer.concat([cipher.update(data.subarray(12,-16)),cipher.final()])
    return objectResult(name,bytes)
  }
  async delete(names){
    const stmt=this.db.prepare('DELETE FROM bos_edge_blob WHERE id=?')
    for(const f of typeof names==='string'?[names]:names)stmt.run(this.id(f))
  }
}
export function initialize(storage){
  const DB=database(storage),db=DB.handle
  db.exec('CREATE TABLE IF NOT EXISTS bos_edge_schema(rev INTEGER PRIMARY KEY)')
  const installed=db.prepare('SELECT MAX(rev) AS rev FROM bos_edge_schema').get().rev||0
  if(!installed)db.transaction(()=>{
    for(const q of schema)db.exec(q)
    db.exec(`CREATE TABLE bos_edge_blob(id TEXT NOT NULL,offset INTEGER NOT NULL,chunk BLOB NOT NULL, PRIMARY KEY(id,offset));
      CREATE TABLE bos_edge_keys(purpose TEXT PRIMARY KEY, rev INTEGER NOT NULL, box TEXT NOT NULL);
      CREATE TABLE bos_edge_grants(singleton INTEGER PRIMARY KEY CHECK(singleton=1),tenant TEXT NOT NULL,owner TEXT NOT NULL,seq INTEGER NOT NULL,roster TEXT NOT NULL);
      CREATE TABLE bos_edge_nonce(id TEXT PRIMARY KEY,expires INTEGER NOT NULL);
      CREATE INDEX bos_edge_nonce_time ON bos_edge_nonce(expires);`)
    productSchema(db)
    currentTables(db)
    db.exec('INSERT INTO bos_edge_schema VALUES(2)')
  })()
  else if(installed===1)db.transaction(()=>{
    currentTables(db)
    db.exec('INSERT INTO bos_edge_schema VALUES(2)')
  })()
  db.exec('CREATE TABLE IF NOT EXISTS bos_edge_finance_work(seat TEXT NOT NULL,kind TEXT NOT NULL,id TEXT NOT NULL,revision INTEGER NOT NULL,box TEXT NOT NULL,updated INTEGER NOT NULL,PRIMARY KEY(seat,kind,id))')
  db.exec('CREATE TABLE IF NOT EXISTS bos_edge_draft(seat TEXT NOT NULL,file TEXT NOT NULL,stamp TEXT NOT NULL,box TEXT NOT NULL,PRIMARY KEY(seat,file))')
  db.exec('CREATE TABLE IF NOT EXISTS bos_edge_lock(seat TEXT PRIMARY KEY,version TEXT NOT NULL,verifier TEXT NOT NULL,salt TEXT NOT NULL)')
  return {DB,signals:teamSignals({timeout:10000,replaceOldest:true})}
}
function provision(db,msg,owner,at){
  const w=workspace
  seedCompany(db,{id:msg.tenant,created:at,subject:identity(owner),email:alias(owner),
    company:{company:msg.company,policies:'',charter:'',principles:''}})
  startSales(db,w,msg.company,at)
}
function updatePeople(db,roster,owner,at){
  const w=workspace
  // The private Sites directory is authoritative. Never revive a revoked id.
  for(const r of db.prepare("SELECT id,status FROM lg_members WHERE workspace_id=? AND status='active'").all(w)){
    if(!roster.find(p=>p.id===r.id&&p.role!=='owner')){
      db.prepare("UPDATE lg_members SET status='disabled',updated_at=?,revision=revision+1 WHERE workspace_id=? AND id=?").run(at,w,r.id)
      db.prepare('DELETE FROM lg_buyer_channel_members WHERE workspace_id=? AND member_id=?').run(w,r.id)
    }
  }
  for(const p of roster){
    if(p===owner)continue
    const role=seatRoles[p.role]
    requireState(!!role&&role!=='owner')
    const prev=db.prepare('SELECT status,app_role,user_id FROM lg_members WHERE workspace_id=? AND id=?').get(w,p.id)
    if(prev){requireState(prev.status==='active'&&prev.app_role===role&&prev.user_id===identity(p));continue}
    const projects=role==='affiliate'?db.prepare('SELECT id FROM lg_projects WHERE workspace_id=? AND active=1').all(w).map(r=>r.id):[]
    db.prepare(`INSERT INTO lg_members(id,workspace_id,email,name,app_role,status,user_id,project_ids_json,last_mutation_id,created_by,created_at,updated_at,chatgpt_email,chatgpt_subject)
      VALUES(?,?,?,?,?,'active',?,?,?,?,?,?,?,?)`)
      .run(p.id,w,alias(p),p.name,role,identity(p),JSON.stringify(projects),randomUUID(),identity(owner),at,at,alias(p),identity(p))
    if(role==='affiliate')db.prepare(`INSERT INTO lg_buyer_channel_members SELECT DISTINCT workspace_id,channel_id,? FROM lg_buyer_channel_sources WHERE workspace_id=?`).run(p.id,w)
  }
}
// Resolve the connection against the latest signed roster on every use.
// The workspace id, account and role are bound at authorization.
export function dotAccess(state,bindings){
  const root=Buffer.from(bindings.BOS_INSTANCE,'base64')
  requireState(root.length===32)
  function resolve(user){
    const row=state.DB.handle.prepare('SELECT tenant,seq,roster FROM bos_edge_grants WHERE singleton=1').get()
    if(!row)return
    for(const [id,role] of JSON.parse(row.roster)){
      const handle=hmac(root,'bOS Company 7',row.tenant,'dot/focus/'+id+'/'+role).toString('hex')
      if(user===handle)return {id,role,seq:row.seq}
    }
  }
  return {resolve,key:hmac(root,'bOS workspace event storage v1',bindings.BOS_DOT_OFFICE),
    reviewKey:hmac(root,'bOS workspace read checks v1',bindings.BOS_DOT_OFFICE)}
}
export function seat(state,bindings,msg){
  const {DB,signals}=state,db=DB.handle
  const p=msg.roster.find(r=>r.id===msg.actor),owner=msg.roster.find(r=>r.role==='owner')
  const at=new Date().toISOString(),roster=JSON.stringify(msg.roster.map(({id,role})=>[id,role]))
  db.transaction(()=>{
    const old=db.prepare('SELECT * FROM bos_edge_grants WHERE singleton=1').get()
    if(!old)provision(db,msg,owner,at)
    else requireState(old.owner===owner.id && old.tenant===msg.tenant && (old.seq<msg.seq || old.roster===roster))
    if(!old||old.roster!==roster)updatePeople(db,msg.roster,owner,at)
    if(!old||old.seq<msg.seq)db.prepare('INSERT OR REPLACE INTO bos_edge_grants VALUES(1,?,?,?,?)').run(msg.tenant,owner.id,msg.seq,roster)
    if(!['GET','HEAD'].includes(msg.method)){
      db.prepare('DELETE FROM bos_edge_nonce WHERE expires<?').run(Date.now())
      requireState(db.prepare('INSERT OR IGNORE INTO bos_edge_nonce VALUES(?,?)').run(msg.id,msg.until).changes===1)
    }
  })()
  const root=Buffer.from(bindings.BOS_INSTANCE,'base64')
  requireState(root.length===32)
  const key=(name,format='hex')=>hmac(root,'bOS Company 7',msg.tenant,name).toString(format)
  const env={
    BOS_STEP_UP:actor=>db.prepare('SELECT version,salt,verifier FROM bos_edge_lock WHERE seat=?').get(actor.userId),
    DB,BUCKET:new Objects(db,Buffer.from(key('object'),'hex')),LEADGEN_SITE_ORIGIN:msg.origin,LEADGEN_PUBLIC_INTAKE_URL:msg.origin+'/v1/leads',
    LEADGEN_OWNER_EMAIL:alias(owner),ASTRA_TEAM_GATEWAY:version,ASTRA_DATA_KEY:key('data'),TEAM_GOOGLE_KEY:key('google'),
    TEAM_ICLOUD_KEY:key('caldav'),CORP_VAULT_KEY_V1:key('vault'),LEADGEN_MAIL_TOKEN_KEY:key('mail','base64url'),
    LEADGEN_EVENTS_SECRET:key('events'),ASTRA_CHAT:signals,BOS_SITES_SEAT:true,
    BOS_SITES_SESSION:key('grant/seat/'+p.id+'/'+p.role+'/'+msg.origin),
    BOS_AIO_PARTITION:id=>hmac(root,'bOS stamp',msg.tenant,'external-storage/aio/v1',id).toString('hex'),
    BOS_AGENT_STAMP:(role,id)=>hmac(root,'bOS stamp',msg.tenant,role,id).toString('hex'),
  }
  const headers=new Headers(msg.headers)
  headers.set('oai-authenticated-user-id',identity(p))
  headers.set('oai-authenticated-user-email',alias(p))
  headers.set('oai-authenticated-user-full-name',encodeURIComponent(p.name))
  headers.set('oai-authenticated-user-full-name-encoding','percent-encoded-utf-8')
  headers.set('cf-connecting-ip',key('guest/seat/'+p.id))
  headers.set('Origin',msg.origin)
  headers.set('Sec-Fetch-Site','same-origin')
  return {env,headers,p,owner,key}
}
