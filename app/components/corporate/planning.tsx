'use client'
import {useLivePanel} from './live-panel'
import {assistantUrl} from '../../lib/assistant-adapters'
import {registerLanguages} from '../i18n/uk.ts'
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { WorkMenuButton } from '../work-menu/context'
import { api, jsonBody } from '../api'
import { useI18n, localeMetadata } from '../i18n'
import { symText } from './symbiotic-copy'
import { goalCopy,goalTitle } from './goals-copy'
import { ClickUpPanel } from './clickup'
import { planningLabels, type PlanLabels } from './planning-labels'
import type { readCorePlanning } from '../../server/core-planning'
import './planning.css'

type Plan = Awaited<ReturnType<typeof readCorePlanning>>
type Node = Plan['nodes'][number]
type Entry = Plan['entries'][number]
type Write = (p:Record<string,unknown>) => Promise<boolean>
const path = '/api/core/planning'
const day = (d:Date) => d.toISOString().slice(0,10)
function monthRange(date:Date,delta=0) {
  const y = date.getUTCFullYear(), m = date.getUTCMonth()+delta
  return {from:day(new Date(Date.UTC(y,m,1))),to:day(new Date(Date.UTC(y,m+1,0)))}
}
function nodeTitle(n:Node,l:PlanLabels) {
  switch(n.id) {
    case 'core':case 'ngo':case 'boarding':case 'media':case 'meta':case 'google':case 'offers':case 'adu':case 'garage':return l[n.id]
    default:return n.title
  }
}
function nodePaths(nodes:Node[],l:PlanLabels) {
  const byId=new Map(nodes.map(n=>[n.id,n]))
  const pairs=nodes.map(n=>{
    const names=[nodeTitle(n,l)],seen=new Set([n.id])
    let parent=n.parentId
    while(parent && byId.has(parent) && !seen.has(parent)){
      seen.add(parent);const ancestor=byId.get(parent)!
      names.unshift(nodeTitle(ancestor,l));parent=ancestor.parentId
    }
    return [n.id,names.join(' / ')] as const
  })
  return new Map(pairs.sort((a,b)=>a[1].localeCompare(b[1])))
}
function Field({name,children}:{name:string;children:ReactNode}) { return <label className="plan-field"><span>{name}</span>{children}</label> }
function input(form:HTMLFormElement) {return Object.fromEntries(Array.from(new FormData(form),([k,v])=>[k,String(v)]))}
function options(nodes:Map<string,string>) {return [...nodes].map(([id,name])=><option value={id} key={id}>{name}</option>)}
function EntryForm({data,l,paths,initial,initialGoal,write,busy}:{data:Plan;l:PlanLabels;paths:Map<string,string>;initial:string;initialGoal:string;write:Write;busy:boolean}) {
  const {locale}=useI18n(),gl=goalCopy[locale];
  const [goal,setGoal]=useState(initialGoal);
  const [kind,setKind]=useState<Entry['kind']>('task')
  const [node,setNode]=useState(initial)
  const today=day(new Date()), initialDate=today>=data.range.from && today<=data.range.to?today:data.range.from
  const [start,setStart]=useState(initialDate),[end,setEnd]=useState(initialDate)
  const [person,setPerson]=useState(data.selfId),[sprint,setSprint]=useState('')
  const linked=data.projects.filter(x=>x.nodeId===node).map(p=>p.id)
  const recipients=data.recipients.filter(p=>!linked.length || ['owner','admin','tech','finance'].includes(p.appRole) || p.projectIds.some(id=>linked.includes(id)))
  const sprints=data.sprints.filter(s=>s.nodeId===node&&s.startDate<=start&&s.endDate>=end)
  const goals=data.goals.filter(g=>g.nodeIds.includes(node));
  const selectedGoal=goals.some(g=>g.id===goal)?goal:'';
  const who=recipients.some(p=>p.id===person)?person:data.selfId
  const when=sprints.some(s=>s.id===sprint)?sprint:''
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f=e.currentTarget,v=input(f)
    const ok=await write({action:'create_entry',kind,nodeId:node,title:v.title,body:v.body,startDate:start,endDate:end,
      assigneeId:kind==='report'?data.selfId:who,...(kind==='task'&&selectedGoal?{goalId:selectedGoal}:{}),...(kind==='task'&&when?{sprintId:when}:{})})
    if(ok) { (f.elements.namedItem('title') as HTMLInputElement).value='';(f.elements.namedItem('body') as HTMLTextAreaElement).value='' }
  }
  return <form className="plan-form" onSubmit={submit}><fieldset disabled={busy}>
    <Field name={l.kind}><select value={kind} onChange={e=>setKind(e.target.value as Entry['kind'])}><option value="task">{l.task}</option>{data.canManage&&<option value="sprint">{l.sprint}</option>}<option value="report">{l.report}</option></select></Field>
    <Field name={l.node}><select value={node} onChange={e=>setNode(e.target.value)}>{options(paths)}</select></Field>
    <Field name={l.title}><input name="title" required maxLength={160}/></Field>
    <Field name={l.start}><input type="date" required value={start} onChange={e=>{const v=e.target.value;setStart(v);if(v>end)setEnd(v)}}/></Field>
    <Field name={l.end}><input type="date" required min={start} value={end} onChange={e=>setEnd(e.target.value)}/></Field>
    {data.canManage&&kind!=='report'&&<Field name={l.assignee}><select value={who} onChange={e=>setPerson(e.target.value)}>{recipients.map(p=><option key={p.id} value={p.id}>{p.id==='@owner'?l.owner:p.name}</option>)}</select></Field>}
    {kind==='task'&&goals.length>0&&<Field name={gl.goalField}><select value={selectedGoal} onChange={e=>setGoal(e.target.value)}><option value="">{gl.noGoal}</option>
      {goals.map(g=><option value={g.id} key={g.id}>{goalTitle(g.id,g.title,gl)}</option>)}</select></Field>}
    {kind==='task'&&<Field name={l.sprintChoice}><select value={when} onChange={e=>setSprint(e.target.value)}><option value="">{l.none}</option>{sprints.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></Field>}
    <Field name={kind==='report'?l.reportText:l.description}><textarea name="body" required={kind==='report'} maxLength={3000} rows={3}/></Field>
    <button type="submit" className="plan-action">{l.add}</button>
  </fieldset></form>
}
function NodeForms({data,l,paths,busy,write}:{data:Plan;l:PlanLabels;paths:Map<string,string>;busy:boolean;write:Write}) {
  async function submit(e:FormEvent<HTMLFormElement>,mode:'node'|'link') {
    e.preventDefault();const f=e.currentTarget,v=input(f)
    const ok=await write(mode==='node'?{action:'create_node',parentId:v.node,title:v.title}:
      {action:'link_project',nodeId:v.node,projectId:v.project,previousNodeId:data.projects.find(p=>p.id===v.project)?.nodeId??null})
    if(ok&&mode==='node') (f.elements.namedItem('title') as HTMLInputElement).value=''
  }
  return <div className="plan-nodeforms"><form onSubmit={e=>submit(e,'node')} className="plan-form"><fieldset disabled={busy}>
    <Field name={l.parent}><select name="node" defaultValue="core">{options(paths)}</select></Field><Field name={l.nodeName}><input required maxLength={160} name="title"/></Field>
    <button className="plan-action">{l.newNode}</button></fieldset></form>
    {data.projects.length>0?<form onSubmit={e=>submit(e,'link')} className="plan-form"><fieldset disabled={busy}>
      <Field name={l.crmProject}><select name="project">{data.projects.map(p=><option value={p.id} key={p.id}>{p.name} · {p.nodeId?paths.get(p.nodeId):l.unlinked}</option>)}</select></Field>
      <Field name={l.node}><select name="node" defaultValue="offers">{options(paths)}</select></Field>
      <button className="plan-action">{l.link}</button></fieldset></form>:<p>{l.noProjects}</p>}
  </div>
}
function EntryView({entry,l,busy,write,format,paths,data}:{entry:Entry;l:PlanLabels;busy:boolean;write:Write;
  format:(d:string)=>string;paths:Map<string,string>;data:Plan}) {
  const {locale}=useI18n(),gl=goalCopy[locale]
  const [edit,setEdit]=useState(false)
  const e=entry,sprints=data.sprints.filter(s=>s.nodeId===e.nodeId)
  const linked=data.projects.filter(p=>p.nodeId===e.nodeId).map(p=>p.id)
  const recipients=data.recipients.filter(p=>!linked.length || ['owner','admin','tech','finance'].includes(p.appRole) || p.projectIds.some(id=>linked.includes(id)))
  const statusName=(s:string)=>s==='done'?l.completed:s==='active'?l.active:s==='blocked'?l.blocked:l.planned
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();const v=input(event.currentTarget)
    if(e.kind==='sprint'){
      if(await write({action:'update_sprint',id:e.id,revision:e.revision,title:v.title,body:v.body,startDate:v.start,endDate:v.end}))setEdit(false);
      return;
    }
    if(await write({action:'update_task',...(data.canManage&&!e.launchFollowup?{title:v.title,body:v.body}:{}),id:e.id,revision:e.revision,status:v.status,progress:v.progress,
      startDate:v.start,endDate:v.end,sprintId:v.sprint||null,...(v.goal!==undefined?{goalId:v.goal||null}:{}),...(v.assignee?{assigneeId:v.assignee}:{})}))setEdit(false)
  }
  return <article data-work-record className="plan-entry"><div className="plan-entry-date"><time dateTime={e.startDate}>{format(e.startDate)}</time>
    {e.endDate!==e.startDate&&<time dateTime={e.endDate}>– {format(e.endDate)}</time>}</div><div>
    <small>{l[e.kind]} · {paths.get(e.nodeId)}</small><h4>{e.title}</h4><p>{e.assignee==='@owner'?l.owner:e.assignee}
      {e.kind==='task'?' · '+statusName(e.status):''}{e.sprintId?' · '+(sprints.find(s=>s.id===e.sprintId)?.title??l.sprint):''}</p>
    {e.goalId&&e.goalTitle&&<small>{gl.goalField} · {goalTitle(e.goalId,e.goalTitle,gl)}</small>}
    {/^(dot-followup-[0-9a-f]{32})$/.test(e.id)&&e.status!=='done'&&<a data-record-action href={assistantUrl('/api/core/symbiotic/source/'+e.id)}>{symText(locale,'source')}</a>}
    {e.body&&<p className="plan-text">{e.id.startsWith('clickup-') && /^https:\/\/app\.clickup\.com\/t\/[A-Za-z0-9-]+$/.test(e.body)
      ? <a href={e.body} target="_blank" rel="noopener noreferrer">ClickUp</a> : e.body}</p>}{e.progress&&<p className="plan-text"><strong>{l.progress}</strong> {e.progress}</p>}
    {(e.kind==='task'&&e.goalStage!=='completed'&&(!e.launchFollowup||e.status!=='done')||e.kind==='sprint'&&data.canManage)&&(edit?<form onSubmit={submit} className="plan-form"><fieldset disabled={busy}>{data.canManage&&!e.launchFollowup&&<><Field name={l.title}><input name="title" maxLength={160} defaultValue={e.title} required/></Field><Field name={l.description}><textarea name="body" maxLength={3000} defaultValue={e.body}/></Field></>}{e.kind==='task'&&<Field name={l.status}>
      <select name="status" defaultValue={e.status}>{(e.launchFollowup?['planned','active','blocked']:['planned','active','blocked','done']).map(s=><option key={s} value={s}>{statusName(s)}</option>)}</select></Field>}
      <Field name={l.start}><input type="date" name="start" defaultValue={e.startDate} required/></Field>
      <Field name={l.end}><input type="date" name="end" defaultValue={e.endDate} required/></Field>
      {e.kind==='task'&&<><Field name={l.sprintChoice}><select name="sprint" defaultValue={e.sprintId??''}><option value="">{l.none}</option>{sprints.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></Field>
      {data.canManage&&!e.launchFollowup&&<Field name={l.assignee}><select name="assignee" defaultValue={e.assigneeId}>{recipients.map(p=><option value={p.id} key={p.id}>{p.id==='@owner'?l.owner:p.name}</option>)}</select></Field>}
      {data.canManage&&!e.launchFollowup&&data.goals.some(g=>g.nodeIds.includes(e.nodeId))&&<Field name={gl.goalField}>
        <select name="goal" defaultValue={e.goalId??''}><option value="">{gl.noGoal}</option>{data.goals.filter(g=>g.nodeIds.includes(e.nodeId)).map(g=><option value={g.id} key={g.id}>{goalTitle(g.id,g.title,gl)}</option>)}</select></Field>}
      <Field name={l.progress}><textarea name="progress"  defaultValue={e.progress} maxLength={3000} rows={2}/></Field></>}<button>{l.save}</button>
      <button type="button" onClick={()=>setEdit(false)}>{l.cancel}</button></fieldset></form>:<><button data-record-action type="button" onClick={()=>setEdit(true)}>{l.update}</button> <WorkMenuButton record/></>)}
  </div></article>
}

function Calendar({data,format,startsLabel,onDay}:{data:Plan;format:string;startsLabel:string;onDay:(date:string)=>void}) {
  const start = Date.parse(data.range.from+'T00:00:00Z'), end=Date.parse(data.range.to+'T00:00:00Z')
  if(end-start>41*86400000 || start===end)return null
  const weekdays=new Intl.DateTimeFormat(format,{weekday:'short',timeZone:'UTC'})
  const full=new Intl.DateTimeFormat(format,{dateStyle:'full',timeZone:'UTC'})
  const starts=new Map(data.calendar.map(d=>[d.date,d.starts]))
  const offset=(new Date(start).getUTCDay()+6)%7
  const cells=[]
  for(let current=start;current<=end;current+=86400000){
    const date=day(new Date(current)),count=starts.get(date)??0
    cells.push(<button type="button" key={date} className={count?'has-entries':''}
      aria-label={full.format(current)+' · '+startsLabel+' '+count} onClick={()=>onDay(date)}>
      <span>{new Date(current).getUTCDate()}</span>{count>0&&<small>{count}</small>}</button>)
  }
  return <div className="plan-calendar">
    {Array.from({length:7},(_,i)=><small key={i}>{weekdays.format(Date.UTC(2026,0,5+i))}</small>)}
    {Array.from({length:offset},(_,i)=><span key={'blank-'+i} aria-hidden="true"/>)}{cells}
  </div>
}

export function PlanningPanel() {
  const {locale}=useI18n(),l=planningLabels[locale]
  const [start]=useState(()=>{
    const q=new URLSearchParams(typeof window==='undefined'?'':location.search)
    const entry=q.get('entry'),date=q.get('day')
    const goal=q.get('goal')??''
    const valid=entry&&entry.length<=160&&date&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&
      Number.isFinite(Date.parse(date))&&day(new Date(date+'T00:00:00Z'))===date
    return {goal,fromInbox:q.get('via')==='inbox',node:goal?q.get('node')??'':'',
      entry:valid?entry:'',range:valid?{from:date,to:date}:monthRange(new Date())}
  })
  const quick=registerLanguages({ru:['Сегодня','Следующие 30 дней'],en:['Today','Next 30 days'],he:['היום','30 הימים הבאים']})[locale]
  const [assignee,setAssignee]=useState('')
  const {goal:goalStart,fromInbox}=start
  const [entryId,setEntryId]=useState(start.entry)
  const [period,setPeriod]=useState(start.range),[draft,setDraft]=useState(start.range),[node,setNode]=useState(start.node),[page,setPage]=useState(1)
  const [serial,setSerial]=useState(0),[busy,setBusy]=useState(false)
  const [writeError,setError]=useState<keyof PlanLabels|null>(null),[saved,setSaved]=useState(false)
  const key=useRef<{payload:string;id:string}|null>(null),lock=useRef(false)
  const q=new URLSearchParams({...period,page:String(page),...(assignee?{assigneeId:assignee}:{}),...(node?{nodeId:node}:{}),...(entryId?{entryId}:{})})
  const {data,error:readFailed}=useLivePanel<Plan>(path+'?'+q,{version:serial,poll:0})
  const loading=!data&&!readFailed
  const error=readFailed?'error':writeError
  function selectPeriod(next:typeof period){
    setError(null)
    if(entryId){
      setEntryId('');
      const url=new URL(window.location.href);url.searchParams.delete('entry');url.searchParams.delete('day');url.searchParams.delete('via');
      window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
    }
    setPage(1);setDraft(next);setPeriod(next);setSaved(false)}
  async function write(p:Record<string,unknown>) {
    if(lock.current)return false
    lock.current=true;setBusy(true);setSaved(false);setError(null)
    const payload=JSON.stringify(p)
    if(key.current?.payload!==payload)key.current={payload,id:crypto.randomUUID()}
    try{await api(path,{method:'POST',...jsonBody({...p,requestId:key.current.id})});key.current=null;setSaved(true);setSerial(v=>v+1);return true}
    catch(e){const s=(e as {status?:number}).status;setError(s===409?'stale':s===422?'invalid':'error');return false}
    finally{lock.current=false;setBusy(false)}
  }
  const fmt=new Intl.DateTimeFormat(localeMetadata[locale].format,{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})
  const paths=nodePaths(data?.nodes??[],l)
  const canShow=data&&!loading
  return <section className="core-planning" aria-label={l.calendar}>
    {entryId&&<div className="plan-header"><a href={fromInbox?'/core?tab=inbox':'/core?tab=modules'}>{fromInbox?l.inbox:l.week}</a></div>}
    <div className="plan-header"><h2>{l.calendar}</h2><div className="plan-period-tools"><div className="plan-month-control">
      <button aria-label={l.prev} onClick={()=>selectPeriod(monthRange(new Date(period.from+'T00:00:00Z'),-1))}><span aria-hidden="true">‹</span></button>
      <button onClick={()=>selectPeriod(monthRange(new Date()))}>{l.current}</button>
      <button aria-label={l.next} onClick={()=>selectPeriod(monthRange(new Date(period.from+'T00:00:00Z'),1))}><span aria-hidden="true">›</span></button></div><div className="plan-range-control">
      <button onClick={()=>{const today=day(new Date());selectPeriod({from:today,to:today})}}>{quick[0]}</button>
      <button onClick={()=>{const now=new Date();selectPeriod({from:day(now),to:day(new Date(now.getTime()+29*86400000))})}}>{quick[1]}</button>
    </div></div></div>
    <form className="plan-form" onSubmit={e=>{e.preventDefault();if(draft.from>draft.to||Date.parse(draft.to)-Date.parse(draft.from)>366*86400000){setError('invalidPeriod');return}selectPeriod({...draft})}}>
      <fieldset><Field name={l.from}><input type="date" value={draft.from} required onChange={e=>setDraft({...draft,from:e.target.value})}/></Field>
      <Field name={l.to}><input type="date" min={draft.from} value={draft.to} required onChange={e=>setDraft({...draft,to:e.target.value})}/></Field>
      <Field name={l.node}><select value={node} onChange={e=>{setNode(e.target.value);setPage(1)}}><option value="">{l.all}</option>{options(paths)}</select></Field>
      {data?.canManage&&<Field name={l.assignee}><select value={assignee} onChange={e=>{setAssignee(e.target.value);setPage(1)}}><option value="">{l.allAssignees}</option>{data.recipients.map(p=><option key={p.id} value={p.id}>{p.id==='@owner'?l.owner:p.name}</option>)}</select></Field>}
      <button>{l.apply}</button></fieldset></form>
    {error&&<p role="alert">{l[error]} <button type="button" onClick={()=>{setError(null);setSerial(v=>v+1)}}>{l.retry}</button></p>}
    {saved&&<p role="status">{l.saved}</p>}{loading&&<p role="status">{l.loading}</p>}
    {!entryId&&data?.canManage&&(data.clickUpConfigured||data.clickUpState)&&<div className="plan-tools">
      <ClickUpPanel lists={data.clickUpLists} lastSync={data.clickUpState?.lastSync??null} previewEnabled={data.clickUpConfigured} paths={paths} initialNode={node} onImported={()=>setSerial(value=>value+1)}/>
    </div>}
    {canShow&&entryId&&<div><h3>{l.entry}</h3>{data.entries.length===0?<p>{l.missingEntry}</p>:data.entries.map(e=><EntryView key={e.id} entry={e} l={l} busy={busy} write={write} format={v=>fmt.format(new Date(v+'T00:00:00Z'))} paths={paths} data={data}/>)}</div>}
    {canShow&&!entryId&&<><dl className="plan-kpis" aria-label={l.counts}>{(['tasks','done','overdue','reports','leads','confirmed'] as const)
      .filter(k=>data.report[k]!==null).map(k=><div key={k}><dt>{l[k]}</dt><dd>{data.report[k]}</dd></div>)}</dl>
      <div className="plan-tools"><details open={goalStart?true:undefined}><summary>{l.create}</summary><EntryForm key={node+goalStart} initialGoal={goalStart} data={data} l={l} paths={paths} initial={node||data.nodes.find(n=>n.id==='core')?.id||data.nodes[0]?.id||''} busy={busy} write={write}/></details>
      {data.canManage&&<details><summary>{l.structure}</summary><NodeForms data={data} l={l} paths={paths} busy={busy} write={write}/></details>}</div>
      <Calendar data={data} format={localeMetadata[locale].format} startsLabel={l.start} onDay={v=>selectPeriod({from:v,to:v})}/>
      <h3>{l.agenda}</h3>{!data.entries.length&&<p>{l.empty}</p>}
      {data.entries.map(e=><EntryView key={e.id} entry={e} l={l} busy={busy} write={write} format={v=>fmt.format(new Date(v+'T00:00:00Z'))} paths={paths} data={data}/>)}
      {(page>1||data.more)&&<nav className="plan-month-nav"><button disabled={page===1} onClick={()=>setPage(v=>v-1)}>{l.prevPage}</button>
      <span>{page}</span><button disabled={!data.more} onClick={()=>setPage(v=>v+1)}>{l.more}</button></nav>}</>}
  </section>
}
export default PlanningPanel
