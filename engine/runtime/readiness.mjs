import {lstatSync,readFileSync} from 'node:fs'
import {X509Certificate} from 'node:crypto'
import edition from '../package.json' with {type:'json'}

// Fixed dependencies of the installed edition. Preparing a zero-row query
// checks resolved column names on the opened database, never company records.
// Keep the set of groups aligned with app/lib/product-suite.ts in the contract test.
const contracts={
  Workspace:{
    lg_work_views:'workspace_id id revision visibility',lg_core_plan_entries:'id workspace_id kind status',
    lg_team_task_steps:'workspace_id task_id id done revision',lg_core_plan_changes:'id workspace_id request_id payload_hash entity_id',
    lg_team_task_links:'workspace_id task_id kind record_id',lg_team_meetings:'workspace_id id starts ends',
  },
  CRM:{
    lg_leads:'id workspace_id',lg_calls:'id workspace_id lead_id',lg_sold_orders:'workspace_id lead_id project_id',
    bos_rooms:'id workspace lead stage',bos_appointments:'room id minutes',bos_files:'id room created',bos_decisions:'id room choice',
  },
  Tracker:{
    lg_garage_campaigns:'id workspace_id source_id',lg_garage_campaign_visits:'workspace_id campaign_id visit_id',
    lg_garage_campaign_leads:'workspace_id lead_id campaign_id',bos_funnels:'id workspace author source',
  },
  Finance:{
    bos_fin_events:'seq id workspace actor kind',bos_fin_legs:'event line code delta',
    bos_fin_feed:'workspace account fingerprint day',lg_core_finance_entries:'id workspace_id amount_minor',
  },
  Team:{
    lg_team_messages:'seq id workspace_id channel member_id',lg_team_profiles:'workspace_id member_id department revision',
    lg_dot_requests:'id workspace_id owner_user_id request_id',bos_work_events:'seq person workspace event',
  },
  Operations:{
    lg_projects:'workspace_id id active',lg_field_jobs:'id workspace_id lead_id',
    lg_ops_requests:'id workspace_id request_id',lg_ops_partners:'id workspace_id project_id',
  },
  Trading:{
    bos_practice_books:'id person cash revision',bos_practice_orders:'id book symbol side units',
    bos_practice_holdings:'book symbol units',bos_paper_quotes:'id book revision',
  },
  Core:{
    bos_identity:'singleton revision tone mark',bos_documents:'revision author at content',
    lg_members:'id workspace_id app_role status',lg_access_audit:'id workspace_id action created_at',
  },
}
const files={
  server:['./core.mjs','./schema.json','./schema.sql','./x/wire.mjs'],
  web:['./web.json','../web/app.css','../web/signin.css','../web/service.css'],
  agents:['../agents/frontier-mcp.mjs','../agents/run.mjs','../agents/local-profile.mjs','../agents/model-address.mjs'],
}
const present=name=>{
  try{
    const stat=lstatSync(new URL(name,import.meta.url))
    return stat.isFile()&&stat.size>0
  }catch{return false}
}
function browserEntry(){
  try{
    const {index,entry}=JSON.parse(readFileSync(new URL('./web.json',import.meta.url),'utf8'))
    return /^\/assets\/bos-main-[\w-]+\.js$/.test(entry)&&!!index[entry.slice(1)]&&present('../web'+entry)
  }catch{return false}
}
export function schemaChecks(db){
  return Object.entries(contracts).map(([name,map])=>{
    const checks=Object.entries(map).map(([table,cols])=>{
      try{
        const fields=cols.split(' ').map(column=>'t."'+column+'"').join(',')
        db.prepare('SELECT '+fields+' FROM "'+table+'" AS t WHERE 0').all()
        return true
      }catch{return false}
    })
    return {name,passed:checks.filter(Boolean).length,total:checks.length}
  })
}
export function readiness(instance){
  const modules=schemaChecks(instance.env.DB.handle)
  const bundles=Object.fromEntries(Object.entries(files).map(([k,list])=>[k,list.every(present)]))
  bundles.web=bundles.web&&browserEntry()
  const at=Date.now()
  let certificate=false
  try{
    const tls=new X509Certificate(instance.c.tls.cert)
    certificate=tls.validFromDate.getTime()<=at&&at<tls.validToDate.getTime()
  }catch{}
  const structureOK=modules.every(m=>m.passed===m.total)&&Object.values(bundles).every(Boolean)&&certificate
  // Maintenance is optional. Do not equate an installed service with a tested
  // recovery copy, or an available agent kit with a signed-in external service.
  let maintenance=null
  if(instance.care){
    try{
      const data=instance.care.view()
      maintenance={enabled:!!data.enabled,verified:data.count>0?data.verified:null,channel:!!data.automatic,
        alerts:data.active.length,separateKey:!!data.separateKey,replica:!!data.replica}
    }catch{maintenance={unavailable:true}}
  }
  return {version:edition.version,at,structureOK,modules,bundles,certificate,maintenance}
}
