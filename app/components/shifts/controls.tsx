'use client'
import {useState,useRef,useId,useEffect,type ReactNode} from 'react'
import {CalendarDays,Clock3,History,X} from 'lucide-react'
import {callbackInstants,clientWall} from '../../lib/callback-time'
import {dayOrder,validSchedule,type ShiftPlan,type ShiftDay} from '../../lib/shift-schedule'
import {localeFormat,useI18n} from '../i18n'
import {staffApi} from '../leadgen/api'
import {controlWords} from './control-copy'
import {deskDate,shiftBase,type ShiftLogRow} from './model'
import {useShiftResource} from './resource'
import './controls.css'

type Plan=ShiftPlan&{userId:string;name:string;projectId:string;projectName:string;savedAt:string|null;actorName:string|null;actorId:string|null}
type Change={
  id:string;actorId:string;actorName:string|null;at:string;kind:'auto'|'late'|'correct'|'approve'
  beforeStart:string;beforeEnd:string|null;afterStart:string;afterEnd:string|null
}
function useWords(){
  const {locale}=useI18n()
  return {locale,w:controlWords[locale]}
}
function dayName(day:number,lang:string){
  return new Intl.DateTimeFormat(lang,{weekday:'short',timeZone:'UTC'}).format(Date.UTC(2026,1,1+day))
}
function key(p:Plan){return JSON.stringify([p.projectId,p.userId])}
function Modal({title,children,close,dirty=false,busy=false}:{title:string;children:ReactNode;close:()=>void;dirty?:boolean;busy?:boolean}){
  const ref=useRef<HTMLDialogElement>(null),label=useId(),{w}=useWords()
  useEffect(()=>{
    const dialog=ref.current!
    const previous=document.activeElement
    dialog.showModal()
    return ()=>{dialog.close();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus()}
  },[])
  function cancel(){if(!busy&&(!dirty||window.confirm(w.unsaved)))close()}
  return <dialog ref={ref} className="shift-modal" aria-labelledby={label} onCancel={e=>{e.preventDefault();cancel()}}>
    <header><div><h2 id={label}>{title}</h2><small>{w.hour}</small></div>
      <button type="button" disabled={busy} aria-label={w.close} onClick={cancel}><X size={18}/></button>
    </header>
    {children}
  </dialog>
}
function useSave(path:'plans'|'edits',complete:()=>void){
  const {w}=useWords()
  const busyRef=useRef(false),last=useRef<{key:string;value:string}|null>(null)
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  async function save(body:object){
    if(busyRef.current)return
    busyRef.current=true
    setBusy(true)
    setError('')
    const key=JSON.stringify(body)
    if(last.current?.key!==key)last.current={key,value:crypto.randomUUID()}
    try{
      await staffApi(shiftBase+path,{method:'POST',body:JSON.stringify({...body,requestId:last.current.value})})
      complete()
    }catch(err){
      const status=(err as {status?:number}).status
      setError(status===409?w.refresh:status===422?(path==='edits'?w.invalid:w.badPlan):w.failed)
    }finally{busyRef.current=false;setBusy(false)}
  }
  return {busy,error,save,setError}
}
function Versions({plan}:{plan:Plan}){
  const {locale,w}=useWords()
  const q=new URLSearchParams({projectId:plan.projectId,userId:plan.userId})
  const {result}=useShiftResource<{rows:Plan[]}>(staffApi,shiftBase+'plans?'+q)
  if(!result?.data)return <p role="status">{result?w.loadFail:w.loading}</p>
  return <ol>{result.data.rows.map(v=><li key={v.revision}>
    <bdi>{v.actorName||v.actorId}</bdi> · {deskDate(locale,v.savedAt)}
    <small>{v.days.length?v.days.map(d=>dayName(d.day,localeFormat(locale))+' '+d.start+'–'+d.end).join(', '):w.noPlan}</small>
    {v.days.length>0&&<small>{w.grace} · {v.graceMinutes}</small>}
  </li>)}</ol>
}
function PlanEditor({plan,onSave,busy,error,changed}:{plan:Plan;onSave:(body:object)=>void;busy:boolean;error:string;changed:(dirty:boolean)=>void}){
  const {locale,w}=useWords()
  const [days,setDays]=useState(plan.days)
  const [grace,setGrace]=useState(plan.graceMinutes)
  const [history,setHistory]=useState(false)
  const modified=grace!==plan.graceMinutes||JSON.stringify(days)!==JSON.stringify(plan.days)
  const picked=dayOrder.map(d=>days.find(o=>o.day===d)).filter((d):d is ShiftDay=>!!d)
  const valid=days.every(d=>!!d.start&&!!d.end)&&validSchedule(days)
  const first=picked[0]
  useEffect(()=>changed(modified),[modified,changed])
  function toggle(day:number,on:boolean){
    setDays(prev=>on?[...prev,{day,start:first?.start||'08:00',end:first?.end||'16:00'}].sort((a,b)=>a.day-b.day):prev.filter(v=>v.day!==day))
  }
  return <form onSubmit={event=>{
    event.preventDefault()
    if(modified&&valid)onSave({userId:plan.userId,projectId:plan.projectId,days,graceMinutes:grace,revision:plan.revision})
  }}>
    <fieldset disabled={busy}>
      <legend>{w.week}</legend>
      <div className="shift-week">
        {dayOrder.map(d=>{
          const item=days.find(x=>x.day===d),name=dayName(d,localeFormat(locale))
          return <div key={d} className="shift-day" data-day={d}>
            <label><input type="checkbox" checked={!!item} onChange={e=>toggle(d,e.target.checked)}/>{name}</label>
            {item?<>
              {(['start','end'] as const).map(field=><input type="time" required key={field} value={item[field]}
                aria-label={name+' · '+w[field]} onChange={e=>{
                  const value=e.target.value
                  setDays(prev=>prev.map(x=>x.day===d?{...x,[field]:value}:x))
                }}/>)}
              {item.end&&item.end<item.start&&<small>{w.overnight}</small>}
            </>:<small>{w.off}</small>}
          </div>
        })}
      </div>
      {picked.length>1&&<button type="button" className="shift-copy-hours"
        onClick={()=>setDays(days.map(d=>({...d,start:first.start,end:first.end})))}>{w.copyHours}</button>}
      {days.length>0&&<label className="shift-grace">{w.grace}
        <select value={grace} onChange={e=>setGrace(Number(e.target.value))}>
          {[5,6,7,8,9,10].map(n=><option value={n} key={n}>{n}</option>)}
        </select>
      </label>}
      <p>{days.length?w.help:w.unscheduledHelp}</p>
    </fieldset>
    {plan.revision>0&&<details onToggle={e=>setHistory(e.currentTarget.open)}>
      <summary>{w.history} · {plan.revision}</summary>
      {history&&<Versions plan={plan}/>}
    </details>}
    {(!valid||error)&&<p role="alert">{valid?error:w.badPlan}</p>}
    <footer><button disabled={busy||!modified||!valid} className="shift-primary" type="submit">{w.apply}</button></footer>
  </form>
}
function ScheduleList({projectId,userId,close,complete}:{projectId:string;userId:string;close:()=>void;complete:()=>void}){
  const {w}=useWords()
  const {result}=useShiftResource<{rows:Plan[]}>(staffApi,shiftBase+'plans'+(projectId?'?projectId='+encodeURIComponent(projectId):''))
  const [selection,select]=useState<string>(),[dirty,setDirty]=useState(false)
  const rows=result?.data?.rows??[]
  const plan=rows.find(p=>key(p)===selection)??rows.find(p=>p.userId===userId)??rows[0]
  const {save,busy,error,setError}=useSave('plans',complete)
  return <Modal title={w.manage} close={close} busy={busy} dirty={dirty}>
    <div className="shift-content">
      {plan?<>
        <label>{w.agent}
          <select className="shift-pick-agent" disabled={busy} value={key(plan)} onChange={e=>{
            if(dirty&&!window.confirm(w.unsaved))return
            select(e.target.value);setDirty(false);setError('')
          }}>{rows.map(p=><option key={key(p)} value={key(p)}>{p.name} · {p.projectName}</option>)}</select>
        </label>
        <PlanEditor key={key(plan)} plan={plan} onSave={save} busy={busy} error={error} changed={setDirty}/>
      </>:<p role="status">{result?result.data?w.empty:w.loadFail:w.loading}</p>}
    </div>
  </Modal>
}
export function Schedules({projectId,userId}:{projectId:string;userId:string}){
  const {w}=useWords(),[open,setOpen]=useState(false),[done,setDone]=useState(false)
  return <div className="shift-schedules">
    <button className="shift-show-plans" type="button" aria-haspopup="dialog" onClick={()=>{setDone(false);setOpen(true)}}>
      <CalendarDays size={16} aria-hidden="true"/>{w.manage}
    </button>
    {done&&<span role="status">{w.saveOk}</span>}
    {open&&<ScheduleList projectId={projectId} userId={userId} close={()=>setOpen(false)} complete={()=>{setOpen(false);setDone(true)}}/>}
  </div>
}

export function ShiftFlags({row,now}:{row:ShiftLogRow;now:string}){
  const {w}=useWords()
  const long=!row.endedAt&&Date.parse(now)-Date.parse(row.startedAt)>=86400000
  return <div className="shift-flags">
    {!!row.autoClosed&&<span>{w.auto}</span>}
    {!!row.unscheduled&&<span>{w.unscheduled}</span>}
    {long&&<span data-attention>{w.long}</span>}
    {!!row.pending&&<span data-attention>{w.pending}</span>}
    {!!row.reviewedAt&&!row.pending&&<span>{w.approved}</span>}
  </div>
}
function Audit({row}:{row:ShiftLogRow}){
  const {locale,w}=useWords()
  const {result}=useShiftResource<{rows:Change[]}>(staffApi,shiftBase+'edits?shiftId='+encodeURIComponent(row.id))
  const range=(a:string,b:string|null)=>deskDate(locale,a)+' – '+(b?deskDate(locale,b):w.open)
  if(!result?.data)return <p role="status">{result?w.loadFail:w.loading}</p>
  return <ol>{result.data.rows.map(e=><li key={e.id}>
    <strong>{w[e.kind]}</strong> · <bdi>{e.kind==='auto'?w.system:e.actorName||e.actorId}</bdi>
    <small><time dateTime={e.at}>{deskDate(locale,e.at)}</time></small>
    <small>{w.before} · <bdi>{range(e.beforeStart,e.beforeEnd)}</bdi></small>
    <small>{w.after} · <bdi>{range(e.afterStart,e.afterEnd)}</bdi></small>
  </li>)}</ol>
}
const wall=(at:string|null)=>at?clientWall(at):''
type Instant={text:string;iso:string}
const init=(at:string|null):Instant=>({text:wall(at),iso:at||''})
function TimeField({value,onChange,label,optional=false,disabled=false}:{value:Instant;onChange:(next:Instant)=>void;label:string;optional?:boolean;disabled?:boolean}){
  const {w}=useWords()
  const choices=callbackInstants(value.text)
  return <div>
    <label>{label}
      <input type="datetime-local" step="1" required={!optional} disabled={disabled}
        value={value.text} onChange={e=>{
          const text=e.target.value,instants=callbackInstants(text)
          onChange({text,iso:instants.length===1?instants[0]:''})
        }}/>
    </label>
    {value.text&&choices.length===0&&<small role="alert">{w.missing}</small>}
    {choices.length>1&&<label>{w.ambiguous}
      <select disabled={disabled} required value={choices.find(instant=>instant.slice(0,19)===value.iso.slice(0,19))??''}
        onChange={e=>onChange({...value,iso:e.target.value})}>
        <option value="">—</option>
        {choices.map(iso=><option key={iso} value={iso}>{iso.slice(11,16)} UTC</option>)}
      </select>
    </label>}
  </div>
}
function HoursEditor({row,now,close,complete}:{row:ShiftLogRow;now:string;close:()=>void;complete:()=>void}){
  const {locale,w}=useWords()
  const [begin,setBegin]=useState(()=>init(row.startedAt)),[end,setEnd]=useState(()=>init(row.endedAt))
  const {busy,error,save}=useSave('edits',complete)
  const changed=begin.iso!==row.startedAt||end.iso!==(row.endedAt??'')
  const approving=!!row.pending&&!!row.endedAt&&!changed
  const valid=!!begin.iso&&(!end.text&&!row.endedAt||!!end.iso&&end.iso>begin.iso)
  return <Modal title={w.edit+' · '+row.name} close={close} dirty={changed} busy={busy}>
    <form className="shift-content" onSubmit={e=>{
      e.preventDefault()
      if(!valid||!changed&&!approving)return
      void save({shiftId:row.id,revision:row.revision,startedAt:begin.iso,endedAt:end.iso||null,action:approving?'approve':'correct'})
    }}>
      <ShiftFlags row={row} now={now}/>
      {row.plannedStart&&<p>{w.planned} · <bdi>{deskDate(locale,row.plannedStart)} – {deskDate(locale,row.plannedEnd)}</bdi></p>}
      {row.observedEnd&&row.observedEnd!==row.endedAt&&<p>{w.actual} · {deskDate(locale,row.observedEnd)}{' '}
        <button disabled={busy} type="button" onClick={()=>setEnd(init(row.observedEnd))}>{w.useActual}</button></p>}
      {!!row.pending&&<p>{w.reviewNotice}</p>}
      <div className="shift-times">
        <TimeField label={w.start} value={begin} disabled={busy} onChange={setBegin}/>
        <TimeField label={w.end} optional={!row.endedAt} value={end} disabled={busy} onChange={setEnd}/>
      </div>
      {!row.endedAt&&<p>{w.manual}</p>}
      {row.changes>0?<section className="shift-timeline"><h3><History size={16} aria-hidden="true"/>{w.history} · {row.changes}</h3>
        <Audit row={row}/></section>:<p>{w.none}</p>}
      <p>{w.historyHint}</p>
      {(!valid||error)&&<p role="alert">{!valid?w.invalid:error}</p>}
      <footer><button disabled={busy} type="button" onClick={close}>{w.cancel}</button>
        <button disabled={busy||!valid||!changed&&!approving} type="submit" className="shift-primary">
          {approving?w.approve:row.pending&&end.iso?w.reviewFix:w.fix}
        </button>
      </footer>
    </form>
  </Modal>
}
export function EditHours({row,now,refresh}:{row:ShiftLogRow;now:string;refresh:()=>void}){
  const {w}=useWords()
  const [editing,setEditing]=useState<ShiftLogRow>()
  const [done,setDone]=useState(false)
  return <>
    <button type="button" className="shift-edit" aria-haspopup="dialog" aria-label={w.edit+' · '+row.name} onClick={()=>{setDone(false);setEditing(row)}}>
      <Clock3 size={15} aria-hidden="true"/>{w.edit}
      {row.changes>0&&<span aria-label={w.history+' · '+row.changes}>{row.changes}</span>}
    </button>
    {done&&<small className="sv-subline" role="status">{w.saveOk}</small>}
    {editing&&<HoursEditor row={editing} now={now} close={()=>setEditing(undefined)}
      complete={()=>{setEditing(undefined);setDone(true);refresh()}}/>}
  </>
}
