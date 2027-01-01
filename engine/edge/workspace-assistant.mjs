import {employee,assistantAccess} from '../runtime/work/events.mjs'
import {permit} from '../runtime/rooms/base.mjs'
import {currencies,today} from '../runtime/finance/common.mjs'
import {flow} from '../runtime/finance/read.mjs'
import {privateJson} from '../runtime/private-response.mjs'

export async function overview(req,{env,context}){
  const t=await employee(req,env)
  permit(req.method==='GET'&&assistantAccess(env,t.actor))
  const db=env.DB.handle,w=t.workspace,to=today(),from=to.slice(0,7)+'01'
  const view=new URL(req.url).searchParams.get('view')
  let rows
  if(view==='projects'){
    rows=db.prepare(`SELECT p.name, count(s.id) sources FROM lg_projects p
      LEFT JOIN lg_sources s ON s.workspace_id=p.workspace_id AND s.project_id=p.id AND s.active=1
      WHERE p.workspace_id=? AND p.active=1 GROUP BY p.id ORDER BY p.name`).all(w)
  }else if(view==='crm'){
    rows=db.prepare(`SELECT p.name,count(l.id) leads,
      count(CASE WHEN l.quality_status='valid' AND l.duplicate_of IS NULL THEN 1 END) valid
      FROM lg_projects p LEFT JOIN lg_leads l ON l.workspace_id=p.workspace_id AND l.project_id=p.id
      AND l.is_test=0 AND l.created_at>=? WHERE p.workspace_id=? AND p.active=1
      GROUP BY p.id ORDER BY p.name`).all(from,w)
  }else if(view==='traffic'){
    rows=db.prepare(`SELECT p.name,count(DISTINCT c.id) campaigns,count(v.visit_id) visits
      FROM lg_projects p LEFT JOIN lg_sources s ON s.workspace_id=p.workspace_id AND s.project_id=p.id
      LEFT JOIN lg_garage_campaigns c ON c.workspace_id=p.workspace_id AND c.source_id=s.id
      LEFT JOIN lg_garage_campaign_visits v ON v.workspace_id=p.workspace_id AND v.campaign_id=c.id AND v.visited_at>=?
      WHERE p.workspace_id=? AND p.active=1 GROUP BY p.id ORDER BY p.name`).all(from,w)
  }else if(view==='team'){
    rows=db.prepare("SELECT name,app_role role FROM lg_members WHERE workspace_id=? AND status='active' ORDER BY name").all(w)
    rows.unshift({name:context.owner.name,role:context.owner.role})
  }else{
    permit(view==='cash')
    rows=currencies.map(name=>{
      const {incoming,outgoing,closing}=flow(db,w,name,from,to)
      const scale=name==='USDT'?1e6:100
      return {name,incoming:incoming/scale,outgoing:outgoing/scale,closing:closing/scale}
    })
  }
  await t.validate()
  return privateJson({from,to,rows})
}
