import {randomBytes,randomUUID,scrypt,createHmac} from 'node:crypto'
import {promisify} from 'node:util'
import {sealCredential as seal,unsealCredential as unseal,lockVersion,authorizeConnectorChange} from '../core.mjs'
import {current,digest,isId,one,permit,rate,requireThat,single,validates} from '../rooms/base.mjs'
import {employee,identify} from './events.mjs'

const stretch=promisify(scrypt)
const maximum=160
const actions=['create','rotate','reveal','remove','rebind']
const apps=['aio','adspower','other','google','meta','github','cloudflare','registrar']
export function lockerSchema(db){
  db.exec(`CREATE TABLE IF NOT EXISTS bos_work_locks(
    holder TEXT PRIMARY KEY, proof TEXT NOT NULL, salt TEXT NOT NULL, wrapped TEXT NOT NULL,
    version INTEGER NOT NULL, revision INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS bos_work_secrets(
    holder TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL,
    version INTEGER NOT NULL, label TEXT NOT NULL, box TEXT NOT NULL, changed INTEGER NOT NULL,
    PRIMARY KEY(holder,id));
    CREATE TABLE IF NOT EXISTS bos_work_lock_log(
    seq INTEGER PRIMARY KEY AUTOINCREMENT, holder TEXT NOT NULL, action TEXT NOT NULL,
    at INTEGER NOT NULL, request TEXT NOT NULL UNIQUE);
    CREATE INDEX IF NOT EXISTS bos_work_lock_history ON bos_work_lock_log(holder,seq DESC);`)
}
function audit(db,holder,action,request){
  db.prepare('INSERT INTO bos_work_lock_log(holder,action,at,request)VALUES(?,?,?,?)').run(holder,action,Date.now(),request)
  db.prepare('DELETE FROM bos_work_lock_log WHERE holder=? AND seq<(SELECT seq FROM bos_work_lock_log WHERE holder=? ORDER BY seq DESC LIMIT 1 OFFSET 199)').run(holder,holder)
}
const context=(holder,{id,revision,version})=>({workspace:'bos/work/'+holder,id,revision,version})
const holderKey=(key,version)=>({['CORP_VAULT_KEY_V'+version]:key})
const credential=(t,env)=>t.owner?
  env.DB.handle.prepare("SELECT version,salt,verifier FROM lg_password_credentials WHERE workspace_id=? AND member_id='owner' AND owner_user_id=? AND owner_email=?")
    .get(t.workspace,t.actor.userId,env.LEADGEN_OWNER_EMAIL):
  env.DB.handle.prepare('SELECT version,salt,verifier FROM lg_password_credentials WHERE workspace_id=? AND member_id=?')
    .get(t.workspace,t.key)
const rootFor=(db,h)=>db.prepare('SELECT * FROM bos_work_locks WHERE holder=?').get(h)
const byId=(db,h,id)=>db.prepare('SELECT * FROM bos_work_secrets WHERE holder=? AND id=?').get(h,id)
const proofFor=c=>digest('bos/work/v1/'+c.version)

// A new login password alone cannot open a previously provisioned locker.
// The independent random key is bound to the seat, installation and the
// password the member had when the key was last wrapped. No derivation uses
// the sign-in verifier or its salt. An agent grant is never a locker session.
let inFlight=0
async function wrapping(env,h,pass,lock){
  requireThat(inFlight<2,429,'slow_down')
  const pepper=env['CORP_VAULT_KEY_V'+lock.version]
  requireThat(typeof pepper==='string'&&/^[0-9a-f]{64}$/.test(pepper),503,'key_missing')
  inFlight++
  try{
    const salt=Buffer.from(lock.salt,'hex')
    const k=await stretch(pass,salt,32,{N:32768,r:8,p:3,maxmem:48*1024*1024})
    try{
      return holderKey(createHmac('sha256',Buffer.from(pepper,'hex')).update('bos/private/1\0'+h+'\0').update(k).digest('hex'),lock.version)
    }finally{k.fill(0)}
  }finally{inFlight--}
}
const wrapper=(h,lock)=>context(h,{...lock,id:'wrapper'})
async function wrap(env,h,password,auth,key,revision){
  const lock={version:lockVersion(env),revision,salt:randomBytes(16).toString('hex'),proof:proofFor(auth)}
  const protection=await wrapping(env,h,password,lock)
  return {...lock,wrapped:await seal(protection,wrapper(h,lock),'value',{key})}
}
async function unlock(env,h,pass,lock){
  const protection=await wrapping(env,h,pass,lock)
  const result=await unseal(protection,wrapper(h,lock),'value',lock.wrapped).catch(()=>null)
  requireThat(result&&/^[0-9a-f]{64}$/.test(result.key),403,'unlock_failed')
  return result.key
}
function validate(b){
  const base=['action','requestId','proof']
  const needsId=b.action!=='create'&&b.action!=='rebind'
  const saving=b.action==='create'||b.action==='rotate'
  requireThat(one(b.action,actions)&&validates(b,[...base,...needsId?['id','revision']:[],...saving?['app','label','login','secret']:[],...b.action==='rebind'?['previous']:[]]))
  const pass=s=>typeof s==='string'&&s.length>=1&&s.length<=128
  requireThat(pass(b.proof)&&(!needsId||isId(b.id)&&Number.isSafeInteger(b.revision)&&b.revision>=1))
  if(saving)requireThat(one(b.app,apps)&&single(b.label,72)&&single(b.login,254)&&
    typeof b.secret==='string'&&b.secret.length>0&&b.secret.length<=1024&&!/[\p{Cc}\p{Cs}]/u.test(b.secret))
  if(b.action==='rebind')requireThat(pass(b.previous))
}
async function summary(db,env,t,h){
  const c=credential(t,env),lock=rootFor(db,h)
  const records=db.prepare('SELECT id,revision,version,changed,label FROM bos_work_secrets WHERE holder=? ORDER BY changed DESC,id').all(h)
  const labels=await Promise.all(records.map(async r=>{
    const label=await unseal(env,context(h,r),'label',r.label).catch(()=>null)
    requireThat(label,409,'entry_corrupt')
    return {id:r.id,revision:r.revision,changed:r.changed,label:label.label,app:label.app}
  }))
  await t.validate()
  const log=db.prepare('SELECT at,action FROM bos_work_lock_log WHERE holder=? ORDER BY seq DESC LIMIT 12').all(h)
  return Response.json({available:!!c,changed:!!lock&&!!c&&lock.proof!==proofFor(c),items:labels,log,maximum})
}
export async function lockerApi(req,env){
  requireThat(req.method==='POST'&&!new URL(req.url).search,405,'post_required')
  const b=await req.json().catch(()=>null)
  requireThat(b&&isId(b.requestId))
  const t=await employee(req,env),h=identify(t.actor),db=env.DB.handle
  // Rehearsal exposes only an illustrative, immutable record. Never accept
  // secret input, even if the front-end is replaced.
  if(env.BOS_LOCAL_REHEARSAL===true){
    permit(b.action==='list'&&validates(b,['action','requestId']))
    return Response.json({demo:true,available:false,items:[],log:[],maximum:0})
  }
  if(b.action==='list'){
    requireThat(validates(b,['action','requestId']))
    rate({db,person:h},'locker.list',60)
    return summary(db,env,t,h)
  }
  validate(b)
  rate({db,person:h},'locker.action',30)
  const request=digest(h+'|'+b.requestId)
  const auth=credential(t,env)
  requireThat(auth&&await authorizeConnectorChange(env.DB,b.proof,auth,'locker'),403,'confirmation_required')
  const lock=rootFor(db,h)
  const change=lock&&proofFor(auth)!==lock.proof
  const rebind=b.action==='rebind'
  requireThat(rebind?change:!change,409,'password_changed')
  if(rebind)rate({db,person:h},'locker.rebind',5,15*60000)
  const previous=b.id&&byId(db,h,b.id)
  if(b.id)current(previous&&previous.revision===b.revision)
  if(!lock)current(b.action==='create')
  const key=lock?await unlock(env,h,rebind?b.previous:b.proof,lock):randomBytes(32).toString('hex')
  const next=!lock||rebind?await wrap(env,h,b.proof,auth,key,(lock?.revision??0)+1):null
  b.proof=b.previous=''
  const record={id:b.id??randomUUID(),revision:(previous?.revision??0)+1,version:lockVersion(env)}
  const aad=context(h,record)
  const saving=b.action==='create'||b.action==='rotate'
  let label,box,value
  if(saving){
    label=await seal(env,aad,'label',{app:b.app,label:b.label})
    box=await seal(holderKey(key,record.version),aad,'value',{login:b.login,secret:b.secret})
    b.secret=b.login=''
  }else if(b.action==='reveal'){
    value=await unseal(holderKey(key,previous.version),context(h,previous),'value',previous.box).catch(()=>null)
    requireThat(value,409,'entry_corrupt')
  }
  await t.validate()
  db.exec('BEGIN IMMEDIATE')
  try{
    current(credential(t,env)?.version===auth.version&&rootFor(db,h)?.revision===lock?.revision)
    current(!db.prepare('SELECT 1 FROM bos_work_lock_log WHERE request=?').get(request))
    if(b.id)current(byId(db,h,b.id)?.revision===previous.revision)
    if(next)db.prepare(`INSERT INTO bos_work_locks(holder,proof,salt,wrapped,version,revision)VALUES(?,?,?,?,?,?)
      ON CONFLICT(holder) DO UPDATE SET proof=excluded.proof,salt=excluded.salt,wrapped=excluded.wrapped,version=excluded.version,revision=excluded.revision`)
      .run(h,next.proof,next.salt,next.wrapped,next.version,next.revision)
    if(saving){
      if(!b.id)requireThat(db.prepare('SELECT count(*) n FROM bos_work_secrets WHERE holder=?').get(h).n<maximum,409,'limit')
      db.prepare(`INSERT INTO bos_work_secrets(holder,id,revision,version,label,box,changed) VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(holder,id) DO UPDATE SET revision=excluded.revision,version=excluded.version,label=excluded.label,box=excluded.box,changed=excluded.changed`)
        .run(h,record.id,record.revision,record.version,label,box,Date.now())
    }
    if(b.action==='remove')db.prepare('DELETE FROM bos_work_secrets WHERE holder=? AND id=?').run(h,b.id)
    audit(db,h,b.action,request)
    db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
  return Response.json(value??{ok:true})
}
