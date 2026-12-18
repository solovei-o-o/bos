import { z } from 'zod'
import { aduPartnerDesk } from '../lib/adu-partner.ts'
import { maxZips,zipDiff,type AreaEdit,type Coverage } from '../lib/adu-territories.ts'
import { membershipFence,type ResolvedSiteActor as Actor } from './accounts.ts'
import { aduPartnerAreas } from './adu-partner-areas.ts'
import { aduMemberScope,readAreas,territoryRevisionSql } from './adu-territory-map.ts'
import { privateHeaders,RequestDenied } from './identity.ts'

const version=z.number().int().nonnegative().safe()
const change=z.object({
  partnerId:z.string().uuid(),revision:version,requestId:z.string().uuid(),confirmed:z.literal(true),
  zips:z.array(z.string().regex(/^\d{5}$/)).min(1).max(maxZips),restoredFrom:version.nullable(),
}).strict()
const denied=()=>new RequestDenied(403,'adu_territory_denied','Administrator access required.')
const invalid=()=>new RequestDenied(422,'adu_territory_input','Check the partner and ZIP list.')
const conflict=()=>new RequestDenied(409,'adu_territory_conflict','Coverage changed. Refresh and compare the lists again.')
const reply=(value:unknown)=>Response.json(value,{headers:privateHeaders})

async function directory(db:D1Database,actor:Actor,revision?:number){
  const w=actor.workspaceId
  const {areas,revision:current}=await readAreas(db,w,revision)
  const [project,workers,history]=await db.batch<Record<string,unknown>>([
    db.prepare('SELECT active FROM lg_projects WHERE workspace_id=? AND id=?').bind(w,aduPartnerDesk),
    db.prepare(`SELECT id FROM lg_members m WHERE m.workspace_id=? AND ${aduMemberScope('m')}`).bind(w),
    db.prepare(`SELECT t.revision,t.changed_at AS at,m.name AS author,t.partner_id AS partnerId,
      t.added,t.removed,t.restored_from AS restoredFrom
      FROM lg_adu_territories t LEFT JOIN lg_members m ON m.workspace_id=t.workspace_id AND m.user_id=t.changed_by
      WHERE t.workspace_id=? AND t.project_id=? AND t.revision<=? ORDER BY t.revision DESC LIMIT 12`).bind(w,aduPartnerDesk,current),
  ])
  await actor.validate(db)
  if(!project.results.length)throw new RequestDenied(404,'adu_territory_desk','ADU desk not found.')
  const active=!!project.results[0].active
  const available=new Set(workers.results.map(row=>row.id))
  return reply({revision:current,active,partners:areas.map(a=>({...a,available:available.has(a.memberId)})),
    history:history.results as AreaEdit[]} satisfies Coverage)
}

export async function handleAduTerritories(request:Request,db:D1Database,actor:Actor){
  if(actor.role!=='admin'||!['admin','owner'].includes(actor.appRole))throw denied()
  await actor.validate(db)
  const url=new URL(request.url)
  if(request.method==='GET'){
    const requested=url.searchParams.get('revision')
    if(url.searchParams.size&&(!requested||url.searchParams.size!==1||!/^(0|[1-9]\d{0,9})$/.test(requested)))throw invalid()
    return directory(db,actor,requested===null?undefined:Number(requested))
  }
  if(request.method!=='POST')throw new RequestDenied(405,'adu_territory_method','Use GET or POST.')
  const parsed=change.safeParse(await request.json().catch(()=>null))
  if(!parsed.success||url.search)throw invalid()
  const {revision,partnerId,requestId,restoredFrom,zips}=parsed.data
  if(!aduPartnerAreas.some(a=>a.memberId===partnerId)||new Set(zips).size!==zips.length)throw invalid()
  zips.sort()
  const w=actor.workspaceId,p=aduPartnerDesk
  const same=(list?:string[])=>list?.length===zips.length&&list.every((z,i)=>z===zips[i])
  const replay=async()=>{
    const existing=await db.prepare(`SELECT revision,areas_json,partner_id,restored_from FROM lg_adu_territories
      WHERE workspace_id=? AND project_id=? AND changed_by=? AND request_id=?`).bind(w,p,actor.userId,requestId)
      .first<{revision:number;areas_json:string;partner_id:string;restored_from:number|null}>()
    if(!existing)return
    await actor.validate(db)
    if(existing.revision!==revision+1||existing.partner_id!==partnerId||existing.restored_from!==restoredFrom
      ||!same(JSON.parse(existing.areas_json)[partnerId]))throw conflict()
    return reply({revision:existing.revision,replayed:true})
  }
  const saved=await replay()
  if(saved)return saved
  const current=await readAreas(db,w)
  if(revision!==current.revision){
    const previous=await replay()
    if(previous)return previous
    throw conflict()
  }
  if(restoredFrom!==null){
    if(restoredFrom>=revision)throw invalid()
    const old=await readAreas(db,w,restoredFrom)
    if(!same(old.areas.find(a=>a.memberId===partnerId)?.zips))throw invalid()
  }
  const {added,removed,conflicts}=zipDiff(current.areas,partnerId,zips)
  if(conflicts.length)throw new RequestDenied(409,'adu_territory_overlap','Some ZIPs already belong to another partner.')
  if(!added.length&&!removed.length)throw invalid()
  const areas=JSON.stringify(Object.fromEntries(current.areas.map(a=>[a.memberId,a.memberId===partnerId?zips:a.zips])))
  const fence=membershipFence(actor)
  // Revision, admin membership, active desk and worker eligibility are all
  // rechecked in the same write. Never update a job, lead or previous revision.
  const result=await db.prepare(`INSERT INTO lg_adu_territories
    (workspace_id,project_id,revision,areas_json,partner_id,changed_by,changed_at,added,removed,restored_from,request_id)
    SELECT ?,?,?,?,?,?,?,?,?,?,?
    WHERE ${fence.sql} AND ${territoryRevisionSql}=?
      AND EXISTS(SELECT 1 FROM lg_projects WHERE workspace_id=? AND id=? AND active=1)
      AND EXISTS(SELECT 1 FROM lg_members m WHERE m.workspace_id=? AND m.id=? AND ${aduMemberScope('m')})
    ON CONFLICT DO NOTHING`)
    .bind(w,p,revision+1,areas,partnerId,actor.userId,new Date().toISOString(),added.length,removed.length,restoredFrom,requestId,
      ...fence.values,w,p,revision,w,p,w,partnerId).run()
  await actor.validate(db)
  if(result.meta.changes)return reply({revision:revision+1,replayed:false})
  const before=await replay()
  if(before)return before
  throw conflict()
}
