'use client'
import {record} from '../work-activity'

import {LinkedTasks} from '../team/task-links'
import {ui,localizedNumber} from '../i18n/interface'
import {useEffect,useMemo,useRef,useState,type KeyboardEvent} from 'react'
import {ArrowDown,ArrowUp,ArrowUpRight,Copy,Download,RefreshCw,Search} from 'lucide-react'
import {garageCampaignPath,garageCampaignUrl,type GarageCampaign,type GarageCampaignCatalog} from '../../lib/garage-campaigns'
import {costSheet,readCosts,uploadLimit,type DailyCost} from '../../lib/team-costs'
import {dayOffset,units} from '../../lib/team'
import {analyzePeriod,byHour,counts,daysInRange,ratio,zones,weekDays,type Breakdown,type Zone} from '../../lib/team-insights'
import type {traffic} from '../../server/team/traffic'
import {downloadCsv,send,team,useAction,useLoad} from '../team/tools'
import {useBuyerPath} from './buyer-access'
import './traffic-insights.css'

type Report=Extract<Awaited<ReturnType<typeof traffic>>,{current:unknown}>
const deliveryLabels:Record<string,string>={
  submission:'Заявку отримано',submitted:'Заявку отримано',confirmation:'Кваліфікацію підтверджено',
  qualified:'Кваліфікацію підтверджено',legacy_qualification:'Кваліфікація за попередніми правилами',
  awaiting_confirmation:'Очікує підтвердження',sent:'Надіслано',accepted:'Прийнято',
  pending:'Передано в чергу',failed:'Помилка доставки',cancelled:'Скасовано',excluded:'Виключено',
}
const delivery=(code:string)=>Object.hasOwn(deliveryLabels,code)?ui(deliveryLabels[code]):code.replaceAll('_',' ')
const number=localizedNumber()
const dollars=localizedNumber({style:'currency',currency:'USD',maximumFractionDigits:2})
const usd=(v:number|null)=>v===null?'—':dollars.format(v/100)
const decimal=localizedNumber({minimumFractionDigits:1,maximumFractionDigits:1})
const percent=(v:number|null)=>v===null?'—':decimal.format(v)+'%'
const columns=[
  ['visits','Visits'],['submitted','Leads'],['conversion','CR'],['confirmedFromSubmitted','Qualified'],
  ['approval','Approval'],['spend','Spend'],['cpl','CPL'],['cpa','CPA'],['revenue','Payout'],['epc','EPC'],['profit','Profit'],['roi','ROI']
] as const
type Metric=typeof columns[number][0]
const format=(key:Metric,value:number|null)=>{
  if(value===null)return '—'
  if(['visits','submitted','confirmedFromSubmitted'].includes(key))return number.format(value)
  return ['conversion','approval','roi'].includes(key)?percent(value):usd(value)
}
function exportReport(data:Breakdown[],from:string,to:string){
  downloadCsv('campaigns-'+from+'-'+to,[['Campaign','CID','From UTC','Through UTC','Spend days','Total days',...columns.map(c=>c[1])],
    ...data.map(r=>[r.name,r.id,from,to,r.costDays,r.days,...columns.map(([k])=>format(k,r[k]))])])
}

export function TrafficInsights(){
  const today=new Date().toISOString().slice(0,10)
  const [range,setRange]=useState({from:dayOffset(today,-6),to:today})
  const {from,to}=range
  const [id,setId]=useState(()=>new URLSearchParams(location.search).get('campaign')||'')
  const [search,setSearch]=useState('')
  const [sort,setSort]=useState<{k:Metric;dir:number}>({k:'visits',dir:-1})
  const path=useBuyerPath(team+'traffic')
  const catalog=useLoad<GarageCampaignCatalog>(useBuyerPath(garageCampaignPath))
  const params=new URLSearchParams({...range,...(id?{campaignId:id}:{})})
  const report=useLoad<Report>(path+(path.includes('?')?'&':'?')+params,60000)
  const d=report.data
  const rows=d?analyzePeriod(d.current,d.costs):[]
  const filtered=rows.filter(r=>r.name.toLowerCase().includes(search.toLowerCase().trim())||r.id.includes(search.trim()))
    .sort((a,b)=>{
      const x=a[sort.k],y=b[sort.k]
      return x===y?a.name.localeCompare(b.name):x===null?1:y===null?-1:(x-y)*sort.dir
    })
  const selected=catalog.data?.campaigns.find(c=>c.id===id)
  function choose(value:string){setId(value);setSearch('')}
  const campaigns=catalog.data?.campaigns??d?.current.campaigns??[]
  return <div className="ym-insights">
    <div className="yti-row yti-controls">
      <select data-orbit="insights" aria-label={ui("Analyze campaign")} value={id} onChange={e=>choose(e.target.value)}>
        <option value="">{ui("All campaigns")}</option>{campaigns.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <div className="yti-row yti-presets">
        {[1,7,14,30,90].map(n=><button key={n} aria-pressed={from===dayOffset(today,1-n)&&to===today}
          onClick={()=>setRange({from:dayOffset(today,1-n),to:today})}>{n===1?ui('Today'):ui('{0} дн.',n)}</button>)}
      </div>
      <form className="yti-row yti-range" key={from+to} onSubmit={e=>{
        e.preventDefault()
        const form=new FormData(e.currentTarget),end=e.currentTarget.elements.namedItem('to') as HTMLInputElement
        const first=String(form.get('from')),n=daysInRange(first,end.value)
        end.setCustomValidity(n<1||n>90?ui('Choose between 1 and 90 consecutive days.'):'')
        if(end.reportValidity())setRange({from:first,to:end.value})
      }}>
        <input required type="date" name="from" aria-label={ui("First day UTC")} defaultValue={from} max={today}
          onChange={e=>(e.currentTarget.form!.elements.namedItem('to') as HTMLInputElement).setCustomValidity('')}/>
        <input required type="date" name="to" aria-label={ui("Last day UTC")} defaultValue={to} max={today}
          onChange={e=>e.currentTarget.setCustomValidity('')}/>
        <button type="submit">{ui("Apply")}</button>
      </form>
      <button aria-label={ui("Refresh analysis")} onClick={()=>{report.retry();catalog.retry()}}><RefreshCw size={15}/></button>
    </div>
    {report.error&&<p role="alert">{report.error} <button onClick={report.retry}>{ui("Retry")}</button></p>}
    {catalog.error&&<p role="alert">{ui("Could not load campaign details. ")}<button onClick={catalog.retry}>{ui("Retry")}</button></p>}
    {!d&&!report.error&&<p role="status">{ui("Loading analysis…")}</p>}
    {d&&<>
      <Trend report={d}/>
      {id&&rows[0]&&<div className="yti-dual">
        <CostForm key={id+from+to} id={id} path={path} from={from} to={to} costs={d.costs}/>
        {selected&&<LinkedTasks kind="campaign" record={selected.id}/>}
        {selected&&<LinkBuilder key={id} campaign={selected}/>}
      </div>}
      <section className="buyer-panel">
        <div className="yti-row">
          <h2>{id?rows[0]?.name:ui('Campaign performance')}</h2>
          {!id?<label className="yti-search"><Search size={15}/><input type="search" placeholder={ui("Filter by name or CID")}
            aria-label={ui("Filter by name or CID")} value={search} onChange={e=>setSearch(e.target.value)}/></label>
            :<button onClick={()=>choose('')}>{ui("All campaigns")}</button>}
          <button disabled={!filtered.length} onClick={()=>exportReport(filtered,from,to)}><Download size={15}/>CSV</button>
        </div>
        <CostUpload key={id+from+to+search} path={path} rows={filtered} costs={d.costs} from={from} to={to}/>
        {!id&&filtered.length>1&&<div className="yti-mobile-order">
          <select aria-label={ui("Sort campaign results")} value={sort.k} onChange={e=>setSort({k:e.target.value as Metric,dir:sort.dir})}>
            {columns.map(([key,name])=><option key={key} value={key}>{ui(name)}</option>)}
          </select>
          <button aria-label={ui("Reverse order")} onClick={()=>setSort({...sort,dir:-sort.dir})}>{sort.dir===1?ui('Ascending'):ui('Descending')}</button>
        </div>}
        {filtered.length?<div className="yti-scroll yti-performance" tabIndex={0} role="region" aria-label={ui("Campaign performance")}>
          <table><thead><tr><th>{ui("Campaign")}</th>{columns.map(([k,label])=><th key={k} aria-sort={sort.k===k?sort.dir>0?'ascending':'descending':'none'}>
            <button onClick={()=>setSort({k,dir:sort.k===k?-sort.dir:-1})}>{ui(label)}
              {sort.k===k&&(sort.dir>0?<ArrowUp size={12}/>:<ArrowDown size={12}/>)}</button></th>)}</tr></thead>
            <tbody>{filtered.map(r=><tr key={r.id}><th scope="row">
              {id?r.name:<button className="yti-drill" onClick={()=>{choose(r.id);document.getElementById('buyer-main')?.scrollIntoView({block:'start'})}}>
                {r.name} <ArrowUpRight size={15}/></button>}
              <small>{r.costDays}/{r.days}{ui(" days of spend")}</small></th>
              {columns.map(([k,label])=><td key={k} data-label={ui(label)} data-sign={['profit','roi'].includes(k)&&r[k]!==null?Math.sign(r[k]!):0}>
                {format(k,r[k])}</td>)}</tr>)}</tbody></table>
        </div>:<p>{ui("No campaigns match this selection.")}</p>}
        <p>{ui("Select a campaign to enter daily spend, record payout or build a tracking URL. Cost metrics require daily coverage for the full range. All amounts are USD.")}</p>
        <details><summary>{ui("Metric definitions")}</summary>
          <p>{ui("CR is leads divided by visits. Qualified counts leads submitted in the range and confirmed by a manager, including later decisions. Approval is their share of submitted leads. CPL and CPA use spend per submitted or qualified lead.")}</p>
          <p>{ui("Profit is payout less ad spend. ROI is profit divided by spend. EPC is payout per visit. The report uses campaign inputs only. It does not post to the company ledger.")}</p></details>
      </section>
      <CostTotals report={d} campaigns={filtered}/>
      <Timing current={d.current}/>
      <Dimensions report={d}/>
    </>}
  </div>
}

function Trend({report:{current,prior}}:{report:Report}){
  const now=counts(current.campaigns),before=counts(prior.campaigns)
  const [series,setSeries]=useState<'visits'|'submitted'|'confirmed'>('visits')
  const days=current.daily
  const peak=Math.max(1,...days.map(day=>day[series]))
  const [pin,highlight]=useState('')
  const day=days.find(d=>d.date===pin)??days.at(-1)
  const labels={visits:ui('Visits'),submitted:ui('Leads'),confirmed:ui('Confirmations by date')}
  const first=current.coverageStartedAt.slice(0,10)
  const priorAvailable=first<=prior.startDate
  const metrics=[
    [ui('Visits'),now.visits,before.visits],[ui('Leads'),now.submitted,before.submitted],
    [ui('Qualified'),now.qualified,before.qualified],['CR',ratio(now.submitted,now.visits),ratio(before.submitted,before.visits)]
  ] as const
  return <>
    <div className="yti-stats">{metrics.map(([label,value,prev])=>{
      const pct=label==='CR'
      const change=typeof value==='number'&&typeof prev==='number'&&priorAvailable?
        pct?value-prev:ratio(value-prev,prev):null
      return <section className="buyer-panel" key={label}>
        <small>{ui(label)}</small><strong>{value===null?'—':pct?percent(value):number.format(value)}</strong>
        <span data-sign={Math.sign(change??0)}>{change===null?ui('No comparison'):(change>0?'+':'')+decimal.format(change)+(pct?ui(' pp'):'%')}</span>
      </section>
    })}</div>
    <section className="buyer-panel">
      <div className="yti-row"><h2>{ui("Daily traffic")}</h2>
        <select value={series} aria-label={ui("Daily metric")} onChange={e=>setSeries(e.target.value as typeof series)}>
          {Object.entries(labels).map(([key,label])=><option key={key} value={key}>{ui(label)}</option>)}</select>
        {day&&<span>{day.date} · <b>{number.format(day[series])}</b></span>}
      </div>
      {!!days.length&&<div className="yti-bars">{days.map(d=>{
        const label=d.date+' · '+labels[series]+' '+d[series]
        return <button key={d.date} title={label} aria-label={label} aria-pressed={d===day}
          onMouseEnter={()=>highlight(d.date)} onFocus={()=>highlight(d.date)} onClick={()=>highlight(d.date)}>
          <i style={{height:100*d[series]/peak+'%'}}/></button>
      })}</div>}
      <div className="yti-row"><small>{days[0]?.date}</small><small>{days.length>1?days.at(-1)?.date:''}</small></div>
      <p>UTC · {current.startDate} – {current.endDate}{ui(" compared with ")}{prior.startDate} – {prior.endDate}.
        {!priorAvailable&&ui(' Tracking started ')+first+ui('. Earlier dates may be incomplete.')}</p>
    </section>
  </>
}

function Dimensions({report:{current,postbacks}}:{report:Report}){
  const [group,setGroup]=useState('source')
  const split=current.breakdowns[group]??[]
  const total=split.reduce((n,r)=>n+r.visits,0)
  const name=new Map(current.campaigns.map(c=>[c.id,c.name]))
  const exportDaily=()=>downloadCsv('daily-'+current.startDate,[['UTC',ui('Visits'),ui('Submitted'),ui('Confirmed on day')],
    ...current.daily.map(d=>[d.date,d.visits,d.submitted,d.confirmed])])
  return <>
    <div className="yti-dual">
      <section className="buyer-panel">
        <div className="yti-row"><h2>{ui("Visit breakdown")}</h2>
          <select aria-label={ui("Breakdown")} value={group} onChange={e=>setGroup(e.target.value)}>
            <option value="source">{ui("UTM source")}</option><option value="medium">{ui("UTM medium")}</option>
            <option value="content">{ui("UTM content")}</option><option value="device">{ui("Device")}</option>
          </select></div>
        <div className="yti-groups" tabIndex={split.length>4?0:undefined} role="region" aria-label={ui("Visit shares")}>{split.map(row=><div key={row.label}>
          <div className="yti-row"><span>{row.label}</span><b>{number.format(row.visits)} · {percent(ratio(row.visits,total))}</b></div>
          <i style={{width:(ratio(row.visits,total)??0)+'%'}}/>
        </div>)}{!split.length&&<p>{ui("No visits in this period.")}</p>}</div>
      </section>
      <section className="buyer-panel">
        <div className="yti-row"><h2>{ui("Landing variants")}</h2><button onClick={exportDaily}><Download size={15}/>{ui("Daily CSV")}</button></div>
        <div className="yti-scroll yti-performance yti-summary" tabIndex={0} role="region" aria-label={ui("Landing variants")}><table><thead><tr><th>{ui("Landing")}</th><th>{ui("Visits")}</th><th>{ui("Leads")}</th><th>CR</th><th>{ui("Qualified")}</th></tr></thead>
          <tbody>{current.landings.map(r=><tr key={r.campaignId+'/'+r.variant}>
            <th scope="row">{r.variant??ui('Other')}<small>{name.get(r.campaignId)}</small></th>
            <td data-label={ui("Visits")}>{r.visits}</td><td data-label={ui("Leads")}>{r.submitted}</td>
            <td data-label="CR">{percent(ratio(r.submitted,r.visits))}</td><td data-label={ui("Qualified")}>{r.confirmedFromSubmitted}</td>
          </tr>)}</tbody></table></div>
      </section>
    </div>
    <section className="buyer-panel">
      <div className="yti-row"><h2>{ui("Conversion delivery")}</h2><small>{ui("By lead creation date · UTC")}</small></div>
      {postbacks.length?<div className="yti-scroll yti-performance yti-summary" tabIndex={0} role="region" aria-label={ui("Conversion delivery")}><table><thead><tr><th>{ui("Campaign")}</th><th>{ui("Destination")}</th><th>{ui("Event")}</th><th>{ui("Delivery status")}</th><th>{ui("Total")}</th></tr></thead>
        <tbody>{postbacks.map(p=><tr key={[p.id,p.provider,p.stage,p.state].join(':')}>
          <th scope="row">{name.get(p.id)}</th><td data-label={ui("Destination")}>{p.provider==='meta'?'Meta':p.provider==='google'?'Google':p.provider}</td><td data-label={ui("Event")}>{delivery(p.stage)}</td>
          <td data-label={ui("Delivery status")}>{delivery(p.state)}</td><td data-label={ui("Total")}>{p.total}</td>
        </tr>)}</tbody></table></div>:<p>{ui("No delivery events for leads created in this period.")}</p>}
    </section>
  </>
}

function CostForm({id,path,from,to,costs}:{id:string;path:string;from:string;to:string;costs:Report['costs']}){
  const [day,setDay]=useState(to),action=useAction()
  const row=costs.find(r=>r.id===id&&r.day===day)
  const [loaded,setLoaded]=useState({day,revision:row?.revision??0})
  const stale=loaded.day===day&&loaded.revision!==(row?.revision??0)
  return <section className="buyer-panel">
    <div className="yti-row"><h2>{ui("Daily costs")}</h2><small>{ui("Reporting only · USD")}</small></div>
    <form className="yti-form" key={day+'-'+loaded.revision} onSubmit={e=>{
      e.preventDefault()
      const form=new FormData(e.currentTarget)
      void action.run(async()=>{
        const spend=units(String(form.get('spend')),'USD'),payout=String(form.get('revenue'))
        const revenue=payout?units(payout,'USD'):null
        if(!spend||payout&&!revenue)throw Error(ui('Enter non-negative USD amounts with up to two decimal places.'))
        await send(path,{id,day,spend:Number(spend),revenue:revenue===null?null:Number(revenue),revision:loaded.revision})
        setLoaded({day,revision:loaded.revision+1})
      },ui('Daily report saved.'))
    }}>
      <label>{ui("Day · UTC")}<input type="date" required min={from} max={to} value={day} disabled={action.busy} onChange={e=>{
        const value=e.target.value
        if(value&&value>=from&&value<=to){
          setDay(value);action.clear()
          setLoaded({day:value,revision:costs.find(r=>r.id===id&&r.day===value)?.revision??0})
        }
      }}/></label>
      <label>{ui("Spend")}<input name="spend" required inputMode="decimal" defaultValue={row?(row.spend/100).toFixed(2):''} placeholder="0.00"/></label>
      <label>{ui("Payout")}<input name="revenue" inputMode="decimal" defaultValue={row?.revenue!=null?(row.revenue/100).toFixed(2):''} placeholder={ui("Unknown")}/></label>
      <button type="submit" disabled={action.busy||stale}>{ui("Save daily report")}</button>
      {stale&&!action.busy&&<button type="button" onClick={()=>{action.clear();setLoaded({day,revision:row?.revision??0})}}>{ui("Reload latest amounts")}</button>}
    </form>
    {action.feedback}
  </section>
}

function LinkBuilder({campaign}:{campaign:GarageCampaign}){
  const [tags,setTags]=useState({source:'',medium:'',campaign:'',content:'',term:''})
  const [result,copied]=useState('')
  const link=garageCampaignUrl(campaign)
  const url=link?new URL(link):null
  for(const [key,v] of Object.entries(tags))if(v.trim())url?.searchParams.set('utm_'+key,v.trim())
  return <section className="buyer-panel">
    <div className="yti-row"><h2>{ui("Tracking link")}</h2><small>{(campaign.landingVariants?.length??0)>1?ui('Rotation · CID assigned at redirect'):ui('CID included')}</small></div>
    {url&&!campaign.archivedAt?<div className="yti-form">
      {Object.entries(tags).map(([k,v])=><label key={k}>utm_{k}<input maxLength={100} value={v} placeholder={k} onChange={e=>{
        copied('');setTags({...tags,[k]:e.target.value})
      }}/></label>)}
      <button onClick={async()=>{
        try{await navigator.clipboard.writeText(url.href);record('tracker.copied');copied(ui('Link copied.'))}
        catch{copied(ui('Select the URL below and copy it manually.'))}
      }}><Copy size={15}/>{ui("Copy URL")}</button>
      <input aria-label={ui("Tracking URL")} readOnly value={url.href} onFocus={e=>e.currentTarget.select()}/>
      {result&&<small role="status">{result}</small>}
    </div>:<p>{ui("Only live campaigns have a tracking URL.")}</p>}
  </section>
}

function CostUpload({path,rows,costs,from,to}:{path:string;rows:Breakdown[];costs:DailyCost[];from:string;to:string}){
  const action=useAction()
  const [incoming,setIncoming]=useState<DailyCost[]>()
  if(!rows.length)return null
  const generate=()=>downloadCsv('costs-'+from+'-'+to,costSheet(rows,costs,from,to))
  const names=new Map(rows.map(c=>[c.id,c.name]))
  const prior=new Map(costs.map(c=>[c.id+'/'+c.day,c]))
  const stale=incoming?.some(c=>c.revision!==(prior.get(c.id+'/'+c.day)?.revision??0))
  return <details className="yti-upload">
    <summary>{ui("Import daily spend and payout")}</summary>
    <p>{ui("Download the template for the filtered campaigns. Edit only the USD columns. Leave both blank to skip a row. A blank payout next to a spend amount means unknown. Use 0 for a confirmed zero.")}</p>
    <div className="yti-row">
      <button disabled={action.busy} onClick={generate}><Download size={15}/>{ui("Cost template")}</button>
      <label>{ui("Review CSV")}<input type="file" accept=".csv,text/csv" disabled={action.busy} onChange={e=>{
        const file=e.target.files?.[0]
        setIncoming(undefined);action.clear();e.target.value=''
        if(!file)return
        void action.run(async()=>{
          if(file.size>1_000_000)throw Error(ui('Select a CSV file up to 1 MB.'))
          setIncoming(readCosts(await file.text(),rows,costs,from,to))
        })
      }}/></label>
    </div>
    <small>{ui("Maximum ")}{uploadLimit}{ui(" changes per import. The review excludes unchanged rows.")}</small>
    {!!incoming?.length&&<>
      <div className="yti-scroll yti-performance yti-summary" tabIndex={0} role="region" aria-label={ui("Import changes")}><table><thead><tr><th>{ui("Campaign")}</th><th>{ui("UTC day")}</th><th>{ui("Spend · old → new")}</th><th>{ui("Payout · old → new")}</th></tr></thead>
        <tbody>{incoming.map(c=>{
          const key=c.id+'/'+c.day,prev=prior.get(key)
          return <tr key={key}><th scope="row">{names.get(c.id)}</th><td data-label={ui("UTC day")}>{c.day}</td>
            <td data-label={ui("Spend · old → new")}>{usd(prev?.spend??null)} → {usd(c.spend)}</td>
            <td data-label={ui("Payout · old → new")}>{usd(prev?.revenue??null)} → {usd(c.revenue)}</td></tr>
        })}</tbody></table></div>
      {stale&&<p role="alert">{ui("Amounts changed during review. Download the latest template and recheck your changes.")}</p>}
      <div className="yti-row">
        <button disabled={action.busy||stale} onClick={()=>void action.run(async()=>{
          await send(path,{rows:incoming});setIncoming(undefined)
        },ui('Daily reports updated.'))}>{ui('Зберегти зміни · {0}',incoming.length)}</button>
        <button disabled={action.busy} onClick={()=>{action.clear();setIncoming(undefined)}}>{ui("Cancel import")}</button>
      </div>
    </>}
    {action.feedback}
  </details>
}

function CostTotals({report:{prior,costs},campaigns:now}:{report:Report;campaigns:Breakdown[]}){
  const visible=new Set(now.map(c=>c.id))
  const before=analyzePeriod(prior,costs).filter(c=>visible.has(c.id))
  const sum=(rows:Breakdown[],name:'revenue'|'spend'|'profit')=>rows.length&&rows.every(row=>row[name]!==null)?
    rows.reduce((v,r)=>v+r[name]!,0):null
  const totals=(rows:Breakdown[])=>{
    const spend=sum(rows,'spend'),revenue=sum(rows,'revenue'),profit=sum(rows,'profit')
    return {spend,revenue,profit,roi:profit===null||!spend?null:ratio(profit,spend)}
  }
  if(!now.length)return null
  const a=totals(now),b=totals(before)
  return <section className="buyer-panel">
    <div className="yti-row"><h2>{ui("Campaign totals")}</h2><small>{now.reduce((n,r)=>n+r.costDays,0)} / {now.length*now[0].days}{ui(" spend entries · selected period")}</small></div>
    <div className="yti-stats yti-total">
      {([['spend',ui('Spend')],['revenue',ui('Payout')],['profit',ui('Profit')],['roi','ROI']] as const).map(([key,name])=>
        <div key={key}><small>{name}</small><strong data-sign={key==='profit'||key==='roi'?Math.sign(a[key]??0):0}>{format(key,a[key])}</strong>
          <small>{ui("Previous · ")}{format(key,b[key])}</small></div>)}
    </div>
    {(a.spend===null||a.revenue===null)&&<p>{ui("Incomplete daily inputs. Missing totals are left blank.")}</p>}
  </section>
}

const hoursLabel={visits:'Visits',submitted:'Leads',qualified:'Qualified',conversion:'CR',approval:'Approval'}
const hourText=(h:number)=>String(h).padStart(2,'0')+':00'
const compactNumber=localizedNumber({notation:'compact',maximumFractionDigits:0})
function Timing({current}:{current:Report['current']}){
  const [zone,setZone]=useState<Zone>('UTC')
  const [metric,setMetric]=useState<keyof typeof hoursLabel>('visits')
  const cells=useMemo(()=>byHour(current,zone).map(c=>({...c,conversion:ratio(c.submitted,c.visits),approval:ratio(c.qualified,c.submitted)})),[current,zone])
  const peak=Math.max(1,...cells.map(c=>c[metric]??0))
  const [pin,pick]=useState<number>()
  const grid=useRef<HTMLDivElement>(null)
  const [columns,setColumns]=useState(6)
  const active=pin??Math.max(0,cells.findIndex(c=>c[metric]===peak))
  const cell=cells[active]
  const start=Math.floor(cell.hour/columns)*columns
  const columnsOnScreen=Array.from({length:columns},(_,i)=>i+start)
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>{
      const w=entry.contentRect.width
      setColumns(w>960?24:w>546?12:w>290?6:4)
    })
    observer.observe(grid.current!)
    return ()=>observer.disconnect()
  },[])
  function move(e:KeyboardEvent<HTMLButtonElement>,index:number){
    const step=document.documentElement.dir==='rtl'?-1:1
    const delta=({ArrowRight:step,ArrowLeft:-step,ArrowUp:-24,ArrowDown:24} as Record<string,number>)[e.key]
    if(!delta)return
    e.preventDefault()
    const next=Math.max(0,Math.min(index+delta,167))
    pick(next)
    requestAnimationFrame(()=>grid.current?.querySelector<HTMLButtonElement>('[data-slot="'+next+'"]')?.focus())
  }
  const label=(v:number|null)=>v===null?'—':metric==='conversion'||metric==='approval'?Math.round(v)+'%':compactNumber.format(v)
  const exportFile=()=>downloadCsv('hours-'+current.startDate+'-'+current.endDate,[
    ['Zone','Day','Hour','Hours observed','Visits','Leads','Qualified','CR %','Approval %'],
    ...cells.map(c=>[zone,c.weekday,hourText(c.hour),c.observed,c.observed?c.visits:null,c.observed?c.submitted:null,
      c.observed?c.qualified:null,c.conversion,c.approval])])
  return <section className="buyer-panel yti-timing">
    <div className="yti-row"><h2>{ui("Day and hour")}</h2>
      <select aria-label={ui("Time zone")} value={zone} onChange={e=>{setZone(e.target.value as Zone);pick(undefined)}}>
        {Object.entries(zones).map(([id,name])=><option value={id} key={id}>{ui(name)}</option>)}
      </select>
      <select aria-label={ui("Hourly metric")} value={metric} onChange={e=>{setMetric(e.target.value as keyof typeof hoursLabel);pick(undefined)}}>
        {Object.entries(hoursLabel).map(([id,name])=><option value={id} key={id}>{ui(name)}</option>)}
      </select>
      {columns<24&&<select aria-label={ui("Visible hours")} value={start} onChange={e=>pick(active-cell.hour+Number(e.target.value))}>
        {Array.from({length:24/columns},(_,i)=>i*columns).map(h=><option key={h} value={h}>{hourText(h)} – {hourText(h+columns-1).slice(0,2)}:59</option>)}
      </select>}
      <button onClick={exportFile}><Download size={15}/>{ui("Hourly CSV")}</button>
    </div>
    <div ref={grid} className="yti-heat" role="group" aria-label={ui("Activity by day of week and local hour")}>
      <div style={{gridTemplateColumns:'36px repeat('+columns+',minmax(0,1fr))'}}>
        <span/>{columnsOnScreen.map(h=><span key={h}>{hourText(h).slice(0,2)}</span>)}
      </div>
      {weekDays.map((day,i)=><div key={day} style={{gridTemplateColumns:'36px repeat('+columns+',minmax(0,1fr))'}}>
        <span>{ui(day)}</span>
        {columnsOnScreen.map(h=>{
          const index=i*24+h,c=cells[index]
          const value=c.observed?c[metric]:null
          const title=ui(day)+' '+hourText(h)+' · '+ui(hoursLabel[metric])+' '+(value===null?ui('Unavailable'):metric==='approval'||metric==='conversion'?percent(value):number.format(value))
          return <button key={h} data-slot={index} aria-label={title} aria-pressed={active===index} title={title}
            tabIndex={active===index?0:-1} onClick={()=>pick(index)} onKeyDown={e=>move(e,index)}
            data-level={value===null?'na':Math.ceil(value/peak*5)}>{label(value)}</button>
        })}
      </div>)}
    </div>
    <div className="yti-row yti-hour" role="status">
      <b>{ui(cell.weekday)} · <bdi>{hourText(cell.hour)}</bdi> · {ui(zones[zone])}</b>
      {cell.observed?<>
        <span>{number.format(cell.visits)}{ui(" visits")}</span><span>{number.format(cell.submitted)}{ui(" leads")}</span>
        <span>{number.format(cell.qualified)}{ui(" qualified")}</span><span>CR {percent(cell.conversion)}</span>
        <span>{ui("Approval ")}{percent(cell.approval)}</span>
      </>:<span>{ui("Outside tracking coverage")}</span>}
    </div>
    <p>{current.campaigns.length===1?current.campaigns[0].name:ui('All campaigns')}{ui(" · The UTC reporting window stays fixed. Visits use visit time. Leads and qualifications use submission time. Select a cell for the exact counts.")}</p>
  </section>
}
