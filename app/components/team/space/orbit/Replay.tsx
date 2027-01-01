import {useLayoutEffect,useRef,type KeyboardEvent} from 'react'
import {ChevronLeft,ChevronRight,List,Pause,Play,Radio,RotateCcw} from 'lucide-react'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import {script} from '../script'
import {type useWorkLog} from '../work-log'

// Same frozen server page and cursor as the table. Stepping through history
// only changes the camera. It never submits the recorded actions again.
export function Replay({log,expand,close}:{
  log:ReturnType<typeof useWorkLog>;expand:()=>void;close:()=>void
}){
  const {locale}=useI18n(),w=words(locale)
  const root=useRef<HTMLElement>(null)
  useLayoutEffect(()=>{root.current?.focus({preventScroll:true})},[])
  if(!log.playing||!log.replay)return null
  const {index,data,playing}=log.playing
  const {offset,totals,recent}=data
  const pageSize=recent.length
  const count=totals.total,ordinal=count-offset-index
  const step=(direction:1|-1)=>{
    if(log.waiting)return
    if(direction===1&&index===0)void log.turn('later')
    else if(direction===-1&&index===pageSize-1)void log.turn('earlier')
    else log.jump(index-direction)
  }
  const restart=ordinal===count
  const toggle=()=>log.jump(restart?pageSize-1:index,!playing)
  const say=script(w).line
  const line=say(log.replay)
  const stamp=new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
  const replay=w('Повтор','Повтор','Replay','ניגון חוזר')
  const film=w('Показати журнал','Показать журнал','Show activity log','הצגת יומן הפעילות')
  const back=w('Раніше','Раньше','Earlier','קודם')
  const next=w('Пізніше','Позже','Later','הבא')
  const play=playing?w('Пауза','Пауза','Pause','השהיה'):replay
  function key(e:KeyboardEvent){
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      step(e.key==='ArrowLeft'?-1:1);e.preventDefault()
    }
    if(e.code==='Space'&&e.target===root.current){e.preventDefault();if(!e.repeat&&!log.waiting)toggle()}
  }
  return <section ref={root} tabIndex={-1} aria-label={replay} data-stream="replay" className="cw-log orbit-film" onKeyDown={key}>
    <div className="ofilm-caption">
      <div className="ofilm-who" role="status">
        <time dir="ltr">{stamp.format(log.replay.at)}</time>
        <bdi>{line.name}</bdi>
        <span>{line.message}</span>
      </div>
      <span className="ofilm-source">{line.origin}</span>
    </div>
    <div className="ofilm-strip" dir="ltr">
      {[...recent].reverse().map(e=>{
        const active=e.seq===log.replay?.seq
        const part=say(e)
        const title=stamp.format(e.at)+' · '+part.name+' · '+part.message
        return <button key={e.seq} type="button" aria-pressed={active} data-film-cue={e.source} disabled={log.waiting}
          title={title} aria-label={title} onClick={()=>log.jump(recent.indexOf(e))}><i/></button>
      })}
    </div>
    <div className="ofilm-controls">
      <button title={film} aria-label={film} onClick={expand}><List/></button>
      <bdi dir="ltr">{ordinal} / {count}</bdi>
      <div dir="ltr">
        <button data-film="back" title={back} aria-label={back} onClick={()=>step(-1)} disabled={ordinal<=1||log.waiting}><ChevronLeft/></button>
        <button data-film="play" title={play} aria-label={play} onClick={toggle} disabled={pageSize===1&&!offset||log.waiting}>
          {playing?<Pause/>:restart?<RotateCcw/>:<Play/>}</button>
        <button data-film="next" title={next} aria-label={next} onClick={()=>step(1)} disabled={restart||log.waiting}><ChevronRight/></button>
      </div>
      <button type="button" data-film="live" onClick={()=>{log.resume();close()}}><Radio/>{w('Наживо','В эфире','Live','עכשיו')}</button>
    </div>
    {log.error&&<button className="ofilm-retry" onClick={()=>void log.turn(log.error!)}>
      {w('Повторити запит','Повторить запрос','Try again','ניסיון חוזר')}
    </button>}
  </section>
}
