'use client'
import {useContext,useState,type FormEvent} from 'react'
import {ArrowUpRight,CheckSquare,Link2,Plus,Trash2} from 'lucide-react'
import {useI18n} from '../i18n'
import {words} from '../../lib/journey'
import {ui} from '../i18n/interface'
import type {TaskReference} from '../../server/team/record-link'
import type {taskDetails} from '../../server/team/task-details'
import {planStatus} from '../../lib/team'
import {dateText,send,State,team,uid,useAction,useLoad} from './tools'
import {WorkspacePages} from './panel'

type Data=Awaited<ReturnType<typeof taskDetails>>
type List=Extract<Data,{tasks:unknown}>
type Details=Extract<Data,{steps:unknown}>
const endpoint=team+'task'
const verbs={lead:'Відкрити заявку',campaign:'Відкрити кампанію',job:'Відкрити виїзд'}
const names={lead:'Завдання для заявки',campaign:'Завдання для кампанії',job:'Завдання для виїзду'}

export function linkFromQuery(params:URLSearchParams):TaskReference|undefined{
  const kind=params.get('kind'),record=params.get('record')
  if(params.get('create')==='task'&&record&&record.length<=160&&(kind==='lead'||kind==='campaign'||kind==='job'))return {kind,record}
}
export function TaskOrigin({reference}:{reference:TaskReference}){
  return <div className="ya-task-origin"><b className="ym-row"><Link2 size={16}/>{ui(names[reference.kind])}
    <bdi>#{reference.record.slice(-6)}</bdi></b>
    <small>{ui('Завдання не змінює права доступу до запису.')}</small>
  </div>
}

export function LinkedTasks({kind,record}:TaskReference){
  const allowed=useContext(WorkspacePages).some(p=>p.id==='plan')
  const search=new URLSearchParams({kind,record})
  const query=useLoad<List>(allowed&&record?endpoint+'?'+search:null,30000)
  if(!allowed||!record)return null
  const rows=query.data?.tasks??[]
  return <aside className="ya-related" aria-label={ui('Пов’язані завдання')}>
    <div className="ym-between ym-wrap">
      <h3><Link2 size={15}/>{ui('Пов’язані завдання')}{query.data&&<bdi> · {rows.length}{query.data.more?'+':''}</bdi>}</h3>
      {query.data&&<a className="ya-add-task" aria-label={ui('Створити пов’язане завдання')} href={'/crm?view=plan&create=task&'+search}>
        <Plus size={16}/>{ui('Завдання')}</a>}
    </div>
    <State query={query}/>
    {!!rows.length&&<ul>{rows.map(task=><li key={task.id}>
      <a href={'/crm?view=plan&'+new URLSearchParams({entry:task.id,day:task.day})}>
        <span dir="auto">{task.title}</span>
        <small>{ui(planStatus[task.status as keyof typeof planStatus])} · {dateText(task.day)}</small>
        <ArrowUpRight size={14}/>
      </a>
    </li>)}</ul>}
    {query.data?.more&&<a href="/crm?view=plan">{ui('Щоб бачити решту, відкрийте планер.')}</a>}
  </aside>
}

export function TaskSteps({task,revision,value,write,working,blocked}:{
  task:string;revision:number;value:string;write:(text:string)=>void;working:(busy:boolean)=>void;blocked:boolean
}){
  const w=words(useI18n().locale)
  const query=useLoad<Details>(endpoint+'?task='+encodeURIComponent(task),10000)
  const action=useAction()
  const [key,renew]=useState(uid)
  const data=query.data,stale=!!data&&data.taskRevision!==revision
  const steps=data?.steps??[],count=steps.filter(s=>s.done).length
  const disabled=blocked||!!data?.workflow?.closed||action.busy||stale||!!query.error
  async function change(body:Record<string,unknown>){
    working(true)
    try {return await action.run(()=>send(endpoint,{...body,task,taskRevision:revision}))}
    finally {working(false)}
  }
  async function add(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(!disabled&&value.trim()&&await change({action:'add',id:key,label:value.trim()})){write('');renew(uid())}
  }
  return <div className="ya-checklist">
    <State query={query}/>
    {data?.reference&&<a className="ym-link" href={data.reference.href}>
      <ArrowUpRight size={15}/>{ui(verbs[data.reference.kind])}</a>}
    {stale&&<p className="ym-warning" role="status">{ui('Завдання оновлено на іншому пристрої. Відкрийте його знову.')}</p>}
    {data&&<details>
      <summary><CheckSquare size={16}/>{ui('Чекліст')} <small><bdi>{count} / {steps.length}</bdi></small></summary>
      {data?.workflow&&<p className="ym-muted" data-checklist-template>{data.workflow.closed?
        w('Щоб змінити кроки, поверни завдання в роботу.','Для изменения шагов верни задачу в работу.',
          'Reopen this task to change the checklist.','כדי לערוך את הרשימה יש לפתוח מחדש את המשימה.'):
        w('Щоб видаляти кроки шаблону, у «Робочих процесах» вибери «Залишити як звичайне завдання».',
          'Чтобы удалять шаги шаблона, в разделе «Рабочие процессы» выбери «Оставить как обычную задачу».',
          'To remove template steps, choose “Keep as a regular task” in Workflows.',
          'כדי להסיר שלבי תבנית יש לבחור שמירה כמשימה רגילה בתהליכי עבודה.')}</p>}
      {steps.map(step=><div className="ym-between" key={step.id}>
        <label className="ym-checkbox"><input type="checkbox" checked={!!step.done} disabled={disabled}
          onChange={e=>void change({action:'toggle',id:step.id,revision:step.revision,done:e.target.checked})}/>
          <span dir="auto">{step.label}</span>
        </label>
        {!data?.workflow?.fixed.includes(step.id)&&<button type="button" className="ym-icon" aria-label={ui('Видалити крок')+' · '+step.label} disabled={disabled}
          onClick={()=>{if(window.confirm(ui('Видалити крок «{0}»?',step.label)))void change({action:'remove',id:step.id,revision:step.revision})}}>
          <Trash2 size={15}/>
        </button>}
      </div>)}
      {steps.length<100&&<form className="ym-row" onSubmit={add}>
        <input value={value} placeholder={ui('Наступний крок')} aria-label={ui('Наступний крок')} dir="auto" maxLength={200}
          required disabled={disabled} onChange={e=>{write(e.target.value);renew(uid())}}/>
        <button type="submit" className="ym-btn" disabled={disabled||!value.trim()} aria-label={ui('Додати крок')}><Plus size={17}/></button>
      </form>}
      {action.feedback}
    </details>}
  </div>
}
