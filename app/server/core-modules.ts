import { z } from 'zod';
import type { AppRole, ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';
import { planningCatalog, personalPlanningScope } from './core-planning.ts';

type Link = { id:string; group:'work'|'office'|'manage'; href:string; roles?:readonly AppRole[]; label:string };
const financial = ['owner','admin','finance'] as const;
const technical = ['owner','admin','buying_head','tech'] as const;
const modules: readonly Link[] = [
  {id:'usability',group:'office',label:'Workflow improvements',href:'/insights'},
  {id:'owner-vault',group:'manage',label:'Corporate credential vault',href:'/vault',roles:['owner']},
  {id:'my-day',group:'office',label:'My day',href:'/crm'},
  {id:'platinum-standard',group:'office',label:'Platinum standard',href:'/platinum.html'},
  {id:'inbox',group:'work',label:'My work inbox',href:'/core?tab=inbox'},
  {id:'modules',group:'office',label:'Workspace modules and my week',href:'/core?tab=modules'},
  {id:'confirmation',group:'work',label:'Lead qualification and callbacks',href:'/manager',roles:['owner','admin','buying_head','manager']},
  {id:'operations',group:'work',label:'Team operations',href:'/operations',roles:['owner','admin','buying_head','manager','sales_head','worker','affiliate_manager','affiliate']},
  {id:'materials',group:'work',label:'Creative library and performance',href:'/core?tab=materials',roles:['owner','admin','buying_head','affiliate_manager','affiliate']},
  {id:'goals',group:'office',label:'Goals and ideas',href:'/core?tab=goals'},
  {id:'planning',group:'office',label:'Tasks, sprints and calendar',href:'/core?tab=planning'},
  {id:'onboarding',group:'office',label:'Onboarding',href:'/core?tab=onboarding'},
  {id:'updates',group:'office',label:'Updates',href:'/core?tab=updates'},
  {id:'growth',group:'manage',label:'Growth and revenue',href:'/core?tab=growth',roles:financial},
  {id:'client-handoffs',group:'work',label:'Client handoffs',href:'/core?tab=client-handoffs',roles:['owner','admin','manager','sales_head']},
  {id:'publishing',group:'manage',label:'Website pages',href:'/core?tab=publishing',roles:['owner','admin']},
  {id:'node-work',group:'work',label:'Private project work and team updates',href:'/core?tab=node-work',roles:['owner','admin','tech','finance','buying_head','sales_head','manager','worker','affiliate_manager']},
  {id:'community',group:'office',label:'Project community',href:'/core?tab=community',roles:['owner','admin','tech','finance','buying_head','sales_head','manager','worker','affiliate_manager']},
  {id:'messenger',group:'office',label:'Team messenger',href:'/core?tab=messenger'},
  {id:'mail',group:'office',label:'Mail',href:'/core?tab=mail'},
  {id:'budget',group:'manage',label:'Budget and financial plan',href:'/core?tab=budget',roles:financial},
  {id:'finance',group:'manage',label:'Source finance',href:'/finance',roles:financial},
  {id:'access',group:'manage',label:'Members and access',href:'/owner?tab=members',roles:['owner']},
  {id:'sources',group:'manage',label:'Projects, partners and sources',href:'/tech?tab=sources',roles:technical},
  {id:'tools',group:'manage',label:'Technical tools',href:'/tech?tab=tools',roles:technical},
  {id:'audit',group:'office',label:'Activity log',href:'/core?tab=audit'},
];

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const dateOnly = (value:Date)=>value.toISOString().slice(0,10);
const validDay = z.string().regex(dayPattern).refine(value=>{
  const date=new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime())&&dateOnly(date)===value;
});
const parameters = z.object({week:validDay.optional(),weekStart:z.enum(['monday','sunday']).default('monday'),page:z.coerce.number().int().min(1).max(10000).default(1)}).strict();
const dayInKyiv = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const weekFrom = (value:string,start:'sunday'|'monday') => {
  const d=new Date(value+'T00:00:00Z');
  d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+(start==='sunday'?0:6))%7);
  const from=dateOnly(d);
  d.setUTCDate(d.getUTCDate()+6);
  return {from,to:dateOnly(d)};
};
interface AgendaEntry {id:string;kind:'task'|'sprint'|'report';title:string;status:string;startDate:string;endDate:string}
export async function readCoreModules(db:D1Database,actor:ResolvedSiteActor,input:unknown={}) {
  const parsed=parameters.safeParse(input);
  if(!parsed.success)throw new RequestDenied(422,'modules_input','Check the week and page.');
  await actor.validate(db);
  const today=dayInKyiv(),week=weekFrom(parsed.data.week??today,parsed.data.weekStart),page=parsed.data.page;
  const access=personalPlanningScope(actor);
  let agendaAvailable=true, entries:AgendaEntry[]=[];
  try {
    const {nodes}=await planningCatalog(db,actor);
    const rows=await db.prepare(`SELECT e.id,e.kind,e.title,e.status,e.start_date AS startDate,e.end_date AS endDate
    FROM lg_core_plan_entries e WHERE e.workspace_id=? AND e.node_id IN (SELECT value FROM json_each(?))
      AND ${access.sql} AND e.end_date>=? AND e.start_date<=?
    ORDER BY e.start_date,e.end_date,e.title,e.id LIMIT 21 OFFSET ?`)
    .bind(actor.workspaceId,JSON.stringify(nodes.map(n=>n.id)),...access.args,week.from,week.to,(page-1)*20).all<AgendaEntry>();
    entries=rows.results;
  }catch(error){
    if(error instanceof RequestDenied && error.status<500)throw error;
    agendaAvailable=false;
  }
  await actor.validate(db);
  return {
    modules:modules.filter(m=>!m.roles||m.roles.includes(actor.appRole)).map(({id,group,href,label})=>({id,group,href,label})),
    week,today,page,agendaAvailable,more:entries.length>20,
    agenda:entries.slice(0,20).map(row=>{
      const day=row.startDate<week.from?week.from:row.startDate;
      const params=new URLSearchParams({tab:'planning',entry:row.id,day,via:'modules'});
      return {...row,href:'/core?'+params.toString()};
    }),
  };
}
export const moduleTool={
  name:'crm_core_modules',description:'Read the modules available to this user and their own CRM tasks, reports and shared sprints for a Kyiv calendar week. Entries link to the permitted source record; module links open the corresponding CRM workspace.',
  inputSchema:{type:'object',properties:{week:{type:'string',format:'date',description:'Any date in the requested week'},page:{type:'integer',minimum:1,maximum:10000}},additionalProperties:false},
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true},
};
export async function handleCoreModules(req:Request,db:D1Database,actor:ResolvedSiteActor) {
  const url=new URL(req.url);
  if(url.pathname!=='/api/core/modules')return null;
  if(req.method!=='GET')throw new RequestDenied(405,'modules_method','Use GET.');
  return Response.json(await readCoreModules(db,actor,Object.fromEntries(url.searchParams)));
}
