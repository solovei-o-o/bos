import {useState} from 'react'
import {ArrowRight,ChevronLeft,Clock3,CalendarDays,Timer,RotateCcw,Infinity as Always,RefreshCw,
  SlidersHorizontal,Calculator,Server,Cpu,HardDrive,ArrowDownUp,Check,ChevronDown,LoaderCircle} from 'lucide-react'
import {translator} from './price-words.mjs'
import {compare,referenceVPS,defaults,limits,downloadFor,horizon,scenarios,hoursFor,daysFor,autoUsage,pauseChoices} from '../prices.mjs'
import {models} from '../../../engine/runtime/x/catalog.mjs'
import {Jump} from './frame.jsx'

const fmt=(x,n=4)=>String(+x.toFixed(n))
const usd=n=>'$'+n.toFixed(2)
const stamp=at=>new Date(at).toISOString().slice(0,16).replace('T',' ')+' UTC'
const hardware=name=>name.replace(/(\d)Ada\b/,'$1 Ada')
const planName=plan=>plan.name??[plan.location,plan.iso].join(', ')
const options=(plan,costs,inputs=costs.inputs)=>compare(plan,costs.market||{offers:[]},inputs,costs.at)
const current=(choices,key)=>choices.rows.find(r=>r.key===key)||choices.rows[0]
const timeLabel=(m,input)=>fmt(hoursFor(input),2)+' '+m('hour')
const period=(m,i)=>i.scenario==='trial'?timeLabel(m,i):
  i.calendar?m(i.weeks?'weeks':'days'):m(i.weeks?'overWeeks':'today')
const changeTerm=(costs,weeks)=>costs.update(horizon(weeks,costs.inputs.work))
function termDetail(input,m){
  if(input.scenario==='trial')return null
  if(input.scenario==='work'&&input.work===(input.weeks?160:176))return m(input.weeks?'weeksBasis':'workBasis')
  return m(input.weeks?'weeks':'days')
}

export function CostLink({n,costs,plan=referenceVPS,busy}){
  const m=translator(n,costs.model)
  const {market,expired,pending,inputs,selection}=costs
  const checkout=plan!==referenceVPS
  const found=options(plan,costs)
  const item=current(found,selection)
  const show=!!item&&!costs.wider&&!market?.example&&!expired&&!pending
  return <button className="cost-link" ref={costs.trigger} type="button" disabled={busy} onClick={costs.open}>
    <Calculator aria-hidden="true"/>
    <span><b>{m('open')}</b>
      {show&&<small><bdi>{hardware(item.gpu)}</bdi> · {m(inputs.scenario)} · {period(m,inputs)} · <bdi>{usd(item.total)}</bdi></small>}
      {checkout&&!show&&<small>{pending?m('checking'):expired?m('stale'):market?.example?m('tryAgain'):found.additional.length?m('indicator'):m('none')}</small>}
    </span>
    {!checkout&&!show&&<small>{m('noKey')}</small>}
    <ArrowRight className="arrow" aria-hidden="true"/>
  </button>
}

const modes={auto:Timer,trial:Clock3,work:CalendarDays,month:Always}
function Modes({plan,costs,m}){
  return <div className="schedules" role="group" aria-label={m('period')}>
    {scenarios.map(scenario=>{
      const Icon=modes[scenario]
      const input={...costs.inputs,scenario}
      const list=options(plan,costs,input)
      const cheapest=list.rows[0]??list.additional[0]
      return <button type="button" key={scenario} data-period={scenario}
          aria-pressed={scenario===costs.inputs.scenario} onClick={()=>costs.update({scenario})}>
        <span><Icon/>{m(scenario)}</span>
        <b>{cheapest?<><small>{m('from')} </small><bdi>{usd(cheapest.total)}</bdi></>:costs.pending?'…':m('none')}</b>
        <small>{timeLabel(m,input)} GPU{scenario!=='trial'&&<> · {termDetail(input,m)}</>}</small>
        {cheapest?.marketOnly&&<em>{m('indicator')}</em>}
      </button>
    })}
  </div>
}

function Choices({choices,selected,costs,m}){
  const {market,inputs}=costs
  const [all,showAll]=useState(false)
  const rows=all?choices.rows:choices.rows.filter((item,i)=>i<4||item.key===selected?.key)
  const alternate=choices.marketOnly&&!inputs.weeks&&inputs.scenario!=='trial'&&
    choices.shorter?.rows[0]
  return <div className="offer-list">
    <fieldset className="positions">
      <legend>{m('device')}</legend>
      {choices.additional.length>0&&<div className="market-switch" role="group" aria-label={m('device')}>
        <button type="button" aria-pressed={!choices.marketOnly} onClick={()=>costs.browse(false)}>
          {m('wizard')} · {choices.primary.length}
        </button>
        <button type="button" aria-pressed={choices.marketOnly} onClick={()=>costs.browse(true)}>
          {m('outside')} · {choices.additional.length}
        </button>
      </div>}
      {choices.marketOnly&&<div className="cost-message market-note">{m('marketNote')}
        {alternate&&<button type="button" className="other-period" onClick={()=>changeTerm(costs,true)}>
          {m('switchTerm')} · {m('from')} <bdi>{usd(alternate.total)}</bdi> <ArrowRight className="arrow"/>
        </button>}
      </div>}
      {selected&&costs.selection&&selected.key!==costs.selection&&!market.example&&
        <p role="status" className="cost-message">{m('changed')}</p>}
      {rows.map((r,i)=><label className="gpu-option" key={r.key}>
        <input type="radio" name="gpu" checked={selected.key===r.key} onChange={()=>costs.pick(r.key)}/>
        <span className="indicator" aria-hidden="true"><Check/></span>
        <span className="gpu-info">
          <strong><bdi>{hardware(r.gpu)}</bdi>
            {!i&&choices.rows.length>1&&<em>{m('best')}</em>}</strong>
          <small>{r.region&&<><bdi>{r.region}</bdi> · </>}<bdi>{Math.round(r.ram/1024)} GB VRAM</bdi></small>
          {r.available!=null&&<small>{m('hoursAvailable')} {r.available} {m('hour')}</small>}
        </span>
        <span className="gpu-cost"><bdi>{usd(r.total)}</bdi><small><bdi>{'$'+fmt(r.hourly)}/{m('hour')}</bdi></small></span>
      </label>)}
      {choices.rows.length>4&&<button type="button" className="offer-more" aria-expanded={all}
        onClick={()=>showAll(!all)}>{all?m('fewerGPUs'):m('moreGPUs')+' · '+choices.rows.length}<ChevronDown/></button>}
      {!selected&&market&&!costs.pending&&<div className="cost-message" role="status">{m('empty')}</div>}
    </fieldset>
    <p className="cost-hint">{m({auto:'autoNote',work:'stop',trial:'endTrial',month:'always'}[inputs.scenario])}</p>
    {!market?.example&&<details className="criteria">
      <summary>{m('filters')} <ChevronDown/></summary>
      <p>{m('method')} {m('cache')}</p>
      <p>{m('limited')} · {choices.short}<br/>{m('unusual')} · {choices.unusual}</p>
    </details>}
  </div>
}

function RateInput({field,label,inputs,update,placeholder}){
  const [min,limit]=limits[field]
  const max=inputs.weeks&&field==='work'?671:inputs.weeks&&field==='onDays'?28:limit
  const value=field==='onDays'?daysFor(inputs):inputs[field]
  const decimal=['active','warm','initial'].includes(field)
  const [raw,set]=useState(null)
  const commit=value=>{
    set(value)
    if(!value&&field==='idle'){update({idle:null});return}
    const n=Number(value)
    if(!value||!Number.isFinite(n))return
    const rounded=field==='idle'?n:decimal?Math.round(n*10)/10:Math.round(n)
    update({[field]:Math.max(min,Math.min(max,rounded))})
  }
  return <label><span>{label}</span>
    <input type="number" dir="ltr" name={field} min={min} max={max} step={field==='idle'?'any':decimal?0.1:1}
      value={raw??value??''} placeholder={placeholder} onBlur={()=>set(null)}
      onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}
      onChange={e=>commit(e.target.value)}/>
  </label>
}
function TeamUsage({costs,m}){
  const {inputs,update}=costs
  const use=autoUsage(inputs)
  const parts=[['useTime',use.active],['warmTime',use.loading],['idleTime',use.waiting]]
  return <section className="team-usage" aria-labelledby="team-estimate">
    <div className="team-title">
      <h2 id="team-estimate">{m('teamLoad')}</h2>
      <button type="button" className="restore" title={m('default')} aria-label={m('default')}
        onClick={()=>update({sessions:defaults.sessions,onDays:null,active:defaults.active,
          pause:defaults.pause,warm:defaults.warm,initial:defaults.initial})}><RotateCcw/></button>
    </div>
    <div className="session-control cost-fields">
      <RateInput field="sessions" label={m('sessions')} {...{inputs,update}}/>
      <input type="range" min="0" max={Math.max(60,inputs.sessions)} step="1"
        aria-label={m('sessions')} value={inputs.sessions} onChange={e=>update({sessions:Number(e.target.value)})}/>
    </div>
    <div className="cost-fields team-fields">
      <RateInput field="onDays" label={m('onDays')} {...{inputs,update}}/>
      <RateInput field="active" label={m('active')} {...{inputs,update}}/>
      <label><span>{m('pause')}</span>
        <select name="pause" value={inputs.pause} onChange={e=>update({pause:Number(e.target.value)})}>
          {pauseChoices.map(t=><option key={t} value={t}>{t} {m('min')}</option>)}
        </select>
      </label>
    </div>
    <p>{m('sessionHint')}</p>
    {!use.starts?<p className="usage-notice">{m('noUsage')}</p>:
      use.capped?<p role="status" className="usage-notice">{m('tooMany')}</p>:<>
        <div className="team-split">
          {parts.map(([kind,value])=><span key={kind}>{m(kind)}
            <b><bdi>{fmt(value/60,2)} {m('hour')}</bdi></b></span>)}
        </div>
        <p className="team-note">{m('loadHint')} · {inputs.warm} {m('min')} {m('eachStart')} + {inputs.initial} {m('min')} {m('once')}</p>
      </>}
  </section>
}
function Saving({item,m}){
  const delta=item.full-item.total
  return <div className={'saving'+(delta<-.005?' extra':'')}>
    <span>{m('fullComparison')} <bdi>{usd(item.full)}</bdi></span>
    {Math.abs(delta)>=.005&&<strong>{m(delta>0?'deltaLower':'deltaHigher')} <bdi>{usd(Math.abs(delta))} · {fmt(Math.abs(delta)*100/item.full,1)}%</bdi></strong>}
  </div>
}
function Settings({costs,m,item}){
  const {inputs,update}=costs
  const work=inputs.scenario==='work',auto=inputs.scenario==='auto'
  return <details className="tune">
    <summary><SlidersHorizontal/>{m('more')}<ChevronDown/></summary>
    {inputs.scenario!=='trial'&&<label className="basis">
      <input type="checkbox" checked={inputs.calendar} onChange={e=>update({calendar:e.target.checked})}/>
      {m('calendar')}
    </label>}
    <div className="cost-fields">
      {work&&<RateInput field="work" label={m(inputs.weeks?'weekHours':'workHours')} {...{inputs,update}}/>}
      {auto&&['warm','initial'].map(field=><RateInput key={field} field={field} label={m(field)} {...{inputs,update}}/>)}
      {(work||auto)&&<RateInput field="idle" label={m('rate')} placeholder={fmt(item.storage)} {...{inputs,update}}/>}
      <RateInput field="down" label={m('incoming')} {...{inputs,update}}/>
      <RateInput field="up" label={m('outgoing')} {...{inputs,update}}/>
    </div>
    {auto&&<p>{m('bootNote')}</p>}
    <p>{m('network')}</p>
    {item.run>0&&<p dir="ltr">↓ {inputs.down} GB × {'$'+fmt(item.down,6)} · ↑ {inputs.up} GB × {'$'+fmt(item.up,6)}</p>}
    <button type="button" onClick={()=>update({...defaults,down:downloadFor(inputs.model),scenario:inputs.scenario,...horizon(inputs.weeks,defaults.work)})}>{m('default')}</button>
  </details>
}
function Line({Icon,kind,name,amount,children}){
  return <div className={'bill-part '+kind}><Icon aria-hidden="true"/>
    <span>{name}<small>{children}</small></span>
    <strong dir="ltr">{amount>0&&amount<1?'$'+amount.toFixed(3):usd(amount)}</strong>
  </div>
}

function Bill({item,m,costs,plan}){
  const {inputs,market}=costs
  if(!item)return <div className="sheet vacant"><Server/><bdi>{plan.provider} · {planName(plan)}</bdi>
    <strong>{'$'+fmt(plan.hourly/1000)} / {m('hour')}</strong>
    <p>{m('cap')} · {usd(plan.monthly)}</p>
    <p>{m('none')}</p></div>
  const gpuDisk=item.disk
  const partial=inputs.scenario==='work'||inputs.scenario==='auto'
  const bar=[['vps',item.office],['compute',item.compute],['idle',item.idle],['wire',item.traffic]]
  let x=0
  return <section className="sheet" aria-label={m('total')}>
    <div className="topline">{market?.example?m('example'):item.marketOnly?m('indicator'):m('total')} <span>·</span> {period(m,inputs)}</div>
    <strong className="amount" dir="ltr" role="status">{usd(item.total)} <small>USD</small></strong>
    {partial&&<Saving {...{item,m}}/>}
    <svg aria-hidden="true" className="parts" viewBox="0 0 1000 8" preserveAspectRatio="none">
      {bar.map(([key,value])=>{
        const w=value*1000/item.total
        x+=w
        return <rect key={key} className={key} x={x-w} y="0" height="8" width={w}/>
      })}
    </svg>
    <Line Icon={Server} kind="vps" name={<bdi>{plan.provider} · {planName(plan)}</bdi>} amount={item.office}>
      <bdi dir="ltr">{plan.cpu} vCPU · {plan.ram/1024} GB RAM · {plan.disk} GB</bdi><br/>
      <bdi>{'$'+fmt(plan.hourly/1000)}/{m('hour')}</bdi> · {item.span} {m('hour')}
    </Line>
    <Line Icon={Cpu} kind="compute" name={<bdi>Vast.ai · {hardware(item.gpu)}</bdi>} amount={item.compute}>
      {m('drive')} {gpuDisk} GB · <bdi dir="ltr">{'$'+fmt(item.hourly,6)} × {fmt(item.run,2)} {m('hour')}</bdi>
    </Line>
    {partial&&item.span>item.run&&<Line Icon={HardDrive} kind="idle" name={m('idle')} amount={item.idle}>
      {gpuDisk} GB · {fmt(item.span-item.run,2)} {m('hour')} · {usd(item.idleRate*gpuDisk)} / {m('days')}
    </Line>}
    <Line Icon={ArrowDownUp} kind="wire" name={m('transfer')} amount={item.traffic}>
      <bdi dir="ltr">↓ {item.run?inputs.down:0} GB · ↑ {item.run?inputs.up:0} GB</bdi>
    </Line>
    {item.span>2&&<p className="cap">{m('cap')} · <bdi>{usd(plan.monthly)}</bdi>
      {item.office>item.capped+.0001&&<><br/>{m('split')}</>}</p>}
    {partial&&item.idle>0&&inputs.idle==null&&<p className="stop-note">{m('assumed')}{' '}
      {m('doubleDisk')} <bdi><strong>{usd(item.total+item.idle)}</strong></bdi>.
    </p>}
    <Settings {...{m,costs,item}}/>
    {item.marketOnly?<button type="button" className="cta" onClick={costs.reload}>{m('tryAgain')}<RefreshCw/></button>:
      <button type="button" className="cta" onClick={costs.close}>{m('proceed')}<ArrowRight className="arrow"/></button>}
    <p className="footnote">{m(item.marketOnly?'marketFoot':'confirm')}</p>
  </section>
}

export function CostView({n,costs,plan=referenceVPS}){
  const m=translator(n,costs.model)
  const list=options(plan,costs)
  const marketOnly=!!list.additional.length&&(costs.wider??!list.rows.length)
  const choices={...list,primary:list.rows,marketOnly,rows:marketOnly?list.additional:list.rows}
  if(!list.rows.length&&!costs.inputs.weeks)choices.shorter=options(plan,costs,{...costs.inputs,...horizon(true,costs.inputs.work)})
  const selected=current(choices,costs.selection)
  const {market,pending,expired}=costs
  return <div className="cost-page">
    <div className="cost-tools">
      <button type="button" className="back" onClick={costs.close}><ChevronLeft className="arrow"/>{m('back')}</button>
      <div>
        {market&&!market.example&&<span>{m('at')} · <bdi dir="ltr">{stamp(market.at)}</bdi></span>}
        <button type="button" onClick={costs.reload} disabled={pending}><RefreshCw className={pending?'spin':''}/>{m('tryAgain')}</button>
      </div>
    </div>
    <div className="cost-head">
      <h1 id="estimate-heading" tabIndex={-1}>{m('title')}</h1>
      <label className="price-model" dir="ltr">BitLaunch + Vast.ai
        <select aria-label="Qwen" value={costs.model} onChange={event=>costs.selectModel(event.target.value)}>
          {['35b','9b','4b'].map(id=><option key={id} value={id}>{models[id].label.replaceAll('-',' ')}</option>)}
        </select>
      </label>
    </div>
    {!pending&&(market?.example||expired)&&<p className="cost-message" role="status">{m(market?.example?'offline':'stale')}</p>}
    {pending&&<div role="status" className="looking"><LoaderCircle className="spin"/>{m('checking')}</div>}
    {market&&!pending&&<>
      <div className="period-switch" role="group" aria-label={m('window')}>
        <button type="button" aria-pressed={!costs.inputs.weeks} onClick={()=>changeTerm(costs,false)}>{m('days')}</button>
        <button type="button" aria-pressed={costs.inputs.weeks} onClick={()=>changeTerm(costs,true)}>{m('weeks')}</button>
      </div>
      <Modes {...{plan,costs,m}}/>
      <div className="cost-grid">
        <div>
          {costs.inputs.scenario==='auto'&&<TeamUsage {...{costs,m}}/>}
          <Choices key={String(choices.marketOnly)+costs.inputs.scenario+costs.inputs.weeks} {...{choices,selected,costs,m}}/>
          <div className="method">
            <p>{plan===referenceVPS?m('baseline'):m('actual')} {m('caveat')}</p>
            <div>
              <Jump href="https://help.bitlaunch.io/en/articles/4847135-how-does-billing-work">BitLaunch</Jump>
              <Jump href="https://docs.vast.ai/guides/instances/pricing">Vast.ai</Jump>
            </div>
          </div>
        </div>
        <Bill item={selected} {...{m,costs,plan}}/>
      </div>
    </>}
  </div>
}
