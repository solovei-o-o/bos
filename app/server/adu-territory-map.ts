import { aduPartnerDesk } from '../lib/adu-partner.ts'
import { maxZips } from '../lib/adu-territories.ts'
import { aduPartnerAreas } from './adu-partner-areas.ts'
import { RequestDenied } from './identity.ts'

type AreaRow={revision:number;areas_json:string}
export const territoryRevisionSql='(SELECT coalesce(max(revision),0) FROM lg_adu_territories WHERE workspace_id=? AND project_id=?)'
export const aduMemberScope=(alias:string)=>`${alias}.app_role='worker' AND ${alias}.status='active' AND ${alias}.user_id IS NOT NULL
  AND json_array_length(${alias}.project_ids_json)=1 AND json_extract(${alias}.project_ids_json,'$[0]')='${aduPartnerDesk}'`

// Revision zero is the fixed original map. An invalid later snapshot must never
// fall back to the initial routing, even for a single partner.
export function decodeAreas(row:AreaRow|null){
  if(!row)return {revision:0,areas:aduPartnerAreas.map(a=>({...a,zips:[...a.zips].sort()}))}
  const invalid=()=>new RequestDenied(503,'adu_territory_invalid','ADU ZIP coverage is unavailable.')
  let payload:Record<string,unknown>
  try {payload=JSON.parse(row.areas_json)} catch {throw invalid()}
  if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).length!==aduPartnerAreas.length
    ||!Number.isSafeInteger(row.revision)||row.revision<=0)throw invalid()
  const seen=new Set<string>()
  const areas=aduPartnerAreas.map(({memberId,name})=>{
    const zips=payload[memberId]
    if(!Array.isArray(zips)||!zips.length||zips.length>maxZips)throw invalid()
    for(const zip of zips){
      if(typeof zip!=='string'||!/^\d{5}$/.test(zip)||seen.has(zip))throw invalid()
      seen.add(zip)
    }
    return {memberId,name,zips:zips as string[]}
  })
  return {revision:row.revision,areas}
}

export async function readAreas(db:D1Database,workspace:string,revision?:number){
  if(revision===0)return decodeAreas(null)
  const record=await db.prepare(`SELECT revision,areas_json FROM lg_adu_territories WHERE workspace_id=? AND project_id=?
    ${revision===undefined?'ORDER BY revision DESC LIMIT 1':'AND revision=?'}`)
    .bind(workspace,aduPartnerDesk,...(revision===undefined?[]:[revision])).first<AreaRow>()
  if(!record&&revision!==undefined)throw new RequestDenied(404,'adu_territory_missing','ADU ZIP revision not found.')
  return decodeAreas(record)
}
