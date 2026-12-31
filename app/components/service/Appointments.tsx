import {useEffect,useState} from 'react'
import {CalendarCheck,CalendarDays,CheckCheck,Clock3,Download,Plus,X} from 'lucide-react'
import {useTerms} from './common'
import type {DeskProps,Appointment} from './types'
import './appointments.css'

const minute=60000
const field=(date:Date)=>new Date(+date-date.getTimezoneOffset()*minute).toISOString().slice(0,16)
function read(local:string){
  const date=new Date(local)
  if(!Number.isFinite(+date)||field(date)!==local)return
  // An ambiguous repeated wall-clock time must never silently pick a side.
  if([30,60,90,120,180].some(n=>field(new Date(+date+n*minute))===local))return
  return date.toISOString()
}
function nextDay(){
  const day=new Date()
  do{day.setDate(day.getDate()+1)}while(day.getDay()===0||day.getDay()===6)
  day.setHours(10,0,0,0)
  return [field(day),field(new Date(+day+5*60*minute))]
}
// One-time, explicit export. Never include a private link, customer name
// or invitation key. Stable UID on repeat download. ASCII lines below 75 octets.
function save(v:Appointment){
  if(!v.starts||!v.ends)return
  const utc=(s:string)=>s.replace(/[-:]/g,'').split('.')[0]+'Z'
  const body=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//bOS//Meetings//EN','BEGIN:VEVENT',
    'UID:'+v.id+'@workspace.invalid','DTSTAMP:'+utc(new Date().toISOString()),
    'DTSTART:'+utc(v.starts),'DTEND:'+utc(v.ends),'SEQUENCE:'+v.revision,
    'SUMMARY:bOS','STATUS:CONFIRMED','END:VEVENT','END:VCALENDAR',''].join('\r\n')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([body],{type:'text/calendar;charset=utf-8'}))
  a.download='bOS-'+v.starts.slice(0,10)+'.ics'
  a.click()
  window.setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
export function FindTimes({minutes,receive,run,loading,warn}:Pick<DeskProps,'run'|'loading'|'warn'>&{minutes:number;receive:(values:string[])=>void}){
  const {w}=useTerms()
  return <button type="button" data-bs="find-times" disabled={loading} onClick={async()=>{
    const reply=await run<{slots:string[]}>('suggestTime',{minutes})
    if(!reply)return
    if(reply.slots.length===2)receive(reply.slots)
    else warn(w('Немає двох вільних днів у найближчі два тижні. Можна вибрати час вручну.',
      'На ближайшие две недели нет двух свободных дней. Можно выбрать время вручную.',
      'Fewer than two open days in the next two weeks. You can enter times yourself.',
      'פחות משני ימים פנויים בשבועיים הקרובים. אפשר לבחור שעות ידנית.'))
  }}><CalendarDays size={15}/>{w('Підібрати час за графіком','Подобрать время по графику','Find times in my schedule','חיפוש מועדים בלוח הזמנים שלי')}</button>
}
export type OfferSeed={slots?:string[];clearTimes:()=>void}
export function AppointmentPanel({d,run,loading,warn,slots:seed,clearTimes}:DeskProps&OfferSeed){
  const {w,c,locale}=useTerms()
  const [edit,open]=useState(false),[subject,title]=useState(''),[minutes,duration]=useState(30)
  const [slots,set]=useState(nextDay),[invalid,mark]=useState(false)
  useEffect(()=>{
    if(!seed)return
    set(seed.map(s=>field(new Date(s))))
    duration(30);open(true);mark(false);clearTimes()
  },[seed,clearTimes])
  const [chosen,select]=useState<number>(),[reason,explain]=useState(''),[ending,cancel]=useState(false)
  const v=d.appointment,staff=d.self.side==='staff',zone=Intl.DateTimeFormat().resolvedOptions().timeZone
  const time=(value:string)=>new Date(value).toLocaleString(locale,{weekday:'short',month:'short',day:'numeric',
    hour:'2-digit',minute:'2-digit',timeZoneName:'short'})
  const mins=w('хв','мин','min','דק׳')
  const update=()=>window.dispatchEvent(new Event('bos:service-updated'))
  if(!v){
    if(!staff)return null
    const start=w('Запропонувати час зустрічі','Предложить время встречи','Offer meeting times','הצעת מועדים לפגישה')
    if(!edit)return <button type="button" data-bs="offer-times" onClick={()=>{open(true);set(nextDay())}}>
      <CalendarDays size={16}/>{start}</button>
    return <form data-bs="time-form" onInput={()=>mark(false)} className="bs-block bs-inset bs-times" onSubmit={async e=>{
      e.preventDefault()
      const iso=slots.map(read).filter((s):s is string=>!!s).sort()
      if(iso.length!==slots.length||iso.some((s,i)=>Date.parse(s)<=Date.now()||i>0&&Date.parse(s)-Date.parse(iso[i-1])<minutes*minute)){
        mark(true)
        return
      }
      mark(false)
      if(await run('offerTime',{subject:subject.trim(),slots:iso,minutes})){open(false);title('')}
    }}>
      <div className="bs-between"><b>{start}</b><small><bdi>{zone}</bdi></small></div>
      <label>{w('Тема зустрічі','Тема встречи','Meeting topic','נושא הפגישה')}
        <input dir="auto" data-bs="time-title" maxLength={140} value={subject} onChange={e=>title(e.target.value)} required/></label>
      <div className="bs-row" role="group" aria-label={w('Тривалість','Длительность','Duration','משך')}>
        {[15,30,45,60,90].map(n=><button key={n} type="button" aria-pressed={minutes===n} onClick={()=>{mark(false);duration(n)}}>{n} {mins}</button>)}
      </div>
      <div className="bs-compact">
        {slots.map((x,i)=><div className="bs-time-field" key={i}><input type="datetime-local" required value={x}
          min={field(new Date())} max={field(new Date(Date.now()+365*1440*minute))} data-bs={'time-'+i}
          aria-label={w('Варіант','Вариант','Option','אפשרות')+' '+(i+1)}
          onChange={e=>set(slots.map((v,j)=>i===j?e.target.value:v))}/>
          {slots.length>2&&<button type="button" className="bs-icon" aria-label={c.cancel+' '+(i+1)} onClick={()=>set(slots.filter((_,j)=>j!==i))}><X size={14}/></button>}</div>)}
        <FindTimes minutes={minutes} receive={values=>{set(values.map(s=>field(new Date(s))));mark(false)}} run={run} loading={loading} warn={warn}/>
        {slots.length<4&&<button type="button" className="bs-text" onClick={()=>set([...slots,''])}><Plus size={15}/>
          {w('Ще один час','Ещё одно время','Another time','מועד נוסף')}</button>}
      </div>
      {invalid&&<div className="bs-warn" role="alert">{w('Вибери майбутні години без перетинів. Перевір перехід на літній або зимовий час.',
        'Выбери время в будущем без пересечений. Проверь перевод часов.',
        'Choose future times without overlaps. Check for a daylight saving change.',
        'יש לבחור מועדים עתידיים ללא חפיפה ולבדוק אם חל מעבר בין שעון חורף וקיץ.')}</div>}
      <small>{w('Перевіряємо зайнятість у календарі bOS. Клієнт побачить час свого пристрою.','Проверяем занятость в календаре bOS. Клиент увидит местное время.',
        'Conflicts are checked in bOS. Customers see their local time.','נבדקת הזמינות ביומן bOS. הלקוחות יראו את השעה המקומית.')}</small>
      <div className="bs-row"><button type="button" onClick={()=>open(false)}>{c.cancel}</button>
        <button className="bs-primary" disabled={loading||!subject.trim()} data-bs="time-send">{c.send}</button></div>
    </form>
  }
  const booked=!!v.starts
  const ready=chosen!==undefined&&v.available[chosen]
  const end=booked?w('Скасувати зустріч','Отменить встречу','Cancel meeting','ביטול פגישה'):
    staff?w('Зняти пропозицію','Снять предложение','Withdraw times','ביטול ההצעה'):w('Попросити інший час','Попросить другое время','Request other times','בקשת מועד אחר')
  return <article data-bs="time-panel" className="bs-block bs-inset bs-times">
    <div className="bs-between"><span className={'bs-row'+(booked?' bs-good':'')}>
      {booked?<CalendarCheck size={17}/>:<Clock3 size={16}/>}
      {booked?w('Зустріч підтверджено','Встреча подтверждена','Meeting confirmed','פגישה מאושרת'):
        staff?w('Очікуємо на вибір','Ждём выбора','Awaiting selection','ממתינים לבחירה'):w('Обери час','Выбери время','Choose a time','בחירת מועד')}</span>
      <small>{v.minutes} {mins}</small></div>
    <div className="bs-compact"><strong><bdi>{v.subject}</bdi></strong>
      <small><bdi>{zone}</bdi></small></div>
    {v.starts?<div className="bs-compact">
      <bdi data-bs="booked-at">{time(v.starts)}</bdi>
      <button type="button" data-bs="time-download" onClick={()=>save(v)}><Download size={16}/>
        {w('Зберегти в календарі','Сохранить в календаре','Save to calendar','שמירה ביומן')} · .ics</button>
      <small>{w('Разова копія. Зміни дивись у діалозі.','Разовая копия. Изменения смотри в диалоге.',
        'One-time copy. Check this chat for changes.','העתק חד פעמי. שינויים יופיעו בשיחה.')}</small>
    </div>:<>
      <div className="bs-compact">
        {v.slots.map((value,i)=><button className="bs-time-slot" type="button" data-bs={'time-pick-'+i} key={value}
          aria-pressed={ready&&chosen===i} disabled={loading||!v.available[i]||staff} onClick={()=>select(i)}>
          <bdi>{time(value)}</bdi>{!v.available[i]?<small>{w('Недоступно','Недоступно','Unavailable','לא זמין')}</small>:chosen===i?<CheckCheck size={16}/>:null}
        </button>)}
      </div>
      {!staff&&!ending&&<button type="button" className="bs-primary" disabled={loading||!ready} data-bs="time-book" onClick={async()=>{
        if(await run('bookTime',{id:v.id,revision:v.revision,index:chosen})){select(undefined);update()}
      }}>{w('Підтвердити час','Подтвердить время','Confirm time','אישור המועד')}</button>}
    </>}
    {ending?<form className="bs-compact" onSubmit={async e=>{
      e.preventDefault()
      if(await run('cancelTime',{id:v.id,revision:v.revision,reason:reason.trim()})){cancel(false);explain('');update()}
    }}>
      <label>{w('Повідомлення для співрозмовника','Сообщение собеседнику','Message to the other person','הודעה לצד השני')}
        <input value={reason} required maxLength={300} dir="auto" data-bs="time-reason" onChange={e=>explain(e.target.value)}/></label>
      <div className="bs-row"><button type="button" onClick={()=>cancel(false)}>{c.cancel}</button>
        <button type="submit" className="bs-alert" data-bs="time-end" disabled={!reason.trim()||loading}>{end}</button></div>
    </form>:<button className="bs-text" type="button" data-bs="time-cancel" onClick={()=>cancel(true)}>{end}</button>}
  </article>
}
