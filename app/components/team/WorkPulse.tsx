import {localSeat} from '../../lib/server-seat'
import {useEffect,useLayoutEffect,useRef} from 'react'
import {Activity,ArrowUpRight,CheckCheck,ChevronDown,ChevronUp,Clock3,MousePointer2,NotebookPen,Pause,Play,Radio,RefreshCw,RotateCcw,Sparkles,Users,X} from 'lucide-react'
import {words} from '../../lib/journey'
import {useI18n} from '../i18n'
import {placeOf} from '../../lib/work-pulse'
import {script} from './space/script'
import type {Area} from './space/activity'
import {periods,useWorkLog,activityVisit} from './space/work-log'
import {ActivitySelector,subjectTitle,HistoryPages} from './space/HistoryPages'
import {ThreadLine} from './space/ThreadLine'
import type {Pulse} from './space/Thread'
import './work-pulse.css'
import './space/history-pages.css'
import {Clapperboard} from 'lucide-react'

type Log=ReturnType<typeof useWorkLog>
export function WorkLogButton({team,log,toggle,disabled}:{team:boolean;log:Log;toggle:()=>void;disabled:boolean}){
  const {locale}=useI18n(),w=words(locale)
  const label=team?w('Активність команди','Активность команды','Team activity','פעילות הצוות'):
    w('Моя активність','Моя активность','My activity','הפעילות שלי')
  const data=log.live.data,count=data?.totals.total
  const recent=data?.recent[0]
  const last=recent&&!log.open&&!(recent.mine&&recent.event==='work.open')?script(w).line(recent):undefined
  const stamp=last&&new Date(recent!.at).toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
  const scope=subjectTitle(log,locale,label)
  const title=last?[scope,stamp,last.name,last.message].join(' · '):scope
  return <button type="button" className="cw-state cw-log-switch" data-log={log.live.unavailable?'retry':count===undefined?'loading':'verified'}
    disabled={disabled} onClick={toggle} aria-expanded={log.open} title={title}>
    {!log.filter&&<bdi className="b3-sr">{scope}</bdi>}
    <Activity aria-hidden="true"/><span>{log.filter?scope:localSeat?'bOS Local':'bOS Cloud'}</span>{count!==undefined?<b>{count}</b>:<i/>}
    {last&&recent&&<em key={recent.seq} className="cw-last" data-kind={placeOf(recent)==='dot'?'agent':recent.source}>
      <time dir="ltr">{stamp}</time><bdi>{last.name}</bdi><span>{last.message}</span>
    </em>}
  </button>
}
export function WorkLogPanel({log,team,close,areas,openRoom,pulse,auto,watch}:{watch?:()=>void;pulse?:Pulse;auto?:boolean;log:Log;team:boolean;close:()=>void;areas:Area[];openRoom:(id:Area)=>void}){
  const {locale}=useI18n(),w=words(locale)
  const {period,range,jump,scene,playing,live,resume}=log
  const report=scene?.totals,entries=scene?.recent??[]
  const subtitle=team?w('Активність команди','Активность команды','Team activity','פעילות הצוות'):
    w('Моя активність','Моя активность','My activity','הפעילות שלי')
  const list=useRef<HTMLDivElement>(null)
  const escape=useRef<HTMLButtonElement>(null)
  const stamp=new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
  const clock=(at:number)=>stamp.format(at)
  const line=script(w).line
  const numbers=[
    ['agent',Sparkles,'Dot'],
    ['committed',CheckCheck,w('Зміни','Изменения','Updates','עדכונים')],
    ['navigation',MousePointer2,w('Переходи','Переходы','Navigation','ניווט')],
    ['declared',NotebookPen,w('Позначки','Отметки','Check-ins','דיווחים')]
  ] as const
  const latest=w('Наживо','В эфире','Live','עכשיו'),play=w('Відтворити','Воспроизвести','Replay','ניגון חוזר')
  const previous=w('Раніше','Раньше','Earlier','קודם'),next=w('Пізніше','Позже','Later','הבא')
  const open=w('До розділу','В раздел','Go to area','מעבר לאזור')
  const timestamps=team?w('Лише вид і час дії. Без тексту повідомлень.','Только тип и время действия. Без текста сообщений.','Action types and times only. No message content.','סוג וזמן הפעולה בלבד, ללא תוכן הודעות.'):
    w('Тип і час твоїх дій доступні власнику.','Тип и время твоих действий доступны владельцу.','The owner can see your action types and times.','הבעלים יכולים לראות את סוג הפעולות שלך ומועדן.')
  // Opening the linked desktop alongside a composer must keep typing focus.
  const autoOpened=useRef(auto)
  useEffect(()=>{if(!autoOpened.current)escape.current?.focus({preventScroll:true})},[])
  useLayoutEffect(()=>{
    const row=list.current?.querySelector<HTMLElement>('[aria-pressed=true]')
    if(row)row.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})
  },[playing?.index,scene?.offset])
  const action=playing?.playing?w('Пауза','Пауза','Pause','השהיה'):play
  const movie=w('Кінорежим','Кинорежим','Cinema view','מצב קולנוע')
  return <section className="cw-log" aria-label={subtitle} data-stream={playing?'replay':report?'live':live.unavailable?'offline':'loading'}>
    <header>
      <h2><ActivitySelector log={log} locale={locale} label={subtitle}/></h2>
      <div className="cw-log-period">{periods.map(m=><button type="button" key={m} data-period={m} aria-pressed={period===m}
        onClick={()=>{resume();range(m)}}>{m===15?w('15 хв','15 мин','15m','15 דק׳'):(m/60)+w(' год',' ч','h',' שע׳')}</button>)}</div>
      <button ref={escape} onClick={close} aria-label={w('Закрити журнал','Закрыть журнал','Close activity','סגירת היומן')}><X/></button>
    </header>
    {!playing&&!log.filter&&<ThreadLine pulse={pulse} check={scene?.check} clock={clock} asOf={report?.at} onPeriod={range}/>}
    {!report?<div className="cw-log-empty" role="status">{live.unavailable?<><button onClick={live.retry}><RefreshCw/>
      {w('Повторити запит','Повторить запрос','Try again','ניסיון חוזר')}</button></>:<><Clock3/>{w('Звіряю журнал','Проверяю журнал','Checking activity','בדיקת הפעילות')}</>}</div>:
      <>
        <div className="cw-log-summary" data-total={report.total}>
          <div><Activity/><span>{w('Усього','Всего','Total','סך הכול')}</span><b>{report.total}</b></div>
          {team&&<div><Users/><span>{w('Учасники','Участники','People','משתתפים')}</span><b>{report.participants}</b></div>}
          {numbers.map(([key,Icon,label])=><div key={key} data-kind={key}><Icon/><span>{label}</span><b>{report.kinds[key]}</b></div>)}
        </div>
        {entries.length?<><div className="cw-log-controls">
          <button type="button" data-transport="live" disabled={!playing} onClick={resume} aria-pressed={!playing}><Radio/>{latest}</button>
          <time dir="ltr">{clock(report.at)}</time>
          <span>{playing?<bdi dir="ltr">{report.total-(scene?.offset??0)-playing.index} / {report.total}</bdi>:w('Останні','Последние','Latest','אחרונות')+' '+entries.length}</span>
          {watch&&<button data-transport="cinema" title={movie} aria-label={movie} disabled={log.waiting}
            onClick={()=>{if(!playing)jump(entries.length-1,true);watch()}}><Clapperboard/></button>}
          {playing&&<button type="button" title={previous} aria-label={previous} disabled={log.waiting||playing.index+(scene?.offset??0)===report.total-1}
            onClick={()=>playing.index===entries.length-1?void log.turn('earlier'):jump(playing.index+1)}><ChevronDown/></button>}
          <button type="button" data-transport="play" aria-label={action} title={action}
            onClick={()=>jump(playing&&!playing.playing&&playing.index===0&&!scene?.offset?entries.length-1:playing?.index??(entries.length-1),!playing?.playing)}>
            {playing?.playing?<Pause/>:playing?.index===0&&!scene?.offset?<RotateCcw/>:<Play/>}{!playing&&action}
          </button>
          {playing&&<button type="button" title={next} aria-label={next} disabled={log.waiting||(!playing.index&&!scene?.offset)} onClick={()=>playing.index?jump(playing.index-1):void log.turn('later')}><ChevronUp/></button>}
        </div>
        <div className="cw-log-list" ref={list}>{entries.map((item,index)=>{
          const {name,Icon,message,origin}=line(item)
          const seat=activityVisit(item,areas).area
          const agent=placeOf(item)==='dot'
          const Mark=agent?Sparkles:Icon
          return <div key={item.seq} data-row-kind={agent?'dot':item.source}>
            <button type="button" aria-pressed={playing?.index===index} data-point={index} data-station={seat} onClick={()=>jump(index)} title={origin}>
              <time dir="ltr">{clock(item.at)}</time><Mark/><b dir="auto">{name}</b>
              <span>{message}</span><small>{origin}</small>
            </button>
            <button type="button" aria-label={open+' · '+message} title={open} onClick={()=>openRoom(seat)}><ArrowUpRight/></button>
          </div>
        })}</div><HistoryPages log={log} locale={locale}/></>:<div className="cw-log-empty"><Clock3/>{w('За цей час дій ще не було','За это время действий не было','No activity in this period','אין פעילות בטווח זה')}</div>}
        <footer>{timestamps}</footer>
      </>}
  </section>
}
