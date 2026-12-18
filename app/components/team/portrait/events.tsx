'use client'
import {useState} from 'react'
import {ArrowDown,ArrowUp,ArrowUpRight,BookOpen,CalendarDays,CalendarPlus,Clock3,History,KeyRound,MessagesSquare,NotebookPen,Pencil,PhoneOutgoing,Plus,ReceiptText,Sparkles,Star,X} from 'lucide-react'
import {periods,type Career,type CareerEvent,type CareerPage,type Highlight,type Period} from '../../../lib/portrait'
import {clockText,dateText,Modal,openLink,send,State,team,uid,useAction,useLoad} from '../tools'
import {count,del,edit,eventLabels,journal,say,save,cancel,saved,sections} from './copy'
import {toArea} from './overview'
const icons={agent:Sparkles,access:KeyRound,milestone:Star,task:BookOpen,chat:MessagesSquare,meeting:CalendarPlus,finance:ReceiptText,crm:PhoneOutgoing}
const add=()=>say('Додати віху','Добавить веху','Add milestone','הוספת ציון דרך')
function Milestone({item,today,close}:{item:Highlight;today:string;close:()=>void}){
  const [day,pick]=useState(item.day),[note,write]=useState(item.note)
  const action=useAction()
  const [remove,confirm]=useState(false)
  const change=()=>void action.run(async()=>{
    await send(team+'highlight',remove?{action:'remove',id:item.id,revision:item.revision}:{action:'highlight',...item,day,note})
    close()
  },saved())
  return <Modal title={item.revision?edit():add()} onClose={close} busy={action.busy} draft={item.note!==note||day!==item.day}>
    <form className="ym-stack ap-form" onSubmit={e=>{e.preventDefault();if(!remove)change()}}>
      <label>{say('Коли це було','Когда это было','When did it happen?','מתי זה קרה')}
        <input name="day" value={day} min="1900-01-01" type="date" max={today} required onChange={e=>pick(e.target.value)}/></label>
      <label>{say('Що вдалося і який результат','Что удалось и с каким результатом','What did you achieve?','מה השגת')}
        <textarea name="milestone" value={note} required maxLength={600} dir="auto" rows={4} onChange={e=>write(e.target.value)}/></label>
      <small>{say('Це особистий запис. Він не додає XP і не потрапляє до пам’яті моделі.','Личная заметка не меняет XP и не передаётся модели.',
        'This private entry does not earn XP or go to a model.','רשומה אישית ללא XP או שיתוף עם מודל.')}</small>
      {action.feedback}
      {remove?<div className="ym-between"><button type="button" className="ym-btn" onClick={()=>confirm(false)}>{cancel()}</button>
        <button type="button" className="ym-btn ap-danger" disabled={action.busy} onClick={change}>{del()}</button></div>:
        <div className="ym-between">{item.revision>0&&<button type="button" className="ym-link" onClick={()=>confirm(true)}>{del()}</button>}
          <button type="submit" disabled={action.busy||!note.trim()} className="ym-btn ym-primary">{save()}</button></div>}
    </form>
  </Modal>
}
type Scope={kind:Period;from:string;to:string}
const initial:Scope={kind:'all',from:'',to:''}
function Page({scope,select}:{scope:Scope;select:(h:Highlight)=>void}){
  const [trail,move]=useState<string[]>([])
  const next=trail.at(-1)
  const q=new URLSearchParams({kind:scope.kind})
  if(next)q.set('cursor',next)
  if(scope.from)q.set('from',scope.from)
  if(scope.to)q.set('to',scope.to)
  const result=useLoad<CareerPage>(team+'timeline?'+q.toString(),90000)
  const data=result.data
  const labels=eventLabels()
  const turn=(list:string[])=>{move(list);toArea('list')}
  function render(item:CareerEvent){
    const Icon=icons[item.kind],jump=()=>item.highlight?select(item.highlight):item.link&&openLink(item.link)
    const content=<><div className="ap-ev-icon"><Icon size={16}/></div>
      <span><b dir="auto">{item.title||labels[item.code]||labels.security}</b>
        <small>{item.title?labels[item.code]:sections()[item.kind]}</small></span>
      <time dateTime={item.at}>{dateText(item.at,true)}{!item.highlight&&<small>{clockText(item.at)}</small>}</time>
      {item.highlight?<Pencil size={15}/>:item.link?<ArrowUpRight size={15}/>:<i/>}</>
    return item.highlight||item.link?<button key={item.key} className="ap-event" data-kind={item.kind} onClick={jump}>{content}</button>:
      <div key={item.key} className="ap-event" data-kind={item.kind}>{content}</div>
  }
  return <div className="ap-data" id="ap-list" tabIndex={-1}>
    <State query={result}/>
    {next&&<button className="ym-link" onClick={()=>turn(trail.slice(0,-1))}><ArrowUp size={15}/>{say('Новіші','Новее','Newer','חדשים יותר')}</button>}
    {data?.events.map(render)}
    {!data?.events.length&&!!data&&<p className="ap-empty">{say('За цими умовами подій немає.','Нет событий по этим условиям.','No matching events.','אין אירועים תואמים.')}</p>}
    {data?.next&&<button data-events-next className="ym-btn" onClick={()=>turn([...trail,data.next!])}><ArrowDown size={15}/>
      {say('Попередні події','Ранние события','Earlier events','אירועים קודמים')}</button>}
  </div>
}
export function HistoryPanel({s}:{s:Career}){
  const [current,pick]=useState<Highlight>()
  const [scope,filter]=useState(initial)
  const labels=sections()
  const patch=(p:Partial<Scope>)=>filter({...scope,...p})
  const active=s.days.filter(d=>d.count>0).length
  const selected=scope.from&&scope.from===scope.to?scope.from:null
  const title=say('Активність за 12 тижнів','Активность за 12 недель','Last 12 weeks','12 השבועות האחרונים')
  function start(){pick({id:uid(),day:selected||s.today,note:'',revision:0})}
  return <section id="ap-history" tabIndex={-1} className="ym-card ap-section ap-history">
    <div className="ym-between"><h2><History size={18}/>{journal()}</h2>
      <button className="ym-btn" data-milestone-new onClick={start}><Plus size={16}/>{add()}</button></div>
    <div className="ap-history-columns">
      <div className="ap-journal">
        <div className="ap-activity">
          <h3><Clock3 size={16}/>{title}</h3>
          <small>{say('Дні з подіями','Дни с событиями','Active days','ימים פעילים')} <bdi>{count(active)} / 84</bdi></small>
          <div className="ap-heat" dir="ltr" aria-label={title}>
            {s.days.map(d=>{
              const hint=dateText(d.day,true)+' · '+count(d.count)
              return <button key={d.day} data-day={d.day} data-value={d.count>=16?4:d.count>=8?3:d.count>=3?2:d.count?1:0}
                title={hint} aria-label={hint} aria-pressed={selected===d.day}
                onClick={()=>filter(selected===d.day?initial:{kind:'all',from:d.day,to:d.day})}/>
            })}
          </div>
          <div className="ym-between"><small>{dateText(s.days[0].day)}</small>
            <small>{selected?dateText(selected,true)+' · '+(s.days.find(d=>d.day===selected)?.count??''):dateText(s.today)}</small></div>
        </div>
        <div className="ap-pinned">
          <h3><NotebookPen size={16}/>{labels.milestone}</h3>
          {s.pins.map(item=><button key={item.id} data-my-pin onClick={()=>pick(item)}>
            <small>{dateText(item.day,true)}</small><span dir="auto">{item.note}</span><Pencil size={13}/></button>)}
          {!s.pins.length&&<button onClick={start}>
            {say('Згадайте важливий запуск, нову роль або перший продаж.','Добавьте важный запуск, новую роль или первую продажу.',
              'Record a launch, a new role or your first sale.','אפשר לציין השקה, תפקיד חדש או מכירה ראשונה.')}</button>}
        </div>
      </div>
      <div className="ap-paged">
        <div className="ap-filters">
          <select data-events-kind value={scope.kind} aria-label={labels.all} onChange={e=>patch({kind:e.target.value as Period})}>
            {periods.map(k=><option key={k} value={k}>{labels[k]}</option>)}
          </select>
          <div className="ap-range">
            <label><CalendarDays size={14}/><input aria-label={say('Від','От','From','מאת')} type="date" value={scope.from}
              max={scope.to||s.today} onChange={e=>patch({from:e.target.value})}/></label>
            <label><span>–</span><input aria-label={say('До','До','Until','עד')} type="date" value={scope.to}
              min={scope.from} max={s.today} onChange={e=>patch({to:e.target.value})}/></label>
            <button className="ym-icon" aria-label={cancel()} title={cancel()} onClick={()=>filter(initial)}><X size={15}/></button>
          </div>
        </div>
        {scope.to&&scope.from>scope.to?<p className="ym-warning">{say('Перевірте дати','Проверьте даты','Check the dates','בדיקת תאריכים')}</p>:
          <Page key={JSON.stringify(scope)} scope={scope} select={pick}/>}
      </div>
    </div>
    {current&&<Milestone item={current} today={s.today} close={()=>pick(undefined)}/>}
  </section>
}
