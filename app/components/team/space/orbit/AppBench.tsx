import {type ButtonHTMLAttributes,useCallback,useContext,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Activity,ArrowLeft,ArrowUpRight,ChartNoAxesColumn,AudioLines,Boxes,Check,Clock3,History,Loader2,Maximize2,MessagesSquare,Minimize2,RotateCcw,Scan,TriangleAlert,Volume2,VolumeX,X} from 'lucide-react'
import {invalidate as resync} from '../../../../lib/workspace-sync'
import {levelFor} from '../../../../lib/astra'
import {words} from '../../../../lib/journey'
import {listenToAgents} from '../../../../lib/agent-cues'
import {clientName} from '../../../../lib/frontier'
import {observeActions,type Motion,type Prop} from '../../../../lib/scene-actions'
import type {PulseData} from '../../../../lib/work-pulse'
import {useI18n} from '../../../i18n'
import type {Snapshot} from '../cloud'
import type {Area} from '../activity'
import {boardChoices,type Log,type Discuss} from './board-data'
import {BoardLens} from './BoardLens'
import {script} from '../script'
import type {Stage,Viewport} from '../stage'
import {phaseNames,type Phase} from '../Signal'
import {LivePhase} from './LiveStatus'
import {type Beat,type Note,localBeat,agentBeat,nativeBeat,receiptBeat,addBeat} from './bench-events'
import {palette} from './operation'
import {workbench,type BenchFrame} from './workbench'
import type {useRoomSound} from './feedback'
import './workbench.css'

type Sound=ReturnType<typeof useRoomSound>
export type Observatory={
  stage:Stage
  snapshot:Snapshot;areas:Area[];log:Log;busy:boolean
  sound:Sound
}
const directions=[{angle:-.185,pitch:.302,zoom:1},{angle:.52,pitch:.526,zoom:1.024},{angle:-.29,pitch:1.031,zoom:1.048}]
function useBeats(id:string,data?:PulseData){
  const phase=useContext(LivePhase)
  const [list,update]=useState<Beat[]>(()=>addBeat([],{object:id,cue:'rest',time:Date.now(),kind:'page',source:'app'}))
  const [selection,choose]=useState<{index:number;start:number}>()
  const select=(index?:number)=>choose(index===undefined?undefined:{index,start:selection?.start??list[0]?.index??0})
  const put=useCallback((entry:Note)=>{
    if(!document.hidden)update(previous=>addBeat(previous,entry))
  },[])
  useLayoutEffect(()=>{
    let timer:number|undefined
    const stop=listenToAgents(cue=>put(agentBeat(cue)))
    const off=observeActions((type,prop,request,motion)=>{
      put(localBeat(type,prop,request,motion))
      // Ask the server for an authoritative, permission-scoped receipt.
      // The gesture itself never awards XP or manufactures a completion.
      if(type==='answer'&&!timer)timer=window.setTimeout(()=>{timer=undefined;resync(false,true)},84)
    })
    return ()=>{stop();off();window.clearTimeout(timer)}
  },[put])
  const latest=useRef<{viewer:string;seq:number;stamp:number}|undefined>(undefined)
  useEffect(()=>{
    // Bootstrap and reconnect from a watermark, never from a previous action.
    const scope=data&&!data.filter?data:undefined
    const before=latest.current
    latest.current=scope&&{viewer:scope.viewer,seq:scope.ceiling,stamp:scope.totals.at}
    if(!scope||before?.viewer!==scope.viewer||before.stamp>scope.totals.at||document.hidden)return
    for(const entry of [...scope.recent].reverse()){
      if(entry.seq<=before.seq||entry.at<before.stamp||entry.at<scope.totals.at-15000)continue
      const beat=receiptBeat(entry)
      if(beat)put(beat)
    }
  },[data,put])
  useEffect(()=>{
    const reset=()=>{
      latest.current=undefined
      if(document.hidden){select(undefined);update(l=>l.filter(b=>b.kind==='page').slice(0,1))}
      else put({object:id,cue:'rest',time:Date.now(),kind:'page',source:'app'})
    }
    document.addEventListener('visibilitychange',reset)
    return ()=>document.removeEventListener('visibilitychange',reset)
  },[id,put])
  useEffect(()=>{
    const event=phase&&nativeBeat(phase)
    if(event)put(event)
  },[phase,put])
  const replay=selection&&list.find(e=>e.index===selection.index)
  const active=replay||list[0]
  const arrived=replay&&selection?list.filter(e=>e.index>selection.start&&e.kind!=='answer').length:0
  useLayoutEffect(()=>{if(selection&&!replay)choose(undefined)},[selection,replay])
  return {list,replay,active,arrived,select}
}

function language(w:ReturnType<typeof words>){
  const play=script(w).describe,labels=phaseNames(w)
  const names={
    page:w('Застосунок відкрито','Приложение открыто','App opened','היישום נפתח'),
    inspect:w('Перегляд','Просмотр','Inspecting','צפייה'),
    begin:w('Запит до сервера','Запрос к серверу','Request sent','נשלחה בקשה'),
    answer:w('Сервер відповів','Сервер ответил','Server replied','השרת השיב'),
    failure:w('Перевір результат','Проверь результат','Check the result','בדיקת התוצאה'),
    phase:'Codex',receipt:w('Запис у журналі','Запись в журнале','Activity recorded','אירוע ביומן')
  }
  const topics:Record<Prop,string>={
    plan:w('Завдання','Задачи','Tasks','משימות'),messages:w('Чат','Чат','Chat','צ׳אט'),
    phone:w('Дзвінок','Звонок','Call','שיחה'),campaign:w('Кампанія','Кампания','Campaign','קמפיין'),
    chart:w('Звіт','Отчёт','Report','דוח'),team:w('Команда','Команда','Team','צוות'),
    person:w('Картка','Карточка','Record','כרטיס'),doc:w('Документ','Документ','Document','מסמך'),
    appointment:w('Календар','Календарь','Calendar','לוח שנה'),gear:w('Налаштування','Настройки','Settings','הגדרות'),
    network:w('Зв’язок','Связь','Connection','חיבור'),creative:w('Матеріали','Материалы','Assets','תוכן'),
    rocket:w('Розробка','Разработка','Development','פיתוח'),star:w('Оцінка','Оценка','Review','סקירה'),
    mail:w('Пошта','Почта','Mail','דואר'),target:w('Цілі','Цели','Goals','יעדים')
  }
  const moves:Record<Motion,string>={
    send:w('Надсилання','Отправка','Sending','שליחה'),
    edit:w('Редагування','Изменение','Editing','עריכה'),
    open:w('Відкриття','Открытие','Opening','פתיחה'),
    react:w('Реакція','Реакция','Reaction','תגובה'),
    add:w('Створення','Создание','Creating','יצירה'),
    move:w('Передача','Передача','Handoff','העברה'),
    attach:w('Вкладення','Вложение','Attachment','צירוף'),
    plan:w('Планування','Планирование','Scheduling','תכנון'),
    review:w('Перевірка','Проверка','Reviewing','בדיקה'),
    finish:w('Завершення','Завершение','Finishing','סיום'),
    hide:w('Зміна','Изменение','Changing','שינוי'),
    connect:w('Доступ','Доступ','Access','גישה')
  }
  const sources={app:'bOS',request:w('Запит','Запрос','Request','בקשה'),assistant:'Codex',
    journal:w('Журнал','Журнал','Activity','יומן')}
  return {
    source:(event:Beat)=>event.client?clientName[event.client]:sources[event.source],
    title:(event:Beat)=>event.prop?[topics[event.prop],event.motion&&moves[event.motion],
      event.motion&&event.kind==='begin'?null:names[event.kind]].filter(Boolean).join(' · '):event.client?[event.review?w('На перевірку','На проверку','For review','לבדיקה'):
      w('Зведення отримано','Сводка получена','Summary read','הסיכום נקרא'),
      event.object==='plan'?w('Завдання','Задачи','Tasks','משימות'):event.object==='leads'?'CRM':w('Трафік','Трафик','Traffic','תנועה')].join(' · '):event.event?play(event.event)||names.receipt:event.kind==='phase'&&event.phase?labels[event.phase]:names[event.kind]
  }
}

function useViewport(stage:Stage,frame:BenchFrame,recover:()=>void,enabled:boolean){
  const element=useRef<HTMLSpanElement>(null)
  const target=useRef<HTMLButtonElement>(null)
  const objectTarget=useRef<HTMLButtonElement>(null)
  const view=useRef<{lens:ReturnType<typeof workbench>;port:Viewport}|undefined>(undefined)
  const drawing=useRef(frame)
  const gesture=useRef<{x:number;y:number;theta:number;phi:number;drag:boolean}|undefined>(undefined)
  const tilt=(lens:typeof directions[number])=>{
    Object.assign(drawing.current,lens)
    view.current?.lens.update(drawing.current)
    view.current?.port.refresh()
  }
  useLayoutEffect(()=>{
    if(!enabled||!element.current||!stage.dock)return
    const lens=workbench(drawing.current)
    lens.anchor(target.current,objectTarget.current)
    const port=stage.dock(element.current,lens.draw,recover)
    if(!port){lens.release();recover();return}
    view.current={lens,port}
    return ()=>{view.current=undefined;port.release();lens.release()}
  },[stage,recover,enabled])
  const {object,pulse,cue,phase,peek,look}=frame
  useLayoutEffect(()=>{
    Object.assign(drawing.current,{object,pulse,cue,phase,peek,look})
    view.current?.lens.update(drawing.current)
    view.current?.port.refresh()
  },[object,pulse,cue,phase,peek,look.skin,look.color,look.level,look.xp,look.badge])
  function move(x:number,y:number){
    const from=gesture.current
    if(!from||Math.hypot(x-from.x,y-from.y)<4&&!from.drag)return
    from.drag=true
    const bounded=(a:number,l:number,h:number)=>Math.min(h,Math.max(l,a))
    tilt({angle:bounded(from.theta+(from.x-x)*.009,-1.37,1.37),pitch:bounded(from.phi+(y-from.y)*.009,.12,1.26),zoom:drawing.current.zoom})
  }
  return {element,target,objectTarget,tilt,move,gesture,drawing}
}

export default function AppBench({scope,app,title,large,expand,close,thread,fail,area,discuss}:{
  area?:Area;discuss:Discuss
  scope:Observatory;app:string;title:string;large:boolean;expand:(on:boolean)=>void;close:()=>void;thread:()=>void;fail:()=>void
}){
  const {stage,snapshot,sound}=scope
  const {look,xp}=snapshot.plan.progress
  const {locale}=useI18n(),w=words(locale),labels=language(w)
  const {list,replay,active,arrived,select}=useBeats(app,scope.log.live.data)
  const choice=area&&area!=='expenses'&&area!=='finance'?boardChoices(snapshot,w).find(([id])=>area===id):undefined
  const [cut,switchTo]=useState<number>()
  const projecting=!!choice&&cut!==undefined
  const dismiss=()=>{
    show(list[0]?.index)
    switchTo(undefined)
    sound.cue('snap')
  }
  const rewind=useRef<HTMLButtonElement>(null)
  const [lens,choose]=useState(0),[peek,hover]=useState(false)
  const [focus,show]=useState<number>()
  const [showTransport,transport]=useState(false)
  const replies=list.filter(e=>e.kind==='answer').length
  const steps=showTransport?list:list.filter(e=>e.kind!=='answer')
  const stats=levelFor(xp)
  const fading=active&&active.index===focus&&!replay&&active.kind!=='page'
  const frame:BenchFrame={...(directions[lens]||directions[0]),look:{...look,xp,level:stats.level},
    object:!active||fading?app:active.object,cue:replay?'replay':fading?'rest':active?.cue??'rest',peek,
    pulse:replay?-(replay.index):active?.index??0,phase:!replay&&!fading?active?.phase:undefined}
  const {element,target,objectTarget,tilt,move,gesture,drawing}=useViewport(stage,frame,fail,!projecting)
  const opened=useRef(false)
  useLayoutEffect(()=>{
    if(projecting)rewind.current?.focus({preventScroll:true})
    else if(opened.current)objectTarget.current?.focus({preventScroll:true})
    opened.current=projecting
  },[projecting])
  const anchor=useRef<HTMLButtonElement>(null)
  useEffect(()=>{
    // Reviewing a receipt consumes its visual effect, not its underlying
    // action. Coming back to live must never fire the same celebration.
    if(!active||active.kind==='page'||active.phase==='waiting'||active.kind==='begin')return
    if(replay){show(list[0]?.index);return}
    const timer=setTimeout(()=>show(active.index),active.kind==='phase'?7000:3600)
    return ()=>clearTimeout(timer)
  },[active?.index,!!replay])
  const remembered=useRef<number|undefined>(undefined)
  useEffect(()=>{
    const latest=list[0]
    if(!latest||latest.index===remembered.current)return
    remembered.current=latest.index
    // Task completion already has a single server-confirmed reward cue.
    if(!replay&&latest.cue==='commit'&&latest.event!=='task.done')sound.cue('stamp')
  },[list[0]?.index,!!replay,sound.cue])
  useLayoutEffect(()=>{
    if(large)anchor.current?.focus({preventScroll:true})
  },[large])
  const next=()=>{
    const i=(lens+1)%directions.length
    tilt(directions[i]);choose(i);sound.cue('snap')
  }
  const change=w('Змінити ракурс','Сменить ракурс','Change perspective','שינוי זווית')
  const home=w('Початковий ракурс','Исходный ракурс','Reset perspective','איפוס זווית')
  const max=large?w('Назад до застосунку','Назад к приложению','Back to app','חזרה ליישום'):w('На весь простір','На весь экран','Full scene','תצוגה מלאה')
  const shutdown=w('Сховати сцену','Скрыть сцену','Hide scene','הסתרת התצוגה')
  const live=w('Наживо','Сейчас','Live','בשידור חי')
  const time=new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
  const level=w('Рівень','Уровень','Level','רמה')
  const tint=palette[frame.cue]
  const audio=sound.on?w('Вимкнути звук','Выключить звук','Mute sound','השתקה'):w('Увімкнути звук','Включить звук','Enable sound','הפעלת צלילים')
  const chat=w('Продовжити в треді','Продолжить в треде','Continue in thread','המשך בשיחה')
  const details=w('Відповіді сервера','Ответы сервера','Server responses','תשובות השרת')
  const turn:ButtonHTMLAttributes<HTMLButtonElement>={
    onPointerEnter:()=>hover(true),onPointerLeave:()=>hover(false),
    onPointerDown:e=>{
      if(e.button!==0||!e.isPrimary)return
      e.currentTarget.setPointerCapture(e.pointerId)
      gesture.current={x:e.clientX,y:e.clientY,theta:drawing.current.angle,phi:drawing.current.pitch,drag:false}
    },
    onPointerMove:e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))move(e.clientX,e.clientY)},
    onPointerCancel:()=>{gesture.current=undefined}
  }
  const metrics=w('Поточні показники','Текущие показатели','Current metrics','מדדים עדכניים')+(choice?' · '+choice[1]:'')
  const goBack=w('До подій','К событиям','Back to activity','חזרה לפעילות')
  const incoming=projecting?steps.filter(e=>e.index>cut!).length:0
  const now=active&&(active.kind==='page'?title:labels.title(active))
  return <aside className="orb-bench" data-bench={app} data-object={frame.object} data-cue={frame.cue} data-large={large||undefined}
      onKeyDown={e=>{if(projecting&&e.key==='Escape'&&!e.defaultPrevented&&!e.nativeEvent.isComposing){
        e.stopPropagation();e.preventDefault();dismiss()
      }}}
      aria-label={w('Сцена застосунку','Сцена приложения','Application stage','במת היישום')}>
    <div className="ob-top">
      {projecting?<><button ref={rewind} data-back-events type="button" onClick={dismiss} aria-label={goBack} title={goBack}>
        <ArrowLeft/>{incoming>0&&<bdi>· {incoming}</bdi>}</button>
        <span><bdi>{choice[1]}</bdi></span></>:<span><Boxes/> <bdi>{w('Робоча сцена','Рабочая сцена','Work scene','זירת עבודה')}</bdi></span>}
      <button type="button" ref={anchor} data-frame-expand title={max} aria-label={max} onClick={()=>{sound.cue('lift');expand(!large)}}>
        {large?<Minimize2/>:<Maximize2/>}
      </button>
      <button type="button" data-frame-close title={shutdown} aria-label={shutdown} onClick={close}><X/></button>
    </div>
    {projecting?<BoardLens choice={choice} scope={scope} fail={fail} discuss={discuss}/>:<>
    <div className="ob-field">
      <button type="button" aria-label={change} title={change} className="ob-camera" data-frame-lens={lens}
        {...turn}
        onKeyDown={event=>{
          if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home'].includes(event.key))return
          event.preventDefault()
          const {angle,pitch,zoom}=drawing.current
          if(event.key==='Home'){tilt(directions[0]);choose(0)}
          else tilt({angle:Math.max(-1.37,Math.min(1.37,angle+(event.key==='ArrowRight'?.2:event.key==='ArrowLeft'?-.2:0))),
            pitch:Math.max(.12,Math.min(1.26,pitch+(event.key==='ArrowUp'?.12:event.key==='ArrowDown'?-.12:0))),zoom})
        }}
        onClick={event=>{
          if(!event.detail||!gesture.current?.drag)next()
          gesture.current=undefined
        }}><span ref={element}/></button>
      {choice&&<button ref={objectTarget} type="button" data-object-board={choice[0]} aria-label={metrics} title={metrics}
        {...turn}
        onClick={event=>{
          if(!event.detail||!gesture.current?.drag){
            select(undefined);show(list[0]?.index);hover(false);switchTo(list[0]?.index??0);sound.cue('lift')
          }
          gesture.current=undefined
        }}><ChartNoAxesColumn/></button>}
      <button ref={target} type="button" className="ob-companion" data-avatar-thread aria-label={chat}
        title={chat} onClick={thread}><MessagesSquare/></button>
      <div className="ob-controls">
        <button type="button" onClick={()=>{choose(0);tilt(directions[0]);sound.cue('glass')}} aria-label={home} title={home}><RotateCcw/></button>
        <button type="button" onClick={next} aria-label={change} title={change}><Scan/></button>
        {sound.available&&<button type="button" aria-pressed={sound.on} onClick={sound.toggle} aria-label={audio} title={audio}>{sound.on?<Volume2/>:<VolumeX/>}</button>}
      </div>
    </div>
    <div className="ob-data">
      <div className="ob-status" aria-live="polite" aria-atomic="true">
        <span className="ob-beat" style={{color:tint}}>
          {replay?<History/>:frame.cue==='error'?<TriangleAlert/>:frame.cue==='commit'?<Check/>:frame.cue==='weave'?<Loader2/>:<Activity/>}
          {replay?w('Повтор','Повтор','Replay','ניגון חוזר'):active?.kind==='page'?w('У фокусі','В фокусе','In focus','במוקד'):active&&labels.source(active)}
        </span>
        {replay?<button type="button" data-live onClick={()=>select(undefined)}>{live}{arrived>0&&<bdi> · {arrived}</bdi>}</button>:<span className="ob-level">{level} {stats.level}</span>}
      </div>
      <p className="ob-current"><bdi>{now}</bdi></p>
      <div className="ob-goal">
        <progress value={xp} max={stats.goal} aria-label="XP"/>
        <bdi dir="ltr">{xp} / {stats.goal} XP</bdi>
        {replies>0&&<button type="button" className="ob-net" aria-label={details+' · '+replies} title={details+' · '+replies}
          aria-pressed={showTransport} onClick={()=>{
            if(showTransport&&replay?.kind==='answer')select(undefined)
            transport(!showTransport)
          }}><Clock3/><bdi>{replies}</bdi></button>}
      </div>
      <div className="ob-timeline" role="list" aria-label={w('Останні кроки','Последние шаги','Recent steps','צעדים אחרונים')}>
        {steps.map((entry)=><div role="listitem" key={entry.index}>
          <button type="button" data-frame-step={entry.kind} data-motion={entry.motion} data-client={entry.client} aria-pressed={replay?.index===entry.index}
            onClick={()=>{select(replay===entry?undefined:entry.index);sound.cue('glass')}}>
            <span style={{color:palette[entry.cue]}}>{entry.cue==='commit'?<Check/>:entry.cue==='error'?<TriangleAlert/>:
              entry.source==='assistant'?<AudioLines/>:entry.kind==='page'?<Boxes/>:entry.source==='request'?<Clock3/>:<Activity/>}</span>
            <bdi>{labels.title(entry)}</bdi>
            <time title={time.resolvedOptions().timeZone} dateTime={new Date(entry.time).toISOString()}>{time.format(entry.time)}</time>
          </button>
        </div>)}
      </div>
      <button type="button" className="ob-thread" onClick={thread} data-frame-thread><MessagesSquare/>
        <span>{chat}</span>
        <ArrowUpRight/>
      </button>
    </div>
    </>}
  </aside>
}
