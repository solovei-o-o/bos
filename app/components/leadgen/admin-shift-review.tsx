'use client'

import { useEffect,useMemo,useRef,useState } from 'react'
import { AlertTriangle, Check, Clipboard, Download, Inbox, MessageSquareText, PhoneCall, PhoneMissed, RefreshCw, Search, UsersRound } from 'lucide-react'
import { reviewRange,reviewSlots } from '../../lib/shift-period'
import { useDeskDay } from './use-desk-day'
import { reviewPageSize,shiftReviewPath,type ReviewEntry,type ReviewFilter,type ReviewPage,
  type ReviewQuery,type ReviewSection,type ReviewSummary } from '../../lib/shift-review'
import { useI18n } from '../i18n'
import { formatDeskTime } from './call-times'
import { shiftCopy,type ShiftCopy } from './shift-review-copy'
import { browserTotals,linesCsv,shiftReport,totals } from './shift-review-data'
import { ManagerDraft } from './shift-message'
import { BrowserIssues,LineResults } from './shift-review-lines'
import { ResultRow,reviewGridLabels } from './shift-review-rows'
import type { Api } from './types'
import './admin-shift-review.css'

type Tab=ReviewSection|'lines'
type State={tab:Tab;filter:ReviewFilter;page:number;search:string;label?:string}
  & Pick<ReviewQuery,'sourceId'|'campaign'|'formId'|'landing'>
type Props={apiClient:Api;openLead:(id:string)=>void;active:boolean;initialProject?:string}
const base:State={tab:'lines',filter:'all',page:1,search:''}
const dayOffset=(day:string,offset:number)=>new Date(Date.parse(day+'T12:00:00.000Z')+offset*86400000).toISOString().slice(0,10)
const labelFilters=(t:ShiftCopy): Record<ReviewFilter,string>=>({
  all:t.all,open:t.open,unreturned:t.unreturned,returned:t.returned,otherLine:t.otherLine,reviewed:t.reviewed,
  without:t.untouched,with:t.hasDial,incomplete:t.incomplete,
})

function Issue({t,retry}:{t:ShiftCopy;retry:()=>void}){
  return <div className="sr-warning" role="alert"><AlertTriangle size={16}/>{t.error}
    <button type="button" onClick={retry}>{t.retry}</button></div>
}

function Exports({t,data,tab}:{t:ShiftCopy;data:ReviewSummary;tab:Tab}) {
  const [copied,setCopied]=useState<'ok'|'manual'|null>(null)
  const area=useRef<HTMLTextAreaElement>(null)
  const report=shiftReport(data,t)
  useEffect(()=>{
    if(copied==='manual'){area.current?.focus();area.current?.select()}
    if(!copied)return
    if(copied==='ok'){
      const timer=setTimeout(()=>setCopied(null),3500)
      return ()=>clearTimeout(timer)
    }
  },[copied])
  async function copy(){
    try{await navigator.clipboard.writeText(report);setCopied('ok')}catch{setCopied('manual')}
  }
  function download(){
    const csv=linesCsv(data,t),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
    const link=document.createElement('a')
    const suffix=data.period?'-'+data.from.slice(0,19).replace(/[-:]/g,'')+'Z':''
    link.href=url;link.download='calls-LA-'+data.day+suffix+'.csv'
    document.body.appendChild(link);link.click();link.remove()
    window.setTimeout(()=>URL.revokeObjectURL(url),3000)
  }
  return <div className="sr-export">
    <div className="sr-actions">
      <button type="button" disabled={!data.telnyx||!data.lines.length} onClick={download} title={t.csv} aria-label={t.csvShort+' · '+t.csv}>
        <Download size={16}/>{t.csvShort}</button>
      <button type="button" className="sr-strong" disabled={!data.telnyx} onClick={()=>void copy()}>
        {copied==='ok'?<Check size={16}/>:<Clipboard size={16}/>}{t.copy}</button>
      <ManagerDraft data={data} t={t} initial={tab==='leads'||tab==='notes'||tab==='missed'?tab:tab==='incidents'?'sound':'followUp'}/>
    </div>
    {copied==='ok'&&<span className="sr-good" role="status">{t.copied}</span>}
    {copied==='manual'&&<label>{t.copyError}<textarea ref={area} readOnly rows={6} value={report}/></label>}
  </div>
}

function Kpis({data,t,show}:{data:ReviewSummary;t:ShiftCopy;show:(tab:Tab,filter?:ReviewFilter)=>void}){
  const s=data.totals,c=totals(data.lines),b=browserTotals(data.signals)
  const metrics=[
    {title:t.outbound,value:c.outbound,detail:t.human+' '+c.human+' · '+t.pending+' '+c.pending,icon:PhoneCall,action:()=>show('lines')},
    {title:t.unreturned,value:s.unreturned,detail:t.missed+' '+s.misses+' · '+t.private+' '+s.unknown,icon:PhoneMissed,action:()=>show('missed','unreturned'),warn:s.unreturned>0},
    {title:t.leads,value:s.leads,detail:t.untouched+' '+s.withoutCall+' · '+t.tests+' '+s.tests,icon:UsersRound,action:()=>show('leads')},
    {title:t.issues,value:s.incidents,detail:t.blockers+' '+b.blocked,icon:AlertTriangle,action:()=>show('incidents'),warn:s.incidents>0||b.blocked>0},
    {title:t.views.notes,value:s.notes,detail:t.check,icon:MessageSquareText,action:()=>show('notes')},
  ]
  return <div className="sr-metrics">
    {metrics.map(({title,value,detail,icon:Icon,action,warn},index)=>{
      const supported=data.telnyx||index===2
      return <button type="button" key={title} data-warning={!!warn&&supported} onClick={action} disabled={!supported&&index!==0&&index!==3}>
        <span>{title}<Icon size={17} aria-hidden="true"/></span><b>{supported?value:'—'}</b>
        <small>{data.telnyx?detail:index===2?t.tests+' '+s.tests:t.limited}</small>
      </button>
    })}
  </div>
}

export function AdminShiftReview({apiClient:api,openLead,active,initialProject}:Props){
  const {locale}=useI18n(),t=shiftCopy(locale)
  const [selectedDay,setDay]=useState('')
  const [period,setPeriod]=useState('')
  const [projectId,desk]=useState(initialProject??'')
  const [agentId,agent]=useState('')
  const [state,set]=useState<State>(base)
  const [byAgent,group]=useState(false)
  const [counter,reload]=useState(0)
  const [record,setRecord]=useState<{key:string;data:ReviewSummary}|null>(null)
  const [problem,setProblem]=useState('')
  const [list,setList]=useState<{key:string;data:ReviewPage<ReviewEntry>}|null>(null)
  const [listIssue,fail]=useState('')
  const [term,enter]=useState('')
  const panel=useRef<HTMLElement>(null)
  const show=(tab:Tab,filter:ReviewFilter='all',focus=true)=>{
    set({...base,tab,filter});enter('')
    if(focus)requestAnimationFrame(()=>{
      panel.current?.focus({preventScroll:true})
      panel.current?.scrollIntoView({block:'start'})
    })
  }
  const scope=new URLSearchParams()
  if(projectId)scope.set('projectId',projectId)
  if(agentId)scope.set('agentId',agentId)
  if(selectedDay)scope.set('day',selectedDay)
  if(period)scope.set('period',period)
  const url=shiftReviewPath+(scope.size?'?'+scope:'')
  const localDay=useDeskDay()
  const key=url+'#'+counter+'-'+localDay
  const data=record?.key===key?record.data:null
  const today=data?.today??localDay
  const day=selectedDay||today
  const catalog=record?.data
  const slots=useMemo(()=>active?reviewSlots(day):[],[active,day])
  const range=data?.period?reviewRange(data):null
  const yesterday=dayOffset(today,-1)
  const {tab,page,filter}=state
  const deskCheck=tab==='intake'||tab==='landing'||tab==='forms'
  const top=deskCheck?'sources':tab
  const sources={sources:t.deliveries,forms:t.forms,intake:t.intake,landing:t.landings}
  const requireDesk=!!agentId&&deskCheck
  const searchLabel=tab==='forms'?t.formSearch:tab==='intake'?t.source:tab==='landing'?t.landingSearch:tab==='sources'?t.sourceSearch:t.query
  const missing=!data?.telnyx
  function refresh(){reload(n=>n+1)}
  useEffect(()=>{
    if(!active)return
    const ctl=new AbortController()
    void api<ReviewSummary>(url,{signal:ctl.signal}).then(value=>{
      if(!ctl.signal.aborted){setProblem('');setRecord({key,data:value})}
    }).catch(()=>{
      if(!ctl.signal.aborted){setRecord(null);setProblem(key)}
    })
    return ()=>ctl.abort()
  },[api,active,url,key])
  const limited=missing&&(tab==='missed'||tab==='notes'||tab==='incidents')
  const listFilter=missing&&(filter==='without'||filter==='with')?'all':filter
  const selection=tab==='lines'||limited||requireDesk||!data?'':JSON.stringify({
    action:'list',view:tab,filter:listFilter,page,day:data.day,projectId:data.projectId,agentId:data.agentId,
    period:data.period,asOf:data.period==='recent'?data.until:undefined,
    sourceId:state.sourceId,campaign:state.campaign,formId:state.formId,landing:state.landing,
    search:state.search||undefined,
  } satisfies ReviewQuery & {action:'list'})
  const listKey=selection+'#'+counter
  useEffect(()=>{
    if(!active||!selection)return
    const ctl=new AbortController()
    void api<ReviewPage<ReviewEntry>>(shiftReviewPath,{method:'POST',signal:ctl.signal,body:selection,
      headers:{'Content-Type':'application/json'}}).then(value=>{
      if(ctl.signal.aborted)return
      if(!value.rows.length&&page>1){set(s=>({...s,page:1}));return}
      fail('');setList({key:listKey,data:value})
    }).catch(()=>{if(!ctl.signal.aborted){setList(null);fail(listKey)}})
    return ()=>ctl.abort()
  },[api,listKey,selection,active,page])
  const result=list?.key===listKey?list.data:null
  const resetPage=()=>{set(s=>({...base,tab:s.tab,filter:s.filter}));enter('')}
  const setDate=(value:string)=>{setDay(value===today?'':value);setPeriod('');resetPage()}
  const selectPeriod=(value:string)=>{
    setDay(value==='recent'||!value&&day===today?'':day)
    setPeriod(value);resetPage()
  }
  const selectAgent=(id:string)=>{agent(id);resetPage()}
  const commands=data&&{api,data,t,openLead,refresh}
  const options:ReviewFilter[]=tab==='missed'?['all','open','unreturned','returned','otherLine','reviewed']:
    tab==='leads'?(missing?['all','incomplete']:['all','without','with','incomplete']):[]
  const pages=result?Math.ceil(result.total/reviewPageSize):0
  function move(n:number) {
    set(s=>({...s,page:n}))
    panel.current?.focus({preventScroll:true}); panel.current?.scrollIntoView({block:'start'})
  }

  return <div className="sr-review" hidden={!active}>
    <div className="sr-head">
      <div><h1>{t.title}</h1><p>{period?t.ranged:t.calendar}</p></div>
      {data&&<Exports key={data.generatedAt} data={data} t={t} tab={tab}/>}
    </div>
    <div className="sr-toolbar">
      <div className="sr-segment" role="group" aria-label={t.date}>
        <button type="button" onClick={()=>setDate(today)} aria-pressed={day===today}>{t.today}</button>
        <button type="button" onClick={()=>setDate(yesterday)} aria-pressed={day===yesterday}>{t.yesterday}</button>
      </div>
      <label><span>{t.date}</span><input type="date" min="2000-01-01" max={today} value={day} onChange={e=>{
        if(e.target.value&&e.target.validity.valid)setDate(e.target.value)
      }}/></label>
      <label><span>{t.period}</span>
        <select value={period} onChange={e=>selectPeriod(e.target.value)}>
          <option value="">{t.whole}</option>
          <option value="recent">{t.recent}</option>
          <optgroup label={t.intervals}>
            {slots.map(slot=><option value={slot.value} key={slot.value} dir="ltr"
              disabled={catalog&&slot.start>Date.parse(catalog.generatedAt)}>{slot.label}</option>)}
          </optgroup>
        </select>
      </label>
      <label><span>{t.desk}</span>
        <select value={projectId} onChange={e=>{desk(e.target.value);agent('');resetPage()}}>
          <option value="">{t.allDesks}</option>
          {catalog?.desks.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </label>
      <label><span>{t.agent}</span>
        <select value={agentId} disabled={!catalog||(catalog.projectId??'')!==projectId} onChange={e=>selectAgent(e.target.value)}>
          <option value="">{t.allAgents}</option>
          {catalog?.agents.filter(u=>!projectId||u.id===agentId||catalog.selectableAgentIds?.includes(u.id))
            .map(u=><option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </label>
      <div className="sr-update">
        {data&&<small>{t.refreshed}<br/><time dateTime={data.generatedAt}>{formatDeskTime(data.generatedAt,locale)}</time></small>}
        <button type="button" title={t.refresh} aria-label={t.refresh} onClick={refresh} disabled={!data&&problem!==key}>
          <RefreshCw size={17}/>
        </button>
      </div>
    </div>
    {range&&<div className="sr-period-note" role="status">
      <span>LA <bdi dir="ltr">{range.la}</bdi></span><span>{t.kyiv} <bdi dir="ltr">{range.kyiv}</bdi></span>
    </div>}
    {problem===key?<Issue t={t} retry={refresh}/>:data&&commands?<>{missing&&<div role="alert" className="sr-warning"><AlertTriangle size={18}/>{t.unavailable}</div>}
      <Kpis data={data} t={t} show={show}/>
      <section className="sr-panel" ref={panel} tabIndex={-1} aria-label={t.views[top]}>
        <div role="group" aria-label={t.sections} className="sr-tabs">
          {(Object.keys(t.views) as (keyof typeof t.views)[]).map(id=><button type="button" key={id}
            aria-pressed={id===top} disabled={missing&&(id==='missed'||id==='notes')} onClick={()=>show(id,'all',false)}>{t.views[id]}
            {id==='missed'&&data.telnyx&&data.totals.open>0&&<b>{data.totals.open}</b>}
          </button>)}
        </div>
        {tab==='lines'?<LineResults api={api} data={data} t={t} selectAgent={selectAgent} byAgent={byAgent} group={group}/>:<>
          {tab==='incidents'&&<><BrowserIssues data={data} t={t} selectAgent={selectAgent}/><h2>{t.issues}</h2></>}
          {top==='sources'&&<div role="group" aria-label={t.views.sources} className="sr-chips sr-source-tabs">
            {(Object.keys(sources) as (keyof typeof sources)[]).map(kind=><button type="button" key={kind}
              aria-pressed={tab===kind} onClick={()=>show(kind,'all',false)}>{sources[kind]}</button>)}
          </div>}
          {requireDesk?<div className="sr-empty">{t.scopeHint}
            <button type="button" onClick={()=>selectAgent('')}>{t.allAgents}</button></div>:
          limited?<p className="sr-empty">{t.limited}</p>:<>
          <p className="sr-description">{({leads:t.leadHint,missed:t.missedHint,sources:t.sourceHint,
            forms:t.formHint,intake:t.intakeHint,landing:t.landingHint,notes:t.noteHint,incidents:t.incidentHint})[tab]}</p>
          {tab==='missed'&&Boolean(data.totals.sameLine||data.totals.otherLine||data.totals.unverifiedLine)&&!state.search&&
            <div className="sr-returns">
              <span>{t.returnCall}</span>
              {(['sameLine','otherLine','unverifiedLine'] as const).map(kind=><span key={kind}>{t[kind]} <strong>{data.totals[kind]}</strong></span>)}
            </div>}
          <div className="sr-filters">
            {options.length>0&&<div role="group" aria-label={t.views[top]} className="sr-chips">
              {options.map(key=><button type="button" key={key} aria-pressed={listFilter===key}
                onClick={()=>set(s=>({...s,filter:key,page:1}))}>{labelFilters(t)[key]}</button>)}
            </div>}
            <form onSubmit={e=>{e.preventDefault();set(s=>({...s,page:1,search:term.trim()}))}}>
              <input type="search" aria-label={searchLabel}
                title={searchLabel} placeholder={tab==='forms'?t.formPlaceholder:tab==='landing'?t.campaign:tab==='sources'?t.sourceOrForm:searchLabel} value={term} maxLength={120} onChange={e=>{
                  enter(e.target.value)
                  if(!e.target.value)set(s=>({...s,page:1,search:''}))
                }}/>
              <button type="submit" aria-label={t.search}><Search size={16}/></button>
            </form>
            {(state.sourceId||state.search||listFilter!=='all')&&<button className="sr-clear" type="button" onClick={()=>show(tab,'all',false)}>
              {state.label&&<bdi>{state.label} · </bdi>}{t.clear}
            </button>}
          </div>
          {listIssue===listKey?<Issue t={t} retry={refresh}/>:!result?<div className="sr-empty" role="status">{t.reload}</div>:
            result.rows.length?<><div className={'sr-grid sr-labels'+(tab==='incidents'?' sr-incident':'')} aria-hidden="true">
              {reviewGridLabels(t,tab).map(h=><span key={h}>{h}</span>)}
            </div>
            <ul className="sr-results">{result.rows.map(row=><ResultRow row={row} key={JSON.stringify([row.id,
              'revision' in row?row.revision:null,'campaign' in row?row.campaign:null,'formId' in row?row.formId:null,
              'variant' in row?row.variant:null,listKey])} tools={commands}
              seeSource={item=>{enter('');set({...base,tab:'leads',...item})
                requestAnimationFrame(()=>{panel.current?.focus({preventScroll:true});panel.current?.scrollIntoView({block:'start'})})}}/>)}</ul>
            <div className="sr-pages">
              <span>{t.total} {result.total}</span>
              {pages>1&&<><button type="button" disabled={page<=1} onClick={()=>move(page-1)}>{t.prev}</button>
                <span>{t.page} <bdi>{page} / {pages}</bdi></span>
                <button type="button" disabled={page>=pages} onClick={()=>move(page+1)}>{t.next}</button></>}
            </div></>:<div className="sr-empty" role="status"><Inbox size={22}/>
              {state.search||state.sourceId||listFilter!=='all'?t.noMatches:t.empty}</div>}
          </>}
        </>}
      </section>
    </>:<div className="sr-empty" role="status">{t.reload}</div>}
  </div>
}
