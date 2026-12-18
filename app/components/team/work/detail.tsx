'use client'
import {useEffect,useState} from 'react'
import {ArrowUpRight,ChevronDown,CircleStop,Clock3,Flag,GitMerge,History,Link2,Plus,Timer,Trash2,X} from 'lucide-react'
import {currentLocale} from '../../i18n/core'
import {words} from '../../../lib/journey'
import {kyivDay} from '../../../lib/team'
import {blankCard,priorities,type CardPatch,type Collection,type Field,type Library,type Task,type Value} from '../../../lib/work-views'
import type {timeSummary} from '../../../server/team/work-items'
import {dateText,openLink,send,stamp,State,uid,useAction,useLoad} from '../tools'
import {dataPath,libraryPath,timePath} from './state'
import {num,word} from './terms'
import './detail.css'

type Summary=Awaited<ReturnType<typeof timeSummary>>
const language=()=>words(currentLocale())
function Duration({since}:{since:number}){
  const [now,tick]=useState(Date.now)
  useEffect(()=>{const clock=setInterval(()=>tick(Date.now()),1000);return ()=>clearInterval(clock)},[])
  const passed=Math.max(0,Math.min(86400,Math.floor((now-since)/1000)))
  return <bdi dir="ltr">{[Math.floor(passed/3600),Math.floor(passed/60)%60,passed%60].map(n=>String(n).padStart(2,'0')).join(':')}</bdi>
}
export function TimerStatus(){
  const query=useLoad<Summary>(timePath,15000)
  const active=query.data?.running,action=useAction()
  if(!active)return null
  return <div className="yw-ticker" role="status">
    <Clock3 size={16}/><bdi>{active.title??word('time')}</bdi>
    <Duration since={active.started}/>
    <button type="button" className="ym-icon" aria-label={word('stopTimer')} disabled={action.busy}
      onClick={()=>void action.run(()=>send(timePath,{action:'stop',id:active.id}),'','saved')}><CircleStop size={17}/></button>
    {action.feedback}
  </div>
}
export function LogBook({id}:{id:string}){
  const t=language(),query=useLoad<Summary>(timePath+'?task='+encodeURIComponent(id),20000)
  const action=useAction(),[write,toggle]=useState(false),[minutes,count]=useState(30),[note,text]=useState(''),[day,date]=useState(kyivDay)
  const active=query.data?.running
  const run=(args:object)=>action.run(async()=>{
    await send(timePath,args)
    text('');toggle(false)
  },'','saved')
  return <details className="yw-fold" data-work-history>
    <summary><Timer size={16}/>{word('time')} · {t('Історія','История','History','היסטוריה')}
      {active?.task===id&&<Duration since={active.started}/>}<ChevronDown size={16}/></summary>
    <div className="ym-stack">
      <State query={query}/>
      {query.data&&<>
        <div className="ym-row ym-wrap">
          {active?<button className="ym-btn" type="button" disabled={action.busy} onClick={()=>void run({action:'stop',id:active.id})}>
            <CircleStop size={16}/>{word('stopTimer')} <Duration since={active.started}/></button>:
            <button className="ym-btn" type="button" disabled={action.busy} onClick={()=>void run({action:'start',task:id,id:uid()})}>
              <Timer size={15}/>{word('startTimer')}</button>}
          <button className="ym-btn" type="button" aria-pressed={write} onClick={()=>toggle(!write)}><Plus size={16}/>
            {t('Внести час','Добавить время','Log time','רישום זמן')}</button>
        </div>
        {active&&active.task!==id&&<small>{t('Поточний таймер','Текущий таймер','Running timer','טיימר פעיל')} · <bdi>{active.title??word('title')}</bdi></small>}
        {write&&<div className="ym-form">
          <div className="ym-pair">
            <label>{word('date')}<input type="date" max={kyivDay()} value={day} onChange={e=>date(e.target.value)}/></label>
            <label>{t('Хвилини','Минуты','Minutes','דקות')}<input type="number" min={1} max={1440} value={minutes||''} onChange={e=>count(Number(e.target.value))}/></label>
          </div>
          <label>{t('Що зробили','Что сделано','What did you do?','מה נעשה')}<input maxLength={240} value={note} onChange={e=>text(e.target.value)}/></label>
          <button type="button" className="ym-btn" disabled={action.busy||!day||day>kyivDay()||minutes<1||minutes>1440||!Number.isInteger(minutes)}
            onClick={()=>void run({action:'log',id:uid(),task:id,day,minutes,note})}>{word('save')}</button>
        </div>}
        {action.feedback}
        {query.data.logs.map(l=><div className="yw-logline" key={l.id}><Clock3 size={14}/>
          <span>{stamp(new Date(l.started).toISOString())} <bdi>{l.note}</bdi></span><strong>{l.seconds===null?<Duration since={l.started}/>:num(l.seconds/60,1)+' '+t('хв','мин','min','דק׳')}</strong>
          {l.own&&l.seconds!==null&&<button type="button" className="ym-icon" title={word('remove')} aria-label={word('remove')} disabled={action.busy}
            onClick={()=>{if(window.confirm(t('Скасувати запис часу?','Отменить запись времени?','Void this time entry?','לבטל את רישום הזמן?')))void run({action:'void',id:l.id,revision:l.revision})}}><Trash2 size={14}/></button>}
        </div>)}
        {!!query.data.changes.length&&<div className="yw-recent" role="list">
          {query.data.changes.map(x=><div key={x.id} role="listitem" className="yw-logline"><History size={14}/>
            <span>{stamp(x.atTime)} · <bdi>{x.actor==='@me'?t('Я','Я','Me','אני'):x.actor||'Founder'}</bdi></span>
            <span>{x.action==='created'?word('created'):word('updated')} · v{x.revision}</span>
          </div>)}
        </div>}
      </>}
    </div>
  </details>
}
export function FieldInput({field:f,value,change,autoFocus,label}:{field:Field;value?:Value|null;change:(v:Value|null)=>void;autoFocus?:boolean;label?:string}){
  const props={'aria-label':label??f.name,autoFocus,'data-custom':f.id}
  if(f.kind==='choice'||f.kind==='check')return <select {...props} value={String(value??'')} onChange={e=>change(e.target.value===''?null:f.kind==='check'?e.target.value==='true':e.target.value)}>
    <option value="">{word('empty')}</option>
    {(f.kind==='check'?['true','false']:f.choices).map(v=><option key={v} value={v}>{f.kind==='check'?word(v):v}</option>)}</select>
  const number=f.kind==='money'||f.kind==='number'
  return <input {...props} type={number?'number':f.kind} maxLength={512} min={number?-1e12:undefined} max={number?1e12:undefined}
    step={f.kind==='money'?0.01:number?'any':undefined} value={String(value??'')} placeholder={f.unit}
    onChange={e=>change(e.target.value===''?null:number?Number(e.target.value):e.target.value)}/>
}

type Rel=Task['related'][number]
function Links({current,patch,change}:{current?:Task;patch:CardPatch;change:(v:CardPatch)=>void}){
  const [search,find]=useState(''),[q,update]=useState(''),[picked,hold]=useState<Rel[]>([])
  const [kind,set]=useState<'parent'|'blockers'>('blockers')
  const today=kyivDay(),t=language()
  useEffect(()=>{const id=setTimeout(()=>update(search.trim()),240);return ()=>clearTimeout(id)},[search])
  const query=useLoad<Collection>(q?dataPath+'?'+new URLSearchParams({from:today,to:today,search:q}):null)
  const parent=patch.parent===undefined?current?.parent:patch.parent,blockers=patch.blockers??current?.blockers??[]
  const lookup=(id:string)=>picked.find(r=>r.id===id)??current?.related.find(r=>r.id===id)
  const links=[...parent?[parent]:[],...blockers]
  return <div className="yw-relations">
    {current?.restricted&&<small>{t('Частина зв’язків доступна лише відповідальним.','Часть связей видна только ответственным.',
      'Some related tasks are restricted.','חלק מהמשימות המקושרות מוגבלות.')}</small>}
    {links.map(id=>{const row=lookup(id);return <div key={id} className="yw-logline">
      <GitMerge size={14}/><span>{word(id===parent?'parent':'blockers')} · <bdi>{row?.title}</bdi></span>
      {row&&<button type="button" className="ym-icon" title={row.title} aria-label={row.title} onClick={()=>openLink('/crm?view=plan&'+new URLSearchParams({entry:id,day:row.day}))}><ArrowUpRight size={14}/></button>}
      {!current?.restricted&&<button type="button" className="ym-icon" aria-label={word('remove')} onClick={()=>change(id===parent?{parent:null}:{blockers:blockers.filter(x=>x!==id)})}><X size={14}/></button>}
    </div>})}
    {!current?.restricted&&<>
      <div className="ym-pair">
        <select aria-label={t('Тип зв’язку','Тип связи','Link type','סוג קשר')} value={kind} onChange={e=>set(e.target.value as typeof kind)}>
          <option value="blockers">{word('blockers')}</option><option value="parent">{word('parent')}</option>
        </select>
        <input type="search" value={search} maxLength={100} placeholder={t('Знайти задачу','Найти задачу','Find task','חיפוש משימה')}
          onChange={e=>find(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}}/>
      </div>
      {q&&q===search.trim()&&<><State query={query}/>
        {query.data?.items.filter(r=>r.id!==current?.id&&!links.includes(r.id)).map(r=>
          <button key={r.id} className="ym-btn" type="button" onClick={()=>{
            hold(rows=>[...rows,{...r,day:r.endDate}])
            change(kind==='parent'?{parent:r.id}:{blockers:[...blockers,r.id]})
            find('');update('')
          }}><Link2 size={14}/><bdi>{r.title}</bdi> · {dateText(r.endDate)}</button>)}
        {query.data&&!query.data.items.length&&<small>{word('noResults')}</small>}
      </>}
    </>}
  </div>
}
export function TaskFields({task,id,day,patch,change,status}:{task?:Task;id?:string;day:string;patch:CardPatch;change:(p:CardPatch)=>void;status:string}){
  const t=language()
  const defs=useLoad<Library>(libraryPath)
  const query=useLoad<Collection>(!task&&id?dataPath+'?'+new URLSearchParams({from:day,to:day,task:id}):null)
  const existing=task??query.data?.items[0],v={...blankCard(),...existing,...patch}
  const [tags,set]=useState<string>()
  const fields=defs.data?.fields.filter(f=>!f.archived)??[]
  const waiting=existing?.waiting&&(!patch.blockers||patch.blockers.some(id=>existing.related.find(r=>r.id===id)?.status!=='done'))
  return <>
    {waiting&&<div className="ym-warning" role={status==='done'?'alert':'status'}>{t('Спершу завершіть пов’язані задачі.','Сначала завершите связанные задачи.',
      'Complete the blocking tasks first.','יש להשלים קודם את המשימות החוסמות.')}</div>}
    <details className="yw-fold" data-work-details>
      <summary><Flag size={15}/>{word('priority')} · {word(v.priority)} {v.minutes?' · '+num(v.minutes/60)+' '+t('год','ч','h','ש׳'):''}
        <ChevronDown size={15}/></summary>
      {id&&!task&&<State query={query}/>}
      {(!id||existing)&&<div className="ym-stack">
        <div className="ym-pair">
          <label>{word('priority')}<select value={v.priority} onChange={e=>change({priority:e.target.value as Task['priority']})}>
            {priorities.map(p=><option key={p} value={p}>{word(p)}</option>)}</select></label>
          <label>{word('estimate')}<input type="number" min={0} max={8760} step="any" value={v.minutes?v.minutes/60:''} placeholder="0"
            onChange={e=>change({minutes:Math.round(Number(e.target.value)*60)})}/></label>
        </div>
        <label>{word('tags')}<input maxLength={450} placeholder={t('Через кому','Через запятую','Comma separated','מופרד בפסיקים')}
          value={tags??v.tags.join(', ')} onChange={e=>{
            set(e.target.value)
            const labels=e.target.value.split(',').map(s=>s.trim()).filter(Boolean)
            change({tags:[...new Map(labels.map(tag=>[tag.toLowerCase(),tag])).values()]})
          }}/></label>
        <State query={defs}/>
        {fields.map(f=><label key={f.id}><bdi>{f.name}{f.unit?' · '+f.unit:''}</bdi>
          <FieldInput field={f} value={Object.hasOwn(patch.fields??{},f.id)?patch.fields![f.id]:existing?.fields[f.id]}
            change={v=>change({fields:{...patch.fields,[f.id]:v}})}/></label>)}
        <Links current={existing} patch={patch} change={change}/>
      </div>}
    </details>
  </>
}
