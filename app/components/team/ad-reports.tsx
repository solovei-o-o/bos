'use client'

import {useFinanceFormState} from '../traffic/use-finance-form'
import {t} from './astra-text'
import {dayOffset} from '../../lib/team'
import {financeDay,financeTimeZone,reportView} from '../../lib/traffic-report-view'
import {useFinanceClock} from '../traffic/use-finance-day'
import {SubmittedReportText} from '../traffic/submitted-report-text'
import {DailySpendChanges} from '../traffic/daily-changes'
import {SourceReview} from '../traffic/source-review'
import {ui} from '../i18n/interface'
import {formatMoney} from '../traffic/report-format'
import {State,useLoad} from './tools'
import './ad-reports.css'
import { useRef, useState, type FormEvent } from 'react'
import { api, jsonBody } from '../api'
import { trafficReviewPath, type TrafficAgent, type TrafficDocument, type TrafficEvent, type TrafficReportInput, type TrafficSnapshot } from '../../lib/traffic-reports'
import type { BuyerFinance } from '../../lib/buyer-finance'

export {formatMoney}
type ReportList = {
  reports: (TrafficEvent & {reviewed: number})[]
  activity: TrafficEvent[]
  unseen: number
  dailyUnseen: number
  nextBefore: number | null
  agents: TrafficAgent[]
  edits: TrafficEvent[]
  buyers: {name:string;latestReport:string|null;reported:number}[]
}
type Details = { canManagePending:boolean; document: TrafficDocument; history: TrafficEvent[] }
type Receipt = { document: TrafficDocument; event: TrafficEvent | null }
const eventTitle=(event:TrafficEvent)=>t(({editing:'trEditing',draft:'trDraft',published:'trPublished',cancelled:'trCancelled',reviewed:'trReviewed'} as const)[event.kind])
const fromSnapshot = (value?: TrafficSnapshot | null): TrafficReportInput | undefined => value && ({
  from:value.from,to:value.to,timeZone:value.timeZone,fundingId:value.fundingId,legacyTopupId:value.legacyTopupId,
  topupDay:value.topupDay,topupMinor:value.topupMinor,feeMinor:value.feeMinor,setupMinor:value.setupMinor,
  lines:value.lines.map(({sourceId,day,amountMinor,reportedLeads})=>({sourceId,day,amountMinor,reportedLeads})),reason:value.reason,
}) || undefined

function ReportAmounts({ value, previous }: { value: TrafficSnapshot; previous?: TrafficSnapshot | null }) {
  const totals = [
    [t('trTransfer'),value.topupMinor,previous?.topupMinor],[t('trFee'),value.feeMinor,previous?.feeMinor],
    [t('trSetup'),value.setupMinor,previous?.setupMinor],[t('trSpend'),value.spendMinor,previous?.spendMinor],
    [t('trClosing'),value.balanceAfterMinor,previous?.balanceAfterMinor],
  ] as const
  const oldLines = previous?.lines ?? []
  const currentLines = new Map(value.lines.map(line=>[line.sourceId+'|'+line.day,line]))
  const keys = new Set([...currentLines.keys(),...oldLines.map(line=>line.sourceId+'|'+line.day)])
  return <>
    <dl className="atr-amounts">{totals.map(([label,amount,old])=><div key={label}><dt>{label}</dt>
      <dd>{old!==undefined && old!==amount && <del>{formatMoney(old)} </del>}{formatMoney(amount)}</dd></div>)}</dl>
    <div className="atr-scroll"><table className="atr-table">
      <thead><tr><th>{t('trSource')}</th><th>{t('trDay')}</th><th>{t('trCost')}</th><th>{t('trLeads')}</th><th>{t('trReported')}</th><th>CPL</th></tr></thead>
      <tbody>{[...keys].map(key=>{
        const line=currentLines.get(key),old=oldLines.find(row=>row.sourceId+'|'+row.day===key)
        const source=line??old!
        return <tr key={key}><th>{source.project} · {source.source}</th><td>{source.day}</td>
          <td>{old && line?.amountMinor!==old.amountMinor && <del>{formatMoney(old.amountMinor)} </del>}{line ? formatMoney(line.amountMinor) : t('trRemoved')}</td>
          <td title={line?.leadFrom && line.leadTo ? line.leadFrom+' – '+line.leadTo : undefined}>{old && line && old.received!==line.received && <del>{old.received} </del>}{line?.received??'—'}</td>
          <td>{old?.reportedLeads!==undefined && old.reportedLeads!==line?.reportedLeads && <del>{old.reportedLeads} </del>}
            {line?.reportedLeads??'—'}{line?.reportedLeads!==undefined && line.reportedLeads!==line.received && <span className="atr-flag">{t('trDiscrepancy')}</span>}</td>
          <td>{line?.cplMinor==null ? '—' : formatMoney(line.cplMinor)}</td></tr>
      })}</tbody>
    </table></div>
    {value.reason && <p className="atr-note">{value.reason}</p>}
  </>
}

type EditorProps = {
  saveLabel?:string
  initial: TrafficReportInput
  sources: {id:string;name:string;project:string}[]
  funding: {id:string;name:string}[]
  topups: BuyerFinance['topups']
  editing: boolean
  busy: boolean
  onSave: (input:TrafficReportInput)=>void
  close: ()=>void
}
export function ReportEditor({saveLabel,initial,sources,funding,topups,editing,busy,onSave,close}:EditorProps) {
  const [input,setInput] = useState(initial)
  const set = (patch:Partial<TrafficReportInput>)=>setInput(current=>({...current,...patch}))
  const field = (name:'topupMinor'|'feeMinor'|'setupMinor',label:string)=>(
    <label>{label} · USD<input type="number" inputMode="decimal" min="0" max="1000000000" step=".01" required value={input[name]/100}
      disabled={name==='topupMinor' && !!input.legacyTopupId}
      onChange={e=>set({[name]:Math.round(Number(e.target.value)*100)})}/></label>)
  const save = (event:FormEvent)=>{event.preventDefault();onSave(input)}
  return <form className="atr-editor" onSubmit={save}>
    <fieldset disabled={busy}><legend>{editing?t('trEdit'):t('trNew')}</legend>
      <div className="atr-fields">
        <label>{t('trFrom')}<input type="date" required value={input.from} disabled={editing} onChange={e=>set({from:e.target.value})}/></label>
        <label>{t('trTo')}<input type="date" required min={input.from} value={input.to} disabled={editing} onChange={e=>set({to:e.target.value})}/></label>
        <label>{t('trAgent')}<select required value={input.fundingId} disabled={editing} onChange={e=>set({fundingId:e.target.value,legacyTopupId:undefined,topupMinor:0})}>
          {funding.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
        <label>{t('trTopupDay')}<input type="date" required min={input.from} max={input.to} value={input.topupDay}
          disabled={!!input.legacyTopupId} onChange={e=>set({topupDay:e.target.value})}/></label>
        {field('topupMinor',t('trTransfer'))}{field('feeMinor',t('trFee'))}{field('setupMinor',t('trSetup'))}
        {topups.some(t=>t.fundingId===input.fundingId && t.day>=input.from && t.day<=input.to) && <label>{t('trLink')}<select value={input.legacyTopupId??''} disabled={editing && !!initial.legacyTopupId} onChange={e=>{
            const selected=topups.find(t=>t.id===e.target.value)
            set({legacyTopupId:selected?.id,topupMinor:selected?.amountMinor??0,topupDay:selected?.day??input.to})
          }}><option value="">{t('trNoLink')}</option>{topups.filter(t=>t.fundingId===input.fundingId && t.day>=input.from && t.day<=input.to)
            .map(t=><option key={t.id} value={t.id}>{t.day} · {formatMoney(t.amountMinor)}</option>)}</select></label>}
      </div>
      {input.lines.map((line,index)=>{
        const change=(patch:Partial<TrafficReportInput['lines'][number]>)=>set({lines:input.lines.map((item,i)=>i===index ? {...item,...patch} : item)})
        return <div className="atr-fields atr-spend-row" key={index}>
          <label>{t('trChannel')}<select required value={line.sourceId} onChange={e=>change({sourceId:e.target.value})}>
            {sources.map(source=><option value={source.id} key={source.id}>{source.project} · {source.name}</option>)}</select></label>
          <label>{t('trSpendDay')}<input type="date" required value={line.day} min={input.from} max={input.to} onChange={e=>change({day:e.target.value})}/></label>
          <label>{t('trCost')} · USD<input type="number" step=".01" min="0" max="1000000000" required value={line.amountMinor/100} onChange={e=>change({amountMinor:Math.round(Number(e.target.value)*100)})}/></label>
          <label>{t('trReported')}<input type="number" step="1" min="0" value={line.reportedLeads??''} onChange={e=>change({reportedLeads:e.target.value===''?undefined:Number(e.target.value)})}/></label>
          <button type="button" onClick={()=>set({lines:input.lines.filter((_,i)=>i!==index)})}>{t('trRemove')}</button>
        </div>
      })}
      {!!sources.length && <button type="button" disabled={input.lines.length>=50} onClick={()=>set({
        lines:[...input.lines,{sourceId:sources[0].id,day:input.to,amountMinor:0}],
      })}>{t('trAdd')}</button>}
      {editing && <label>{t('trReason')}<textarea required maxLength={500} value={input.reason??''} onChange={e=>set({reason:e.target.value})}/></label>}
      <div className="atr-actions"><button className="atr-primary" type="submit">{saveLabel??t('trPreview')}</button>
        <button type="button" onClick={close}>{editing?t('trCancel'):t('trClose')}</button></div>
    </fieldset>
  </form>
}

type BookProps={onFormState?:import('../traffic/use-finance-form').FinanceFormListener;from:string;to:string;timeZone:string;path?:string;buyer?:BuyerFinance;onAddFunding?:()=>void;onChange?:()=>void}
const append=(path:string,values:Record<string,string>)=>path+(path.includes('?')?'&':'?')+new URLSearchParams(values)
function failure(cause:unknown){
  const status=(cause as {status?:number})?.status
  return t(status===409?'trChanged':status===422?'trDates':'trError')
}

// A report is intentionally tied to a specific cabinet, window and author.
// Reloads can update its history but never swap the receipt being confirmed.
export function AdReports(props:BookProps){
  return <Book key={JSON.stringify([props.path,props.from,props.to,props.timeZone])} {...props}/>
}
function Book({onFormState,path=trafficReviewPath,from,to,timeZone,buyer,onAddFunding,onChange}:BookProps){
  const review=path===trafficReviewPath
  const query=useLoad<ReportList>(append(path,{from,to}),30000)
  const list=query.data
  const [focus,setFocus]=useState<{id:string;version?:string;create?:TrafficReportInput}>()
  const [extra,extend]=useState<{items:TrafficEvent[];before:number|null}>()
  const [loading,setLoading]=useState(false)
  const [error,setError]=useState('')
  const cursor=extra?extra.before:list?.nextBefore
  const activity=[...new Map([...(list?.activity??[]),...(extra?.items??[])].map(e=>[e.id,e])).values()]
  async function older(){
    if(!cursor||loading)return
    setError('');setLoading(true)
    try{
      const page=await api<ReportList>(append(path,{from,to,before:String(cursor)}))
      extend({items:[...(extra?.items??[]),...page.activity],before:page.nextBefore})
    }catch(e){setError(failure(e))}finally{setLoading(false)}
  }
  function create(){
    if(!buyer?.funding.length)return
    setFocus({id:crypto.randomUUID(),create:{from,to,timeZone,fundingId:buyer.funding[0].id,topupDay:to,
      topupMinor:0,feeMinor:0,setupMinor:0,lines:[]}})
  }
  function open(event:TrafficEvent,history=false){
    setFocus({id:event.reportId,version:history&&event.kind==='published'?event.id:undefined})
    if(review&&history&&!event.seen&&['editing','published','cancelled'].includes(event.kind)){
      void api(path,{method:'POST',...jsonBody({action:'seen',eventId:event.id})}).then(query.retry).catch(()=>setError(t('trError')))
    }
  }
  if(!list||query.error)return <State query={query}/>
  if(focus)return <ReportDetail onFormState={onFormState} path={path} review={review} buyer={buyer} list={list} {...focus}
    close={()=>{setFocus(undefined);query.retry()}} changed={()=>{query.retry();onChange?.()}}/>
  const missing=list.buyers.filter(x=>!x.reported)
  return <div className="atr-reports">
    <section className="atr-panel">
      <header><h3>{t('trBook')}</h3>
        {!review&&<button type="button" data-atr="new" disabled={!buyer?.funding.length} onClick={create} className="atr-primary">{t('trNew')}</button>}
      </header>
      {!review&&!buyer?.funding.length&&<p>{t('trSetupFirst')} {onAddFunding&&<button type="button" onClick={onAddFunding}>{ui('Add funding source')}</button>}</p>}
      {!!list.edits.length&&<details open>
        <summary>{t('trActive')} · {list.edits.length}</summary>
        {list.edits.map(row=><button className="atr-entry" type="button" key={row.id} onClick={()=>open(row)}>
          <b>{row.data?.fundingName??row.actorName}</b><span>{row.actorName}</span><span>{eventTitle(row)} · v{row.version}</span>
        </button>)}
      </details>}
      {list.reports.length?list.reports.map(row=><button className="atr-entry" data-atr="report" key={row.id} onClick={()=>open(row)} type="button">
        <strong>{row.data?.fundingName} · v{row.version}</strong><span>{row.data?.from} – {row.data?.to}</span>
        <span>{row.actorName}</span><b>{formatMoney(row.data?.spendMinor??0)}</b>
        <span className={row.reviewed?'atr-ok':'atr-flag'}>{list.edits.some(e=>e.reportId===row.reportId)?t('trEditing'):row.reviewed?t('trReviewed'):t('trPending')}</span>
      </button>):<p>{t('trNone')}</p>}
    </section>
    {review&&list.agents.length>0&&<section className="atr-panel">
      <h3>{t('trBalances')} · USD</h3>
      <div className="atr-scroll"><table className="atr-table">
        <thead><tr><th>{t('trAgent')}</th><th>{t('trOpening')}</th><th>{t('trTransfer')}</th><th>{t('trFee')}</th>
          <th>{t('trSetup')}</th><th>{t('trCost')}</th><th>{t('trClosing')}</th></tr></thead>
        <tbody>{list.agents.map(a=><tr key={a.id}><th scope="row">{a.buyer} · {a.name}</th>
          {[a.openingMinor,a.fundedMinor,a.feeMinor,a.setupMinor,a.spentMinor,a.balanceMinor].map((n,i)=><td key={i}>{formatMoney(n)}</td>)}</tr>)}</tbody>
      </table></div>
    </section>}
    {review&&missing.length>0&&<details className="atr-panel"><summary>{t('trMissing')} · {missing.length}</summary>
      {missing.map((person,i)=><p key={i}>{person.name} · {person.latestReport??'—'}</p>)}</details>}
    {review&&<DailySpendChanges unread={list.dailyUnseen} refresh={query.retry}/>}
    {activity.length>0&&<details className="atr-panel"><summary>{t('trJournal')}{list.unseen?' · '+list.unseen:''}</summary>
      {activity.map(e=><button type="button" className="atr-entry" key={e.id} onClick={()=>open(e,true)}>
        <time dateTime={e.occurredAt}>{new Date(e.occurredAt).toLocaleString()}</time>
        <strong>{e.actorName}</strong><span>{eventTitle(e)} · v{e.version}</span>
      </button>)}
      {cursor&&<button type="button" disabled={loading} onClick={()=>void older()}>{t('trMore')}</button>}
      {error&&<p role="alert">{error}</p>}
    </details>}
  </div>
}

function ReportDetail({onFormState,path,review,buyer,list,id,version,create,close,changed}:{
  onFormState?:BookProps['onFormState']
  path:string;review:boolean;buyer?:BuyerFinance;list:ReportList;id:string;version?:string;create?:TrafficReportInput;close:()=>void;changed:()=>void
}){
  const [created,setCreated]=useState(!create)
  const query=useLoad<Details>(created?append(path,{reportId:id}):null)
  const details=query.data,doc=details?.document
  const [selected,setSelected]=useState(version)
  const [editor,setEditor]=useState<{data:TrafficReportInput;expected:string|null}|undefined>(create?{data:create,expected:null}:undefined)
  const [busy,setBusy]=useState(false),latch=useRef(false)
  useFinanceFormState(busy?'saving':editor?'editing':null,onFormState)
  const [error,setError]=useState(''),[notice,setNotice]=useState<TrafficEvent>()
  const retries=useRef(new Map<string,string>())
  const last=details?.history.find(e=>e.kind!=='reviewed')
  const snapshot=doc&&details?reportView(doc,details.history,selected):undefined
  const current=snapshot?.event,previous=snapshot?.previous
  const pending=doc?.pending
  const [accepted,setAccepted]=useState('')
  const stale=created&&(!details||!!query.error)
  const sources=buyer?.sources??[...new Map((doc?.published?.data?.lines??[]).map(l=>[l.sourceId,{id:l.sourceId,name:l.source,project:l.project}])).values()]
  const funding=buyer?.funding??list.agents
  async function act(action:'draft'|'edit'|'publish'|'review'|'cancel',expectedId:string|null,data?:TrafficReportInput){
    if(latch.current||stale)return
    latch.current=true;setBusy(true);setNotice(undefined);setError('')
    const key=JSON.stringify([action,expectedId,data])
    const requestId=retries.current.get(key)??crypto.randomUUID()
    retries.current.set(key,requestId)
    try{
      let reply:Receipt
      try{
        reply=await api<Receipt>(path,{method:'POST',...jsonBody({action,requestId,reportId:id,expectedId,data})})
        if(!reply?.document)throw new Error(t('trError'))
      }catch(cause){
        // A response may be lost after commit. Read the authorized history by
        // report and match the immutable request id before offering to retry.
        const status=(cause as {status?:number})?.status
        if(status&&status<500)throw cause
        const snapshot=await api<Details>(append(path,{reportId:id})).catch(()=>undefined)
        const event=snapshot?.history.find(row=>row.id===requestId&&row.reportId===id)
        if(!snapshot||!event)throw cause
        reply={event,document:snapshot.document}
      }
      setCreated(true)
      setAccepted('')
      setSelected(undefined)
      if(reply.event)setNotice(reply.event)
      if(action==='edit'&&reply.document.published?.data&&reply.document.pending){
        setEditor({data:{...fromSnapshot(reply.document.published.data)!,reason:undefined},expected:reply.document.pending.id})
      }else setEditor(undefined)
      if(action==='cancel'&&!reply.document.published)close()
      if(action==='publish'||action==='review')changed()
      query.retry()
    }catch(e){
      setError(failure(e))
      query.retry()
    }finally{latch.current=false;setBusy(false)}
  }
  const entry=fromSnapshot(pending?.data??doc?.published?.data)
  const locked=!!pending&&!details?.canManagePending
  const past=snapshot?.archived===true
  return <section className="atr-panel atr-reports">
    <header>
      <h3>{current?.data?.fundingName??t('trBook')}{current?' · v'+current.version:''}</h3>
      <button type="button" disabled={busy} onClick={close}>{t('trClose')}</button>
    </header>
    {error&&<p role="alert">{error}</p>}{notice&&notice.kind!=='draft'&&<p role="status" className="atr-ok">{eventTitle(notice)} · v{notice.version}</p>}
    {stale?<State query={query}/>:editor?<ReportEditor initial={editor.data} sources={sources} funding={funding} topups={buyer?.topups??[]}
      editing={!!doc?.published} busy={busy} onSave={input=>void act('draft',editor.expected,input)}
      close={()=>{if(!created)close();else if(pending?.kind==='editing')void act('cancel',pending.id);else setEditor(undefined)}}/>:<>
      {current?.data&&<>
        <div><b>{eventTitle(current)}</b> · {current.actorName} · {current.data.from} – {current.data.to} · {current.data.timeZone==='Europe/Kiev'?'Europe/Kyiv':current.data.timeZone}</div>
        <ReportAmounts value={current.data} previous={previous?.data}/>
        {current.kind==='published'&&!pending&&<SubmittedReportText key={current.id} snapshot={current.data}/>}
      </>}
      {past?<div className="atr-actions"><span>{t('trOlder')}</span>
        <button type="button" onClick={()=>setSelected(undefined)}>{t('trLatest')}</button></div>:
        locked?<p>{t('trLocked')} · {pending.actorName}</p>:pending?<div className="atr-actions">
          {pending.kind==='draft'&&pending.data&&<>
            <label className="atr-review"><input type="checkbox" data-atr="accept" checked={accepted===pending.id} disabled={busy}
              onChange={e=>setAccepted(e.target.checked?pending.id:'')}/>{t('trConfirmHint')}</label>
            <button type="button" className="atr-primary" disabled={busy||accepted!==pending.id} data-atr="confirm"
              onClick={()=>void act('publish',pending.id)}>{t('trConfirm')}</button>
          </>}
          {entry&&<button type="button" disabled={busy} onClick={()=>{setAccepted('');setEditor({data:entry,expected:pending.id})}}>{t('trEdit')}</button>}
          <button type="button" disabled={busy} onClick={()=>void act('cancel',pending.id)}>{t('trCancel')}</button>
        </div>:doc?.published&&<div className="atr-actions">
          <button type="button" disabled={busy} onClick={()=>void act('edit',last?.id??null)}>{t('trEdit')}</button>
          {review&&!doc.reviewed&&<button type="button" disabled={busy} data-atr="review" className="atr-primary"
            onClick={()=>void act('review',doc.published!.id)}>{t('trReconcile')}</button>}
          {doc.reviewed&&<b className="atr-ok">{t('trReviewed')}</b>}
        </div>}
      {!!details?.history.length&&<details><summary>{t('trVersions')}</summary><p>{t('trOldInfo')}</p>
        {details.history.map(e=><button className="atr-entry" key={e.id} type="button" disabled={busy||e.kind!=='published'} onClick={()=>{setSelected(e.id);setAccepted('')}}>
          <time>{new Date(e.occurredAt).toLocaleString()}</time><b>{e.actorName}</b><span>{eventTitle(e)} · v{e.version}</span>
        </button>)}</details>}
    </>}
  </section>
}

export function FinanceReports({full}:{full:boolean}){
  const today=financeDay(useFinanceClock()),[from,setFrom]=useState(dayOffset(today,-6)),[to,setTo]=useState(today)
  return <div className="atr-reports">
    <div className="atr-fields">
      <span>Los Angeles</span>
      <div className="atr-actions">
        {([0,1,7] as const).map(days=><button type="button" key={days} onClick={()=>{
          setFrom(dayOffset(today,days===7?-6:-days))
          setTo(days===1?dayOffset(today,-1):today)
        }}>{ui(days===7?'7 днів':days===1?'Учора':'Сьогодні')}</button>)}
      </div>
      <label>{t('trFrom')}<input type="date" value={from} max={to||today} onChange={e=>setFrom(e.target.value)}/></label>
      <label>{t('trTo')}<input type="date" min={from} value={to} max={today} onChange={e=>setTo(e.target.value)}/></label>
    </div>
    {from&&to&&from<=to&&to<=today?<>{full&&<SourceReview from={from} to={to}/>}
      <AdReports key={from+'_'+to} from={from} to={to} timeZone={financeTimeZone}/></>:<p role="alert">{t('trDates')}</p>}
  </div>
}
