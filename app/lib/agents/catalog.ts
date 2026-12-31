// Public contracts contain no endpoint supplied by an editor or agent.
export const hosted=['openrouter','openai','anthropic'] as const
export const modules=['tasks','processes','leads','studio','ledger','registry','people'] as const
export const specialties=['brief','review','plan'] as const
export const languages=['uk','en','ru','he'] as const
export const memories=[0,7,30,90] as const
export const outcomes=['ready','failed','cancelled','interrupted'] as const
export const agents=['core','module','employee'] as const
export const metricKeys=['agents','modules','people','active','done','due','ended','blocked','planned','total','tests',
  'published','drafts','pending','problems','holds','open','closed','assigned','new'] as const
export const samplingHours=[1,4,8] as const
export const maxWatches=6
export const maxChildren=6
export const maxInstall=20
export type AgentAudience={recipient?:string;group?:string;position?:string}
export type BlueprintItem={member:string;module:Area;skill:Skill;name:string}
export const maxQuestion=1800
export const limits={daily:500,answer:1200}
export type Remote=typeof hosted[number]
export type ModelHost=Remote|'metrics'|'local'
export type Area=typeof modules[number]
export type Skill=typeof specialties[number]
export type AgentKind=typeof agents[number]
export type Group=Area|'core'
export type Metric=typeof metricKeys[number]
export type Point={key:Metric;value:number;before?:number}
export type Facts={area:Group;at:string;prior?:string;items:Point[]}
export type State='queued'|'running'|typeof outcomes[number]
export type Outcome=typeof outcomes[number]
export type Phase='queued'|'collecting'|'thinking'|'synthesizing'|Outcome
export type Delivery='waiting'|'running'|'review'|'shared'|'declined'|'cancelled'
export type Model={id:string;name:string;zdr?:number;rates?:{input:number;output:number;request:number}}
export type Provider={
  id:string;kind:ModelHost;name:string;model:string;enabled:boolean;ready:boolean;limit:number
  used:number;tokens:number;reported:number;priced:number;costNano:number|null;linked:number;canEdit:boolean;needsKey?:boolean;compute?:'server'|'vast'
}
export type Blueprint={name:string;kind:AgentKind;provider:string;module:Group;member:string;skill:Skill;days:number}
export type Agent=Blueprint&{
  id:string;enabled:boolean;available:boolean;mine:boolean;created:string
  updated:string;memory:number;last:string;watch?:{id:string;checked:string|null;until:string|null};link:'current'|'stale'|'restricted'|'device'
}
export type Work={
  id:string;agent:string;state:State;started:string;ended:string|null;flow:string|null;active:number;total:number;tokens:number
}
export type Step={
  agent:string;name:string;module:Group;kind:ModelHost;model:string;skill:Skill;phase:Phase;ordinal:number
  started:string|null;ended:string|null;input:number|null;output:number|null;costNano?:number;message:string;facts?:Facts;subtotals?:Facts[]
}
export type Timeline=Work&{text:string;steps:Step[];error:string}
export type Assignment={
  id:string;agent:string;member:string;state:Delivery;created:string;updated:string;mine:boolean;outgoing:boolean
  text:string;shared?:string;run?:string;version:number;dispatch?:string;participants?:number
}
export type Dashboard={
  owner:boolean;key:string;edit:boolean;revision:string;areas:Area[];providers:Provider[];agents:Agent[];jobs:Work[]
  people:{name:string;role:string;id:string;modules:Area[];remoteAI:boolean;cloud:Area[];pending:boolean}[];requests:Assignment[];version:string;cursor?:string
  remoteAI:boolean;team:string[];outbound:Remote[];categories:{id:string;name:string;members:string[]}[]
}
// Parameter counts are whole labels. For example, a 35B search must
// not match 235B or a 480B model with 35B active parameters (A35B).
export function findModels(models:Model[],query:string,listed=false){
  const words=query.slice(0,150).trim().toLowerCase().replace(/(\d)\s+([bmt])\b/g,'$1$2').split(/\s+/)
  return models.filter(row=>{
    if(listed&&!row.zdr)return false
    const text=(row.id+' '+row.name).toLowerCase()
    const sizes=text.split(/[^a-z0-9.]+/)
    return words.every(w=>/^\d+(?:\.\d+)?[bmt]$/.test(w)?sizes.includes(w):text.includes(w))
  })
}
export const isCloud=(kind:ModelHost):kind is Remote=>hosted.some(k=>k===kind)
export const external=(p:Provider)=>p.compute==='vast'||isCloud(p.kind)
export const vendor:Record<Remote,string>={openrouter:'OpenRouter',openai:'OpenAI',anthropic:'Anthropic'}
export const domain:Record<Remote,string>={openrouter:'openrouter.ai',openai:'api.openai.com',anthropic:'api.anthropic.com'}
export function inactive(state:State){return state!=='queued'&&state!=='running'}
export function modelId(kind:Remote,model:unknown):model is string{
  if(typeof model!=='string'||model.length>150||model.includes('..')||/^(?:sk-|key-|bearer|ak-|rk-)/i.test(model))return false
  if(kind==='openrouter'){
    // Never opt into online, web search, additional tools or routing
    // transformations through a suffix hidden inside a model id.
    return /^[a-z0-9][a-z0-9._-]{0,62}\/[a-z0-9][a-z0-9._-]{0,102}(?::(?:free|extended|thinking|exacto|nitro))?$/i.test(model)
  }
  return /^[a-z0-9][a-z0-9._-]{0,119}$/i.test(model)
}
export function readyFor(agent:Agent,me:string){
  return agent.available&&(!agent.member||agent.member===me)
}

export type UsageLine={
  counters:number;local:number;remote:number;vast:number;reported:number;tokens:number
  router:number;retired:number;priced:number;credits:string|null
}
export type UsageReport={start:string;end:string;total:UsageLine;days:(UsageLine&{date:string})[]}
