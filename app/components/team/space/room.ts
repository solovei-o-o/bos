import {useEffect,useMemo,useState} from 'react'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
import type {Area,ReadState} from './activity'
import type {Artifact} from './artifacts'
import {visibleChannels,readBriefPage,portion,readReport,type Brief,type Expense,type Task,type Part,type Report,type Slice,type Snapshot} from './cloud'
import {threadOf} from './orbit/conversations'
import {shelfSize} from './layout'
import type {Filter} from './Relations'

export type Entry={key:string;kind:Artifact;title:string;detail?:string;note?:string;task?:Task;question?:Brief;recipient?:string;mate?:Entry}
type Scope={area:Area;user:string;role:string;locale:string;link?:Filter}
const same=(a?:Scope,b?:Scope)=>a&&b&&a.user===b.user&&a.role===b.role&&a.area===b.area&&a.locale===b.locale&&a.link===b.link

function list(area:Area,s:Snapshot,inbox:boolean,r:Report|undefined,locale:Parameters<typeof words>[0],link?:Filter,batch?:Slice){
  const w=words(locale)
  const rows:Entry[]=[],stats:string[]=[],zeros:string[]=[]
  const money=(n:string,scale:number,unit:string)=>{
    const amount=Number(n)/10**scale
    if(!/^[A-Z]{3}$/.test(unit))return new Intl.NumberFormat(locale,{maximumFractionDigits:scale}).format(amount)+' '+unit
    return new Intl.NumberFormat(locale,{style:'currency',currency:unit,minimumFractionDigits:Math.min(2,scale),maximumFractionDigits:scale}).format(amount)
  }
  const who=(id?:string)=>id==='me'?w('Я','Я','Me','אני'):s.floor.peers.find(p=>p.id===id)?.label
  if(area==='dot'){
    for(const q of s.briefs){
      if(inbox&&q.status!=='open')continue
      rows.push({key:q.id,title:threadOf(q).text,kind:q.status==='open'?'queue':q.proposal?.type??'reply',question:q})
    }
  }else if(area==='plan'){
    for(const t of batch?batch.rows as Task[]:s.plan.tasks){
      const label=who(t.person)
      const note=t.other?(link==='blocks'?w('Чекає на','Ждёт','Waiting for','ממתין ל'):w('Частина','Часть','Part of','חלק מתוך'))+' · '+t.other:label
      const mate:Entry|undefined=t.target&&t.other?{key:t.target,title:t.other,kind:'task'}:undefined
      rows.push({key:t.target?JSON.stringify([t.id,t.target]):t.id,kind:'task',title:t.title,detail:t.due,note,mate,task:t.assignedToMe?t:undefined})
    }
  }else if(area==='team'){
    for(const p of s.people){
      const n=s.floor.peers.find(peer=>peer.id===(p.role==='owner'?'@owner':p.id))?.unread
      if(link==='unread'&&!n)continue
      rows.push({key:p.id,title:p.name,detail:n?String(n):undefined,kind:'message',recipient:p.id})
    }
  }else if(area==='expenses'||area==='finance'){
    for(const v of batch?batch.rows as Expense[]:s.plan.expenses)
      rows.push({key:v.id,title:v.title,kind:'cost',detail:money(v.minorUnits,v.decimals,v.currency),note:who(v.person)})
    if(r)stats.push(
      w('Надходження','Поступления','Incoming','הכנסות')+' · '+money(r.minorUnits.incoming,r.decimals,r.currency),
      w('Витрати','Расходы','Outgoing','הוצאות')+' · '+money(r.minorUnits.outgoing,r.decimals,r.currency))
  }else if(r){
    if(area==='standards')r.sections.forEach((v,i)=>{
      if(!link||link===v.kind)rows.push({key:'s'+i,title:v.title,detail:v.summary,kind:'book'})
    })
    // Reports contain measures, not individual leads or client identifiers.
    // Never represent a zero-valued measure as a customer standing at a desk.
    const metric=(key:string,title:string,n:number)=>{
      if(n>0)rows.push({key,title,detail:String(n),kind:'chart'})
      else {stats.push(title+' · 0');zeros.push(key)}
    }
    if(area==='leads'){
      metric('leads',w('Заявки','Заявки','Leads','פניות'),r.today.leads)
      if(Number.isSafeInteger(r.today.valid))metric('valid',w('Валідні','Валидные','Valid','תקינות'),r.today.valid)
      if(Number.isSafeInteger(r.today.confirmed))metric('confirmed',w('Підтверджені','Подтверждены','Confirmed','אושרו'),r.today.confirmed)
      if(Number.isSafeInteger(r.today.appointments))metric('appointments',w('Зустрічі','Встречи','Meetings','פגישות'),r.today.appointments)
      metric('sold',w('Продажі','Продажи','Sold','מכירות'),r.today.sold)
    }
    if(area==='traffic'){
      metric('visits',w('Візити','Визиты','Visits','ביקורים'),r.visits)
      metric('submitted',w('Заявки','Заявки','Leads','פניות'),r.submitted)
      if(Number.isSafeInteger(r.confirmed))metric('confirmed',w('Підтверджені','Подтверждены','Confirmed','אושרו'),r.confirmed)
      if(Number.isSafeInteger(r.sold))metric('sold',w('Продажі','Продажи','Sold','מכירות'),r.sold)
    }
  }
  return {rows,stats,zeros}
}

// The WebGL layer receives only the five visible kinds and a slot index.
// No names, titles, user identifiers or client details are sent to the GPU.
export function useRoom(s:Snapshot|undefined,area:Area|undefined,inbox:boolean,recipient:string,link?:Filter,detailsOnly=false){
  const {locale}=useI18n()
  const networks=visibleChannels(s)
  const net=area==='traffic'?networks.find(n=>n===link)??networks[0]:undefined
  if(area==='traffic')link=net
  const scope=s&&area?{area,user:s.user.id,role:s.user.role,locale,link}:undefined
  const queueFilter=link==='review'||link==='answered'||link==='applied'?link:undefined
  const report=!detailsOnly&&(!link||net||area==='standards'&&(link==='process'||link==='principle'))&&(area==='finance'||area==='standards'||area==='traffic'&&net||area==='leads')?area:undefined
  const [data,set]=useState<{scope:Scope;result?:Report;error?:boolean}>()
  const [revision,retry]=useState(0)
  const [choice,choose]=useState<{scope:Scope;line?:string;page?:number;mate?:boolean}>()
  const [history,append]=useState<{scope:Scope;seq:number;inbox:boolean;page:number;rows?:Brief[];error?:boolean}>()
  const [pageData,received]=useState<{scope:Scope;seq:number;page:number;value?:Slice;error?:boolean}>()
  useEffect(()=>{
    // A bar may be selected before the destination room has loaded its report.
    choose(previous=>same(previous?.scope,scope)?previous:undefined)
    set(undefined)
    if(!report||!scope)return
    const ac=new AbortController()
    readReport(report,locale,ac.signal,net).then(result=>{if(!ac.signal.aborted)set({scope,result})})
      .catch(()=>{if(!ac.signal.aborted)set({scope,error:true})})
    return ()=>ac.abort()
  },[s?.user.id,s?.user.role,area,locale,link,revision,detailsOnly])
  const current=same(data?.scope,scope)?data:undefined
  const selected=same(choice?.scope,scope)?choice:undefined
  const key=selected?.line??(area==='team'&&!selected?recipient:undefined)
  const part:Part|undefined=link&&['mine','assigned','blocks','parent','requested','submitted','active','planned','blocked'].includes(link)?link as Part:
    area==='plan'?'tasks':area==='finance'||area==='expenses'?'expenses':undefined
  const revisions=useMemo(()=>{
    if(area!=='dot'||!s)return
    if(!queueFilter)return inbox?s.queue.open:s.queue.all
    return Array.from(s.queue.marks.values()).filter(m=>m.phase===queueFilter).map(m=>m.seq)
  },[s?.queue,area,inbox,queueFilter])
  const available=part==='active'||part==='planned'||part==='blocked'?s?.plan.work?.[part]:part?s?.plan.relations?.[part]:revisions?.length
  const last=available===undefined?Infinity:Math.max(0,Math.ceil(available/shelfSize)-1)
  const requestPage=Math.max(0,Math.min(last,selected?.page??0))
  const offsetWanted=requestPage*shelfSize
  const remote=part&&(!!link||offsetWanted>=(part==='tasks'?s?.plan.tasks.length??0:s?.plan.expenses.length??0)&&
    offsetWanted<(available??0))?part:undefined
  useEffect(()=>{
    if(!remote||!s||!scope){received(undefined);return}
    const ac=new AbortController()
    const base={scope,page:requestPage,seq:s.seq}
    portion(s,remote,requestPage,ac.signal).then(value=>{
      if(!ac.signal.aborted)received({...base,value})
    }).catch(()=>{if(!ac.signal.aborted)received({...base,error:true})})
    return ()=>ac.abort()
  },[s,area,locale,remote,revision,requestPage,available])
  const segment=remote&&same(pageData?.scope,scope)&&pageData?.seq===s?.seq&&pageData?.page===requestPage?pageData:undefined
  const wanted=revisions?.slice(offsetWanted,offsetWanted+shelfSize)
  const missing=!!wanted?.some(seq=>!s?.briefs.some(q=>q.seq===seq))
  const historyPart=missing&&history&&same(history.scope,scope)&&history.seq===s?.seq&&history.page===requestPage&&history.inbox===inbox?history:undefined
  useEffect(()=>{
    if(!missing||!s||!scope||!wanted){append(undefined);return}
    const ac=new AbortController()
    const base={scope,seq:s.seq,inbox,page:requestPage}
    readBriefPage(s,wanted,ac.signal).then(rows=>{if(!ac.signal.aborted)append({...base,rows})})
      .catch(()=>{if(!ac.signal.aborted)append({...base,error:true})})
    return ()=>ac.abort()
  },[s?.user.id,s?.user.role,s?.seq,area,locale,link,inbox,revision,requestPage,missing])
  const {rows:items,stats,zeros}=useMemo(()=>s&&area&&(!remote||segment?.value)&&(!missing||historyPart?.rows)?
    list(area,historyPart?.rows?{...s,briefs:historyPart.rows}:queueFilter?{...s,briefs:s.briefs.filter(q=>s.queue.marks.get(q.id)?.phase===queueFilter)}:s,inbox,current?.result,locale,link,segment?.value):
    {rows:[] as Entry[],stats:[] as string[],zeros:[] as string[]},[s,area,inbox,historyPart,current,locale,link,remote,segment,missing])
  const pending=s?.pending??0
  const reading:ReadState=remote&&segment?.error||current?.error||historyPart?.error?'error':
    remote&&!segment?.value||missing&&!historyPart?.rows?'reading':
    !report?'idle':current?.result?'ready':'reading'
  const total=segment?.value?.total??available??items.length
  const paged=!!remote||missing
  const pages=Math.ceil(total/shelfSize)
  const found=key?items.findIndex(entry=>entry.key===key):-1
  const page=!paged&&found>=0?Math.floor(found/shelfSize):Math.max(0,Math.min(pages-1,requestPage))
  const offset=page*shelfSize
  const rows=paged?items:items.slice(offset,offset+shelfSize)
  // A dependency is one directed edge, not another copy of a task.
  // Focus the two actual endpoints. Other edges remain selectable below.
  const edge=(link==='blocks'||link==='parent')&&rows.length?rows[Math.max(0,found)]:undefined
  const pair=edge?.mate?[edge,edge.mate]:undefined
  const pieces=pair??(area==='team'?[]:rows)
  const cursor=pair?offset+Math.max(0,found):found<0?-1:found+(paged?offset:0)
  const slot=pair?selected?.mate?1:0:cursor>=0&&area!=='team'?cursor-offset:-1
  const picked=pair?pair[slot]:items[found] as Entry|undefined
  return {reading,rows,cursor,offset,page,pages,pieces,total,stats,link,picked,pair,slot,pending,
    net,zeros,report:current?.result,highlight:key,
    drill:(board:'traffic'|'leads',metric:string,net?:Report['channel'])=>{
      if(s)choose({scope:{area:board,user:s.user.id,role:s.user.role,locale,link:net},line:metric})
    },
    refresh:()=>{set(undefined);received(undefined);append(undefined);retry(v=>v+1)},clear:()=>choose(undefined),
    select:(line:string,mate=false)=>{if(scope)choose({scope,line,page,mate})},
    turn:(page:number)=>{if(scope)choose({scope,page})}}
}
