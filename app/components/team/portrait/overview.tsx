'use client'
import {useId,useState} from 'react'
import {ArrowUpRight,Award,BookOpenCheck,BrainCircuit,CalendarCheck,ChartNoAxesCombined,ChevronRight,CircleCheck,Clock3,Flag,Layers3,Link2,MessagesSquare,ShieldCheck,Sparkles,Target,UserRoundCog,Zap} from 'lucide-react'
import {qualities,type Quality,type Career} from '../../../lib/portrait'
import {jobLabel} from '../../../lib/server-seat'
import {emblemName} from '../../../lib/journey'
import {profilePath} from '../companion'
import {assistantChat} from '../../../lib/assistant'
import {roomNames} from '../../../lib/team'
import {levelFor} from '../../../lib/astra'
import {currentLocale} from '../../i18n/core'
import {ui} from '../../i18n/interface'
import {BadgeIcon} from '../pilot'
import {Panel} from '../guide'
import {useGuide} from '../guide-context'
import {dateText,openLink,type Desk} from '../tools'
import {count,journal,memory,say} from './copy'
const shortMotion=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'
export function toArea(section:string){
  const element=document.getElementById('ap-'+section)
  element?.focus({preventScroll:true})
  element?.scrollIntoView({behavior:shortMotion(),block:'start'})
}
export function PersonalHeader({desk,s}:{desk:Desk;s?:Career}){
  const {guide}=useGuide()
  const [show,set]=useState(false)
  const name=guide?.preferences.alias||desk.name
  const icon=name.split(' · ')[0].split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0,2).map(v=>Array.from(v)[0]).join('').toUpperCase()||'Y'
  const title=say('Графік і вподобання','График и предпочтения','Schedule and preferences','שעות והעדפות')
  const badges=say('Мій розвиток','Моё развитие','My growth','ההתפתחות שלי')
  const links=say('Вхід і пристрої','Вход и устройства','Sign-in & devices','כניסה ומכשירים')
  return <section className="ym-card ap-header">
    <div className="ap-person">
      <div className="ap-avatar" aria-hidden><bdi>{icon}</bdi>{s?.badge!=null&&<BadgeIcon id={s.badge}/>}</div>
      <div className="ap-title">
        <h2 dir="auto">{name}</h2>
        <div><bdi>{jobLabel(desk.position)}</bdi>{' · '}{ui(roomNames[desk.department])}</div>
        {s&&(s.since||s.first)&&<small>{s.since?say('Акаунт з','Аккаунт с','Account since','חשבון מאז'):
          say('Перша подія','Первое событие','First event','אירוע ראשון')} {dateText(s.since||s.first!,true)}</small>}
      </div>
      <div className="ap-actions">
        <button type="button" className="ym-btn" data-profile-settings onClick={()=>set(true)} disabled={!guide}><UserRoundCog size={16}/>{title}</button>
        <button type="button" className="ym-btn ym-primary" onClick={()=>openLink(assistantChat)}><Sparkles size={16}/>{ui('Копілот Astra')}</button>
      </div>
    </div>
    <nav aria-label={ui('Мій профіль')} className="ap-shortcuts">
      {([['growth',ChartNoAxesCombined,badges],['history',Clock3,journal()],['memory',BrainCircuit,memory()],['links',Link2,links]] as const)
        .map(([name,Icon,label])=><button key={name} data-profile-jump={name} onClick={()=>toArea(name)}><Icon size={16}/>{label}</button>)}
    </nav>
    {guide&&show&&<Panel page="preferences" g={guide} close={()=>set(false)}/>}
  </section>
}
const info=()=>({
  completion:[CircleCheck,10,say('Результат','Результат','Delivery','ביצוע'),say('Завершені завдання','Завершённые задачи','Completed tasks','משימות שהושלמו')],
  timing:[CalendarCheck,8,say('Вчасність','В срок','Timing','עמידה בזמן'),say('Завершено до дедлайну','Выполнено к дедлайну','Finished on time','הושלמו בזמן')],
  steps:[BookOpenCheck,5,say('Системність','Системность','Method','שיטתיות'),say('Виконано з чеклістом','Выполнено с чек-листом','Finished with a checklist','הושלמו עם רשימה')],
  complex:[Layers3,3,say('Складність','Сложность','Complexity','מורכבות'),say('Закриті складні завдання','Закрытые сложные задачи','Complex tasks completed','משימות מורכבות שהושלמו')],
  urgent:[Zap,3,say('Реакція','Реакция','Response','תגובה'),say('Закриті термінові завдання','Закрытые срочные задачи','Urgent tasks completed','משימות דחופות שהושלמו')],
  sprints:[Flag,2,say('Ритм','Ритм','Rhythm','קצב'),say('Спринти із завершеними завданнями','Спринты с закрытыми задачами','Sprints with a delivery','ספרינטים עם משימות שהושלמו')]
} as const)
function radial(i:number,r:number){
  const angle=i*Math.PI/3
  return [110+Math.sin(angle)*r,110-Math.cos(angle)*r]
}
export function Growth({s}:{s:Career}){
  const [key,pick]=useState<Quality>('completion')
  const id=useId().replace(/:/g,'')
  const cards=info(),entries=s.qualities
  const percent=(key:Quality)=>Math.min(1,entries[key]/cards[key][1])
  const shape=(n?:number)=>qualities.map((key,i)=>radial(i,86*(n??percent(key))).map(n=>n.toFixed(2)).join(',')).join(' ')
  const selected=cards[key],Selected=selected[0]
  const title=say('Карта розвитку','Карта развития','Growth map','מפת התפתחות')
  return <section id="ap-growth" className="ym-card ap-section ap-growth" tabIndex={-1}>
    <div className="ym-between"><h2><Target size={17}/>{title}</h2>
      <button type="button" className="ym-link" onClick={()=>openLink(profilePath+'&pane=tree')}>
        {say('Здібності','Способности','Skills','יכולות')}<ArrowUpRight size={14}/></button></div>
    <div className="ap-stats">
      <div><strong>{count(s.xp)} <small>XP</small></strong>{say('Рівень','Уровень','Level','רמה')} {levelFor(s.xp).level}</div>
      <div><strong>{count(entries.completion)}</strong>{say('Готово','Готово','Done','בוצעו')}</div>
      <div><strong>{count(s.active)}</strong>{say('Відкрито','Открыто','Open','פתוחות')}</div>
      <div><strong>{entries.completion?Math.round(100*entries.timing/entries.completion)+'%':'—'}</strong>{say('Вчасно','В срок','On time','בזמן')}</div>
    </div>
    <div className="ap-radar">
      <svg viewBox="0 0 220 220" role="img" aria-label={title+' · '+qualities.map(k=>cards[k][2]+' '+entries[k]).join(', ')}>
        <defs>
          <linearGradient id={id} x1="0%" y1="0%" x2="95%" y2="100%"><stop stopColor="#58ddca"/><stop offset="1" stopColor="#9979ff"/></linearGradient>
        </defs>
        {[1,.75,.5,.25].map(n=><polygon key={n} points={shape(n)} fill="var(--wash)" fillOpacity=".45" stroke="var(--edge)"/>)}
        {qualities.map((k,i)=>{
          const [x,y]=radial(i,86)
          return <line key={k} x1={110} y1={110} x2={x} y2={y} stroke="var(--edge)"/>
        })}
        <polygon points={shape()} fill={'url(#'+id+')'} fillOpacity=".5" stroke={'url(#'+id+')'} strokeWidth="2.5" strokeLinejoin="round"/>
        {qualities.map((k,i)=>{
          const [x,y]=radial(i,86*percent(k)),[a,b]=radial(i,104)
          return <g key={k} fill={k===key?'var(--accent)':'var(--muted)'}>
            <circle cx={x} cy={y} r={k===key?5:2.8}/><text x={a} y={b} fontSize="11" textAnchor="middle" dy="4">{i+1}</text>
          </g>
        })}
      </svg>
      <div className="ap-dims">
        {qualities.map((k,i)=>{
          const [Icon,goal,label]=cards[k]
          return <button key={k} type="button" data-quality={k} aria-pressed={key===k} onClick={()=>pick(k)}>
            <small>{i+1}</small><Icon size={14}/><span>{label}</span>{entries[k]>=goal&&<ShieldCheck className="ap-won" size={14}/>}
            <bdi dir="ltr">{count(entries[k])}<small> / {goal}</small></bdi>
          </button>
        })}
      </div>
    </div>
    <div className="ap-explain" role="status"><Selected size={18}/>
      <span>{selected[3]} · <bdi dir="ltr">{count(entries[key])} / {selected[1]}</bdi>
      <small>{say('Шкала показує поступ до відзнаки за роботу. Враховано доступні завдання.','Шкала показывает прогресс до значка по доступным задачам.',
        'Each axis tracks a badge milestone using accessible tasks.','הגרף מודד התקדמות לתגים במשימות הזמינות.')}</small></span>
    </div>
    <button className="ap-collection" onClick={()=>openLink(profilePath+'&pane='+(s.album.length?'badges':'missions'))}>
      <div className="ym-row"><Award size={17}/>{say('Мої відзнаки','Мои награды','My badges','התגים שלי')} <bdi dir="ltr">{s.album.length} / 12</bdi></div>
      <div>{s.album.slice(-4).map(id=><span key={id} title={emblemName(currentLocale(),id)}><BadgeIcon id={id}/></span>)}
        {!s.album.length&&<small>{say('Місії дня','Миссии дня','Today’s missions','משימות היום')}</small>}<ChevronRight size={16}/></div>
    </button>
  </section>
}
export function Models({s}:{s:Career}){
  return <section className="ym-card ap-section">
    <div className="ym-between"><h2><MessagesSquare size={18}/>{say('Моя робота з ШІ','Моя работа с ИИ','My AI usage','שימוש בבינה מלאכותית')}</h2></div>
    {s.models.length?s.models.map(m=><div key={m.engine} className="ap-model">
      <div><strong dir="ltr">{m.engine==='local'?'Local':m.engine==='openai'?'OpenAI':m.engine==='claude'?'Claude':m.engine==='codex'?'Codex':'Codex Web'}</strong>
        <small>{say('Успішні запити','Успешные запросы','Successful requests','בקשות מוצלחות')} · <bdi dir="ltr">{count(m.completed)} / {count(m.requests)}</bdi></small></div>
      <div><span><bdi>↑ {count(m.input)} · ↓ {count(m.output)}</bdi></span>
        <small>{say('Токени виміряні','Токены известны','Metered','מדידה')} · <bdi>{count(m.measured)} / {count(m.requests)}</bdi></small></div>
    </div>):<p>{say('Коли модель обробить перший запит, тут з’являться її відповіді в цифрах.','После первого запроса к модели здесь появится статистика.',
      'Usage appears after the first model request.','הנתונים יופיעו אחרי הבקשה הראשונה למודל.')}</p>}
  </section>
}
