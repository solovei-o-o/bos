import {followWorkspace} from '../../../lib/workspace-sync'
import {watchReads} from '../../../lib/refresh-loop.ts'
import {useEffect,useEffectEvent,useLayoutEffect,useMemo,useRef,useState,type CSSProperties} from 'react'
import {ArrowLeft,ArrowRight,Radio,Sparkles,CalendarDays,ShieldCheck,ChevronDown,History,List,Pause,Play,RefreshCw,Rotate3D,StepBack,StepForward,Users,X} from 'lucide-react'
import {serverSeat,showSidecar} from '../../../lib/server-seat'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
import {work,type WorkFrame,type Capabilities} from '../../work-activity'
import {script,actors} from './script'
import {colours,type SceneName,type Shape} from './layout'
import type {Stage} from './stage'

const shapes:Shape[]=['agent','tasks','team','sales','access','links','traffic']
const iso=(d:Date)=>new Date(d.valueOf()-60000*d.getTimezoneOffset()).toISOString().slice(0,10)
function interval(date:string){
  const start=new Date(date+'T00:00:00')
  const tomorrow=new Date(start)
  tomorrow.setDate(start.getDate()+1)
  return {from:+start,end:+tomorrow}
}
export function Playback({close,scene,motion}:{close:()=>void;scene:SceneName;motion:boolean}){
  const {locale,dir}=useI18n(),w=words(locale)
  const book=useMemo(()=>script(words(locale)),[locale])
  const api=useRef<Stage|undefined>(undefined),view=useRef<HTMLDivElement>(null)
  const [broken,fail]=useState(false),[ready,setReady]=useState(false)
  const [frame,set]=useState<WorkFrame>(),[error,fault]=useState(false),[retry,refresh]=useState(0)
  const [page,paginate]=useState<{range?:{from:number;end:number};person?:string;cursors:number[]}>({cursors:[]})
  const [mode,choose]=useState<'auto'|'sample'|'log'>(serverSeat?'log':'auto')
  const [live,follow]=useState(serverSeat),[privacy,explain]=useState(false)
  useEffect(()=>live&&serverSeat?followWorkspace():undefined,[live])
  const [date,query]=useState(''),[who,filter]=useState(''),[index,seek]=useState(0)
  const [speed,tempo]=useState(1),[playing,play]=useState(false),[list,show]=useState(false)
  const [quiet,reduce]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
  const currentItem=useRef<HTMLButtonElement>(null)
  const container=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    // Date and stream changes can replace the focused control in Chromium.
    if(frame&&document.activeElement===document.body)container.current?.focus({preventScroll:true})
  },[frame])
  const last=useRef(1)
  const active=useRef<number|undefined>(undefined)
  const [degraded,delay]=useState(false)
  const title=w('Повтор','Повтор','Playback','הפעלה חוזרת')
  const dismiss=w('До простору','В пространство','Back to space','חזרה למרחב')
  const all=w('Уся команда','Вся команда','Whole team','כל הצוות')
  const labels=w('Події','События','Events','אירועים')
  const again=w('Оновити','Обновить','Refresh','רענון')
  const time=useMemo(()=>new Intl.DateTimeFormat(locale,{hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'}),[locale])
  const stamp=useMemo(()=>new Intl.DateTimeFormat(locale,{month:'short',day:'numeric'}),[locale])
  const now=frame?.now??Date.now()
  const current=iso(new Date(now)),start=iso(new Date(now-30*86400000))
  const sample=!!frame?.demo,demo=!!frame?.sample
  const visible=useMemo(()=>frame?.events??[],[frame])
  const persons=useMemo(()=>[...new Map([...(frame?.people??[]),...visible].map(e=>[e.person,book.speaker(e)])).entries()]
    .sort((a,b)=>a[1].localeCompare(b[1],locale)),[visible,frame?.people,book,locale])
  const steps=useMemo(()=>visible.filter(e=>!who||who===e.person),[visible,who])
  const currentFilter=useEffectEvent(()=>who)
  const cue=steps[index]
  const {orbits,prior}=useMemo(()=>actors(book,steps,index),[steps,index,book])
  const info=cue&&book.line(cue),slot=info?.slot??0
  const tone=orbits[0]?.color??colours[0]
  function discuss(){
    if(!cue||!info||demo){showSidecar();return}
    // Freeze the selected point. Only a localized action and time enter the
    // unsent draft. Do not copy member labels, internal IDs or raw payloads.
    pick(index)
    const context=[new Date(cue.at).toISOString(),info.app,info.message].join(' · ')
    const request=w('Поясни цю подію та запропонуй наступний крок. Що потрібно перевірити?',
      'Объясни событие и предложи следующий шаг. Что нужно проверить?',
      'Explain this event and suggest the next step. What should I verify?',
      'הסבר את האירוע והצע את הצעד הבא. מה כדאי לבדוק?')
    showSidecar('dot',context+'\n'+request)
  }
  const pick=(i:number)=>{follow(false);play(false);last.current=1;api.current?.progress(1);seek(i)}
  const reset=()=>{set(undefined);pick(0);filter('');paginate({cursors:[]})}
  const reload=()=>{pick(0);paginate({person:page.person,cursors:[]});refresh(x=>x+1)}
  const narrow=(id:string)=>{
    filter(id)
    if(live){play(false);seek(Math.max(0,visible.filter(e=>!id||e.person===id).length-1));return}
    pick(0)
    if(page.person||frame?.next||page.cursors.length)paginate({range:page.range,person:id||undefined,cursors:[]})
  }
  const stop=()=>{follow(false);play(false);close()}
  const feed=()=>{
    if(live){follow(false);play(false);return}
    reset();choose('log');query('');follow(true)
  }
  const fromKey=(i:number)=>{
    if(!steps.length)return
    const next=steps.slice(index+1).findIndex(e=>book.line(e).slot===i)
    const first=steps.findIndex(e=>book.line(e).slot===i)
    if(first>=0)pick(next>=0?index+next+1:first)
  }
  const discussCurrent=useEffectEvent(discuss)
  const select=useRef(fromKey)
  select.current=fromKey
  useEffect(()=>{
    const ctrl=new AbortController(),{signal}=ctrl
    const m=matchMedia('(prefers-reduced-motion: reduce)')
    const changed=()=>reduce(m.matches)
    m.addEventListener('change',changed,{signal})
    window.addEventListener('bos:work-delayed',()=>delay(true),{signal})
    return ()=>ctrl.abort()
  },[])
  useLayoutEffect(()=>{
    const ctrl=new AbortController()
    set(undefined);play(false);fault(false)
    const range=page.range??(date?interval(date):{})
    work<WorkFrame>('replay',{...range,before:page.cursors.at(-1),who:page.person,stream:mode},ctrl.signal)
      .then(r=>{if(!ctrl.signal.aborted){
        set(r);seek(live?Math.max(0,r.events.filter(e=>e.source!=='demo').length-1):0);delay(false)
      }},
        ()=>{if(!ctrl.signal.aborted)fault(true)})
    return ()=>ctrl.abort()
  },[retry,date,page,mode])
  useEffect(()=>{
    if(!frame)return
    const paused=()=>play(false)
    if(!live||frame.sample){
      return watchReads(async signal=>{
        try{
          const access=await work<Capabilities>('capabilities',{},AbortSignal.any([signal,AbortSignal.timeout(9000)]))
          if(access.team!==frame.team||access.viewer!==frame.viewer)throw Error()
        }catch{if(!signal.aborted){set(undefined);play(false);fault(true)}}
      },15000,{delay:15000,paused}).stop
    }
    // Every live page verifies the same viewer and team as capabilities.
    // 4.5 s plus the 9 s timeout stays inside the separate 15 s check.
    const after=frame.events.reduce((n,e)=>Math.max(n,e.seq),0)
    return watchReads(async signal=>{
      try{
        const feed=await work<WorkFrame>('replay',{after},AbortSignal.any([signal,AbortSignal.timeout(9000)]))
        if(signal.aborted)return
        if(feed.viewer!==frame.viewer||feed.team!==frame.team)throw Error()
        if(!feed.events.length&&(!frame.events.length||frame.events[0].at>=feed.from))return
        const events=feed.next?feed.events:[...frame.events,...feed.events].filter(e=>e.at>=feed.from).slice(-500)
        set({...feed,people:undefined,events,next:undefined})
        const person=currentFilter()
        const view=events.filter(e=>e.source!=='demo'&&(!person||e.person===person))
        const fresh=view.findIndex(e=>e.seq>after)
        if(fresh>=0){seek(Math.max(fresh,view.length-5));play(true)}
        else seek(Math.max(0,view.length-1))
      }catch{
        if(!signal.aborted){set(undefined);play(false);follow(false);fault(true)}
      }
    },4500,{delay:4500,refreshEvent:'bos:work-update',paused}).stop
  },[live,frame])
  useEffect(()=>{
    const host=view.current
    if(!host||broken)return
    let live=true
    function brokenView(){if(live){fail(true);show(true)}}
    import('./stage').then(({mount})=>{
      if(!live)return
      api.current=mount({host,scene,shapes,focus:0,move:false,menu:()=>{},pick:id=>select.current(id),talk:()=>serverSeat?discussCurrent():select.current(0),
        partner:()=>play(false),broken:brokenView,ready:()=>{if(live)setReady(true)}})
    }).catch(brokenView)
    return ()=>{live=false;api.current?.release();api.current=undefined}
  },[scene,broken])
  useEffect(()=>{
    if(!cue||!api.current||!ready){api.current?.crew([]);return}
    if(cue.seq!==active.current){active.current=cue.seq;last.current=playing?0:1}
    api.current.select(slot);api.current.crew(orbits)
    api.current.progress(quiet||!motion?1:Math.min(1,last.current*1.82))
  },[cue,orbits,slot,ready,quiet,motion])
  useEffect(()=>{
    if(!cue||!playing)return
    // Keep time even when WebKit throttles a visible window's animation frames.
    // Transitions yield to the compositor. Only the clock advances the story.
    const duration=2150/(live?2.9:speed)
    if(last.current>=1)last.current=0
    const start=performance.now()-last.current*duration
    let stamp=start,handle=0
    function animate(now:number){
      if(now-stamp>=31){
        stamp=now
        last.current=Math.min(1,(now-start)/duration)
        if(motion&&!quiet)api.current?.progress(Math.min(1,last.current*1.82))
      }
      if(last.current<1)handle=requestAnimationFrame(animate)
    }
    const timer=setTimeout(()=>{
      cancelAnimationFrame(handle)
      last.current=1
      api.current?.progress(1)
      if(document.hidden){play(false);return}
      if(index<steps.length-1)seek(index+1)
      else play(false)
    },duration*(1-last.current))
    handle=requestAnimationFrame(animate)
    return ()=>{clearTimeout(timer);cancelAnimationFrame(handle)}
  },[cue,playing,speed,quiet,motion,index,steps.length,live])
  useEffect(()=>{
    if(list||broken){
      const node=currentItem.current,parent=node?.parentElement
      if(node&&parent)parent.scrollTop=node.offsetTop-parent.offsetTop-(parent.clientHeight-node.clientHeight)/2
    }
  },[index,list,broken,frame])
  function toggle(){
    follow(false)
    if(!playing&&index===steps.length-1){last.current=0;seek(0)}
    play(on=>!on)
  }
  function jump(e:React.KeyboardEvent){
    if(e.key==='Escape'&&privacy){e.preventDefault();explain(false);container.current?.querySelector<HTMLButtonElement>('[data-history=privacy]')?.focus();return}
    if(e.altKey||e.metaKey||e.ctrlKey||e.defaultPrevented||!cue||/INPUT|SELECT/.test((e.target as Element).tagName))return
    if(e.key==='ArrowRight')pick(Math.min(index+1,steps.length-1))
    else if(e.key==='ArrowLeft')pick(Math.max(0,index-1))
    else if(e.key===' '&&(e.target as Element).tagName!=='BUTTON')toggle()
    else return
    e.preventDefault()
  }
  const msg=error?w('Не вдалося отримати події.','Не удалось получить события.','Could not load events.','טעינת האירועים נכשלה.'):
    !frame?w('Завантаження…','Загрузка…','Loading…','בטעינה…'):w('За цей час подій немає.','За это время нет событий.','No events in this period.','אין אירועים בתקופה זו.')
  const playTitle=playing?w('Пауза','Пауза','Pause','השהיה'):w('Відтворити','Воспроизвести','Play','הפעלה')
  const lastDay=w('Останні 24 год','Последние 24 ч','Last 24 hours','24 שעות אחרונות')
  const timeZone=time.resolvedOptions().timeZone.replace('Europe/Kiev','Europe/Kyiv')
  const visibility=w('Що бачить команда','Что видит команда','Who sees what','מי רואה מה')
  const details=w('Власник бачить події команди за 30 днів. Працівникам доступні власні події. Фіксуємо час, дію та її джерело. Екран, паролі, вміст повідомлень і посилань залишаються приватними.',
    'Владелец видит события команды за 30 дней. Сотрудникам доступны свои события. Сохраняем время, действие и его источник. Экран, пароли, содержимое сообщений и ссылок остаются приватными.',
    'Owners see 30 days of team events. Staff see their own actions. Playback shows the time, action and source. Screens, passwords, message contents and links stay private.',
    'הבעלים יכולים לראות אירועי צוות במשך 30 יום. לעובדים יש גישה לפעולות שלהם. מוצגים הזמן, הפעולה והמקור. מסכים, סיסמאות, תוכן הודעות וקישורים נשארים פרטיים.')
  const onAir=w('Наживо','Сейчас','Live','בשידור חי')
  const note=live?w('Нові події кожні кілька секунд','Новые события каждые несколько секунд','Updates every few seconds','עדכונים מדי כמה שניות'):w('Час між подіями скорочено','Время между событиями сокращено','Gaps between events are compressed','הזמן בין האירועים קוצר')
  const previous=w('Попередня подія','Предыдущее событие','Previous event','אירוע קודם')
  const next=w('Наступна подія','Следующее событие','Next event','אירוע הבא')
  const askLabel=w('Запитати Dot про подію','Спросить Dot о событии','Ask Dot about this event','שאלה ל־Dot על האירוע')
  const pageText=w('Раніші','Ранние','Earlier','קודם')
  const pageNew=w('Новіші','Новые','Newer','חדש יותר')
  return <div ref={container} tabIndex={-1} className="br-screen" dir={dir} data-log={broken||list||undefined} style={{'--tone':tone} as CSSProperties} onKeyDown={jump}>
    <header className="br-head">
      <h2><History/>{title}</h2>
      {frame&&<div className="br-filters">
        <button type="button" data-history="live" title={onAir} aria-label={onAir} aria-pressed={live} onClick={feed}><Radio/><span>{onAir}</span></button>
        {sample&&<button data-story type="button" aria-pressed={demo} onClick={()=>{reset();query('');choose(demo?'log':'sample')}}>DEMO</button>}
        {frame.team&&<label className="br-who"><Users/><select data-replay-who value={who} aria-label={all} onChange={e=>narrow(e.target.value)}>
          <option value="">{all}</option>{persons.map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select><ChevronDown/></label>}
        {!demo&&!live&&<label className="br-date" title={timeZone}>
          {date?<button type="button" aria-label={lastDay} title={lastDay} onClick={()=>{query('');reset()}}><X/></button>:<span>{lastDay}<CalendarDays/></span>}
          <input type="date" value={date} data-replay-date min={start} max={current} aria-label={w('День','День','Day','יום')} onChange={e=>{
            const s=e.target.value
            if(!s||s>=start&&s<=current){query(s);reset()}
          }}/>
        </label>}
        {!live&&(frame.next||page.cursors.length>0)&&<>
          <button type="button" title={pageText} aria-label={pageText} disabled={!frame.next} data-history="older" onClick={()=>{
            pick(0);paginate({person:page.person,range:{from:frame.from,end:frame.end},cursors:[...page.cursors,frame.next!]})
          }}><ArrowLeft/></button>
          <button type="button" title={pageNew} aria-label={pageNew} disabled={!page.cursors.length} data-history="newer" onClick={()=>{
            pick(0);paginate({...page,cursors:page.cursors.slice(0,-1)})
          }}><ArrowRight/></button>
        </>}
      </div>}
      <div className="br-utils">
        <button type="button" data-history="privacy" aria-expanded={privacy} title={visibility} aria-label={visibility}
          onClick={()=>{explain(v=>!v);play(false)}}><ShieldCheck/></button>
        <button data-history="reload" title={again} aria-label={again} type="button" onClick={reload}><RefreshCw/></button>
        {!broken&&<button type="button" data-history="list" title={labels} aria-label={labels} aria-pressed={list} onClick={()=>show(!list)}><List/><span>{labels}</span></button>}
        <button type="button" data-history="close" title={dismiss} aria-label={dismiss} onClick={stop}><X/></button>
      </div>
    </header>
    <div className="br-main">
      {privacy&&<aside className="br-privacy" role="note"><strong>{visibility}</strong><p>{details}</p>
        <button type="button" aria-label={visibility} onClick={()=>explain(false)}><X/></button></aside>}
      {!broken&&<div className="b3-lens">
        <div className="b3-stage" ref={view} tabIndex={0} role="group" aria-label={title+' 3D'}>
          {book.seats.map(([i,n,I])=>{
            const Icon=info&&slot===i?info.Icon:I
            const name=info&&slot===i?info.app:n
            return <button type="button" key={i} data-seat={i} aria-label={name} style={{'--place':colours[i]} as CSSProperties}
              aria-pressed={slot===i} onClick={()=>fromKey(i)}><Icon/><span>{name}</span></button>
          })}
          <div data-track-cursor="" hidden={!cue||!ready} dir="auto">{info?.name}</div>
        </div>
        <button type="button" className="br-camera" aria-label={w('Початковий ракурс','Начальный вид','Reset view','איפוס תצוגה')} onClick={()=>api.current?.control('home')}><Rotate3D/></button>
      </div>}
      {(list||broken)&&<aside className="br-list" aria-label={labels}>
        {steps.map((e,i)=>{const a=book.line(e)
          return <button type="button" key={e.seq} ref={index===i?currentItem:undefined} aria-current={index===i?true:undefined}
            onClick={()=>pick(i)} data-replay-jump={i}><time dir="ltr">{time.format(e.at)}</time><bdi>{a.name}</bdi><span>{a.message}</span></button>
        })}
      </aside>}
    </div>
    {!cue||!info?<p className="br-empty" role="status">{msg}</p>:<div className="br-deck">
      <section className="br-card" aria-live="polite" data-replay-event={cue.event} data-source={cue.source}>
        <div className="br-badge"><info.Icon/></div>
        <div className="br-caption">
          <div><bdi>{info.name}</bdi>{info.role&&<small>{info.role}</small>}
            <time dir="ltr">{stamp.format(cue.at)} · {time.format(cue.at)}</time></div>
          <strong>{info.message}</strong>
          <div>{prior&&book.line(prior).slot!==slot&&orbits[0].route?.from!==slot&&<>{book.line(prior).app}<ArrowRight/></>}
            {info.app}<span className="br-source">{info.origin}</span></div>
        </div>
        {serverSeat&&!demo&&<button type="button" data-history="ask" aria-label={askLabel} title={askLabel} onClick={discuss}>
          <Sparkles/><span>Dot</span>
        </button>}
      </section>
      <div className="br-transport" dir="ltr">
        <div className="br-buttons">
          <button type="button" data-history="prev" disabled={!index} aria-label={previous} title={previous} onClick={()=>pick(index-1)}><StepBack/></button>
          <button type="button" data-history="play" aria-pressed={playing} aria-label={playTitle} title={playTitle} onClick={toggle}>{playing?<Pause/>:<Play/>}</button>
          <button type="button" data-history="next" disabled={index>=steps.length-1} aria-label={next} title={next} onClick={()=>pick(index+1)}><StepForward/></button>
        </div>
        <div className="br-track">
          <div className="br-ticks" aria-hidden>{steps.map((e,i)=><i key={e.seq} style={{background:colours[book.line(e).slot],opacity:i<=index?1:.32}}/>)}</div>
          <input data-replay-range type="range" min="0" max={Math.max(1,steps.length-1)} disabled={steps.length<2}
            aria-label={labels} aria-valuetext={time.format(cue.at)+' · '+info.name+' · '+info.message} value={index} onChange={e=>pick(+e.target.value)}/>
        </div>
        <b>{index+1} / {steps.length}</b>
        {!live&&<button type="button" data-history="speed" aria-label={w('Швидкість','Скорость','Speed','מהירות')+' '+speed+'×'} onClick={()=>tempo(speed===2?.5:speed*2)}>{speed}×</button>}
      </div>
      <small className="br-limit">{degraded?w('Частина подій не записалася','Часть событий не записалась','Some events could not be saved','חלק מהאירועים לא נשמרו'):note} · {timeZone}</small>
    </div>}
  </div>
}
