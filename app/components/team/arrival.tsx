'use client'
import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react'
import {CalendarDays,ChevronDown,ClipboardCheck,Leaf,MessageCircle,SlidersHorizontal,Sun,Sunrise,X} from 'lucide-react'
import {sessionTarget} from '../../lib/session-target'
import {words} from '../../lib/journey'
import {requestFrontier} from '../../lib/frontier'
import type {arrival} from '../../server/team/return'
import {useI18n} from '../i18n'
import {openLink,send} from './tools'
import {openMessenger} from './messenger-state'
import {useFeedback} from './feedback'
import './arrival.css'

type Answer=Awaited<ReturnType<typeof arrival>>
type Start=Extract<Answer,{through:string}>
type Mode=Answer['style']
type Pace='ready'|'slow'|'rested'
type State={brief?:Start;pick:(mode:Mode)=>Promise<void>;setPace:(p?:Pace)=>void;pace?:Pace;reviews:number;busy:boolean}
const context=createContext<State|null>(null)
export const useArrival=()=>useContext(context)
const endpoint='/api/team/arrival'
const idle=30*60000

// A foreground interaction is enough to mark presence. Never read an input,
// log keystrokes, infer a sleep state or touch another app's activity.
export function Arrival({children,enabled,reviews}:{children:ReactNode;enabled:boolean;reviews:number}){
  const [brief,set]=useState<Start>(),[pace,setPace]=useState<Pace>(),[busy,wait]=useState(false)
  const serial=useRef(0),last=useRef(0),ready=useRef(false),writing=useRef(false)
  const refresh=useCallback(async()=>{
    if(writing.current||!ready.current)return
    writing.current=true
    last.current=Date.now()
    try{
      const value=await send<Answer>(endpoint,{action:'active'})
      set(current=>current&&current.revision<=value.revision?{...current,...value}:current)
    }catch{}finally{writing.current=false}
  },[])
  const start=useCallback(async()=>{
    if(!enabled||document.hidden||navigator.userAgent.includes('bOSNative/6400'))return
    const request=++serial.current
    try {
      const data=await send<Start>(endpoint,{action:'arrive'})
      if(request!==serial.current)return
      if(document.hidden){serial.current=0;return}
      set(data);setPace(undefined);last.current=0
      ready.current=data.recent
      void refresh()
    }catch{
      if(request===serial.current){ready.current=false;set(undefined);last.current=Date.now()}
    }
  },[enabled,refresh])
  useEffect(()=>{
    if(!enabled||navigator.userAgent.includes('bOSNative/6400'))return
    let seen=Date.now()
    const initial=window.setTimeout(()=>{void start()},0)
    const note=()=>{
      if(document.hidden)return
      const now=Date.now()
      if(now-seen>=idle||!serial.current||(!ready.current&&last.current>0&&now-last.current>60000))void start()
      else if(now-last.current>150000)void refresh()
      seen=now
    }
    const visible=()=>{if(!document.hidden)note()}
    for(const type of ['pointerdown','keydown','wheel'])window.addEventListener(type,note,{passive:true})
    document.addEventListener('visibilitychange',visible)
    return ()=>{
      window.clearTimeout(initial);serial.current++
      for(const type of ['pointerdown','keydown','wheel'])window.removeEventListener(type,note)
      document.removeEventListener('visibilitychange',visible)
    }
  },[enabled,refresh,start])
  async function pick(style:Mode){
    if(!brief||writing.current||busy)return
    wait(true);writing.current=true
    try{
      const value=await send<Answer>(endpoint,{action:'style',revision:brief.revision,style})
      set(current=>current?{...current,...value}:current)
    }catch{await start()}finally{wait(false);writing.current=false}
  }
  return <context.Provider value={{brief,pace,pick,setPace,reviews,busy}}>{children}</context.Provider>
}
const minutes=(n:number)=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
export function ReturnBrief(){
  const state=useArrival(),g=state?.brief
  const {locale}=useI18n(),w=words(locale),{cue}=useFeedback()
  const [expand,toggle]=useState(false),[closed,close]=useState('')
  if(!state||!g||g.through===closed)return null
  const hour=new Date(g.through).getHours()
  const hello=hour<5?w('Вітаю','Привет','Welcome back','ברוכים השבים'):hour<12?w('Доброго ранку','Доброе утро','Good morning','בוקר טוב'):
    hour<18?w('Добрий день','Добрый день','Good afternoon','צהריים טובים'):w('Добрий вечір','Добрый вечер','Good evening','ערב טוב')
  const style=g.layout
  const text=state.pace==='slow'?w('Почнімо з малого. Одна дія, потім перепочинемо.','Начнём с малого. Одна задача и передышка.','One small step, then a breather.','צעד אחד קטן, ואז הפסקה.'):
    state.pace==='rested'?w('Радий, що вдалося перепочити. Роздивімося зміни.','Рад, что удалось отдохнуть. Посмотрим, что изменилось.','Glad you got a break. Let’s catch up.','טוב שנחת. נבדוק מה השתנה.'):
    state.pace==='ready'?w('Я поруч. Почнемо разом.','Я рядом. Начнём вместе.','I’m here. Let’s get started.','אני כאן. נתחיל ביחד.'):
    !g.within?w('Ти поза графіком. Можна просто переглянути зміни.','Сейчас нерабочее время. Можно просто посмотреть изменения.','Outside your usual hours. A quick catch-up is enough.','עכשיו מחוץ לשעות שלך. אפשר פשוט להתעדכן.'):
    g.first||g.limited?w('Ось зміни за останні 7 днів.','Вот новости за последние 7 дней.','Here’s what changed in the last 7 days.','אלה העדכונים משבעת הימים האחרונים.'):
    w('Ось що сталося, поки тебе не було.','Вот что изменилось, пока тебя не было.','Here’s what changed while you were away.','אלה העדכונים מהזמן שלא היית כאן.')
  const modes:Record<Mode,string>={auto:w('За роллю','По роли','By role','לפי תפקיד'),focus:w('Фокус','Фокус','Focus','מיקוד'),
    decisions:w('Рішення','Решения','Decisions','החלטות'),detail:w('Звірка','Сверка','Review','בקרה')}
  const options:Record<Pace,string>={ready:w('До роботи','За работу','Ready','מתחילים'),rested:w('Після відпочинку','После отдыха','I’ve rested','נחתי'),
    slow:w('Повільніше','Помедленнее','Take it slow','לאט יותר')}
  const overlap=g.nextOverlap
  return <section className="bn-return" data-layout={style} data-pace={state.pace} aria-label={hello}>
    <header>
      {hour<12?<Sunrise size={20}/>:<Sun size={20}/>}
      <strong>{hello}{g.alias&&<>, <bdi>{g.alias}</bdi></>}</strong>
      <label title={modes[style]}><SlidersHorizontal size={16}/><span>{modes[style]}</span>
        <select value={g.style} disabled={state.busy} aria-label={w('Вигляд робочого дня','Вид рабочего дня','Day view','תצוגת יום')}
          onChange={e=>void state.pick(e.target.value as Mode)}>
          {Object.entries(modes).map(([key,v])=><option key={key} value={key}>{v}</option>)}
        </select>
      </label>
      <button className="ym-icon" aria-label={w('Приховати зведення','Скрыть сводку','Hide brief','הסתרת העדכון')} onClick={()=>close(g.through)}><X size={16}/></button>
    </header>
    {g.voice!=='silent'&&<p aria-live="polite">{text}</p>}
    <div className="bn-numbers">
      {style==='decisions'&&<button onClick={()=>requestFrontier('activity')}><ClipboardCheck size={15}/>{w('Рішення','Решения','Reviews','בדיקות')} <b>{state.reviews}</b></button>}
      <button onClick={()=>openMessenger({list:true})}><MessageCircle size={15}/>{w('Чати','Чаты','Messages','הודעות')} <b>{g.messages}</b></button>
      {g.direct>0&&<button onClick={()=>openMessenger({people:true})}><MessageCircle size={15}/>{w('Особисті непрочитані','Личные непрочитанные','Unread DMs','הודעות אישיות שלא נקראו')} <b>{g.direct}</b></button>}
      <button onClick={()=>openLink('/crm?view=plan')}>{w('Зміни задач','Задачи','Updates','עדכונים')} <b>{g.tasks}</b></button>
      <button onClick={()=>openLink('/crm?view=calendar')}><CalendarDays size={15}/>{w('Зустрічі','Встречи','Meetings','פגישות')} <b>{g.meetings}</b></button>
      <button className="bn-expand" aria-expanded={expand} onClick={()=>toggle(v=>!v)}>
        {w('Деталі','Детали','Details','פרטים')}<ChevronDown size={15}/></button>
    </div>
    {(expand||style==='detail')&&<div className="bn-details">
      {g.updates.map(({kind,at,label},i)=><button key={at+kind+i} onClick={()=>{
        const path=sessionTarget(g.updates[i])
        if(path)openLink(path)
        else if(kind==='chat')openMessenger({list:true})
        else openLink('/crm?view='+(kind==='task'?'plan':kind==='meeting'?'calendar':'overview'))
      }}><time>{new Date(at).toLocaleString(locale,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</time><bdi>{label}</bdi></button>)}
      {g.updates.length===0&&!g.direct&&<span>{w('Немає нових змін','Новых изменений нет','All caught up','אין עדכונים חדשים')}</span>}
      {overlap&&<small>{w('Спільний час','Общие часы','Shared hours','זמן משותף')} · {overlap.days?
        new Date(Date.parse(g.through)+overlap.days*86400000).toLocaleDateString(locale,{weekday:'short',timeZone:'Europe/Kyiv'}):w('сьогодні','сегодня','today','היום')} <bdi dir="ltr">{minutes(overlap.start)}–{minutes(overlap.end)}</bdi> · {w('Київ','Киев','Kyiv','קייב')}</small>}
      {style==='detail'&&<small>{w('Джерело','Источник','Source','מקור')} · bOS · {new Date(g.from).toLocaleString(locale)} — {new Date(g.through).toLocaleString(locale)}</small>}
    </div>}
    {style==='focus'&&g.next&&<button className="bn-focus" onClick={()=>openLink('/crm?view=plan')}>
      <b>{w('Далі','Дальше','Next','הבא')}</b><bdi>{g.next}</bdi></button>}
    {g.voice==='kind'&&style!=='detail'&&<div className="bn-pace">
      {(Object.keys(options) as Pace[]).map(key=><button key={key} aria-pressed={key===state.pace} onClick={()=>{
        state.setPace(key===state.pace?undefined:key);if(key!=='slow')cue('menu')
      }}>{key==='slow'&&<Leaf size={14}/>}{options[key]}</button>)}
    </div>}
  </section>
}
