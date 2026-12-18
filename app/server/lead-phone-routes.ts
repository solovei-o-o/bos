// Shared visibility and line checks. Each application handles its own call lifecycle.
import type { LeadgenActor } from './leadgen.ts';
import { membershipFence } from './accounts.ts';
import { browserGateway } from './browser-gateway-config.ts';
import { z } from 'zod';

export type SipEnvironment={LEADGEN_SIP_ROUTES?:string; LEADGEN_WEBRTC_GATEWAY?:string; LEADGEN_WEBRTC_PROJECT_LINES?:string};
type Route={domain:string;wss:string|null;kind?:string;extensions?:string[]};
function readConfig(raw:string|undefined):Record<string,unknown> {
  if (!raw || raw.length>65000) return {};
  try {const map:unknown=JSON.parse(raw);return map && typeof map==='object' && !Array.isArray(map)?map as Record<string,unknown>:{};}catch{return {};}
}
export function sipProvider(source:unknown):Route|null {
  const value=z.object({domain:z.string().min(1).max(253),wss:z.string().max(512).optional()}).strict().safeParse(source);
  if(!value.success)return null;
  const domain=value.data.domain.toLowerCase();
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domain))return null;
  try{if(new URL('https://'+domain).hostname!==domain)return null}catch{return null}
  let wss:string|null=null;
  if(value.data.wss){try{const ws=new URL(value.data.wss);if(ws.protocol==='wss:'&&!ws.username&&!ws.password&&!ws.search&&!ws.hash)wss=ws.href}catch{/* Keep the configured SIP phone usable. */}}
  return {domain,wss};
}
// No carrier-specific test extensions are provisioned by bOS.
export function voiceMomTestNumber(_route:Route|null):string|null {
  return null;
}
export async function projectRoutes(db:D1Database,actor:LeadgenActor,env:SipEnvironment){
  const result=new Map<string,Route|null>();
  const blockedRoutes=new Map<string,'provider_disabled'|'extensions_disabled'|'extension_unassigned'>();
  const gateways=new Map<string,NonNullable<ReturnType<typeof browserGateway>>>();
  const extraLines=readConfig(env.LEADGEN_WEBRTC_PROJECT_LINES);
  for(const [id,row] of Object.entries(readConfig(env.LEADGEN_SIP_ROUTES)))result.set(id,sipProvider(row));
  const [groups,lines]=await db.batch<Record<string,string|number|null>>([
    db.prepare(`SELECT g.project_id,p.id,p.domain,p.wss,p.enabled,p.kind FROM lg_phone_groups g
      JOIN lg_phone_providers p ON p.workspace_id=g.workspace_id AND p.id=g.provider_id WHERE g.workspace_id=?`).bind(actor.workspaceId),
    db.prepare('SELECT project_id,provider_id,extension,enabled,user_id FROM lg_phone_lines WHERE workspace_id=?').bind(actor.workspaceId)
  ]);
  for(const r of groups.results){
    const group=lines.results.filter(l=>l.provider_id===r.id&&l.project_id===r.project_id);
    const enabled=group.filter(l=>l.enabled===1);
    const own=enabled.filter(l=>l.user_id===actor.userId);
    const visible=actor.appRole!=='manager'?enabled:own.length?own:enabled.filter(l=>!l.user_id);
    const extensions=visible.map(l=>String(l.extension));
    const allowed=r.enabled===1&&(!group.length||extensions.length);
    if(!allowed)blockedRoutes.set(String(r.project_id),r.enabled!==1?'provider_disabled':enabled.length?'extension_unassigned':'extensions_disabled');
    if(allowed&&own.length&&env.LEADGEN_WEBRTC_GATEWAY){
      const projectId=String(r.project_id);
      const gateway=browserGateway(env.LEADGEN_WEBRTC_GATEWAY,actor,projectId,own.map(l=>String(l.extension)),extraLines[projectId]);
      if(gateway)gateways.set(String(r.project_id),gateway);
    }
    result.set(String(r.project_id),allowed?{domain:String(r.domain),wss:r.wss?String(r.wss):null,kind:String(r.kind),...(group.length?{extensions}:{})}:null);
  }
  return {routes:result,gateways,blockedRoutes};
}
export async function phoneProjects(db:D1Database,actor:LeadgenActor,id?:string) {
  const f=membershipFence(actor),manager=actor.appRole==='manager';
  const projects=await db.prepare(`SELECT p.id,p.name FROM lg_projects p WHERE p.workspace_id=? AND p.active=1 AND ${f.sql}`+
    (id?' AND p.id=?':'')+
    (manager?` AND EXISTS(SELECT 1 FROM lg_operator_grants g WHERE g.workspace_id=p.workspace_id
      AND g.project_id=p.id AND g.user_id=? AND g.active=1)`:'')+' ORDER BY p.name,p.id')
    .bind(actor.workspaceId,...f.values,...(id?[id]:[]),...(manager?[actor.userId]:[])).all<{id:string;name:string}>();
  await actor.validate?.(db);
  return projects.results;
}
export async function phoneAvailability(db:D1Database,actor:LeadgenActor,raw:string|undefined) {
  const {routes}=await projectRoutes(db,actor,{LEADGEN_SIP_ROUTES:raw});
  const visibleProjects=await phoneProjects(db,actor);
  const projects=visibleProjects.filter(project=>routes.get(project.id)).map(project=>project.id);
  return {ready:projects.length>0,reason:projects.length?'project_sip':'provider_unavailable',
    enabledProjectIds:projects,recording:false};
}
