import {operations} from '../../../../lib/activity-tool.mjs'
import type {AgentCue} from '../../../../lib/agent-cues'
import type {Gesture,Prop,Motion} from '../../../../lib/scene-actions'
import type {WorkEvent} from '../../../work-activity'
import type {Phase} from '../Signal'
import type {Cue} from './operation'

export type Note={request?:symbol;motion?:Motion;prop?:Prop;cue:Cue;object:string;time:number;source:'app'|'request'|'assistant'|'journal';kind:Gesture|'page'|'phase'|'receipt';client?:AgentCue['client'];review?:boolean;phase?:Phase;event?:WorkEvent['event']}
export type Beat=Note&{index:number}
export const models:Record<Prop,string>={
  plan:'plan',messages:'chat',phone:'calls',campaign:'campaigns',chart:'performance',
  team:'team',person:'leads',doc:'docs',appointment:'calendar',gear:'tools',
  network:'integrations',creative:'creative',rocket:'development',star:'quality',mail:'mail',target:'core-goals'
}
const actions:Record<Gesture,[Cue,Phase?]>={
  inspect:['scan'],begin:['weave','acting'],answer:['answer'],failure:['error','error']
}
export function agentBeat({client,area,review,at}:AgentCue):Note{
  return {client,review,kind:'receipt',source:'assistant',cue:review?'offer':'scan',object:area==='work'?'plan':area==='sales'?'leads':'performance',time:at}
}
export function localBeat(gesture:Gesture,prop:Prop,request?:symbol,motion?:Motion):Note{
  const [normal,phase]=actions[gesture]
  const cue=gesture!=='begin'?normal:motion==='open'||motion==='review'?'scan':
    motion==='move'||motion==='send'||motion==='attach'?'arrival':motion==='react'?'offer':normal
  return {cue,phase,prop,motion,request,object:models[prop],source:gesture==='inspect'?'app':'request',kind:gesture,time:Date.now()}
}
const phases:Partial<Record<Phase,Cue>>={thinking:'ponder',acting:'weave',checking:'scan',waiting:'offer',finished:'answer',stopped:'error'}
export function nativeBeat(phase:Phase):Note|undefined{
  const cue=phases[phase]
  return cue?{cue,phase,object:'assistant',kind:'phase',source:'assistant',time:Date.now()}:undefined
}
const props:Partial<Record<WorkEvent['event'],string>>={
  'agent.check':'insights','agent.reply':'chat','agent.received':'mail','agent.returned':'docs',
  'task.created':'plan','task.started':'plan','task.done':'quality','task.changed':'plan','task.checked':'plan','task.unchecked':'plan',
  'customer.reply':'chat','customer.lesson':'resources','customer.guide':'docs','customer.follow':'plan',
  'customer.document':'signed','customer.date':'calendar','customer.offer':'mail','customer.point':'core-goals',
  'lead.call':'calls','lead.comment':'chat','lead.assigned':'team','lead.qualified':'quality','lead.updated':'leads','lead.started':'leads',
  'tracker.copied':'integrations','aio.link':'integrations','aio.dashboard':'insights','aio.sources':'sources',
  'aio.campaigns':'campaigns','aio.destinations':'allocation','adspower.active':'adspower','adspower.start':'adspower'
}
// No cross-account, synthetic, claimed, financial or passive navigation
// event can turn into a completion effect. Keep only the public verb.
export function receiptBeat(item:WorkEvent):Note|undefined{
  if(Object.hasOwn(operations,item.event)){
    const {object,cue}=operations[item.event as keyof typeof operations]
    if(!item.mine||item.source!=='server'||!object||!cue)return
    return {cue,object,event:item.event,source:'journal',time:item.at,kind:'receipt'}
  }
  const object=props[item.event]
  if(!item.mine||!object||item.source!=='server'&&item.source!=='app')return
  const agent=item.event.startsWith('agent.')
  const cue:Cue=item.source==='app'||agent?'scan':
    item.event==='task.started'||item.event==='task.unchecked'||item.event==='lead.started'?'weave':'commit'
  return {cue,object,event:item.event,source:'journal',time:item.at,kind:'receipt'}
}
export function addBeat(list:Beat[],note:Note){
  const first=list[0]
  if(!note.request&&first&&first.kind===note.kind&&first.object===note.object&&first.phase===note.phase&&first.event===note.event&&
    first.time===note.time&&note.kind!=='receipt')return list
  const rest=note.request?list.filter(e=>e.request!==note.request):list
  return [{...note,index:(first?.index??0)+1},...rest.slice(0,11)]
}
