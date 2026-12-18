'use client'
import {useEffect,useId,useMemo,useRef,useState,type DragEvent,type CSSProperties,type PointerEvent} from 'react'
import {Clock4,GitMerge,Plus} from 'lucide-react'
import {dayOffset} from '../../../lib/team'
import {days,estimateIn,shiftMonths,startOfWeek,workingDays,type Settings,type Task} from '../../../lib/work-views'
import {dateText} from '../tools'
import type {Workspace} from './state'
import {num,word} from './terms'
import {groupsFor,ink,Menu,tone} from './grids'

const dayWidth=(s:Settings)=>s.zoom==='day'?42:s.zoom==='week'?23:12
const weekend=(day:string)=>[0,6].includes(new Date(day+'T12:00Z').getUTCDay())
const axis=(from:string,to:string)=>Array.from({length:days(from,to)+1},(_,i)=>dayOffset(from,i))
function useAxis(w:Workspace){
  const {from,to,cfg}=w.controls
  const daysInView=useMemo(()=>axis(from,to),[from,to])
  const head=new Intl.DateTimeFormat(w.locale,{weekday:'short',timeZone:'UTC'})
  const weekday=(s:string)=>head.format(new Date(s+'T12:00Z'))
  return {from,to,cfg,daysInView,weekday}
}
export function CalendarGrid({w}:{w:Workspace}){
  const {from,to,cfg,weekday}=useAxis(w)
  const start=startOfWeek(from,cfg.weekStart),end=dayOffset(startOfWeek(to,cfg.weekStart),6)
  const list=axis(start,end)
  const [more,expand]=useState<string[]>([]),[over,set]=useState('')
  const until=new Map<string,Task[]>()
  for(const task of w.rows){
    const key=task.endDate<from?from:task.endDate>to?to:task.endDate
    const rows=until.get(key)??[]
    rows.push(task);until.set(key,rows)
  }
  function drop(e:DragEvent,day:string){
    e.preventDefault();const row=w.drag
    if(row&&row.endDate!==day)w.apply(row,{endDate:day,startDate:dayOffset(day,-days(row.startDate,row.endDate))})
    w.dragging(null);set('')
  }
  return <div className="yw-calendar">
    <div className="yw-weekdays">{list.slice(0,7).map(day=><span key={day}>{weekday(day)}</span>)}</div>
    <div className="yw-weeks">{list.map(day=>{
      const out=day<from||day>to,items=until.get(day)??[],show=more.includes(day)
      return <section key={day} data-today={day===w.today} data-weekend={weekend(day)} data-day={day} data-off={out} data-over={over===day}
        onDragOver={e=>{if(!out&&w.drag){e.preventDefault();set(day)}}} onDragLeave={()=>set('')} onDrop={e=>{if(!out)drop(e,day)}}>
        <header><time dateTime={day}><small>{weekday(day)} </small>{day.endsWith('-01')||day===from?dateText(day):Number(day.slice(-2))}</time>
          {!out&&<button type="button" aria-label={word('add')+' · '+day} onClick={()=>w.create({day})}><Plus size={14}/></button>}
        </header>
        {items.slice(0,show?undefined:4).map(r=><button key={r.id} className="yw-cal-item" type="button"
          style={ink(tone(w,'status',r.status))} draggable={!r.launchFollowup&&!w.action.busy}
          onDragStart={e=>{w.dragging(r);e.dataTransfer.setData('text/plain',r.id)}} onDragEnd={()=>{w.dragging(null);set('')}}
          title={r.title+' · '+dateText(r.endDate)} onClick={()=>w.open(r)}>
            <bdi>{r.endDate>to?'↗ ':''}{r.title}</bdi></button>)}
        {items.length>4&&<button type="button" className="ym-link" aria-expanded={show} onClick={()=>expand(show?more.filter(d=>d!==day):[...more,day])}>
          {show?w.t('Згорнути','Свернуть','Collapse','צמצום'):'+'+(items.length-4)}</button>}
      </section>
    })}</div>
  </div>
}
export function Gantt({w}:{w:Workspace}){
  const {daysInView,from,to,cfg,weekday}=useAxis(w)
  const width=dayWidth(cfg),span=width*daysInView.length
  const rowHeight=cfg.density==='compact'?38:cfg.density==='roomy'?64:50
  const scroll=useRef<HTMLDivElement>(null)
  const [moving,move]=useState<{id:string;dx:number;mode:'move'|'start'|'end'}>()
  const skip=useRef(false)
  const id='yw-arrow-'+useId().replace(/[^a-zA-Z0-9_-]/g,'')
  const positions=new Map<string,{x:number;end:number;y:number}>()
  for(const [i,task] of w.rows.entries()){
    const dx=task.id===moving?.id?moving.dx:0
    const start=days(from,task.startDate)+(moving?.mode==='end'?0:dx)
    const last=days(from,task.endDate)+1+(moving?.mode==='start'?0:dx)
    positions.set(task.id,{x:Math.max(0,start*width),end:Math.min(span,last*width),y:(i+.5)*rowHeight})
  }
  const today=w.today
  useEffect(()=>{
    const day=today<from||today>to?from:today
    if(scroll.current)scroll.current.scrollLeft=Math.max(0,(days(from,day)-2)*width)
  },[today,width,from,to])
  function pointer(e:PointerEvent<HTMLElement>,task:Task,mode:'move'|'start'|'end'){
    if(task.launchFollowup||w.action.busy||e.button!==0||e.pointerType==='touch'&&mode==='move')return
    const target=e.currentTarget,x=e.clientX
    let dx=0
    const update=(evt:globalThis.PointerEvent)=>{
      dx=Math.round((evt.clientX-x)/width)
      const duration=days(task.startDate,task.endDate)
      if(mode==='start')dx=Math.max(duration-366,Math.min(duration,dx))
      if(mode==='end')dx=Math.max(-duration,Math.min(366-duration,dx))
      if(dx)skip.current=true
      move({id:task.id,mode,dx})
    }
    const finish=(evt:globalThis.PointerEvent)=>{
      target.removeEventListener('pointermove',update)
      target.removeEventListener('pointerup',finish)
      target.removeEventListener('pointercancel',finish)
      target.removeEventListener('lostpointercapture',finish)
      move(undefined)
      window.setTimeout(()=>{skip.current=false},0)
      if(dx&&evt.type==='pointerup')w.apply(task,{startDate:dayOffset(task.startDate,mode==='end'?0:dx),endDate:dayOffset(task.endDate,mode==='start'?0:dx)})
    }
    skip.current=false
    target.setPointerCapture(e.pointerId)
    target.addEventListener('pointermove',update)
    target.addEventListener('pointerup',finish)
    target.addEventListener('pointercancel',finish)
    target.addEventListener('lostpointercapture',finish)
    e.stopPropagation()
  }
  function nudge(e:React.KeyboardEvent,task:Task,mode:'start'|'end'|'move'){
    if(task.launchFollowup||w.action.busy||!['ArrowRight','ArrowLeft'].includes(e.key))return
    e.preventDefault()
    const d=(e.key==='ArrowRight'?1:-1)*(e.shiftKey?7:1)
    w.apply(task,{startDate:dayOffset(task.startDate,mode==='end'?0:d),endDate:dayOffset(task.endDate,mode==='start'?0:d)})
  }
  const streams=w.rows.flatMap(row=>row.blockers.flatMap(id=>{
    const a=positions.get(id),b=positions.get(row.id)
    if(!a||!b)return []
    const x=a.end,edge=b.x,y=a.y,last=b.y,mid=y+(last>y?1:-1)*rowHeight/2
    const route=edge>x+22?'H'+(x+edge)/2+' V'+last:
      'H'+(x+9)+' V'+mid+' H'+(edge-9)+' V'+last
    return [{key:id+'/'+row.id,d:'M'+x+','+y+' '+route+' H'+edge,waiting:row.waiting}]
  }))
  return <>
    <div className="yw-subtools">
      <div className="ya-segment">{(['day','week','month'] as const).map(zoom=>
        <button type="button" key={zoom} aria-pressed={cfg.zoom===zoom} onClick={()=>w.controls.change({zoom})}>{word(zoom)}</button>)}</div>
      <small><GitMerge size={13}/> {streams.length} · {w.t('Зміщуйте смугу або її краї','Сдвигайте полосу или её края','Drag bars or resize the ends','גרירת שורות או שינוי הקצוות')}</small>
    </div>
    <div className="yw-gantt" dir="ltr" ref={scroll} style={{'--yw-day':width+'px','--yw-row':rowHeight+'px'} as CSSProperties}>
      <div className="yw-gantt-inner" style={{width:'calc(var(--yw-aside) + '+span+'px)'}}>
        <aside>
          <strong>{word('title')}</strong>
          {w.rows.map(row=><div key={row.id} dir="auto" data-work-record data-work-record-label={row.title}>
            <button type="button" title={row.title} onClick={()=>w.open(row)}><bdi>{row.title}</bdi>
              <small>{dateText(row.startDate)} – {dateText(row.endDate)}</small></button><Menu w={w} row={row}/></div>)}
        </aside>
        <div className="yw-time-canvas" style={{width:span}}>
          <div className="yw-time-axis">{daysInView.map((day,i)=>
            <div key={day} data-today={day===w.today} data-weekend={weekend(day)}>
              {(cfg.zoom==='day'||!i||day===startOfWeek(day,cfg.weekStart))&&<span>{cfg.zoom==='day'?weekday(day):dateText(day)}<b>{cfg.zoom==='day'?Number(day.slice(-2)):''}</b></span>}
            </div>)}</div>
          <div className="yw-time-rows" style={{height:w.rows.length*rowHeight}}>
            {daysInView.map((day,i)=>weekend(day)||day===w.today?<i key={day} data-today={day===w.today} style={{left:i*width}}/>:null)}
            <svg role="presentation" width={span} height={w.rows.length*rowHeight}>
              <defs><marker id={id} viewBox="0 0 6 6" refX="6" refY="3" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0L6,3L0,6Z" fill="currentColor"/></marker></defs>
              {streams.map(s=><path key={s.key} d={s.d} fill="none" stroke={s.waiting?'var(--amber)':'var(--dim)'} strokeWidth="1.5" markerEnd={'url(#'+id+')'}/>)}
            </svg>
            {w.rows.map(task=>{
              const p=positions.get(task.id)!
              return <div key={task.id} className="yw-bar" data-task-bar data-moving={moving?.id===task.id}
                style={{...ink(tone(w,'status',task.status)),left:p.x,width:Math.max(width,p.end-p.x),top:p.y}}>
                <button type="button" data-bar="start" title={word('start')} aria-label={word('start')+' · '+task.title}
                  onPointerDown={e=>pointer(e,task,'start')} onKeyDown={e=>nudge(e,task,'start')}/>
                <button type="button" data-bar="move" title={task.title+' · '+task.startDate+' → '+task.endDate} aria-label={task.title}
                  onPointerDown={e=>pointer(e,task,'move')} onKeyDown={e=>nudge(e,task,'move')} onClick={()=>{if(!skip.current)w.open(task)}}><bdi>{task.title}</bdi></button>
                <button type="button" data-bar="end" title={word('due')} aria-label={word('due')+' · '+task.title}
                  onPointerDown={e=>pointer(e,task,'end')} onKeyDown={e=>nudge(e,task,'end')}/>
              </div>
            })}
          </div>
        </div>
      </div>
    </div>
  </>
}

export function Workload({w,drill}:{w:Workspace;drill:(name:string,rows:Task[])=>void}){
  const {cfg,from,to,daysInView,weekday}=useAxis(w)
  const spans=cfg.range==='year'?'month':daysInView.length<=14?'day':'week'
  const periods:Array<{start:string;end:string;capacity:number}>=[]
  for(let d=from;d<=to;){
    const last=spans==='day'?d:spans==='week'?dayOffset(startOfWeek(d,cfg.weekStart),6):dayOffset(shiftMonths(d,1),-1)
    const end=last>to?to:last
    periods.push({start:d,end,capacity:workingDays(d,end).length*cfg.capacity})
    d=dayOffset(end,1)
  }
  const byMember=groupsFor(w,w.rows,'owner',false)
  const members=cfg.showEmpty?[...byMember,...w.plan.recipients.filter(p=>!byMember.some(g=>g.id===p.id)).map(p=>({id:p.id,items:[] as Task[]}))]:byMember
  const t=w.t,unit=t('год','ч','h','שע׳')
  return <>
    <div className="yw-subtools"><small><Clock4 size={15}/>{t('Пн–пт','Пн–пт','Mon–Fri','ב׳–ו׳')} · {cfg.capacity} {unit} · {t('Оцінка / доступно','Оценка / доступно','Estimated / available','הערכה / זמינות')}</small>
      <label>{t('Годин на день','Часов в день','Hours per day','שעות ליום')}
        <input type="number" min={.25} max={24} value={cfg.capacity} step={.25} onChange={e=>w.controls.change({capacity:Math.min(24,Math.max(.25,Number(e.target.value)))})}/></label>
    </div>
    <div className="yw-scroll"><table className="yw-workload">
      <thead><tr><th>{word('owner')}</th>{periods.map(p=><th key={p.start}>{spans==='day'?weekday(p.start)+' ':''}{dateText(p.start)}
        {spans==='week'&&p.start!==p.end?' – '+dateText(p.end):''}</th>)}<th>Σ {unit}</th></tr></thead>
      <tbody>{members.map(({id,items})=>{
        const name=w.label('owner',id)
        return <tr key={id}><th><button type="button" onClick={()=>drill(name,items)}><bdi>{name}</bdi><small>{items.length}</small></button></th>
          {periods.map(p=>{
            const list=items.filter(x=>x.startDate<=p.end&&x.endDate>=p.start)
            const hours=list.reduce((s,row)=>s+estimateIn(row,p.start,p.end),0)
            const ratio=p.capacity?hours/p.capacity:hours?2:0
            return <td key={p.start}>
              <button type="button" data-overload={ratio>1} disabled={!list.length} aria-label={name+' · '+dateText(p.start)+' · '+num(hours)+' / '+p.capacity}
                style={{'--yw-heat':Math.round(6+Math.min(1,ratio)*44)+'%'} as CSSProperties} onClick={()=>drill(name+' · '+dateText(p.start),list)}>
                <bdi>{num(hours,1)} / {num(p.capacity,1)}</bdi>
                <progress max={1} value={Math.min(1,ratio)}/>
                {ratio>1&&<small>+{num(hours-p.capacity,1)} {unit}</small>}
              </button>
            </td>
          })}<td><b>{num(items.reduce((n,r)=>n+estimateIn(r,from,to),0),1)}</b></td></tr>
      })}</tbody>
    </table></div>
    <div className="yw-subtools"><button type="button" className="ym-link" onClick={()=>drill(word('estimate'),w.rows.filter(row=>!row.minutes))}>
      {t('Без оцінки','Без оценки','Unestimated','ללא הערכה')} · {w.rows.filter(row=>!row.minutes).length}</button>
      <small>{t('Оцінка розподіляється між буднями задачі.','Оценка распределяется по будним дням задачи.',
        'Estimates are split across the weekdays of each task.','השעות מתחלקות בין ימי העבודה של המשימה.')}</small>
    </div>
  </>
}
