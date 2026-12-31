'use client'
import {useState,type CSSProperties} from 'react'
import {ArrowRight,ChevronDown,Copy,GripVertical,House,Plus,Settings2,Trash2} from 'lucide-react'
import {aggregate,chartKinds,custom,customId,groupRows,filterRows,metrics,metricRows,newChart,palettes,
  type Chart,type Task} from '../../../lib/work-views'
import {currentLocale} from '../../i18n/core'
import {api} from '../../api'
import {assistantPath} from '../../../lib/assistant'
import {workLink} from '../../../lib/work-navigation'
import type {Journey} from '../../../server/team/journey'
import {Modal,openLink,send,uid,useAction} from '../tools'
import {Filters,Options,Stepper,swap} from './rules'
import {fieldTitle,grouping,num,word} from './terms'
import type {Workspace} from './state'

const colors={iris:'#9885ff',ocean:'#4ea7ee',mint:'#30ba98',amber:'#e7a339',coral:'#f57870',orchid:'#cd73db'}
type Drill=(title:string,items:Task[])=>void
const series=(card:Chart,n:number)=>colors[palettes[(palettes.indexOf(card.color)+n)%palettes.length]]
const descriptive=(w:Workspace,c:Chart)=>c.label||[fieldTitle(c.metric,w.fields),
  ['bar','donut','line'].includes(c.kind)?fieldTitle(c.group,w.fields):''].filter(Boolean).join(' · ')
function ChartEditor({w,source,close}:{w:Workspace;source:Chart;close:()=>void}){
  const [card,change]=useState(source)
  const {fields,t,controls:{cfg}}=w
  const patch=(v:Partial<Chart>)=>change(c=>({...c,...v}))
  const existing=cfg.cards.findIndex(c=>c.id===source.id)
  const amounts=[...metrics,...fields.filter(f=>['number','money'].includes(f.kind)).map(f=>custom(f.id))]
  const axes=[...grouping(fields).filter(k=>!['none','tags'].includes(k)),'due','start','created','updated']
  const calc=['tracked','estimate','points'].includes(card.metric)||customId(card.metric)
  const push=(next:Chart[])=>{w.controls.change({cards:next});close()}
  return <Modal title={t('Картка дашборда','Карточка дашборда','Dashboard card','כרטיס בלוח המחוונים')} onClose={close}>
    <form className="ym-form yw-form" data-chart-editor onSubmit={e=>{e.preventDefault();push(existing<0?[...cfg.cards,card]:cfg.cards.map(c=>c.id===source.id?card:c))}}>
      <label>{word('name')}<input maxLength={72} name="label" value={card.label} placeholder={fieldTitle(card.metric,fields)} onChange={e=>patch({label:e.target.value})}/></label>
      <div className="ym-pair">
        <label>{word('layout')}<select value={card.kind} name="kind" onChange={e=>patch({kind:e.target.value as Chart['kind'],
          ...e.target.value==='line'?{group:'due'}:e.target.value==='progress'?{metric:'progress'}:{}})}>
          <Options list={chartKinds} fields={fields}/></select></label>
        <label>{t('Показник','Метрика','Measure','מדד')}<select value={card.metric} name="metric" onChange={e=>patch({metric:e.target.value,calc:'sum',goal:0})}>
          <Options list={amounts} fields={fields}/></select></label>
      </div>
      <div className="ym-pair">
        {['line','bar','donut'].includes(card.kind)&&<label>{word('groups')}<select value={card.group} name="group" onChange={e=>patch({group:e.target.value})}>
          <Options list={card.kind==='line'?['due','start','created','updated']:axes} fields={fields}/></select></label>}
        {calc&&<label>{t('Розрахунок','Расчёт','Calculation','חישוב')}<select value={card.calc} name="calc" onChange={e=>patch({calc:e.target.value as Chart['calc']})}>
          <Options list={['sum','mean','min','max']} fields={fields}/></select></label>}
        {['progress','score'].includes(card.kind)&&<label>{word('goal')}<input type="number" name="goal" min={0} step="any" max={1e12}
          value={card.goal||''} placeholder={card.metric==='progress'?'100':'—'} required={card.kind==='progress'&&card.metric!=='progress'}
          onChange={e=>patch({goal:Number(e.target.value)})}/></label>}
        <label>{t('Ширина','Ширина','Width','רוחב')}<select name="size" value={card.size} onChange={e=>patch({size:Number(e.target.value) as Chart['size']})}>
          <option value="1">⅓</option><option value="2">⅔</option><option value="3">100%</option></select></label>
      </div>
      <div className="yw-palette">{palettes.map(color=><button type="button" key={color} aria-label={color} title={color}
        style={{background:colors[color]}} aria-pressed={card.color===color} onClick={()=>patch({color})}/>)}</div>
      <details className="yw-fold" open={!!card.rules.length}>
        <summary>{word('filters')} · {card.rules.length}<ChevronDown size={14}/></summary>
        <Filters work={w} rules={card.rules} change={rules=>patch({rules})} max={8}/>
      </details>
      {existing>=0&&<div className="yw-option">
        <span>{t('Порядок','Порядок','Order','סדר')} · {existing+1}</span>
        <Stepper index={existing} length={cfg.cards.length} name={descriptive(w,source)}
          move={n=>w.controls.change({cards:swap(cfg.cards,existing,n)})}/>
      </div>}
      <div className="ym-row ym-wrap">
        <button type="submit" className="ym-btn ym-primary" disabled={card.kind==='progress'&&card.metric!=='progress'&&!card.goal}>{word('save')}</button>
        {existing>=0&&<>
          <button type="button" className="ym-btn" disabled={cfg.cards.length>=24} onClick={()=>push([...cfg.cards,{...card,id:uid()}])}><Copy size={14}/>{word('copy')}</button>
          <button type="button" className="ym-link" onClick={()=>push(cfg.cards.filter(c=>c.id!==card.id))}><Trash2 size={14}/>{word('remove')}</button>
        </>}
      </div>
    </form>
  </Modal>
}

function CardBody({w,c,drill}:{w:Workspace;c:Chart;drill:Drill}){
  const {plan,rows,t,today}=w
  const name=descriptive(w,c)
  const list=filterRows(rows,{hideDone:false,rules:c.rules,logic:'all'},plan.selfId,'',today)
  const items=metricRows(list,c.metric,today)
  const n=aggregate(items,c.metric,c.calc,today)
  const fmt=(v:number)=>num(v,2)+(c.metric==='progress'?'%':w.fields.find(f=>f.id===customId(c.metric))?.unit?' '+w.fields.find(f=>f.id===customId(c.metric))?.unit:'')
  const target=c.goal||(c.metric==='progress'?100:0)
  const click=()=>drill(name,items)
  if(c.kind==='score'||c.kind==='progress')return <button type="button" className="yw-score" onClick={click}>
    <bdi>{fmt(n)}</bdi>
    {target>0&&<><progress value={Math.max(0,n)} max={target}/><small>{word('goal')} · {fmt(target)}</small></>}
    {!target&&<small>{c.label?fieldTitle(c.metric,w.fields):w.t('Відкрити задачі','Открыть задачи','View tasks','פתיחת המשימות')} <ArrowRight size={13}/></small>}
  </button>
  if(!items.length)return <div className="yw-blank">{word('noResults')}</div>
  if(c.kind==='list')return <div className="yw-chart-list">{items.slice(0,6).map(row=>
    <button type="button" key={row.id} onClick={()=>w.open(row)}><bdi>{row.title}</bdi>
      <small data-overdue={row.status!=='done'&&row.endDate<today}>{w.label('due',row.endDate)}</small></button>)}
    {items.length>6&&<button className="ym-link" type="button" onClick={click}>+{items.length-6}</button>}</div>
  const points=groupRows(items,c.group,[],today).map(({id,items},i)=>({id,items,label:w.label(c.group,id),n:aggregate(items,c.metric,c.calc,today),color:series(c,i)}))
  const max=Math.max(...points.map(p=>Math.abs(p.n)),1e-6)
  const sum=points.reduce((n,p)=>n+Math.max(0,p.n),0)
  const segment=(p:typeof points[number])=>drill(name+' · '+p.label,p.items)
  if(c.kind==='line'){
    points.sort((a,b)=>a.id.localeCompare(b.id))
    const lower=Math.min(0,...points.map(p=>p.n)),upper=Math.max(1,...points.map(p=>p.n))
    const xy=(n:number,i:number)=>[points.length===1?50:i*100/(points.length-1),(upper-n)/(upper-lower)*100]
    return <div className="yw-line">
      <div className="yw-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polyline fill="none" stroke="var(--yw-chart)" vectorEffect="non-scaling-stroke" strokeWidth="2" points={points.map(({n},i)=>xy(n,i).join(',')).join(' ')}/>
        </svg>
        {points.map((p,i)=><button key={p.id} type="button" onClick={()=>segment(p)} style={{left:xy(p.n,i)[0]+'%',top:xy(p.n,i)[1]+'%'}}
          aria-label={p.label+' · '+fmt(p.n)} title={p.label+' · '+fmt(p.n)}><bdi>{p.label} · {fmt(p.n)}</bdi></button>)}
      </div>
      <div className="ym-between"><small>{points[0].label}</small><small>{fmt(n)}</small><small>{points.at(-1)!.label}</small></div>
    </div>
  }
  const ring=c.kind==='donut'&&sum>0&&points.every(p=>p.n>=0)&&c.metric!=='progress'&&c.calc==='sum'
  const offsets:number[]=[0]
  if(ring)for(const p of points)offsets.push(offsets[offsets.length-1]+100*p.n/sum)
  return <div className="yw-breakdown" data-ring={ring}>
    {ring&&<div className="yw-ring"><svg viewBox="-1 -1 2 2" role="img" aria-label={name}>
      {points.map((p,i)=>{
        const size=100*p.n/sum
        const offset=offsets[i]
        return size>0?<circle key={p.id} r=".8" pathLength="100" fill="none" stroke={p.color} strokeWidth=".29"
          strokeDasharray={size+' '+(100-size)} strokeDashoffset={-offset} onClick={()=>segment(p)}><title>{p.label} · {fmt(p.n)}</title></circle>:null
      })}
    </svg><button type="button" aria-label={name} onClick={click}>{fmt(n)}</button></div>}
    <div className="yw-chart-list">{points.map(p=><button key={p.id} type="button" onClick={()=>segment(p)} title={p.label+' · '+fmt(p.n)}>
      <i style={{background:p.color}}/><bdi>{p.label}</bdi>{!ring&&<span><i style={{width:100*Math.abs(p.n)/max+'%',background:p.color}}/></span>}
      <bdi>{fmt(p.n)}</bdi>
    </button>)}</div>
    {c.kind==='donut'&&!ring&&<small>{t('Для цього розрахунку показано смуги.','Для этого расчёта показаны полосы.','Bars show this calculation.','החישוב מוצג בעמודות.')}</small>}
  </div>
}

function HomeControl({w,home}:{w:Workspace;home:boolean}){
  const {view,dirty}=w.controls
  const {t}=w
  const action=useAction()
  if(!view||dirty)return null
  const toggle=()=>action.run(async()=>{
    const lang=currentLocale()
    const current=await api<Journey>(assistantPath+'?lang='+lang)
    const widgets=current.board.visible.filter(v=>v!=='work')
    const next=await send<Journey>(assistantPath,{action:'dashboard',lang,revision:current.revision,nonce:uid(),
      homeView:home?null:view.id,widgets:home?widgets:['work',...widgets]})
    if(next.board.work===view.id&&!home)openLink('/crm?view=overview')
  },'','saved')
  const label=home?t('Прибрати з головної','Убрать с главной','Remove from Home','הסרה מדף הבית'):
    t('На головну','На главную','Pin to Home','הצמדה לדף הבית')
  return <>
    <button type="button" data-pin-dashboard={home?'remove':'add'} className={home?'ym-icon':'ym-btn'}
      title={label} aria-label={label} onClick={()=>void toggle()} disabled={action.busy}><House size={15}/>{!home&&label}</button>
    {action.feedback}
  </>
}
export function Dashboard({w,drill,home=false}:{w:Workspace;drill:Drill;home?:boolean}){
  const {cfg,change}=w.controls
  const [editing,edit]=useState<Chart>(),[drag,take]=useState<number>(),[over,target]=useState<number>()
  const name=w.t('Додати картку','Добавить карточку','Add card','הוספת כרטיס')
  return <>
    <div className="yw-subtools">
      {home?<button type="button" className="ym-link" data-home-view-open onClick={()=>openLink(workLink({saved:w.controls.view?.id}))}>
        <bdi>{w.controls.view?.name}</bdi><ArrowRight size={14}/></button>:<small>{w.t('Натисніть показник, щоб побачити задачі.','Нажмите показатель, чтобы увидеть задачи.',
        'Select a metric to see the underlying tasks.','לחצו על מדד כדי לראות את המשימות.')}</small>}
      <div className="ym-row ym-wrap">
        <HomeControl w={w} home={home}/>
        {!home&&<button type="button" className="ym-btn" disabled={cfg.cards.length>=24} data-add-chart onClick={()=>edit(newChart('bar','count'))}><Plus size={14}/>{name}</button>}
      </div>
    </div>
    <div className="yw-dash">{cfg.cards.map((c,i)=><section className="yw-chart" data-size={c.size} key={c.id} data-chart={c.kind}
      style={{'--yw-chart':colors[c.color]} as CSSProperties} data-over={i===over}
      onDragOver={e=>{if(drag!==undefined){e.preventDefault();target(i)}}} onDrop={e=>{
        e.preventDefault()
        if(drag!==undefined)change({cards:swap(cfg.cards,drag,i)})
        take(undefined);target(undefined)
      }}>
      <header>{!home&&<span draggable onDragStart={e=>{e.dataTransfer.setData('text/plain',c.id);take(i)}} onDragEnd={()=>{take(undefined);target(undefined)}}><GripVertical size={16}/></span>}
        <bdi>{descriptive(w,c)}</bdi>
        {!home&&<button type="button" className="ym-icon" title={word('edit')} aria-label={word('edit')+' · '+descriptive(w,c)} onClick={()=>edit(c)}><Settings2 size={15}/></button>}
      </header>
      <CardBody w={w} c={c} drill={drill}/>
    </section>)}</div>
    {editing&&<ChartEditor w={w} source={editing} close={()=>edit(undefined)}/>}
  </>
}
