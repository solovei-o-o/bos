import {threadBuffer} from './orbit/thread-drafts'
import {localSeat} from '../../../lib/server-seat'
import {deskFetch} from '../../../lib/desk-fetch'
import {useEffect,useRef,useState} from 'react'
import {amount,buildQueue,ChangedQueue,queuePath,resolveBriefs,transitions,type DotPath,type QueueIndex,type QueueMark,type QueueStats,type Trails} from './dot-queue'
import {closeOffers} from '../../../lib/dot-exchange'
import {activityOnly,privateNotice,workNotice,followWorkspace,queueChanged} from '../../../lib/workspace-sync'
import {watchReads} from '../../../lib/refresh-loop'
import type {Companion} from '../../../lib/astra'
import type {Floor} from '../../../lib/spatial'

export type Member={packageTag?:string;rooms?:string[];id:string;name:string;role:'owner'|'buyer'|'finance'|'assistant';active:boolean;countOnly?:boolean}
export type ComputeProfile={type:'server'|'vast';model:'4b'|'9b'|'35b'}
export type Brief={processor?:ComputeProfile|{type:'exact'};context?:boolean;replyTo?:string;delivery?:'draft'|'queued'|'processing'|'done'|'interrupted'|'stopped';id:string;seq:number;text:string;status:'open'|'answered';answer?:string;at:number;answered?:number;
  via?:string;applied?:{at:number;id?:string};proposal?:{type:'task'|'message'|'cost';title:string;due?:string;priority?:string}}
export type LocalJob={id:string;phase:'queued'|'processing'}
export type ComputeState='checking'|'sleeping'|'waking'|'reconnecting'|'pausing'|'gpuError'|'gpuBusy'|'gpuKey'|'stopFailed'|'pairing'|'starting'|'ready'|'expired'|'offline'|number
type CompanyHost={addons?:boolean;idleMinutes?:number;compute?:ComputeState;processor?:ComputeProfile;route?:string;company:string;model:boolean;kits?:boolean;jobs?:LocalJob[]}
type Account={host?:CompanyHost;seq:number;status:string;suite:boolean;me:Member;briefs:Brief[];people:Member[];waiting?:number;more?:{brief:boolean}}
export type Relation='mine'|'assigned'|'blocks'|'parent'|'requested'|'submitted'
export type Part=Relation|'tasks'|'expenses'|keyof WorkCounts
export type Task={id:string;title:string;due:string;status?:'planned'|'active'|'blocked';priority?:'normal'|'urgent'|'focus';assignedToMe:boolean;person?:string;target?:string;other?:string}
export type Expense={id:string;title:string;currency:string;minorUnits:string;decimals:number;person?:string}
type WorkCounts={planned:number;active:number;blocked:number}
type Plan={source:string;channels?:Channel[];progress:{xp:number;done?:number;week?:import('./orbit/personal').WeekOfWork;look:Pick<Companion,'skin'|'color'>&{badge?:number|null}};tasks:Task[];expenses:Expense[];work?:WorkCounts;
  totals?:{tasks:number;expenses:number};relations?:Record<Relation|'tasks'|'expenses',number>;truncated:boolean}
export type Slice={source:string;part:Part;page:number;total:number;rows:(Task|Expense)[]}
export type Snapshot={host?:CompanyHost;user:Member;seq:number;pending:number;queue:QueueIndex;briefs:Brief[];people:Member[];plan:Plan;floor:Floor;trails:Trails}
export type Order={action:'task';title:string;brief?:string;due?:string;priority?:string}|{action:'message';text:string;to:string;brief?:string}
 |{action:'ask';text:string;context:boolean;replyTo?:string;route?:string;mode?:'draft'}|{action:'cost';title:string;brief:string;amount:string;currency:string;due:string;category:string}
type Funnel={waiting?:number;callbacks?:number;unassigned?:number;duplicates?:number;testsExcluded?:number;leads:number;valid:number;confirmed:number;appointments:number;sold:number;from:string;to:string}
export type Channel='meta'|'google'|'tiktok'|'chatgpt'
// Read the server's granted networks. Old scenes didn't send a list.
const supported:Channel[]=['meta','google','tiktok','chatgpt']
export function visibleChannels(s?:Snapshot):Channel[]{
  if(!s||!(s.user.role==='owner'||s.user.role==='buyer'))return []
  const granted=s.plan.channels
  if(!Array.isArray(granted))return s.user.role==='owner'?supported:['meta']
  return supported.filter(c=>granted.includes(c))
}
export type Report={source:string;role:Member['role'];view:ReadView;asOf:string;channel:Channel;from:string;to:string;
  today:Funnel;yesterdayAtSameTime:Funnel;campaigns?:number;soldFromSubmitted?:number;confirmedFromSubmitted?:number;visits:number;submitted:number;confirmed:number;sold:number;minorUnits:{incoming:string;outgoing:string};currency:string;decimals:number;sections:{title:string;summary:string;kind?:string}[]}
export const funnel=['leads','valid','confirmed','appointments','sold'] as const
export const conversion=['visits','submitted','confirmed','sold'] as const
export type ReadView='finance'|'leads'|'traffic'|'standards'

// The authenticated Sites gateway owns all mutations. No local adapter, offline
// queue, device connection or automatic retry on an uncertain POST.
class TemporaryOutage extends Error{}
class SignInRequired extends Error{}
async function cloud<T>(path:`/api/bos/priorities?view=space${string}`|'/api/me'|'/api/tool'|'/api/act'|'/api/team/spatial'|'/api/bos/dot-live'|'/api/history',body:unknown,signal:AbortSignal){
  if(!navigator.onLine)throw new TemporaryOutage()
  const result=await deskFetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:body?{'Content-Type':'application/json','X-bOS':'7'}:{Accept:'application/json'},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.any([signal,AbortSignal.timeout(14000)])})
  if([500,502,503,504].includes(result.status)&&!result.headers.has('Retry-After'))throw new TemporaryOutage()
  if(result.status===401)throw new SignInRequired()
  if(!result.ok)throw Error('cloud')
  return result.json() as Promise<T>
}
export function dotLink<T>(op:string,args:object={},signal=new AbortController().signal){
  return cloud<T>('/api/bos/dot-live',{op,...args},signal)
}
export type Totals=QueueStats&{tasks:number;expenses:number;partial:false;more:false;latest:DotPath|null;work?:WorkCounts}
export type QueueCount=Pick<Snapshot,'user'|'seq'|'queue'|'plan'|'trails'>
export type QueueRead={counts:Totals;account:Account;queue:QueueIndex;current?:Plan;floor?:Floor}
function reference(queue:QueueIndex,briefs:Brief[]){
  const recent=queue.marks.entries().next().value
  if(!recent||recent[1].phase!=='applied')return
  const q=briefs.find(b=>b.id===recent[0]&&b.seq===recent[1].seq)
  return q?.proposal?.type==='task'?q.applied?.id:undefined
}
export function exactTotals(plan:Pick<Plan,'tasks'|'expenses'|'totals'|'truncated'|'work'>,queue:QueueIndex,briefs:Brief[],trails?:Trails):Totals{
  const tasks=plan.totals?.tasks??plan.tasks.length,expenses=plan.totals?.expenses??plan.expenses.length
  if(!amount(tasks)||!amount(expenses)||tasks<plan.tasks.length||expenses<plan.expenses.length||
     plan.truncated&&(!plan.totals||!amount(plan.totals.tasks)||!amount(plan.totals.expenses)))throw Error('incomplete')
  const latest=queuePath(queue),id=reference(queue,briefs)
  // Only an actual, visible task with the same server reference can
  // complete the path. Never match by title, order, or nearby timestamps.
  const path=id?trails?.get(id):undefined
  if(latest&&path?.length){
    latest.task=path.at(-1)
    if(path.length>1)latest.history=path.slice(0,-1)
  }
  const result:Totals={tasks,expenses,...queue.stats,latest,more:false,partial:false}
  if(plan.work){
    const {planned,active,blocked}=plan.work
    if(![planned,active,blocked].every(amount)||planned+active+blocked!==tasks)throw Error('work')
    result.work={planned,active,blocked}
  }
  return result
}
type History<T>={list:T[];more:boolean}
const guard=async(user:string,seq:number,signal:AbortSignal)=>{
  const check=await cloud<Account>('/api/me',{seq,user},signal)
  if(check.status==='same'&&check.seq===seq)return true
  if(check.status!=='ready'||check.me?.id!==user)throw Error('session')
  return false
}
async function stableQueue(first:Account,known:QueueIndex|undefined,signal:AbortSignal){
  let account=first
  for(let tries=0;;tries++){
    if(account.status!=='ready'||!account.suite||account.me?.id!==first.me.id||account.me.role!==first.me.role)throw Error('session')
    try{
      const queue=await buildQueue(account,known,before=>cloud<History<QueueMark>>('/api/history',
        {kind:'brief',before,states:true},signal),()=>guard(first.me.id,account.seq,signal),signal)
      return {queue,account}
    }catch(error){
      if(!(error instanceof ChangedQueue)||tries>=2)throw error
      signal.throwIfAborted()
      account=await cloud<Account>('/api/me',{},signal)
      if(account.seq<=first.seq)known=undefined
    }
  }
}
export async function readBriefPage(s:Snapshot,seqs:number[],signal:AbortSignal){
  return resolveBriefs(seqs,s.briefs,before=>cloud<History<Brief>>('/api/history',
    {kind:'brief',before},signal),()=>guard(s.user.id,s.seq,signal),signal)
}
// Fetch earlier private pages only while a person is reading that thread.
// Reject a concurrent identity change before exposing a single row.
export async function privatePage(s:Snapshot,before:number,signal:AbortSignal){
  const part=await cloud<History<Brief>>('/api/history',{kind:'brief',before},signal)
  if(!Array.isArray(part.list)||typeof part.more!=='boolean'||(part.more&&!part.list.length))throw Error('page')
  let cursor=before
  const rows:Brief[]=[]
  for(const row of part.list){
    if(!row||!Number.isSafeInteger(row.seq)||row.seq<1||row.seq>=cursor)throw Error('cursor')
    cursor=row.seq
    if(row.status!=='open'&&row.status!=='answered')continue
    if(s.queue.marks.get(row.id)?.seq!==row.seq||typeof row.text!=='string')throw Error('changed')
    rows.push(row)
  }
  if(!await guard(s.user.id,s.seq,signal))throw Error('changed')
  return {rows,before:cursor,more:part.more}
}
export async function verifySender(s:Snapshot,signal:AbortSignal){
  const a=await cloud<Account>('/api/me',{seq:s.seq,user:s.user.id,...(s.host?{packageTag:s.user.packageTag,rooms:s.user.rooms?.join('/'),route:s.host.route??null,compute:s.host.compute,idleMinutes:s.host.idleMinutes}:{})},signal)
  if(s.host&&a.status==='ready'&&a.host?.route!==s.host.route)throw Error('compute_changed')
  if(a.status!=='same'&&(a.status!=='ready'||a.me?.id!==s.user.id||a.me.role!==s.user.role))throw Error('seat')
}
export async function focusRead(user:Member,signal:AbortSignal,planReady:()=>void,known?:QueueCount):Promise<QueueRead>{
  const plan=await cloud<Pick<Plan,'tasks'|'expenses'|'source'|'truncated'|'totals'|'work'>&{role:string}>('/api/tool',
    {name:'bos_my_work',input:{view:'priorities'}},signal)
  if(plan.source!=='workspace'||plan.role!==user.role||!Array.isArray(plan.tasks)||!Array.isArray(plan.expenses)||
     typeof plan.truncated!=='boolean')throw Error('plan')
  signal.throwIfAborted()
  planReady()
  // The Sites gateway and the office Worker are independently upgradable.
  // Never send a new input to a gateway that hasn't advertised support.
  const inboxRead=cloud<{pending?:number;questions?:unknown[];more:boolean}>('/api/tool',
    {name:'bos_dot_inbox',input:user.countOnly?{countOnly:true}:{}},signal)
  const readSeat=async()=>{
    const seat=await cloud<Account>('/api/me',{},signal)
    if(seat.status!=='ready'||!seat.suite||seat.me?.id!==user.id||seat.me.role!==user.role)throw Error('session')
    return seat
  }
  // With exact counts the two independent reads can share one network
  // round trip. A concurrent update can make their replies disagree.
  // In that case read the newer seat once, never retry a mutation.
  const [inbox,head]=user.countOnly?await Promise.all([inboxRead,readSeat()]):[await inboxRead,await readSeat()]
  const n=user.countOnly?inbox.pending:Array.isArray(inbox.questions)?inbox.questions.length:undefined
  if(n===undefined||!Number.isSafeInteger(n)||n<0||typeof inbox.more!=='boolean')throw Error('inbox')
  const seat=user.countOnly&&head.waiting!==n?await readSeat():head
  if(seat.seq<head.seq||known&&seat.seq<known.seq)throw new ChangedQueue()
  // The head and the visible map must belong to the same seat. A
  // concurrent reply can supersede an earlier inbox count. Recheck the
  // newer revision, never round down or send a partial receipt.
  const {account,queue}=await stableQueue(seat,known?.queue,signal)
  const {pending}=queue.stats
  if(known?.seq===account.seq&&(!inbox.more?n!==pending:n>pending))throw new ChangedQueue()
  const changed=known?.seq!==account.seq||known.plan.totals?.tasks!==plan.totals?.tasks||
    known.plan.totals?.expenses!==plan.totals?.expenses||JSON.stringify(known.plan.work)!==JSON.stringify(plan.work)
  // Keep the map and its counters atomic. A completed task can disappear
  // from the live rows between the plan read and the inbox read.
  const [current,floor]=await Promise.all([
    changed?cloud<Plan>('/api/bos/priorities?view=space',null,signal):undefined,
    changed||reference(queue,account.briefs)?cloud<Floor>('/api/team/spatial',null,signal):undefined])
  if(current&&current.source!=='workspace'||floor&&(!Array.isArray(floor.mine)||!await guard(user.id,account.seq,signal)))throw new ChangedQueue()
  const trails=floor?transitions(floor.mine,known?.trails):known?.trails
  return {account,queue,current,floor,counts:exactTotals(current??plan,queue,account.briefs,trails)}
}
export async function personalTask(s:Snapshot,id:string,signal:AbortSignal){
  const found=await cloud<{source:string;task:Task|null}>(
    `/api/bos/priorities?view=space&entry=${encodeURIComponent(id)}`,null,signal)
  if(found.source!=='workspace'||!await guard(s.user.id,s.seq,signal))throw Error('changed')
  const item=found.task
  if(item===null)return null
  if(!item?.assignedToMe||item.id!==id||typeof item.title!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(item.due))throw Error('task')
  return item
}
export async function portion(s:Snapshot,part:Part,page:number,signal:AbortSignal,scan=false){
  const payload=await cloud<Slice>(`/api/bos/priorities?view=space&part=${part}&page=${page}${scan?'&batch=index':''}`,null,signal)
  if(payload.source!=='workspace'||payload.part!==part||payload.page!==page||!Array.isArray(payload.rows)||
    payload.rows.length>(scan?90:5)||!Number.isSafeInteger(payload.total)||payload.total<0)throw Error('records')
  const current=await cloud<Account>('/api/me',{seq:s.seq,user:s.user.id},signal)
  if(current.status!=='same')throw Error('session')
  return payload
}
export async function readReport(view:ReadView,locale:string,signal:AbortSignal,channel?:Channel){
  const input=view==='standards'?{view,locale}:view==='traffic'&&channel?{view,channel}:{view}
  const result=await cloud<Report>('/api/tool',{name:'bos_my_work',input},signal)
  // A 200 response on its own is not a verified report. In particular, do
  // not celebrate an empty, unauthorized or malformed result as zero sales.
  const count=(n:number)=>Number.isSafeInteger(n)&&n>=0
  const ok=view==='traffic'?result.channel===(channel??'meta')&&count(result.visits)&&count(result.submitted):
    view==='leads'?count(result.today?.leads)&&count(result.today?.sold):
    view==='standards'?Array.isArray(result.sections)&&result.sections.every(s=>typeof s.title==='string'&&typeof s.summary==='string'):
    /^[A-Z]{3}$/.test(result.currency)&&count(result.decimals)&&result.decimals<=20&&
      [result.minorUnits?.incoming,result.minorUnits?.outgoing].every(n=>/^-?\d+$/.test(n)&&Number.isFinite(Number(n)))
  if(!ok)throw Error('report')
  return result
}
export async function execute(order:Order|{action:'closeBrief'|'forget'|'retry'|'stop';id:string;route?:string},op:string,signal:AbortSignal){
  const receipt=await cloud<{seq:number;id:string;repeated?:boolean;notified?:boolean}>('/api/act',{...order,op},signal)
  if(!Number.isSafeInteger(receipt.seq))throw Error('unconfirmed')
  queueChanged(receipt.seq,order.action==='ask'&&!receipt.notified&&!receipt.repeated)
  return receipt
}
export function useCloud(observing:{current:boolean}){
  // undefined while opening, null once disconnected. A single state prevents
  // an old response from leaving controls mounted under an offline indicator.
  const [drafts]=useState(threadBuffer)
  useEffect(()=>()=>drafts.release(),[drafts])
  const [snapshot,set]=useState<Snapshot|null>()
  const [signedOut,requireSignIn]=useState(false)
  const [cycle,restart]=useState(0)
  useEffect(followWorkspace,[])
  const refresh=useRef(()=>{})
  const adopt=useRef<((read:QueueRead)=>void)>(()=>{})
  useEffect(()=>{
    let cached:Account|undefined,cache:QueueIndex|undefined,pending=false,fullAt=0,retryAt=0
    const reset=(temporary:boolean,denied=false)=>{
      if(!temporary)requireSignIn(denied)
      drafts.disconnected(temporary)
      cached=undefined;cache=undefined;pending=false;set(null)
    }
    const active=(data:Account)=>data.briefs.filter(b=>b.status==='open'||b.status==='answered')
    const member=(data:Account)=>({...data.me,countOnly:data.waiting!==undefined})
    adopt.current=({account:data,queue,counts,current,floor})=>{
      if(!cached||cached.me.id!==data.me.id||cached.me.role!==data.me.role||cached.seq>data.seq)return
      const changed=data.seq!==cached.seq
      cached=data;cache=queue;pending=queue.stats.pending>0
      set(s=>{
        if(!s||s.user.id!==data.me.id||s.user.role!==data.me.role||s.seq>data.seq)return s
        if(!changed&&!current&&!floor)return s
        return {...s,host:data.host,user:member(data),seq:data.seq,briefs:active(data),pending:counts.pending,queue,
          trails:floor?transitions(floor.mine,s.trails):s.trails,
          floor:floor?{...s.floor,mine:floor.mine,more:floor.more}:s.floor,plan:current??s.plan}
      })
      if(changed&&!current)refresh.current()
    }
    const offline=()=>{loop.stop();reset(true);restart(x=>x+1)}
    window.addEventListener('offline',offline)
    const loop=watchReads(async signal=>{
      // A receipt, the journal and another open tab can invalidate the same
      // read. After an interrupted fetch those hints must not skip the
      // recovery window, restore private labels early or loop on a bad link.
      if(retryAt>performance.now())return
      try{
        // A conditional queue read is enough between full floor updates.
        const started=cached
        const account=await cloud<Account>('/api/me',cached?{seq:cached.seq,user:cached.me.id,...(localSeat?{packageTag:cached.me.packageTag,rooms:cached.me.rooms?.join('/'),route:cached.host?.route??null,compute:cached.host?.compute,idleMinutes:cached.host?.idleMinutes}:{}),...(localSeat&&performance.now()-fullAt>=12000?{full:true}:{})}:{},signal)
        if(signal.aborted)return
        if(account.status==='same'&&cached&&performance.now()-fullAt<(observing.current?3000:12000))return
        const head=account.status==='same'?cached:account
        if(!head?.suite||head.status!=='ready'||!head.me?.id){closeOffers();throw Error()}
        if(cached&&(cached.me.id!==head.me.id||cached.me.role!==head.me.role))closeOffers()
        const [plan,floor,{queue,account:data}]=await Promise.all([
          cloud<Plan>('/api/bos/priorities?view=space',null,signal),
          cloud<Floor>('/api/team/spatial',null,signal),stableQueue(head,cache,signal)])
        if(signal.aborted)return
        if(cached?.me.id===data.me.id&&cached.seq>data.seq&&cached!==started)return
        if(!navigator.onLine||plan.source!=='workspace'||!Array.isArray(floor.peers))throw Error()
        exactTotals(plan,queue,data.briefs)
        fullAt=performance.now();retryAt=0
        cached=data
        const briefs=active(data)
        cache=queue
        pending=queue.stats.pending>0
        const ids=new Set(floor.peers.map(p=>p.id))
        const people=data.people.filter(p=>p.active&&p.id!==data.me.id&&ids.has(p.role==='owner'?'@owner':p.id))
        const contacts=new Set(people.map(p=>p.role==='owner'?'@owner':p.id))
        floor.peers=floor.peers.filter(p=>contacts.has(p.id))
        drafts.opened(data.me,data.host?.company)
        requireSignIn(false)
        set(old=>({host:data.host,user:member(data),briefs,seq:data.seq,
          trails:transitions(floor.mine,old&&old.user.id===data.me.id&&old.user.role===data.me.role&&old.seq<=data.seq?old.trails:undefined),
          pending:queue.stats.pending,queue,people,floor,plan}))
      }catch(error){
        if(signal.aborted)return
        // After a single interrupted refresh, clear the private scene and
        // re-read the seat once promptly. reset() clears cached, so a second
        // failure falls back to the normal interval. Writes never run here.
        const temporary=error instanceof TemporaryOutage||error instanceof TypeError||
          error instanceof DOMException&&error.name==='TimeoutError'
        const recover=error instanceof ChangedQueue||!!cached&&navigator.onLine&&temporary
        retryAt=recover?performance.now()+1100:0
        reset(temporary||error instanceof ChangedQueue,error instanceof SignInRequired)
      }
    },()=>retryAt?Math.max(32,retryAt-performance.now()):observing.current&&cached?1400:pending?2000:cached?6000:12000,{focus:true,online:true})
    refresh.current=()=>{fullAt=-Infinity;loop.refresh()}
    const floorChanged=(event:Event)=>{if(!activityOnly(event))refresh.current()}
    window.addEventListener(privateNotice,loop.refresh)
    window.addEventListener(workNotice,floorChanged)
    return ()=>{
      window.removeEventListener(privateNotice,loop.refresh);window.removeEventListener(workNotice,floorChanged)
      adopt.current=()=>{};loop.stop();window.removeEventListener('offline',offline)
    }
  },[cycle,drafts])
  return {drafts,signedOut,snapshot:snapshot??undefined,failed:snapshot===null,reload:()=>refresh.current(),adopt:(read:QueueRead)=>adopt.current(read)}
}
