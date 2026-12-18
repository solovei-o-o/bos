import {z} from 'zod'
import {officeFocus,reviewExecution} from '../core-supervision.ts'
import {ownerQueue,requireOwner,type DecisionEnvironment} from '../owner-decisions.ts'
import {listProgress,syncSelected} from '../clickup-sync.ts'
import {readSymbiotic} from '../symbiotic-monitor.ts'
import {invalid,input,json,type Team,type TeamEnv} from './access.ts'
import {RequestDenied} from '../identity.ts'

export async function control(t:Team,env:DecisionEnvironment){
  const [f,exceptions,proposals]=await Promise.all([
    officeFocus(t.db,t.actor),readSymbiotic(t.db,t.actor),ownerQueue(t.db,t.actor),
  ])
  return {at:f.observedAt,last:f.lastReview,team:f.roster,goals:{open:f.goals.open,blocked:f.goals.blocked,
    late:f.goals.overdue,active:f.goals.active,gaps:f.goals.withoutTasks},
    monitoring:{enabled:exceptions.enabled,waiting:exceptions.waiting,active:exceptions.active},
    decisions:!!env.LEADGEN_OWNER_DECISIONS_KEY,proposals}
}
const listId=z.string().regex(/^[1-9]\d{0,24}$/u)
const action=z.discriminatedUnion('action',[
  z.object({action:z.literal('review'),confirm:z.literal(true)}).strict(),
  z.object({action:z.literal('sync'),listId,nodeId:z.string().min(1).max(160),page:z.number().int().nonnegative().safe(),confirm:z.literal(true)}).strict(),
])
export async function ownerTools(req:Request,url:URL,t:Team,env:TeamEnv&DecisionEnvironment){
  requireOwner(t.actor)
  if(req.method==='GET'){
    if(!url.search)return json(await control(t,env))
    if([...url.searchParams].length!==1)throw invalid()
    const id=listId.parse(url.searchParams.get('list'))
    return json(await listProgress(t.db,env.LEADGEN_CLICKUP_CONFIG,t.workspace,id))
  }
  if(req.method!=='POST')throw new RequestDenied(405,'owner_method','Use GET or POST.')
  if(url.search)throw invalid()
  const c=await input(req,action)
  await t.validate()
  if(c.action==='sync')return json(await syncSelected(t.db,env.LEADGEN_CLICKUP_CONFIG,t.workspace,c.listId,c.page,c.nodeId))
  const {monitor,at}=await reviewExecution(t.db,t.actor)
  return json({at,created:monitor.created,cleared:monitor.cleared})
}
