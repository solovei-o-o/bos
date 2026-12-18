'use client'
import {useState,useRef,useEffect} from 'react'
import {ArrowDownUp,CalendarDays,ChartGantt,ChevronLeft,ChevronRight,Columns3,Filter,Group,LayoutDashboard,List,Plus,Search,Settings2,Table2,Users,X} from 'lucide-react'
import {currentLocale,localeFormat} from '../../i18n/core'
import {ui} from '../../i18n/interface'
import {words} from '../../../lib/journey'
import {dayOffset,kyivDay,planStatus} from '../../../lib/team'
import {adjacent,days,layouts,ranges,realDay,type Settings,type Task} from '../../../lib/work-views'
import type {Plan} from '../planner'
import {dateText,Modal,openLink,State} from '../tools'
import {workLink} from '../../../lib/work-navigation'
import {useViews,useWork,type Controller,type Workspace,type NewTask,type Open} from './state'
import {Pins,Saved,SettingsPanel,type Section} from './settings'
import {word} from './terms'
import {Board,Bulk,Grid,ListRows} from './grids'
import {CalendarGrid,Gantt,Workload} from './timeline'
import {Dashboard} from './dashboard'
import './work.css'
import './charts.css'
import './mobile.css'
const icons={list:List,board:Columns3,table:Table2,calendar:CalendarDays,gantt:ChartGantt,workload:Users,dashboard:LayoutDashboard}
export function Dates({c,go}:{c:Controller;go:(day:string)=>void}){
  const {cfg,from,to}=c,t=words(currentLocale())
  const [custom,show]=useState(false)
  const [a,start]=useState(''),[b,end]=useState('')
  const span=days(from,to)
  function choose(range:Settings['range']){
    if(range==='custom'){start(from);end(to);show(true);return}
    c.change({range});go(from<=kyivDay()&&to>=kyivDay()?kyivDay():from)
  }
  const step=(direction:number)=>{
    if(cfg.range==='custom'){
      const delta=direction*(span+1)
      c.change({from:dayOffset(from,delta),to:dayOffset(to,delta)})
      go(dayOffset(from,delta))
    }else go(adjacent(from,cfg.range,direction))
  }
  const title=cfg.range==='month'?new Intl.DateTimeFormat(localeFormat(),{year:'numeric',month:'long',timeZone:'UTC'}).format(new Date(from)):
    cfg.range==='year'?from.slice(0,4):dateText(from,from.slice(0,4)!==to.slice(0,4))+' – '+dateText(to,true)
  const short=cfg.range==='month'?new Intl.DateTimeFormat(localeFormat(),{month:'short',year:'2-digit',timeZone:'UTC'}).format(new Date(from)):
    cfg.range==='year'?title:dateText(from)+' – '+dateText(to)
  return <div className="yw-dates">
    <button className="ym-icon" type="button" aria-label={t('Попередній період','Предыдущий период','Previous period','תקופה קודמת')} onClick={()=>step(-1)}><ChevronLeft size={16}/></button>
    <button className="yw-period" type="button" title={word('custom')} onClick={()=>choose('custom')}><bdi>{title}</bdi><bdi className="yw-short-date">{short}</bdi></button>
    <button className="ym-icon" type="button" aria-label={t('Наступний період','Следующий период','Next period','תקופה הבאה')} onClick={()=>step(1)}><ChevronRight size={16}/></button>
    <div className="yw-range"><CalendarDays size={16}/><select aria-label={t('Період','Период','Period','תקופה')} value={cfg.range} onChange={e=>choose(e.target.value as Settings['range'])}>
      {ranges.map(r=><option key={r} value={r}>{word(r)}</option>)}</select></div>
    {(from>kyivDay()||to<kyivDay())&&<button type="button" className="ym-link" onClick={()=>{if(cfg.range==='custom')c.change({range:'month'});go(kyivDay())}}>{word('today')}</button>}
    {custom&&<Modal title={word('custom')} onClose={()=>show(false)}>
      <form className="yw-form ym-form" onSubmit={e=>{e.preventDefault();c.change({range:'custom',from:a,to:b});go(a);show(false)}}>
        <div className="ym-pair">
          <label>{word('start')}<input type="date" required value={a} onChange={e=>start(e.target.value)}/></label>
          <label>{word('due')}<input type="date" required value={b} min={a} max={realDay(a)?dayOffset(a,366):undefined} onChange={e=>end(e.target.value)}/></label>
        </div>
        <button type="submit" className="ym-btn ym-primary" disabled={!realDay(a)||!realDay(b)||b<a||days(a,b)>366}>{word('save')}</button>
      </form></Modal>}
  </div>
}
function Toolbar({w,settings}:{w:Workspace;settings:(s:Section)=>void}){
  const {controls:c,plan,find,search,t}=w,{cfg}=c
  const locale=currentLocale()
  const rail=useRef<HTMLDivElement>(null)
  const [expanded,expand]=useState(false)
  useEffect(()=>{
    const strip=rail.current,item=strip?.querySelector<HTMLElement>('[aria-pressed=true]')
    if(strip&&item&&strip.scrollWidth>strip.clientWidth){
      const a=item.getBoundingClientRect(),b=strip.getBoundingClientRect()
      if(a.left<b.left||a.right>b.right)strip.scrollLeft+=a.left-b.left-(b.width-a.width)/2
    }
  },[cfg.layout,locale])
  const quick=(k:string,v:string)=>{
    const all=cfg.rules.filter(r=>!(r.key===k&&r.op==='is'||k==='status'&&r.op==='overdue'))
    if(v)all.push(v==='overdue'?{key:'due',op:'overdue',value:''}:{key:k,op:'is',value:v})
    c.change({rules:all})
  }
  const status=cfg.rules.some(x=>x.op==='overdue')?'overdue':cfg.rules.find(r=>r.key==='status'&&r.op==='is')?.value??''
  const assignee=cfg.rules.find(r=>r.key==='owner'&&r.op==='is')?.value??''
  const available=w.rows.filter(x=>!x.launchFollowup)
  const all=!!available.length&&w.selected.length===available.length
  return <>
    <div className="yw-viewbar">
      <div ref={rail} className="ya-segment yw-layouts" aria-label={word('layout')}>
        {layouts.map(kind=>{const Icon=icons[kind];return <button type="button" key={kind} aria-pressed={cfg.layout===kind}
          data-layout={kind} aria-label={word(kind)} title={word(kind)} onClick={()=>c.switchLayout(kind)}><Icon size={15}/><span>{word(kind)}</span></button>})}
      </div>
      <Saved ctrl={c}/>
    </div>
    <Pins c={c}/>
    <div className="yw-toolbar" data-expanded={expanded}>
      <input type="checkbox" className="yw-choose" checked={all} aria-label={t('Вибрати всі','Выбрать все','Select all','בחירת הכל')}
        disabled={!available.length} onChange={()=>w.pick(all?[]:available.map(t=>t.id))}/>
      <label className="yw-find"><Search size={15}/><input type="search" value={search} maxLength={150}
        aria-label={t('Пошук задач','Поиск задач','Find tasks','חיפוש משימות')} placeholder={t('Пошук','Поиск','Search','חיפוש')}
        onChange={e=>find(e.target.value)}/></label>
      <small className="yw-count" role="status">{w.rows.length} / {w.all.length}</small>
      <button type="button" className="ym-btn yw-expand" aria-label={word('filters')} aria-expanded={expanded} onClick={()=>expand(!expanded)}>
        <Filter size={15}/>{cfg.rules.length+Number(cfg.hideDone)||null}
      </button>
      <button type="button" className="ym-btn yw-tune" aria-label={word('columns')} onClick={()=>settings('columns')}><Settings2 size={16}/></button>
      <div className="yw-selects">
        {plan.canManage&&<select aria-label={ui('Відбір за виконавцем')} value={assignee} onChange={e=>quick('owner',e.target.value)}>
          <option value="">{ui('Усі виконавці')}</option>
          {plan.recipients.map(p=><option value={p.id} key={p.id}>{p.id==='@owner'?ui('Власник'):p.name}</option>)}</select>}
        <select aria-label={ui('Відбір за статусом')} value={status} onChange={e=>quick('status',e.target.value)}>
          <option value="">{ui('Усі статуси')}</option><option value="overdue">{ui('Прострочені')}</option>
          {Object.entries(planStatus).map(([id,title])=><option value={id} key={id}>{ui(title)}</option>)}</select>
      </div>
      <div className="yw-adjust">
        {([['filters',Filter,cfg.rules.length+Number(cfg.hideDone)],['groups',Group,cfg.group!=='none'?1:0],['sort',ArrowDownUp,cfg.sort.length],['columns',Settings2,0]] as const)
          .map(([key,Icon,n])=><button type="button" key={key} title={word(key)} aria-label={word(key)} data-setup={key} className="ym-btn"
            onClick={()=>settings(key)}><Icon size={15}/><span>{key==='columns'?t('Налаштувати','Настроить','Customize','התאמה'):word(key)}</span>{!!n&&<small>{n}</small>}</button>)}
      </div>
    </div>
    {!!cfg.rules.length&&<div className="yw-chips">{cfg.rules.map((r,i)=>{
      const text=[w.fields.find(f=>'f:'+f.id===r.key)?.name??word(r.key),word(r.op),
        ['missing','filled','today','next7','overdue','mine'].includes(r.op)?'':r.value?w.label(r.key,r.value):''].filter(Boolean).join(' ')
      return <button type="button" title={text} key={i} onClick={()=>c.change({rules:cfg.rules.filter((_,j)=>j!==i)})}><bdi>{text}</bdi><X size={12}/></button>
    })}<button type="button" className="ym-link" onClick={()=>c.change({rules:[],hideDone:false})}>{word('reset')}</button></div>}
  </>
}

export function Workbench({c,plan,sprint,open,create,home=false}:{c:Controller;plan:Plan;sprint:string;open:Open;create:NewTask;home?:boolean}){
  const w=useWork(c,plan,sprint,open,create),{cfg}=c
  const [settings,configure]=useState<Section>()
  const [detail,show]=useState<{title:string;ids:string[]}>()
  const drill=(title:string,tasks:Task[])=>show({title,ids:tasks.map(r=>r.id)})
  const picked=detail&&w.rows.filter(r=>detail.ids.includes(r.id))
  const clear=()=>{w.find('');c.change({hideDone:false,rules:[]})}
  return <div className="yw-work" data-density={cfg.density} data-wrap={cfg.wrap} data-presentation={cfg.layout}>
    {!home&&<Toolbar w={w} settings={configure}/>}
    {c.missing&&<p className="ym-warning" role="status">{w.t('Збережене подання недоступне.','Сохранённое представление недоступно.','This saved view is unavailable.','התצוגה השמורה אינה זמינה.')}</p>}
    <Bulk w={w}/>
    {w.action.feedback}
    {!settings&&c.action.error&&c.action.feedback}
    <State query={w.data}/>
    {w.data.data&&<div className="yw-body">
      {cfg.layout==='dashboard'?<Dashboard w={w} drill={drill} home={home}/>:cfg.layout==='workload'?<Workload w={w} drill={drill}/>:
        cfg.layout==='calendar'?<CalendarGrid w={w}/>:cfg.layout==='gantt'&&w.rows.length?<Gantt w={w}/>:
        cfg.layout==='board'?<Board w={w}/>:w.rows.length?<Grid w={w}/>:null}
      {!w.rows.length&&!['calendar','dashboard','workload'].includes(cfg.layout)&&
        <div className="yw-blank"><span>{w.all.length?ui('Завдань за цим фільтром немає.'):word('noResults')}</span>
          {w.all.length?<button type="button" className="ym-btn" onClick={clear}>{word('reset')}</button>:
            <button type="button" className="ym-btn" onClick={()=>create()}><Plus size={15}/>{w.t('Створити завдання','Создать задачу','Create task','יצירת משימה')}</button>}
        </div>}
    </div>}
    {settings&&<SettingsPanel w={w} initial={settings} close={()=>configure(undefined)}/>}
    {detail&&picked&&<Modal title={detail.title+' · '+picked.length} onClose={()=>show(undefined)}>
      {picked.length?<ListRows w={{...w,open:task=>{show(undefined);open(task)},create:seed=>{show(undefined);create(seed)}}} rows={picked}/>:<p>{word('noResults')}</p>}
    </Modal>}
  </div>
}

export function OnHome({id,plan}:{id:string;plan:Plan}){
  const c=useViews({layout:'list',changeLayout:()=>{}},kyivDay(),id)
  if(!c.library)return <State query={c.query}/>
  if(c.view?.id!==id||c.cfg.layout!=='dashboard')return null
  const href=workLink({saved:id})
  return <section className="yw-home" data-home-view={id}>
    <Workbench c={c} plan={plan} sprint="" home open={row=>openLink(href+'&'+new URLSearchParams({entry:row.id,day:row.endDate}))}
      create={()=>openLink(href+'&create=task')}/>
  </section>
}
