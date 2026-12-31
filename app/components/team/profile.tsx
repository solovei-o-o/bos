'use client'
import {JourneyInProfile} from './journey'
import {PersonalHeader,Growth,Models,toArea} from './portrait/overview'
import {WorkProfile} from './operations/desk'
import {HistoryPanel} from './portrait/events'
import {MemoryCenter} from './portrait/memory'
import type {Career} from '../../lib/portrait'
import './portrait/style.css'
import {openMessenger} from './messenger-state'
import {t as copy} from './astra-text'
import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,Check,CheckCircle2,Circle,Clock3,GraduationCap,Link2,Orbit,Palette,Save,Sparkles,Timer,TimerOff,Trophy} from 'lucide-react'
import {surfaceEdition} from '../../lib/surface-release'
import {hulls,paint,spectra,type Companion} from '../../lib/astra'
import {roomNames} from '../../lib/team'
import type {CompanionState} from '../../server/team/astra'
import {ui} from '../i18n/interface'
import {workQuantity} from '../i18n/quantities'
import {RoutineHint} from './routine'
import {DevicePanel} from './devices'
import {LinkedAccounts} from './linked-accounts'
import {useAstra,Countdown,taskPath,arenaPath,asDue,Level,OrbitField} from './companion'
import {Pilot} from './pilot'
import {useFeedback} from './feedback'
import {dateText,Modal,openLink,send,State,team,useAction,useLoad,type Desk} from './tools'

const colors={violet:'Фіолетовий',ice:'Льодяний',mint:'М’ятний',rose:'Рожевий',sun:'Сонячний'}
const shells={orbit:'Orbit',nova:'Nova',lynx:'Lynx'}
const traits=['Супутник','Іскри','Крила','Корона']
function Style({initial,close}:{initial:CompanionState;close:()=>void}){
  const [pilot,change]=useState<Companion>(initial.pilot)
  const {cue,notify}=useFeedback()
  const action=useAction()
  const diff=JSON.stringify(pilot)!==JSON.stringify(initial.pilot)
  const name=pilot.name.trim()
  const valid=/^[\p{L}\p{N}][\p{M}\p{L}\p{N} -]{0,17}$/u.test(name)
  return <Modal title={ui('Вигляд міньйона')} busy={action.busy} draft={diff} onClose={close}>
    <form className="ym-stack ax-editor" onSubmit={event=>{
      event.preventDefault()
      if(valid)void action.run(async()=>{
        await send(team+'companion',{action:'style',revision:initial.revision,...pilot,name})
        notify(ui('Міньйона оновлено'));close()
      })
    }}>
      <div className="ax-space ax-editor-stage"><OrbitField/><Pilot pilot={pilot} badge={initial.badge} level={initial.progress.level} alive/></div>
      <label>{ui('Ім’я міньйона')}<input required value={pilot.name} maxLength={18} dir="auto"
        onChange={e=>change({...pilot,name:e.target.value})} autoComplete="off"/>
        <small>{ui(valid?'Ім’я буде видно на арені.':'До 18 символів. Почніть з літери або цифри. Дозволені пробіли й дефіс.')}</small>
      </label>
      <div role="group" aria-label={ui('Корпус')} className="ax-hulls">
        {hulls.map(skin=><button key={skin} type="button" aria-pressed={pilot.skin===skin} onClick={()=>{change({...pilot,skin});cue('tap')}}>
          <Pilot pilot={{...pilot,skin}}/>{shells[skin]}</button>)}
      </div>
      <div role="group" aria-label={ui('Колір')} className="ax-spectra">
        {spectra.map(color=><button key={color} type="button" aria-label={ui(colors[color])} title={ui(colors[color])}
          aria-pressed={color===pilot.color} onClick={()=>{change({...pilot,color});cue('tap')}}>
          <span style={{background:'linear-gradient(140deg,'+paint[color].join(',')+')'}}>{color===pilot.color&&<Check size={17}/>}</span></button>)}
      </div>
      {action.feedback}
      <button className="ym-btn ym-primary" disabled={!valid||!diff||action.busy}><Save size={16}/>{ui('Зберегти')}</button>
    </form>
  </Modal>
}

function Card({state}:{state:CompanionState}){
  const [editor,edit]=useState<CompanionState>()
  const [joy,smile]=useState(false)
  const timer=useRef<number|undefined>(undefined)
  const {cue}=useFeedback()
  useEffect(()=>()=>window.clearTimeout(timer.current),[])
  const {pilot,progress}=state
  return <><section className="ax-space ax-portrait">
    <OrbitField/>
    <div className="ax-spec"><span><Orbit size={16}/>{ui('Мій міньйон')}</span><bdi dir="ltr">{surfaceEdition}</bdi></div>
    <div className="ax-hangar">
      <button className="ax-wave" aria-label={ui('Привітатися з міньйоном')} onClick={()=>{
        window.clearTimeout(timer.current);smile(true);cue('saved');timer.current=window.setTimeout(()=>smile(false),1400)
      }}><Pilot pilot={pilot} badge={state.badge} level={progress.level} alive joy={joy}/></button>
      <div className="ax-vitals">
        <small>{ui('Мій копілот')} · {shells[pilot.skin]}</small>
        <h2 dir="auto">{pilot.name}</h2>
        <Level progress={progress}/>
        <p>{copy('levelLeft')} · <bdi dir="ltr">{progress.left} XP</bdi></p>
      </div>
    </div>
    <div className="ax-evolution">
      {traits.map((s,i)=><span key={s} data-on={progress.level>i}>
        {progress.level>i?<CheckCircle2 size={14}/>:<span>{i+1}</span>}{ui(s)}</span>)}
    </div>
    <div className="ax-card-actions">
      <button data-orbit="profile" className="ax-button" onClick={()=>edit(state)}><Palette size={16}/>{ui('Змінити вигляд')}</button>
      <button className="ax-button ax-bright" data-work-jump="arena" onClick={()=>openLink(arenaPath)}><Trophy size={16}/>{ui('Змагання спринту')}</button>
    </div>
  </section>{editor&&<Style initial={editor} close={()=>edit(undefined)}/>}</>
}
function Coach({state}:{state:CompanionState}){
  const {busy,focus}=useAstra()
  const {cue}=useFeedback()
  const action=useAction()
  const [picked,pick]=useState<number>()
  const minutes=picked??state.minutes
  const task=state.next[0]
  function discuss(){
    if(!task)return
    const draft=[ui('Допоможи скласти короткий план виконання завдання «{0}».',task.title),
      ui('Дедлайн'),dateText(task.day,true)+'.',task.step?ui('Найближчий крок — {0}.',task.step):''].join(' ').trim()
    openMessenger({assistant:true,draft})
  }
  return <section className="ym-card ax-coach">
    <div className="ym-between"><h2 className="ym-row"><Orbit size={18}/>{ui('Разом із копілотом')}</h2>
      {state.focus&&<span className="ax-chip"><Timer size={15}/><Countdown/></span>}</div>
    <p>{ui('Спочатку перевіряю дедлайни й активні завдання. За однакових умов піднімаю вище знайомий напрям.')}</p>
    {task?<div className="ax-focus">
      <small>{ui(state.focus?'У фокусі':'Наступне завдання')} · {asDue(task,state.today)}</small>
      <button className="ax-task-link" onClick={()=>openLink(taskPath(task))}><bdi>{task.title}</bdi><ArrowUpRight size={17}/></button>
      {task.experience>0&&<small className="ax-familiar"><GraduationCap size={16}/>{workQuantity(task.experience).completed}</small>}
      {!task.steps&&<RoutineHint task={task.id}/>}
      {task.step?<button className="ax-step" disabled={action.busy} onClick={()=>void action.run(()=>send(team+'task',{
        action:'toggle',task:task.id,id:task.stepId,revision:task.stepRevision,taskRevision:task.taskRevision,done:true,
      }),ui('Крок виконано'),'done')}>
        <Circle size={18}/><span><small>{ui('Виконати крок')} · {task.done+1} / {task.steps}</small><bdi>{task.step}</bdi></span>
      </button>:task.steps>0?<small className="ax-familiar"><CheckCircle2 size={15}/>{ui('Усі кроки виконано')}</small>:null}
      {action.feedback}
      <div className="ax-pomodoro">
        {!state.focus&&<div role="group" aria-label={ui('Тривалість фокусу')} className="ax-segment">
          {[15,25,45].map(m=><button type="button" key={m} aria-pressed={minutes===m} onClick={()=>{pick(m);cue('tap')}}>{m} {ui('хв')}</button>)}
        </div>}
        <button className="ym-btn ym-primary" disabled={busy} onClick={()=>void focus(state.focus?null:task.id,minutes)}>
          {state.focus?<TimerOff size={16}/>:<Timer size={16}/>}{ui(state.focus?'Зупинити фокус':'Почати фокус')}</button>
        <button className="ym-link" onClick={discuss}><Sparkles size={15}/>{copy('assistantDiscuss')}</button>
      </div>
    </div>:<button className="ym-btn" onClick={()=>openLink('/crm?view=plan&create=task')}>{ui('Запланувати завдання')}</button>}
    {state.next.slice(1).map(t=><div className="ax-queue" key={t.id}>
      <button onClick={()=>openLink(taskPath(t))}><small>{asDue(t,state.today)}</small><bdi>{t.title}</bdi></button>
      <button className="ym-icon" disabled={busy} title={ui('Перемкнути фокус')} aria-label={ui('Перемкнути фокус')+' · '+t.title}
        onClick={()=>void focus(t.id,minutes)}><Clock3 size={17}/></button>
    </div>)}
    <p className="ax-note">{ui('Фокус — особистий таймер. Він не змінює статус завдання.')}</p>
  </section>
}
export default function Profile({desk,pane}:{desk:Desk;pane:string|null}){
  const {query}=useAstra()
  const guide=pane==='tree'||pane==='missions'||pane==='badges'||pane==='events'
  useEffect(()=>{
    if(!guide)return
    const id=requestAnimationFrame(()=>toArea('skills'))
    return ()=>cancelAnimationFrame(id)
  },[guide,pane])
  const data=query.data
  const info=useLoad<Career>(team+'portrait',60000)
  const s=info.data
  return <div className="ap-root">
    <PersonalHeader desk={desk} s={s}/>
    <State query={query}/><State query={info}/>
    <div className="ax-grid ap-lead">
      {s&&<Growth s={s}/>}
      {data&&<Card state={data}/>}
    </div>
    <section className="ym-card ym-stack" tabIndex={-1} id="ap-skills">
      <div className="ym-between">
        <h2 className="ym-row"><GraduationCap size={19}/>{ui('Гілки розвитку')}</h2>
        <button type="button" className="ym-btn" data-pilot-tree aria-expanded={guide}
          onClick={()=>openLink('/crm?view=profile'+(guide?'':'&pane=tree'))}>
          {guide?ui('Закрити'):copy('tree')}<ArrowUpRight size={16}/>
        </button>
      </div>
      {guide?<JourneyInProfile pane={pane}/>:<p>{copy('experience')}</p>}
    </section>
    {s&&<HistoryPanel s={s}/>}
    <div className="ax-grid ap-work">
      {s&&<MemoryCenter revision={s.revision}/>}
      <div className="ym-stack">
        {data&&<Coach state={data}/>}
        {s&&<Models s={s}/>}
        {data&&<WorkProfile pilot={data.pilot}/> }
      </div>
    </div>
    <div className="ax-grid ap-access" id="ap-links" tabIndex={-1}>
      <section tabIndex={-1} className="ym-card ax-connections" aria-label={ui('Зовнішні акаунти')}>
        <div className="ym-between"><h2 className="ym-row"><Link2 size={18}/>{ui('Зовнішні акаунти')}</h2></div>
        <p className="ax-person"><bdi>{desk.owner?ui('Власник'):desk.name}</bdi> · {ui(roomNames[desk.department])}</p>
        <LinkedAccounts/>
      </section>
      <div className="ym-stack">
      {document.documentElement.dataset.bosServer!=='1'&&<DevicePanel/>}
      <section className="ym-card ax-rules">
        <h2 className="ym-row"><Sparkles size={18}/>{ui('Як зростає міньйон')}</h2>
        <p>{ui('Міньйон росте за ваші завдання в планері. Бали гри та нагороди за перевірені роботи рахуються окремо.')}</p>
      </section>
      </div>
    </div>
  </div>
}
