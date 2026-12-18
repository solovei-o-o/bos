'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, History, PhoneForwarded, ShieldAlert } from 'lucide-react'
import { shiftReviewPath, type DirectionInfo, type ReviewDecision, type ReviewEvent, type ReviewSummary,
  type MissedEvent, type ReviewEntry, type ReviewSection } from '../../lib/shift-review'
import { jsonBody } from '../api'
import { CallTimes } from './call-times'
import { SourceResult,type SourceChoice } from './shift-review-sources'
import { RoutePreview } from './shift-route-preview'
import { callbackDelay,elapsed,named } from './shift-review-data'
import type { Api } from './types'
import type { ShiftCopy } from './shift-review-copy'

export type ReviewTools={
  api:Api;data:ReviewSummary;t:ShiftCopy;openLead:(id:string)=>void;refresh:()=>void
}
const operator=(tools:ReviewTools,userId:string|null)=>named(tools.data.agents,userId,userId?tools.t.unknown:tools.t.noAgent)
const project=(tools:ReviewTools,projectId:string)=>named(tools.data.desks,projectId,tools.t.unknown)
const status=(t:ShiftCopy,outcome:string,voicemail=0,human=0)=>voicemail?t.voicemail:human?t.human:t.outcomes[outcome]??t.unknown

function Contact({row,tools}:{row:ReviewEvent;tools:ReviewTools}){
  const {openLead,t}=tools
  const title=row.name||row.phone||t.private
  return <div className="sr-contact">
    {row.leadId?<button type="button" className="sr-link" onClick={()=>openLead(row.leadId!)}
      aria-label={t.openLead+' · '+title}><bdi>{title}</bdi><ArrowUpRight size={15}/></button>:<strong><bdi>{title}</bdi></strong>}
    {row.name&&<bdi dir="ltr">{row.phone||t.noPhone}</bdi>}
    <span>{project(tools,row.projectId)} · {operator(tools,row.userId)}</span>
    <CallTimes at={row.at}/>
  </div>
}

function Direction({row,tools,missed=false}:{row:DirectionInfo&ReviewEvent;tools:ReviewTools;missed?:boolean}){
  const {t}=tools
  function cause(id:string|null){return id==='no_contact'?t.noContact:id==='unreachable'?t.unreachable:t.notReported}
  const transfer=row.forwardReason==='off_shift'?t.offShift:row.forwardReason==='no_answer'?t.outcomes.no_answer:
    row.forwardReason==='busy'?t.outcomes.busy:row.forwardReason==='unavailable'?t.outcomes.unavailable:null
  const delay=elapsed(row.at,row.forwardedAt)
  const duration=elapsed(row.at,row.endedAt)
  return <div className="sr-stack">
    <strong><bdi dir="ltr">{row.line}</bdi></strong>
    <span>{row.direction==='inbound'?t.inbound:t.outbound}{missed?' · '+status(t,row.outcome):''}</span>
    {(row.reason||row.outcome==='unavailable'||row.outcome==='failed')&&<span className="sr-warn">{cause(row.reason)}</span>}
    {(row.forwardedFrom||transfer)&&<div className="sr-stack sr-transfer">
      <b>{t.forwarded} {operator(tools,row.forwardedFrom)}</b>
      <span>{transfer||t.unknown}{delay!==null&&row.forwardReason!=='off_shift'?' · '+delay+' '+t.sec:''}</span>
      {row.firstReason&&<span className="sr-warn">{cause(row.firstReason)}</span>}
    </div>}
    {missed&&duration!==null&&<span>{t.untilEnd} · {duration} {t.sec}</span>}
  </div>
}

function IncidentResult({row,t}:{row:DirectionInfo&ReviewEvent;t:ShiftCopy}){
  const recovered=row.direction==='inbound'&&row.answeredAt&&row.forwardedFrom&&row.outcome==='completed'
  const total=elapsed(row.at,row.answeredAt??row.endedAt)
  return <div className="sr-stack">
    <strong className={recovered?'sr-good':'sr-warn'}>{recovered?<PhoneForwarded size={16}/>:<ShieldAlert size={16}/>}
      {' '}{recovered?t.takenAfterTransfer:status(t,row.outcome)}</strong>
    {total!==null&&<span>{row.answeredAt?t.untilAnswer:t.untilEnd} · {total} {t.sec}</span>}
    {row.direction==='inbound'&&(row.reason||row.firstReason||row.outcome==='unavailable'||row.forwardReason==='unavailable')&&
      <details className="sr-advice"><summary>{t.nextCheck}</summary><p>{t.deviceCheck}</p></details>}
  </div>
}

type DecisionEntry={revision:number;decision:ReviewDecision;at:string;reviewer:string}
function MissedActions({row,tools}:{row:MissedEvent;tools:ReviewTools}){
  const {t,api,refresh}=tools
  const [editor,edit]=useState(false),[pending,send]=useState(false)
  const [chosen,choose]=useState<ReviewDecision|''>('')
  const [history,setHistory]=useState<DecisionEntry[]|null>(null)
  const [message,setMessage]=useState('')
  const receipt=useRef<string|undefined>(undefined)
  const request=useRef<AbortController|null>(null)
  useEffect(()=>()=>request.current?.abort(),[])
  const reviewed=row.decision&&row.decision!=='reopen'
  async function apply(action:'review'|'history'){
    if(pending||action==='review'&&!chosen)return
    const controller=new AbortController()
    request.current=controller
    send(true);setMessage('')
    try {
      if(action==='history'){
        const response=await api<{entries:DecisionEntry[]}>(shiftReviewPath,{method:'POST',signal:controller.signal,
          ...jsonBody({action,callId:row.id})})
        if(!controller.signal.aborted)setHistory(response.entries)
      }else{
        receipt.current??=crypto.randomUUID()
        await api(shiftReviewPath,{method:'POST',signal:controller.signal,...jsonBody({action,callId:row.id,
          revision:row.revision,decision:chosen,requestId:receipt.current})})
        if(!controller.signal.aborted){edit(false);setHistory(null);setMessage(t.revised);refresh()}
      }
    }catch(e){
      if(!controller.signal.aborted)setMessage((e as {code?:string})?.code==='review_changed'?t.conflict:t.error)
    }finally{if(!controller.signal.aborted)send(false)}
  }
  return <div className="sr-stack sr-decision">
    {row.decision&&<><strong>{t.decisions[row.decision]}</strong>
      <span>{row.reviewer}</span>{row.reviewedAt&&<CallTimes at={row.reviewedAt}/>}</>}
    {!editor?<div className="sr-actions">
      <button type="button" disabled={pending} onClick={()=>{edit(true);choose(reviewed?'reopen':'');setMessage('')}}>
        {reviewed?t.decisions.reopen:t.review}<ChevronDown size={15}/>
      </button>
      {row.revision>0&&<button type="button" disabled={pending} title={t.history} aria-label={t.history}
        aria-expanded={!!history} onClick={()=>history?setHistory(null):void apply('history')}><History size={16}/></button>}
    </div>:<>
      <p>{t.reviewHint}</p>
      <select aria-label={t.decision} value={chosen} disabled={pending} onChange={event=>{
        receipt.current=undefined;choose(event.target.value as ReviewDecision)
      }}>
        {!reviewed&&<option value="" disabled>{t.decision}</option>}
        {Object.entries(t.decisions).filter(([key])=>(key==='reopen')===!!reviewed)
          .map(([key,title])=><option value={key} key={key}>{title}</option>)}
      </select>
      <div className="sr-actions">
        <button type="button" disabled={pending||!chosen} className="sr-strong" onClick={()=>void apply('review')}><Check size={15}/>{t.save}</button>
        <button type="button" disabled={pending} onClick={()=>{edit(false);setMessage('')}}>{t.cancel}</button>
      </div>
    </>}
    {history&&<ol aria-label={t.history}>{history.map(item=><li key={item.revision}>
      {item.reviewer} · {t.decisions[item.decision]}<CallTimes at={item.at}/></li>)}</ol>}
    {message&&<span role="status">{message}</span>}
  </div>
}


export function ResultRow({row,tools,seeSource}:{row:ReviewEntry;tools:ReviewTools;seeSource:(item:SourceChoice)=>void}){
  const {t,data}=tools
  if('source' in row&&!('firstDial' in row))return <SourceResult row={row} t={t} project={project(tools,row.projectId)}
    choose={seeSource} telnyx={data.telnyx}/>
  if('firstDial' in row)return <li className="sr-grid">
    <Contact row={row} tools={tools}/>
    <div className="sr-stack"><strong>{row.source}</strong><span>{row.campaign||'—'}</span>
      {row.formId&&<span>{row.formName||t.metaForm} · <bdi dir="ltr">{row.formId}</bdi></span>}
      <span className={row.answers?'':'sr-warn'}>{t.answers} · {row.answers}</span>
      {!row.hasPhone&&<span className="sr-warn">{t.noPhone}</span>}</div>
    <div className="sr-stack">{row.firstDial?<><strong>{t.firstDial}</strong><CallTimes at={row.firstDial}/>
      {row.lastAgent&&<span>{t.lastAgent} · {operator(tools,row.lastAgent)}</span>}</>:
      <strong className="sr-warn">{data.telnyx?t.untouched:t.unknownCoverage}</strong>}</div>
    {data.telnyx&&<RoutePreview key={row.userId} row={row} api={tools.api}/>}
  </li>
  if('attempts' in row)return <li className="sr-grid">
    <Contact row={row} tools={tools}/>
    <div className="sr-stack"><strong><bdi dir="ltr">{row.line}</bdi></strong>
      <span>{row.provider==='telnyx'?'Telnyx':'VoiceMOM'} · {t.attempts} {row.attempts}</span></div>
    <div className="sr-stack"><span>{status(t,row.outcome,row.voicemail)}</span>
      {row.provider==='telnyx'&&<span>{row.recording?t.recording:t.noRecording}</span>}</div>
    <div><button type="button" onClick={()=>tools.openLead(row.leadId!)}>{t.openLead}<ArrowUpRight size={15}/></button></div>
  </li>
  if('returned' in row)return <li className="sr-grid">
    <div className="sr-stack"><Contact row={row} tools={tools}/><span>{t.missed} · {row.count}</span></div>
    <Direction row={row} tools={tools} missed/>
    <div className="sr-stack">{row.returned?<>
      <strong className="sr-good"><PhoneForwarded size={15}/> {operator(tools,row.returned.userId)}</strong>
      <bdi dir="ltr">{row.returned.provider==='telnyx'?'Telnyx':'VoiceMOM'} · {row.returned.line}</bdi>
      {row.returnLine&&<span data-return={row.returnLine}>{t[row.returnLine]}</span>}
      <span>{t.responseTime} · {callbackDelay(row.endedAt??row.at,row.returned.at,t)??'—'}</span>
      <span>{status(t,row.returned.outcome,row.returned.voicemail,row.returned.human)}</span>
      <CallTimes at={row.returned.at}/>
    </>:<strong className="sr-warn">{row.phone?t.unreturned:t.privateHint}</strong>}</div>
    <MissedActions tools={tools} row={row}/>
  </li>
  return <li className="sr-grid sr-incident"><Contact row={row} tools={tools}/><Direction row={row} tools={tools}/>
    <IncidentResult row={row} t={t}/>
  </li>
}

export function reviewGridLabels(t:ShiftCopy,view:ReviewSection) {
  return {
    forms:[t.metaForm,t.dayCounts,t.completeness,t.check],
    intake:[t.source,t.dayCounts,t.lastAccepted,t.check],landing:[t.campaign,t.variant,t.dayCounts,t.check],
    sources:[t.source,t.leads,t.completeness,t.check],leads:[t.contact,t.source,t.firstDial,t.check],
    notes:[t.contact,t.line,t.outcome,t.check],missed:[t.missedAt,t.line,t.returnCall,t.decision],
    incidents:[t.contact,t.line,t.outcome],
  }[view]
}
