'use client'
import {inspect as inspectObject} from '../../lib/scene-actions'
import {ContactAgenda,useFollowUps} from '../service/Agenda'
import {useI18n} from '../i18n'
import {DeviceCalendar} from './device-calendar'
import {words} from '../../lib/journey'
import {usePrepared} from './messenger-state'
import {WorkMenuButton} from '../work-menu/context'
import {useCopyText} from './feedback'
import {ui} from '../i18n/interface'
import {NewDocument,DocEditor} from './google-docs'
import {useCallback,useEffect,useState,type FormEvent} from 'react'
import {ArrowUpRight,CalendarPlus,ChevronLeft,ChevronRight,ClipboardPlus,Copy,Download,PenLine,Plus,Trash2,Upload,Video} from 'lucide-react'
import type {calendar,googleCalendar} from '../../server/team/calendar'
import {dayOffset,kyivDay} from '../../lib/team'
import {readIcs,zonedTime,type Imported} from '../../lib/team-calendar'
import {CloudSettings,useApple,type Linked} from './icloud'
import {PlanEditor,planPath,TaskRow,type Plan} from './planner'
import {canNavigate,clockText,dateText,f,Integration,Modal,send,State,team,uid,useAction,useLoad,type Desk} from './tools'

type Agenda=Extract<Awaited<ReturnType<typeof calendar>>,{rows:unknown}>
type Google=Extract<Awaited<ReturnType<typeof googleCalendar>>,{rows:unknown}>
const day=(v:string)=>v.length===10?v:kyivDay(new Date(v))
const weekOf=(v:string)=>dayOffset(v,-new Date(v+'T12:00Z').getUTCDay())
const weekNames=['Нд','Пн','Вт','Ср','Чт','Пт','Сб']

export default function Calendar({desk}:{desk:Desk}){
  const [selected,pick]=useState(()=>{
    const d=typeof window==='undefined'?null:new URLSearchParams(location.search).get('day')
    return d&&/^(19|20)\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&dayOffset(d,0)===d?d:kyivDay()
  }),[modal,show]=useState<'team'|'task'|'google'|'apple'|undefined>(()=>new URLSearchParams(location.search).get('create')==='meeting'?'team':undefined)
  const w=words(useI18n().locale)
  const [change,changeGoogle]=useState<Google['rows'][number]>()
  const [entry,edit]=useState<Plan['entries'][number]>()
  function inspectDay(value:string){if(value!==selected)inspectObject('appointment');pick(value)}
  const from=weekOf(selected),to=dayOffset(from,6)
  const contacts=useFollowUps(from,to)
  const days=Array.from({length:7},(_,i)=>dayOffset(from,i))
  const range='?from='+dayOffset(from,-1)+'&to='+dayOffset(to,1)
  const local=useLoad<Agenda>(team+'calendar'+range,15000)
  const google=desk.google.connected.includes('calendar')
  const remote=useLoad<Google>(google?team+'google-events'+range:null,60000)
  const notes=w('Нотатки зустрічі','Заметки встречи','Meeting notes','סיכום פגישה')
  const [title,draft]=useState(''),[doc,write]=useState('')
  const pending=remote.data?.rows.filter(r=>r.pending).map(r=>r.id).join('.')
  const again=remote.revalidate
  useEffect(()=>{
    if(!pending)return
    // Calendar finishes conference creation after the initial insert.
    const delays=[2500,6500,14000,30000].map(delay=>setTimeout(again,delay))
    return ()=>delays.forEach(clearTimeout)
  },[pending,again])
  const apple=useApple(desk,range)
  const plan=useLoad<Plan>(planPath(from,to,1,{focus:'deadlines'}),20000)
  const action=useAction()
  const copy=useCopyText()
  const [focus]=useState(()=>new URLSearchParams(location.search).get('meeting'))
  const reveal=useCallback((node:HTMLElement|null)=>{
    if(!node||document.querySelector('dialog[open]'))return
    node.scrollIntoView({block:'center',behavior:'instant'})
  },[])
  const events=[...(local.data?.rows??[]),...(remote.error?[]:remote.data?.rows??[]),...(apple.feed.error?[]:apple.feed.data?.rows??[])].sort((a,b)=>a.starts.localeCompare(b.starts))
  const deadlines=plan.data?.entries.filter(e=>e.kind!=='report')??[]
  const onDay=(date:string)=>events.filter(m=>day(m.starts)<=date&&
    (m.ends.length===10?date<m.ends:date<=kyivDay(new Date(Date.parse(m.ends)-1))))
  const meetings=onDay(selected),tasks=deadlines.filter(e=>e.endDate===selected)
  function deletePersonal(v:Google['rows'][number]){
    if(!v.tag||!confirm(w('Видалити цю подію з твого календаря Google на всіх пристроях?','Удалить событие из твоего календаря Google на всех устройствах?',
      'Remove this event from your Google calendar on all devices?','למחוק את האירוע מיומן Google שלך בכל המכשירים?')))return
    void action.run(()=>send(team+'google-events',{action:'delete',tag:v.tag,ref:v.id,id:uid()}),'','saved')
  }
  function remove(id:string){
    if(confirm(ui('Видалити цю зустріч з календаря всіх її учасників?')))void action.run(()=>send(team+'calendar',{action:'delete',id}),'','saved')
  }
  return <div className="ym-stack">
    <div className="ym-between ym-wrap">
      <div className="ym-row"><button className="ym-icon" aria-label={ui("Попередній тиждень")} onClick={()=>inspectDay(dayOffset(selected,-7))}><ChevronLeft size={17}/></button>
        <button className="ym-btn" onClick={()=>inspectDay(kyivDay())}>{ui("Сьогодні")}</button>
        <button className="ym-icon" aria-label={ui("Наступний тиждень")} onClick={()=>inspectDay(dayOffset(selected,7))}><ChevronRight size={17}/></button>
      </div>
      <div className="ym-row ym-wrap">
        <button className="ym-btn" onClick={()=>show('task')} disabled={!plan.data}><ClipboardPlus size={16}/>{ui("Завдання")}</button>
        {google&&<button className="ym-btn" disabled={!local.data} onClick={()=>show('google')}><Video size={16}/>{ui("Створити Google Meet")}</button>}
        <button data-orbit="calendar" className="ym-btn ym-primary" onClick={()=>show('team')} disabled={!local.data}><Plus size={16}/>{ui("Зустріч")}</button>
      </div>
    </div>
    <section className="ym-card ym-stack">
      <div className="ym-between ym-wrap"><h2>{dateText(from)} – {dateText(to,true)}</h2><small>{ui("Час за Києвом")}</small></div>
      <div className="ym-week">{days.map((d,i)=>{
        const n=contacts.count(d)+onDay(d).length+deadlines.filter(e=>e.endDate===d).length
        return <button key={d} aria-pressed={selected===d} onClick={()=>inspectDay(d)} aria-label={dateText(d)+ui(', подій ')+n}><span>{ui(weekNames[i])}</span>
          <b>{Number(d.slice(-2))}</b><i data-active={!!n}/></button>
      })}</div>
      <State query={local}/><State query={plan}/>{google&&<State query={remote}/>}{apple.connected?.selected&&<State query={apple.feed}/>}
      {!!apple.feed.data?.skipped&&<small>{ui("Пропущено подій iCloud · ")}{apple.feed.data.skipped}{ui(". Перевірте їх в Apple Calendar.")}</small>}
      {action.feedback}
      <h2>{dateText(selected,true)}</h2>
      <ContactAgenda day={selected} schedule={contacts}/>
      {!contacts.loading&&!contacts.error&&!contacts.more&&!contacts.count(selected)&&!meetings.length&&!tasks.length&&<p className="ym-empty">{ui("Вільний день. Заплануйте зустріч або завдання.")}</p>}
      {meetings.map(m=><article className="ym-between ym-agenda" key={m.provider+':'+m.id} data-work-record data-work-record-label={m.title} data-selected={focus===m.id}
        ref={focus===m.id?reveal:undefined}>
        <div><b>{m.starts.length===10?ui('Весь день'):clockText(m.starts)+' – '+clockText(m.ends)}</b><h3>{m.title}</h3>
          <small>{m.provider==='team'?ui('Команда'):m.provider==='google'?'Google Calendar':'Apple Calendar'}
            {'guestCount' in m&&!!m.guestCount&&ui(' · запрошено ')+m.guestCount}
            {'pending' in m&&m.pending&&ui(' · готується посилання Meet')}
            {'failed' in m&&m.failed&&ui(' · не вдалося створити відеодзвінок')}</small>
        </div>
        <div className="ym-row">{m.link&&<a href={m.link} className="ym-btn" target="_blank" rel="noreferrer"><Video size={16}/>{ui("Відкрити")}</a>}
          {'mine' in m&&!!m.mine&&<button className="ym-icon" aria-label={ui('Видалити ')+m.title} disabled={action.busy} onClick={()=>remove(m.id)}><Trash2 size={16}/></button>}
          {'tag' in m&&m.tag&&<button className="ym-icon" data-google-edit aria-label={w('Змінити','Изменить','Edit','עריכה')+' · '+m.title} onClick={()=>changeGoogle(m)}><PenLine size={16}/></button>}
          <WorkMenuButton record name={m.title} items={[
            google&&desk.google.connected.includes('docs')&&m.provider==='google'&&{label:notes,icon:ClipboardPlus,run:()=>draft(notes+' · '+m.title+' · '+m.starts.slice(0,10))},
            m.link?{label:ui('Скопіювати посилання на зустріч'),icon:Copy,run:()=>void copy(m.link!)}:null,
            {label:ui('Скопіювати назву'),icon:Copy,run:()=>void copy(m.title)},
            !!plan.data&&{label:ui('Створити завдання на цю дату'),icon:ClipboardPlus,run:()=>show('task')},
            'tag' in m&&!!m.tag&&!action.busy&&{label:w('Видалити з Google','Удалить из Google','Delete from Google','מחיקה מ-Google'),icon:Trash2,destructive:true,run:()=>deletePersonal(m)},
            'mine' in m&&!!m.mine&&!action.busy&&{label:ui('Видалити зустріч'),icon:Trash2,destructive:true,run:()=>remove(m.id)},
          ]}/>
        </div>
      </article>)}
      {tasks.map(e=>e.kind==='task'?<TaskRow key={e.id} item={e} open={()=>edit(e)} calendar/>:
        <button key={e.id} className="ym-between ym-agenda" onClick={()=>edit(e)}><div>
          <small>{ui('Дедлайн спринту')}</small><h3>{e.title}</h3></div><ArrowUpRight size={16}/></button>)}
      {(local.data?.more||remote.data?.more||plan.data?.more)&&<small>{ui("Показано частину записів. Повний список завдань є в планері, подій Google — у Google Calendar.")}</small>}
    </section>
    <section className="ym-card ym-stack">
      <h2 data-orbit="calendars">{ui("Підключення календарів")}</h2>
      <Integration desk={desk} purpose="calendar"/>
      <DeviceCalendar desk={desk}/>
      {desk.icloud&&<CloudSettings desk={desk} apple={apple}/>}
      <div className="ym-connection"><div><b>Apple Calendar</b><small>{local.data?.subscribed?ui('Підписка активна'):ui('Підписка на дедлайни й зустрічі та імпорт .ics')}</small></div>
        <button className="ym-btn" onClick={()=>show('apple')}><CalendarPlus size={16}/>{ui("Налаштувати")}</button></div>
    </section>
    {change&&google&&<PersonalCalendar item={change} close={()=>changeGoogle(undefined)} pick={pick}/>}
    {entry&&plan.data&&(entry.kind==='sprint'&&!plan.data.canManage?
      <Modal title={entry.title} onClose={()=>edit(undefined)}><div className="ym-form">
        <small>{dateText(entry.startDate)} – {dateText(entry.endDate,true)}</small><p>{entry.body}</p>
        <a href="/crm?view=plan" className="ym-link">{ui("Відкрити планер ")}<ArrowUpRight size={15}/></a>
      </div></Modal>:<PlanEditor entry={entry} plan={plan.data} close={()=>edit(undefined)}/>)}
    {modal==='task'&&plan.data&&<PlanEditor entry="task" plan={plan.data} close={()=>show(undefined)} selectedDate={selected}/>}
    {!!title&&<NewDocument title={title} close={()=>draft('')} made={d=>{draft('');write(d.id)}}/>}
    {!!doc&&<Modal title={notes} onClose={()=>write('')}><DocEditor file={doc} close={()=>{if(canNavigate())write('')}} changed={()=>{}}/></Modal>}
    {modal==='apple'&&<Apple desk={desk} subscribed={!!local.data?.subscribed} close={()=>show(undefined)}/>}
    {(modal==='team'||modal==='google')&&local.data&&<CreateMeeting agenda={local.data} date={selected} google={google} apple={apple.canCreate?apple.connected:undefined}
      meet={modal==='google'} close={()=>show(undefined)} created={d=>{pick(d);show(undefined)}}/>}
  </div>
}
function CreateMeeting({agenda,date,google,meet,close,created,apple}:{agenda:Agenda;apple?:Linked;date:string;google:boolean;meet:boolean;close:()=>void;created:(d:string)=>void}){
  const brief=usePrepared('calendar',!meet)
  const [source,setSource]=useState(meet?'google':'team'),[id]=useState(uid)
  const action=useAction()
  const submit=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault()
    const form=new FormData(e.currentTarget)
    void action.run(async()=>{
      const starts=zonedTime(f(form,'starts'))
      const ends=new Date(Date.parse(starts)+Number(f(form,'duration'))*60000).toISOString()
      const details={id,starts,ends,title:f(form,'title')}
      if(source==='team')await send(team+'calendar',{action:'create',event:{...details,guests:form.getAll('guests'),link:f(form,'link')||null}})
      else if(source==='icloud'){
        if(!apple)throw new Error(ui('Цей календар більше не доступний. Відкрийте форму ще раз.'))
        await send(team+'icloud',{action:'create',version:apple.version,...details,link:f(form,'link')||null})
      }else await send(team+'google-events',{...details,meet:form.has('meet'),attendees:f(form,'emails').split(/[\s,;]+/).filter(Boolean)})
      created(day(starts))
    },'','saved')
  }
  return <Modal hint="calendar" title={ui("Нова зустріч")} onClose={close} busy={action.busy}>
    <form className="ym-form" onSubmit={submit}>
      {(google||apple)&&<label>{ui("Календар")}<select value={source} onChange={e=>setSource(e.target.value)}>
        <option value="team">Workspace bOS</option>{google&&<option value="google">Google Calendar</option>}
        {apple&&<option value="icloud">iCloud · {apple.options.find(o=>o.id===apple.selected)?.name}</option>}</select></label>}
      <label>{ui("Назва")}<input data-orbit="meeting" name="title" defaultValue={brief?.title} maxLength={180} required/></label>
      <label>{ui("Дата й час · Київ")}<input type="datetime-local" name="starts" required defaultValue={(brief?.day??date)+'T'+(brief?.time??'14:00')}/></label>
      <label>{ui("Тривалість у хвилинах")}<input name="duration" type="number" min="5" max="1440" defaultValue={brief?.minutes??30} required/></label>
      {source!=='google'&&<label>{ui("Посилання на дзвінок")}<input type="url" name="link" pattern="https://.+" placeholder="https://…"/></label>}
      {source==='team'?<>
        <fieldset><legend data-orbit="guests">{ui("Запросити в Workspace bOS")}</legend><div className="ym-guests">
          {agenda.people.map(p=><label className="ym-checkbox" key={p.id}><input type="checkbox" name="guests" value={p.id}/>{p.name}</label>)}</div></fieldset>
        <small>{ui("Подія з’явиться у вибраних колег. Без учасників її бачите лише ви.")}</small>
      </>:source==='icloud'?<small>{ui("Подію бачитимуть лише ті, хто має доступ до цього календаря iCloud.")}</small>:<>
        <label className="ym-checkbox"><input type="checkbox" name="meet" defaultChecked/>{ui("Додати відеодзвінок Google Meet")}</label>
        <label>{ui("Електронні адреси гостей")}<textarea name="emails" rows={2} placeholder={ui("Через кому")}/></label>
        <small>{ui("Google надішле запрошення всім зазначеним гостям.")}</small>
      </>}
      {action.feedback}<button className="ym-btn ym-primary" disabled={action.busy}>{source==='team'?ui('Створити зустріч'):source==='icloud'?ui('Зберегти в iCloud'):ui('Створити й запросити гостей')}</button>
    </form>
  </Modal>
}
function Apple({desk,subscribed,close}:{desk:Desk;subscribed:boolean;close:()=>void}){
  const [url,setUrl]=useState(''),[preview,setPreview]=useState<{items:Imported[];skipped:number}>()
  const action=useAction()
  return <Modal title="Apple Calendar" onClose={close} busy={action.busy}><div className="ym-form">
    <p>{ui("Приватна підписка лише для читання містить ваші дедлайни й зустрічі Workspace bOS. Apple визначає частоту оновлення.")}</p>
    <small>{ui("Усі, хто має посилання, можуть читати ці події. Нове посилання вимкне попереднє.")}</small>
    <div className="ym-row ym-wrap"><button className="ym-btn" disabled={action.busy} onClick={()=>void action.run(async()=>{
      if(subscribed&&!confirm(ui('Замінити посилання й відключити попередню підписку?')))return
      const r=await send<{url:string}>(team+'calendar',{action:'subscribe'});setUrl(r.url)
    })}>{subscribed?ui('Замінити посилання'):ui('Створити посилання')}</button>
      {subscribed&&<button className="ym-btn" disabled={action.busy} onClick={()=>void action.run(async()=>{
        await send(team+'calendar',{action:'revoke'});setUrl('')
      },ui('Підписку відкликано.'))}>{ui("Відкликати")}</button>}</div>
    {url&&<>
      <div className="ym-row"><input readOnly value={url} aria-label={ui("Посилання на календар")}/><button className="ym-icon" aria-label={ui("Скопіювати посилання")} onClick={()=>void action.run(()=>navigator.clipboard.writeText(url),ui('Скопійовано.'))}><Copy size={16}/></button></div>
      {url.startsWith('https:')?<a className="ym-btn" href={url.replace('https:','webcal:')}>{ui("Підписатися в Apple Calendar")}</a>:
        <small>{ui("Локальне посилання доступне тільки на цьому Mac.")}</small>}
      <a className="ym-link" href={url} download="Workspace bOS.ics"><Download size={15}/>{ui("Зберегти .ics")}</a>
    </>}
    <label>{ui("Імпорт разових зустрічей із часом")}<input type="file" accept=".ics,text/calendar" onChange={e=>{
      const file=e.target.files?.[0]
      setPreview(undefined)
      if(file)void action.run(async()=>setPreview(await readIcs(file,desk.key)))
    }}/></label>
    {preview&&<><small>{ui("Подій · ")}{preview.items.length}{ui(" · пропущено ")}{preview.skipped}{ui(". Повторювані й цілоденні події пропускаються.")}</small>
      <ul>{preview.items.slice(0,5).map(m=><li key={m.id}>{dateText(m.starts)} · {clockText(m.starts)} · {m.title}</li>)}</ul>
      <button className="ym-btn" disabled={action.busy||!preview.items.length} onClick={()=>void action.run(async()=>{
        await send(team+'calendar',{action:'import',items:preview.items});setPreview(undefined)
      },ui('Імпорт завершено. Повторні записи пропущені.'))}><Upload size={16}/>{ui("Імпортувати")}</button></>}
    {action.feedback}
  </div></Modal>
}

const displayTime=(v:string)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(Date.parse(v)).replace(' ','T')
function PersonalCalendar({item,close,pick}:{item:Google['rows'][number];close:()=>void;pick:(v:string)=>void}){
  const a=useAction(),w=words(useI18n().locale)
  const save=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault()
    const form=new FormData(e.currentTarget)
    void a.run(async()=>{
      const starts=zonedTime(f(form,'starts')),ends=zonedTime(f(form,'ends'))
      if(starts>=ends)throw new Error(w('Час завершення має бути пізніше початку.','Событие должно заканчиваться после начала.',
        'The end time must be after the start.','שעת הסיום צריכה להיות אחרי שעת ההתחלה.'))
      await send(team+'google-events',{action:'edit',ref:item.id,id:uid(),tag:item.tag,title:f(form,'title'),starts,ends})
      pick(day(starts))
      close()
    },'','saved')
  }
  return <Modal title="Google Calendar" onClose={close} busy={a.busy}>
    <form className="ym-form" onSubmit={save} data-google-form>
      <label>{ui('Назва')}<input name="title" required maxLength={180} defaultValue={item.title}/></label>
      <label>{ui('Дата й час · Київ')}<input name="starts" required type="datetime-local" defaultValue={displayTime(item.starts)}/></label>
      <label>{w('Завершення · Київ','Окончание · Киев','End · Kyiv','סיום · קייב')}<input name="ends" required type="datetime-local" defaultValue={displayTime(item.ends)}/></label>
      <small>{w('Зміни з’являться на всіх пристроях із цим акаунтом.','Изменения появятся на всех устройствах с этим аккаунтом.',
        'Changes will appear on all devices using this account.','השינויים יופיעו בכל המכשירים המחוברים לחשבון.')}</small>
      {a.feedback}
      <button className="ym-btn ym-primary" type="submit" disabled={a.busy}>{w('Зберегти в Google','Сохранить в Google','Save to Google','שמירה ב-Google')}</button>
    </form>
  </Modal>
}
