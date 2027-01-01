import type {WorkStep} from '../../../lib/spatial'
// A revision belongs to a single seat. This index lives only in the open
// CloudSpace component. No question, answer, title, email or file is retained.
export type QueuePhase='pending'|'review'|'answered'|'applied'
export type QueueMark={id:string;seq:number;status:string;at:number;answered?:number;proposal?:unknown;applied?:{at:number}}
export type QueueHead={seq:number;me:{id:string;role:string};briefs:QueueMark[];more?:{brief:boolean};waiting?:number}
type Mark={seq:number;phase:QueuePhase;at:number;answered?:number;applied?:number}
export type TaskStep=WorkStep
export type Trails=Map<string,TaskStep[]>
export type DotPath={phase:QueuePhase;at:number;answered?:number;applied?:number;task?:TaskStep;history?:TaskStep[]}
// Restore rapid changes and previous visits from the current member's
// scoped journal. Older gateways fall back to actual visible transitions.
function savedTrail(steps:TaskStep[],phase:TaskStep['phase'],until:number){
  if(steps.length>30||steps.at(-1)?.phase!==phase)return
  const saved:TaskStep[]=[]
  for(const step of steps){
    if(!step||!Number.isSafeInteger(step.at)||step.at<1||step.at>until||step.at<(saved.at(-1)?.at??0)||
      !['planned','active','blocked','done'].includes(step.phase)||step.phase===saved.at(-1)?.phase)return
    saved.push({phase:step.phase,at:step.at})
  }
  return saved
}
export function transitions(rows:{id:string;status:TaskStep['phase'];updated:string;trail?:TaskStep[]}[],previous?:Trails){
  const paths:Trails=new Map()
  for(const row of rows){
    const at=Date.parse(row.updated)
    if(!Number.isFinite(at)||at<1)continue
    const old=previous?.get(row.id)??[],last=old.at(-1)
    if(last&&last.at>at)continue
    const saved=Array.isArray(row.trail)&&savedTrail(row.trail,row.status,at)
    if(saved){paths.set(row.id,saved);continue}
    if(last?.phase===row.status){paths.set(row.id,old);continue}
    paths.set(row.id,[...old.slice(-29),{phase:row.status,at}])
  }
  return paths
}
export type QueueStats=Record<QueuePhase,number>
export type QueueIndex={
  seq:number;user:string;role:string;marks:Map<string,Mark>;all:number[];open:number[];stats:QueueStats
}
export class ChangedQueue extends Error {}
export const amount=(n:unknown):n is number=>Number.isSafeInteger(n)&&Number(n)>=0
// Transcript scope is deliberately narrower than the private inbox. Never
// copy the map key, revision, request text, or any of the action fields.
export function queuePath(queue:QueueIndex):DotPath|null{
  const q=queue.marks.values().next().value
  if(!q||!q.at)return null
  const {phase,at,answered,applied}=q
  if(phase==='pending')return {phase,at}
  if(!answered||answered<at)return null
  if(phase==='applied')return applied&&applied>=answered?{phase,at,answered,applied}:null
  return {phase,at,answered}
}
function mark(q:QueueMark):Mark|undefined{
  if(q.status==='closed'||q.status==='forgotten')return
  if(!['open','answered'].includes(q.status)||!amount(q.at))throw Error('brief')
  const phase=q.status==='open'?'pending':q.applied?'applied':q.proposal?'review':'answered'
  return {seq:q.seq,phase,at:q.at,answered:q.answered,applied:q.applied?.at}
}
export const seatMatches=(h:QueueHead,index?:QueueIndex)=>index?.user===h.me.id&&index?.role===h.me.role
type Page={list:QueueMark[];more:boolean}
// The journal's revision is monotone. Each brief is upserted, including
// forget/close, so on subsequent visits only newer rows need to be read.
// Never merge across a login change, rewind, missing page or unstable read.
export async function buildQueue(h:QueueHead,previous:QueueIndex|undefined,
    earlier:(before:number)=>Promise<Page>,check:()=>Promise<boolean>,signal:AbortSignal){
  if(!amount(h.seq)||!h.me.id||!Array.isArray(h.briefs)||typeof h.more?.brief!=='boolean')throw Error('head')
  const old=previous&&seatMatches(h,previous)&&previous.seq<=h.seq?previous:undefined
  if(old?.seq===h.seq){
    if(h.waiting!==undefined&&h.waiting!==old.stats.pending)throw new ChangedQueue()
    return old
  }
  let before=h.seq+1
  const delta=new Map<string,Mark|undefined>()
  let list=h.briefs,more=h.more.brief,beyond=false,crossed=false
  for(;;){
    signal.throwIfAborted()
    if(!Array.isArray(list)||typeof more!=='boolean'||(more&&!list.length))throw Error('page')
    for(const row of list){
      if(!row||!row.id||typeof row.id!=='string'||!amount(row.seq)||row.seq<1||row.seq>=before)throw Error('cursor')
      before=row.seq
      if(old&&before<=old.seq){crossed=true;break}
      if(delta.has(row.id))throw Error('duplicate')
      delta.set(row.id,mark(row))
    }
    if(!more||crossed)break
    if(before<2)throw Error('cursor')
    beyond=true
    const next=await earlier(before)
    list=next.list;more=next.more
  }
  if(beyond&&!await check())throw new ChangedQueue()
  signal.throwIfAborted()
  if(old&&!delta.size){
    if(h.waiting!==undefined&&h.waiting!==old.stats.pending)throw new ChangedQueue()
    return {...old,seq:h.seq}
  }
  const marks=new Map<string,Mark>(),all:number[]=[],open:number[]=[]
  const stats:QueueStats={pending:0,review:0,applied:0,answered:0}
  const add=(id:string,v?:Mark)=>{
    if(!v)return
    marks.set(id,v)
    all.push(v.seq)
    stats[v.phase]++
    if(v.phase==='pending')open.push(v.seq)
  }
  for(const [id,v] of delta)add(id,v)
  if(old)for(const [id,v] of old.marks)if(!delta.has(id))add(id,v)
  if(h.waiting!==undefined&&stats.pending!==h.waiting)throw new ChangedQueue()
  return {seq:h.seq,user:h.me.id,role:h.me.role,marks,all,open,stats}
}

// On pre-counter installations a history page can include text. Discard
// everything except the requested five rows. A sparse inbox can span many
// pages: jump directly to the next requested revision instead of crawling.
export async function resolveBriefs<T extends QueueMark>(seqs:number[],head:T[],read:(before:number)=>Promise<{list:T[]}>,
    check:()=>Promise<boolean>,signal:AbortSignal){
  if(seqs.length>5)throw Error('size')
  const found=new Map<number,T>(),need=new Set(seqs)
  const collect=(rows:T[])=>{
    for(const row of rows)if(need.delete(row.seq))found.set(row.seq,row)
  }
  collect(head)
  for(const n of seqs){
    if(!need.has(n))continue
    signal.throwIfAborted()
    collect((await read(n+1)).list)
    if(need.has(n))throw new ChangedQueue()
  }
  if(!await check())throw new ChangedQueue()
  signal.throwIfAborted()
  return seqs.map(n=>found.get(n)!)
}
