import {randomBytes} from 'node:crypto'
import {z} from 'zod'
import {crmWorkspaceId,resolveLinkedCredential} from '../../accounts.ts'
import {audit,conflict,context,forbidden,input,parse,sha,type Team,type TeamEnv} from '../access.ts'
import {grant,grantsConfigured} from '../google.ts'
import {sealValue,unsealValue} from '../secrets.ts'
import {config,createCalendar,reconcile,type Mode,type Google} from './events.ts'

type Row={stamp:string;version:string;mode:Mode;box:string;status:string;synced_at:number|null;item_count:number;skipped:number;lease_until:number;due:number}
const control=z.object({version:z.string().max(64).nullable(),action:z.enum(['titles','blocks','paused','clean','refresh'])}).strict()
const stamp=(t:Team,g:Google)=>sha(JSON.stringify(['device-calendar/v1',t.workspace,t.key,t.actor.userId,g.subject]))
const rowFor=(t:Team)=>t.db.prepare('SELECT * FROM lg_bos_mirrors WHERE workspace_id=? AND seat=?').bind(t.workspace,t.key).first<Row>()
function view(r:Row|null){
  const busy=!!r&&r.lease_until>Date.now()
  return {mode:r?.mode??'paused',busy,version:r?.version??null,established:!!r?.box,
    status:busy?'syncing':r?.status==='creating'?'check':r?.status??'off',synced:r?.synced_at??null,
    count:r?.item_count??0,skipped:r?.skipped??0}
}
const guid=()=>randomBytes(16).toString('hex')
const auth=(t:Team,tag:string)=>Buffer.from(JSON.stringify(['calendar-key',t.workspace,t.key,tag]))
async function sync(t:Team,env:TeamEnv,g:Google,previous:Row|null,action:z.infer<typeof control>['action'],automatic=false){
  const {db,workspace,key,fence}=t,tag=stamp(t,g)
  const same=previous?.stamp===tag?previous:null
  const mode=action==='refresh'?same?.mode:action
  if(!mode||(!same?.box&&(mode==='clean'||action==='refresh'))||automatic&&mode==='paused')throw conflict()
  const at=Date.now(),lease=guid(),version=guid(),box=same?.box??''
  if(previous?.lease_until&&previous.lease_until>at)throw conflict()
  const lock=db.prepare(`INSERT INTO lg_bos_mirrors(workspace_id,seat,stamp,mode,version,box,status,due,lease,lease_until)
    SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${fence.sql} AND EXISTS(SELECT 1 FROM lg_team_grants WHERE workspace_id=? AND member_id=?
      AND purpose='mirror' AND subject=? AND created_at=?) AND (? IS NULL OR EXISTS(SELECT 1 FROM lg_bos_mirrors
      WHERE workspace_id=? AND seat=? AND version=?))
    ON CONFLICT(workspace_id,seat) DO UPDATE SET mode=excluded.mode,stamp=excluded.stamp,version=excluded.version,box=excluded.box,
      synced_at=CASE WHEN stamp=excluded.stamp THEN synced_at END,item_count=CASE WHEN stamp=excluded.stamp THEN item_count ELSE 0 END,
      skipped=0,status=excluded.status,due=excluded.due,lease=excluded.lease,lease_until=excluded.lease_until
    WHERE version=? AND lease_until<=?`)
    .bind(workspace,key,tag,mode,version,box,mode==='paused'?'paused':box?'pending':'creating',at+180_000,
      mode==='paused'?null:lease,mode==='paused'?0:at+180_000,...fence.values,workspace,key,g.subject,g.issued,
      previous?.version??null,workspace,key,previous?.version??null,previous?.version??null,at)
  const [r]=await db.batch([lock,...automatic||action==='refresh'?[]:[audit(t,'mirror.'+action,key)]])
  if(!r.meta.changes)throw conflict()
  if(mode==='paused')return
  const alive=async()=>{
    if(!await db.prepare(`SELECT 1 FROM lg_bos_mirrors WHERE workspace_id=? AND seat=? AND stamp=? AND lease=? AND lease_until>?`)
      .bind(workspace,key,tag,lease,Date.now()+15_000).first())throw forbidden()
  }
  t.endChecks.add(alive)
  try{
    const aad=auth(t,tag)
    const link=box?parse(config,unsealValue(env.TEAM_GOOGLE_KEY!,aad,box)):
      {id:await createCalendar(g),signer:randomBytes(32).toString('hex')}
    if(!box){
      const saved=await db.prepare("UPDATE lg_bos_mirrors SET box=?,status='pending' WHERE workspace_id=? AND seat=? AND lease=?")
        .bind(sealValue(env.TEAM_GOOGLE_KEY!,aad,link),workspace,key,lease).run()
      if(!saved.meta.changes)throw conflict()
    }
    const {synced,skipped,remaining}=await reconcile(t,g,mode,link)
    await t.validate()
    const cleaned=mode==='clean'&&!remaining
    const result=await db.prepare(`UPDATE lg_bos_mirrors SET lease=NULL,lease_until=0,mode=?,status=?,skipped=?,item_count=?,
      synced_at=?,due=? WHERE workspace_id=? AND seat=? AND lease=?`).bind(cleaned?'paused':mode,
      remaining?'pending':cleaned?'paused':'ok',skipped,synced,remaining?null:Date.now(),Date.now()+(remaining?10_000:240_000),workspace,key,lease).run()
    if(!result.meta.changes)throw conflict()
  }catch(err){
    // Calendar creation has no idempotency key. Do not retry an ambiguous
    // create in the background. The user can check Google and decide.
    await db.prepare(`UPDATE lg_bos_mirrors SET lease=NULL,lease_until=0,mode=CASE WHEN box='' THEN 'paused' ELSE mode END,
      status=CASE WHEN box='' THEN 'check' ELSE 'error' END,due=? WHERE workspace_id=? AND seat=? AND lease=?`)
      .bind(Date.now()+300_000,workspace,key,lease).run()
    throw err
  }finally{t.endChecks.delete(alive)}
}
export async function mirror(req:Request,t:Team,env:TeamEnv){
  const google=await grant(t,env,'mirror')
  const prev=await rowFor(t)
  const current=prev?.stamp===stamp(t,google)?prev:null
  if(req.method==='GET')return view(current)
  const p=await input(req,control)
  if(p.version!==(current?.version??null))throw conflict()
  await sync(t,env,google,prev,p.action)
  return view(await rowFor(t))
}

type Authority=(id:string,user:string)=>Promise<boolean>
export async function refreshCalendars(env:TeamEnv,current:Authority,limit=4){
  const db=env.DB
  if(!db||!grantsConfigured(env))return
  const rows=await db.prepare(`SELECT b.seat,b.version,CASE WHEN b.seat='@owner' THEN
    (SELECT subject FROM lg_owner_chatgpt_identity WHERE workspace_id=b.workspace_id AND email=?)
    ELSE (SELECT user_id FROM lg_members WHERE workspace_id=b.workspace_id AND id=b.seat AND status='active') END AS sub
    FROM lg_bos_mirrors b WHERE b.workspace_id=? AND b.mode<>'paused' AND b.box<>'' AND b.lease_until<=? AND b.due<=?
    ORDER BY b.due,b.seat LIMIT ?`)
    .bind(env.LEADGEN_OWNER_EMAIL?.trim().toLowerCase()??'',crmWorkspaceId,Date.now(),Date.now(),limit)
    .all<{seat:string;version:string;sub:string}>()
  for(const {seat,version,sub} of rows.results){
    try{
      const owner=seat==='@owner',id=owner?'owner':seat
      if(!sub||!await current(id,sub))throw forbidden()
      const actor=await resolveLinkedCredential(env,{memberId:id,userId:sub,
        ownerEmail:owner?env.LEADGEN_OWNER_EMAIL?.trim().toLowerCase():undefined,
        validate:async()=>{ /* resolveAccount validates the current membership and owner pin. */ }})
      const t=await context(db,actor,env)
      const previous=await rowFor(t)
      if(!previous||previous.version!==version||previous.mode==='paused'||previous.due>Date.now())continue
      const g=await grant(t,env,'mirror')
      if(previous.stamp!==stamp(t,g))throw forbidden()
      await sync(t,env,g,previous,'refresh',true)
    }catch{
      await db.prepare(`UPDATE lg_bos_mirrors SET status='error',due=?
        WHERE workspace_id=? AND seat=? AND version=? AND lease_until<=?`)
        .bind(Date.now()+300_000,crmWorkspaceId,seat,version,Date.now()).run()
    }
  }
}
