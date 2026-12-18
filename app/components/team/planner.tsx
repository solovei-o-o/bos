'use client'
import {TodayContacts} from '../service/Agenda'
import {useDiscussTask,usePrepared} from './messenger-state'
import {EarlierAssignments} from './earlier-assignments'
import {Dates,OnHome,Workbench} from './work'
import {useViews,type NewTask} from './work/state'
import {LogBook,TaskFields,TimerStatus} from './work/detail'
import type {CardPatch,Task} from '../../lib/work-views'
import {Reward,GradeField,WorkHours} from './grade'
import {Workday} from './workday'
import {t as copy} from './astra-text'
import type {Weight} from '../../lib/workday'
import {RoutineHint} from './routine'
import {HomeAgent} from './home'
import {useHomePress} from './home-press'
import {Control} from './control'
import {PinnedIntake} from './intake'
import {TaskGuide} from './guide'
import {useAstra} from './companion'
import {WorkMenuButton} from '../work-menu/context'
import {useCopyText,useFeedback} from './feedback'
import {CalendarCheck,CheckCircle2,Copy,Link2,PauseCircle,PlayCircle,Undo2,PencilLine,Timer,TimerOff} from 'lucide-react'
import {TaskOrigin,TaskSteps,linkFromQuery} from './task-links'
import type {TaskReference} from '../../server/team/record-link'
import {DaySummary} from './day'
import {ClickUpPanel} from '../corporate/clickup'
import {ui} from '../i18n/interface'
import {workQuantity} from '../i18n/quantities'
import {TeamGoal} from './goal'
import {useState,type FormEvent} from 'react'
import {ArrowRight,CalendarDays,Circle,CircleCheckBig,Clock3,
  Flag,Hourglass,ListChecks,MessageSquare,Plus,ReceiptText} from 'lucide-react'
import {dayOffset,kyivDay,planStatus} from '../../lib/team'
import type {readCorePlanning} from '../../server/core-planning'
import {useCommsCounts} from '../comms/indicators'
import {useApple} from './icloud'
import type {googleCalendar} from '../../server/team/calendar'
import {openLink,refresh,clockText,dateText,f,Modal,send,State,team,uid,useAction,useLoad,type Desk,type Go} from './tools'

export type Plan=Awaited<ReturnType<typeof readCorePlanning>>
type Entry=Plan['entries'][number]
const endpoint='/api/core/planning'
const title=(s:string)=>s==='@owner'?ui('Власник'):s
const labels=Object.entries(planStatus)
const sunday=(day:string)=>dayOffset(day,-new Date(day+'T12:00Z').getUTCDay())
const dateRange=(start:string,end:string)=>dateText(start)+' – '+dateText(end)
const percent=(done:number,count:number)=>count?Math.round(100*done/count):0
const isLate=(task:Entry)=>task.status!=='done'&&task.endDate<kyivDay()
const isTask=(task:Entry)=>task.kind==='task'
export const planPath=(from:string,to:string,page=1,extra:Record<string,string>={})=>endpoint+'?'+new URLSearchParams({from,to,page:String(page),...extra})

const assignment=(item:Entry)=>({id:item.id,title:item.title,assignee:item.assigneeId,due:item.endDate})
const assignedToOther=(item:Entry,me:string)=>item.kind==='task'&&!item.launchFollowup&&!!item.assigneeId&&item.assigneeId!==me
export function TaskMenu({item,open,move,busy,calendar=false,extra=[]}:{extra?:import('../work-menu/context').Items;item:Entry;open:()=>void;move:(status:string)=>void;busy:boolean;calendar?:boolean}){
  const copyLink=useCopyText(),discuss=useDiscussTask()
  const astra=useAstra()
  const focusing=astra?.query.data?.focus?.task===item.id
  const link='/crm?view=plan&'+new URLSearchParams({entry:item.id,day:item.endDate})
  const change=!busy&&!item.launchFollowup
  return <WorkMenuButton record name={item.title} items={[
    {label:ui('Відкрити завдання'),icon:PencilLine,run:open},
    !!astra?.member&&assignedToOther(item,astra.member)&&
      {label:copy('dsDiscuss')+' · '+title(item.assignee),icon:MessageSquare,run:()=>discuss(assignment(item),title(item.assignee))},
    astra?.query.data&&astra.member===item.assigneeId&&!astra.busy&&['planned','active'].includes(item.status)&&
      {label:ui(focusing?'Зупинити фокус':'Почати фокус'),icon:focusing?TimerOff:Timer,run:()=>void astra.focus(focusing?null:item.id)},
    change&&item.status!=='active'&&{label:ui(item.status==='done'?'Повернути в роботу':'Взяти в роботу'),icon:item.status==='done'?Undo2:PlayCircle,run:()=>move('active')},
    change&&item.status!=='done'&&{label:ui('Завершити завдання'),icon:CheckCircle2,run:()=>move('done')},
    change&&!['blocked','done'].includes(item.status)&&{label:ui('Позначити як заблоковане'),icon:PauseCircle,run:()=>move('blocked')},
    ...extra,
    calendar?{label:ui('Відкрити планер'),icon:CalendarCheck,run:()=>openLink(link)}:
      {label:ui('Показати в календарі'),icon:CalendarCheck,run:()=>openLink('/crm?view=calendar&day='+item.endDate)},
    {label:ui('Скопіювати посилання'),icon:Link2,run:()=>void copyLink(new URL(link,location.origin).href)},
  ]}/>
}
function useTaskMove(open:(item:Entry)=>void){
  const action=useAction()
  const {notify}=useFeedback()
  function move(item:Entry,status:string){
    if(item.status===status||item.launchFollowup||action.busy)return
    if(item.goalId&&!item.progress&&['done','blocked'].includes(status)){open(item);return}
    void action.run(async()=>{
      await send(endpoint,{action:'update_task',requestId:uid(),id:item.id,revision:item.revision,status,progress:item.progress})
      notify(status==='done'?ui('Завдання виконано'):ui('Статус змінено'),status==='done'?'done':'saved')
    })
  }
  return {action,move}
}
export function TaskRow({item,open,compact=false,calendar=false}:{item:Entry;open:()=>void;compact?:boolean;calendar?:boolean}){
  const {action,move}=useTaskMove(open)
  const done=item.status==='done'
  return <div className={calendar?'ym-task-row ym-agenda':'ym-task-row'} data-work-record data-work-record-label={item.title} data-done={done}>
    <button type="button" className="ym-check" aria-label={(done?ui('Повернути в роботу '):ui('Виконати '))+item.title}
      disabled={action.busy||!!item.launchFollowup} onClick={()=>move(item,done?'active':'done')}>{done?<CircleCheckBig size={20}/>:<Circle size={20}/>}</button>
    <button className="ym-task-main" data-record-hold type="button" onClick={open}><b>{item.title}</b><small><Reward item={item}/> {title(item.assignee)}{item.progress&&' · '+item.progress}</small></button>
    {!compact&&<span className="ym-tag" data-state={item.status}>{ui(planStatus[item.status as keyof typeof planStatus])}</span>}
    {!calendar&&<button className="ym-deadline" type="button" data-late={isLate(item)} onClick={open}>{item.endDate===kyivDay()?ui('Сьогодні'):dateText(item.endDate)}</button>}
    <TaskMenu calendar={calendar} item={item} open={open} move={status=>move(item,status)} busy={action.busy}/>
    {action.feedback}
  </div>
}
function Upcoming({desk,go,today}:{desk:Desk;go:Go;today:string}){
  const copy=useCopyText()
  const range='?from='+dayOffset(today,-1)+'&to='+dayOffset(today,7)
  const apple=useApple(desk,range)
  const google=useLoad<Extract<Awaited<ReturnType<typeof googleCalendar>>,{rows:unknown}>>(
    desk.google.connected.includes('calendar')?team+'google-events'+range:null,60000)
  const now=new Date().toISOString()
  const events=[...desk.meetings.map(m=>({...m,provider:'team'})),...(google.error?[]:google.data?.rows??[]),
    ...(apple.feed.error?[]:apple.feed.data?.rows??[])]
    .filter(m=>m.ends.length===10?m.ends>today:m.ends>now).sort((a,b)=>a.starts.localeCompare(b.starts)).slice(0,3)
  return <section className="ym-card">
    <div className="ym-between"><h2>{ui("Зустрічі")}</h2><CalendarDays size={18}/></div>
    {events.length?events.map(m=>{
      const full=m.starts.length===10,date=full?m.starts:kyivDay(new Date(m.starts))
      const open=()=>openLink('/crm?'+new URLSearchParams({view:'calendar',day:date<today?today:date,meeting:m.id}))
      return <div className="yf-upcoming" key={m.provider+':'+m.id} data-work-record data-work-record-label={m.title}>
        <button type="button" className="ym-meeting" data-record-hold onClick={open}>
        <time>{full?ui('День'):clockText(m.starts)}</time><span><b>{m.title}</b><small>{dateText(m.starts)}
          {full?ui(' · весь день'):' · '+Math.round((Date.parse(m.ends)-Date.parse(m.starts))/60000)+ui(' хв')}
          {m.provider==='google'?' · Google':m.provider==='icloud'?' · iCloud':''}</small></span></button>
        <WorkMenuButton record name={m.title} items={[
          {label:ui('Показати в календарі'),icon:CalendarCheck,run:open},
          m.link?{label:ui('Скопіювати посилання на зустріч'),icon:Link2,run:()=>void copy(m.link!)}:null,
          {label:ui('Скопіювати назву'),icon:Copy,run:()=>void copy(m.title)},
        ]}/>
      </div>
    }):<p className="ym-empty">{ui("На найближчі дні зустрічей немає.")}</p>}
    {(google.error||apple.link.error||apple.feed.error)&&<small>{ui("Частину календарів не вдалося завантажити.")}</small>}
    <button className="ym-link ym-end" onClick={()=>go('calendar')}>{ui("Відкрити календар ")}<ArrowRight size={16}/></button>
  </section>
}
export function Overview({desk,go}:{desk:Desk;go:Go}){
  const today=kyivDay(),from=sunday(today),to=dayOffset(from,6)
  const query=useLoad<Plan>(planPath(from,to,1,{focus:'upcoming'}),15000)
  const [edit,setEdit]=useState<Entry|'task'|null>(null)
  const plan=query.data,report=plan?.report
  const tasks=plan?.entries.filter(isTask)??[]
  const open=tasks.filter(e=>e.status!=='done').sort((a,b)=>a.endDate.localeCompare(b.endDate))
  const done=report?.done??0,count=report?.tasks??0,ratio=percent(done,count)
  const counts=useCommsCounts()
  const unread=desk.rooms.reduce((n,r)=>n+r.unread,counts?.chat??0)
  const review=desk.finance?.review??0
  const sprint=plan?.sprints.find(s=>s.startDate<=today&&s.endDate>=today)
  const total=workQuantity(count)
  const stats=[
    {title:ui('Завершено'),number:report?done+' / '+count:'—',icon:ListChecks,caption:total.week,page:'plan'},
    {title:ui('Прострочено'),number:report?.overdue??'—',icon:Clock3,caption:workQuantity(report?.overdue??0).planned,page:'plan'},
    {title:review?ui('До погодження'):ui('Фінансові запити'),number:review||desk.finance?.pending||0,icon:ReceiptText,caption:review?ui('до розгляду'):ui('на погодженні'),page:'finance'},
    {title:ui('Не прочитано'),number:unread,icon:MessageSquare,caption:workQuantity(unread).messages,page:'chat'},
  ] as const
  const holdRows=useHomePress()
  return <div className="ym-stack ym-home" onPointerDownCapture={holdRows}>
    <TodayContacts today={today}/>
    <HomeAgent slot={(id,ctx)=>{
      switch(id){
        case 'work':return ctx?.s.board.work&&plan?<OnHome id={ctx.s.board.work} key={ctx.s.board.work} plan={plan}/>:null
        case 'garage':return <TeamGoal desk={desk}/>
        case 'team':return <Control desk={desk} compact/>
        case 'leads':case 'adu':return ctx&&<PinnedIntake ctx={ctx} business={id==='adu'?'adu':'garage'}/>
        case 'plan':return <Workday plan={plan}/>
        case 'department':return <DaySummary desk={desk}/>
        case 'calendar':return <Upcoming desk={desk} go={go} today={today}/>
        case 'stats':return <div className="ym-stats">{stats.map(({title,number,icon:Icon,caption,page})=><button key={title} onClick={()=>page==='plan'&&Icon===Clock3?openLink('/crm?view=plan&status=overdue'):
        page==='finance'&&review?openLink('/crm?view=finance&filter=review'):go(page)}>
      <div className="ym-between"><span>{title}</span><Icon size={18}/></div><strong><bdi dir="ltr">{number}</bdi></strong><small>{caption}</small></button>)}</div>
        case 'week':return <section className="ym-card ym-progress">
          <div><div className="ym-kicker"><Flag size={15}/>{ui("План тижня")}</div><h2>{dateRange(from,to)}</h2>
            <p>{count?<>{ui("Залишилося виконати ")}<b>{count-done}</b>{ui(" із ")}<b>{count}</b> {total.total}.</>:ui('Додайте перше завдання до плану.')}</p>
            {sprint&&<button className="ym-link" onClick={()=>go('plan')}>{sprint.title}{ui(" · до ")}{dateText(sprint.endDate)}<ArrowRight size={15}/></button>}
          </div>
          <div className="ym-ring" aria-label={ui('Виконано ')+ratio+'%'}>
            <svg viewBox="0 0 116 116" aria-hidden="true"><circle cx="58" cy="58" r="49"/><circle cx="58" cy="58" r="49" pathLength="100" strokeDasharray={ratio+' 100'}/></svg>
            <strong>{report?ratio+'%':'—'}</strong>
          </div>
        </section>
        case 'deadlines':return <section className="ym-card">
          <div className="ym-between"><h2>{ui("Найближчі дедлайни")}</h2><button className="ym-icon" title={ui("Створити завдання")} aria-label={ui("Створити завдання")} disabled={!plan} onClick={()=>setEdit('task')}><Plus size={19}/></button></div>
          {open.slice(0,5).map(item=><TaskRow key={item.id} compact item={item} open={()=>setEdit(item)}/>)}
          {!!plan&&!open.length&&<p className="ym-empty">{ui("На цей тиждень немає відкритих завдань.")}</p>}
          <button className="ym-link ym-end" onClick={()=>go('plan')}>{ui("Відкрити планер ")}<ArrowRight size={16}/></button>
        </section>
      }
    }}/>
    <State query={query}/>
    {edit&&plan&&<PlanEditor entry={edit} plan={plan} close={()=>setEdit(null)}/>}
  </div>
}
export function PlanEditor({entry,plan,close,selectedDate,sprintId,selectedAssignee,reference,linked,initialCard,seed}:{seed?:{title?:string;body?:string;node?:string};initialCard?:CardPatch;reference?:TaskReference;linked?:(id:string,day:string)=>void;entry:Entry|'task'|'sprint';plan:Plan;close:()=>void;selectedDate?:string;sprintId?:string;selectedAssignee?:string}){
  const action=useAction(),existing=typeof entry!=='string'?entry:null
  const discuss=useDiscussTask()
  const kind=existing?.kind??entry
  const brief=usePrepared('plan',kind==='task'&&!existing&&!reference)
  const [patch,setPatch]=useState<CardPatch>(initialCard??{})
  const [weight,regrade]=useState<Weight>({tier:existing?.tier??'standard',urgent:!!existing?.urgent})
  const [status,setStatus]=useState(existing?.status??'planned')
  const dirty=!!existing&&(weight.tier!==existing.tier||weight.urgent!==!!existing.urgent)
  const invalidGrade=dirty&&status==='done'
  const [step,setStep]=useState(''),[stepBusy,busyStep]=useState(false)
  const [sprint,setSprint]=useState(existing?.sprintId??sprintId??'')
  const current=plan.sprints.find(s=>s.id===sprint)
  const [requestId]=useState(uid)
  const start=existing?.startDate??brief?.day??selectedDate??kyivDay()
  const end=existing?.endDate??(kind==='sprint'?dayOffset(start,6):start)
  const inSprint=(d:string)=>current&&d<current.startDate?current.startDate:current&&d>current.endDate?current.endDate:d
  const [since,setSince]=useState(inSprint(start))
  const [until,setUntil]=useState(inSprint(end))
  const [node,setNode]=useState(existing?.nodeId??current?.nodeId??seed?.node??'core')
  const label=kind==='sprint'?ui('Спринт'):ui('Завдання')
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(step.trim()||stepBusy||invalidGrade)return
    const form=new FormData(e.currentTarget)
    const base={requestId,startDate:since,endDate:until}
    const text={title:f(form,'title'),body:f(form,'body')}
    const task={...(Object.keys(patch).length?{card:patch}:{}),...((!existing||dirty)?{weight}:{}),sprintId:sprint||undefined,assigneeId:f(form,'assignee')||plan.selfId}
    const data=existing?{...base,id:existing.id,revision:existing.revision,
      ...(kind==='sprint'?{action:'update_sprint',...text}:{action:'update_task',...task,sprintId:sprint||null,
        ...(plan.canManage?text:{}),status:f(form,'status'),progress:f(form,'progress')})}
      :{...base,...text,kind,action:'create_entry',nodeId:node,...(kind==='task'?task:{})}
    void action.run(async()=>{
      const saved=await send<{id:string}>(endpoint,reference?{...data,reference}:data)
      if(linked&&reference)linked(saved.id,until)
      else close()
    },'','saved')
  }
  return <Modal hint={kind==='task'?(existing?'next':'plan'):undefined} title={existing?label:kind==='sprint'?ui('Новий спринт'):ui('Нове завдання')} onClose={close} busy={action.busy||stepBusy} draft={!!step.trim()}>
    {existing&&kind==='task'&&<TaskGuide id={existing.id}/>}
    {existing&&assignedToOther(existing,plan.selfId)&&<button type="button" className="ym-btn im-task-chat"
      onClick={()=>discuss(assignment(existing),title(existing.assignee))}><MessageSquare size={16}/>
      {copy('dsDiscuss')} · <bdi>{title(existing.assignee)}</bdi></button>}
    {reference&&<TaskOrigin reference={reference}/>}
    {existing&&kind==='task'&&plan.selfId===existing.assigneeId&&['active','planned'].includes(existing.status)&&<RoutineHint task={existing.id}/>}
    {existing&&kind==='task'&&<TaskSteps task={existing.id} revision={existing.revision}
      value={step} write={setStep} working={busyStep} blocked={action.busy}/>}
    {existing&&kind==='task'&&!existing.launchFollowup&&<LogBook id={existing.id}/>}
    <form className="ym-form" data-orbit-form={kind==='task'?existing?'next':'plan':undefined} data-orbit-id={existing?.id} onSubmit={submit}>
      <label>{ui("Назва")}<input name="title" required maxLength={160} defaultValue={existing?.title??seed?.title??brief?.title} readOnly={!!existing&&!plan.canManage}/></label>
      <label>{ui("Опис")}<textarea name="body" rows={2} maxLength={3000} defaultValue={existing?.body??seed?.body??brief?.body} readOnly={!!existing&&!plan.canManage}/></label>
      {!existing&&plan.nodes.length>1&&<label>{ui("Напрям")}<select value={node} onChange={e=>{setNode(e.target.value);setSprint('')}}>{plan.nodes.map(n=><option key={n.id} value={n.id}>{n.title}</option>)}</select></label>}
      {kind==='task'&&<div className="ym-pair"><label>{ui("Виконавець")}<select name="assignee" defaultValue={existing?.assigneeId??(selectedAssignee||plan.selfId)}>{plan.recipients.map(p=><option key={p.id} value={p.id}>{title(p.name)}</option>)}</select></label>
        <label>{ui("Спринт")}<select value={sprint} onChange={e=>{
          const s=plan.sprints.find(x=>x.id===e.target.value);setSprint(e.target.value)
          if(s){setSince(s.startDate);setUntil(s.endDate);setNode(s.nodeId)}
        }}><option value="">{ui("Без спринту")}</option>{plan.sprints.filter(s=>!existing||s.nodeId===node).map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label></div>}
      <div className="ym-pair">
        <label>{ui("Початок")}<input type="date" value={since} required min={current?.startDate} max={current?.endDate} onChange={e=>{setSince(e.target.value);if(e.target.value>until)setUntil(e.target.value)}}/></label>
        <label>{ui("Дедлайн включно")}<input data-orbit="date" type="date" value={until} required min={since} max={current?.endDate} onChange={e=>setUntil(e.target.value)}/></label>
      </div>
      {current&&<small>{ui("Межі спринту · ")}{dateRange(current.startDate,current.endDate)}</small>}
      {kind==='task'&&!existing?.launchFollowup&&<GradeField initial={existing} weight={weight} change={regrade} canManage={plan.canManage} invalid={invalidGrade}/>}
      {kind==='task'&&!existing?.launchFollowup&&<TaskFields task={existing&&'fields' in existing?existing as Task:undefined} id={existing?.id}
        day={existing?.endDate??until} status={status} patch={patch} change={p=>setPatch(current=>({...current,...p}))}/>}
      {existing&&kind==='task'&&<>
        <label>{ui("Статус")}<select name="status" value={status} onChange={e=>setStatus(e.target.value)}>{labels.map(([key,value])=><option key={key} value={key}>{ui(value)}</option>)}</select></label>
        <label>{ui("Прогрес")}{existing.goalId&&ui(' · обов’язково для завершення чи блокування')}<textarea name="progress" maxLength={3000} rows={2} defaultValue={existing.progress}/></label>
      </>}
      {action.feedback}
      {step.trim()&&<p className="ym-warning" role="status">{ui('Додайте крок кнопкою «+» або очистьте поле перед збереженням.')}</p>}
      {existing?.launchFollowup?<a className="ym-btn" href="/core?tab=planning">{ui("Відкрити пов’язаний процес")}</a>:
        <button className="ym-btn ym-primary" disabled={action.busy||stepBusy||!!step.trim()||invalidGrade}>{existing?ui('Зберегти'):ui('Створити')}</button>}
    </form>
  </Modal>
}
function SprintEditor({id,from,to,close}:{id:string;from:string;to:string;close:()=>void}){
  const query=useLoad<Plan>(planPath(from,to,1,{entryId:id}))
  const sprint=query.data?.entries.find(e=>e.id===id&&e.kind==='sprint')
  return query.data&&sprint?<PlanEditor entry={sprint} plan={query.data} close={close}/>:
    <Modal title={ui("Спринт")} onClose={close}><State query={query}/>{query.data&&<p>{ui("Запис недоступний.")}</p>}</Modal>
}

function TaskResult({id,start,to,close}:{id:string;start:string;to:string;close:()=>void}){
  const query=useLoad<Plan>(planPath(start,to,1,{entryId:id}))
  const entry=query.data?.entries.find(i=>i.kind==='task'&&i.id===id)
  return entry&&query.data?<PlanEditor entry={entry} plan={query.data} close={close}/>:
    <Modal title={ui("Завдання")} onClose={close}><State query={query}/>{query.data&&<p>{ui("Запис недоступний.")}</p>}</Modal>
}
function currentDay(){
  const day=new URLSearchParams(location.search).get('day')
  return day&&/^(19|20)\d\d-\d\d-\d\d$/.test(day)&&Number.isFinite(Date.parse(day))&&dayOffset(day,0)===day?day:kyivDay()
}
type Layout='board'|'list'
export function Planner({layout,changeLayout,assignments}:{assignments?:boolean;layout:Layout;changeLayout:(v:Layout)=>void}){
  const [params]=useState(()=>new URLSearchParams(location.search))
  const [entry,select]=useState(()=>params.get('entry'))
  const [reference,referenceTo]=useState(()=>linkFromQuery(params))

  const [anchor,setAnchor]=useState(currentDay)
  const c=useViews({layout,changeLayout},anchor)
  const [edit,setEdit]=useState<Entry|'task'|'sprint'|null>(()=>params.get('create')==='task'?'task':null)
  const [createOptions,prepare]=useState<Parameters<NewTask>[0]>()
  const create:NewTask=options=>{prepare(options);setEdit('task')}
  const [hours,showHours]=useState(false)
  const [sprint,setSprint]=useState(''),[editingSprint,setEditingSprint]=useState('')
  const {from:start,to}=c
  const query=useLoad<Plan>(planPath(start,to,1,{focus:'tasks',...(sprint?{sprintId:sprint}:{})}),24000)
  const plan=query.data
  const assignee=c.cfg.rules.find(r=>r.key==='owner'&&r.op==='is')?.value
  const focus=(id:string)=>setSprint(id)
  const move=(date:string)=>{setAnchor(date);setSprint('')}
  const parent=createOptions?.parent,duplicate=createOptions?.duplicate
  const initialCard=parent?{parent:parent.id}:duplicate?{priority:duplicate.priority,tags:duplicate.tags,minutes:duplicate.minutes,fields:duplicate.fields}:createOptions?.card
  const seed=duplicate?{node:duplicate.nodeId,title:duplicate.title,body:duplicate.body}:parent?{node:parent.nodeId}:undefined
  const active=plan?.sprints.find(s=>s.id===sprint)
  const source=params.get('focus')==='clickup'?plan?.clickUpLists[0]:plan?.clickUpLists.find(item=>item.listId===params.get('clickup'))
  const lists=plan?.clickUpConfigured&&plan.canManage&&<div className="ym-card ya-clickup">
    <ClickUpPanel manualPage={plan.selfId==='@owner'} lists={plan.clickUpLists} initialSource={source?.listId} lastSync={plan.clickUpState?.lastSync??null} previewEnabled
      paths={new Map(plan.nodes.map(n=>[n.id,n.title]))} initialNode={plan.nodes.find(n=>n.id==='core')?.id||plan.nodes[0]?.id||''} onImported={refresh}/>
  </div>
  return <div className="ym-stack yw-planner">
    {assignments&&<EarlierAssignments focus={params.get('focus')==='assignments'}/>}
    {source&&lists}
    {plan&&!lists&&params.get('focus')==='clickup'&&<p className="ym-card" role="status">{ui('ClickUp не підключено до цього простору.')}</p>}
    <TimerStatus/>
    <div className="ym-between ym-wrap yw-controls">
      <Dates c={c} go={move}/>
      <div className="ym-row ym-wrap yw-create">
        <button className="ym-btn" aria-label={copy('workHours')} title={copy('workHours')} disabled={!plan} onClick={()=>showHours(true)}><Clock3 size={16}/><span>{copy('workHours')}</span></button>
        {hours&&plan&&<WorkHours plan={plan} close={()=>showHours(false)}/>}
        {plan?.canManage&&<button className="ym-btn" aria-label={ui("Спринт")} title={ui("Спринт")} onClick={()=>setEdit('sprint')}><Flag size={16}/><span>{ui("Спринт")}</span></button>}
        <button data-orbit="plan" className="ym-btn ym-primary" aria-label={ui("Завдання")} title={ui("Завдання")} disabled={!plan} onClick={()=>create()}><Plus size={17}/><span>{ui("Завдання")}</span></button></div>
    </div>
    <State query={query}/>
    <State query={c.query}/>
    {plan&&<>
      {!!plan.sprints.length&&<section className="yw-sprint">
        <div className="yw-sprint-choices">
          <button type="button" aria-pressed={!sprint} onClick={()=>focus('')}>{ui("Усі завдання")}</button>
          {plan.sprints.map(s=><button type="button" key={s.id} aria-pressed={sprint===s.id} onClick={()=>focus(s.id)}>
            <Flag size={13}/><bdi>{s.title}</bdi> · {dateText(s.endDate)}</button>)}
        </div>
        <div className="yw-sprint-info">
          {active&&<><span><Hourglass size={13}/>{dateRange(active.startDate,active.endDate)}{ui(" · дедлайн ")}{dateText(active.endDate,true)}</span>
            {plan.canManage&&<button type="button" className="ym-link" onClick={()=>setEditingSprint(sprint)}>{ui("Редагувати спринт")}</button>}</>}
          <span><progress value={plan.report.done} max={plan.report.tasks||1}/>{plan.report.done}{ui(" із ")}{plan.report.tasks}{ui(" виконано")}</span>
        </div>
      </section>}
      {c.library&&<Workbench c={c} plan={plan} sprint={active?sprint:''} open={setEdit} create={create}/>}
      {!source&&lists}
      {entry&&<TaskResult id={entry} start={start} to={to} close={()=>{select(null);history.replaceState({},'','/crm?view=plan')}}/>}
      {editingSprint&&<SprintEditor id={editingSprint} from={start} to={to} close={()=>setEditingSprint('')}/>}
      {edit&&<PlanEditor entry={edit} plan={plan} sprintId={active?sprint:undefined} selectedAssignee={createOptions?.assignee??assignee}
        initialCard={edit==='task'?initialCard:undefined} seed={edit==='task'?seed:undefined}
        selectedDate={createOptions?.day??(kyivDay()>=start&&kyivDay()<=to?kyivDay():start)} reference={edit==='task'?reference:undefined}
        linked={(id,day)=>{
          setEdit(null);prepare(undefined);referenceTo(undefined);move(day);select(id)
          history.replaceState({},'','/crm?view=plan&'+new URLSearchParams({entry:id,day}))
        }}
        close={()=>{
          setEdit(null);prepare(undefined);referenceTo(undefined)
          if(params.has('create'))history.replaceState({},'','/crm?view=plan')
        }}/>}
    </>}
  </div>
}
