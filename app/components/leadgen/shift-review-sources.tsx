'use client'

import { ArrowUpRight } from 'lucide-react'
import { variantNames } from '../../lib/garage-campaigns'
import type { FormStatus,IntakeStatus,LandingStatus,ReviewQuery,SourceDelivery } from '../../lib/shift-review'
import { CallTimes } from './call-times'
import type { ShiftCopy } from './shift-review-copy'

export type SourceChoice = Pick<ReviewQuery,'campaign'|'formId'|'landing'> & {sourceId:string;label:string}
type SourceRow=FormStatus|IntakeStatus|LandingStatus|SourceDelivery
type Choice=(item:SourceChoice)=>void

function drill(row:SourceRow):SourceChoice {
  if('requiresAnswers' in row)return {sourceId:row.id,formId:row.formId,label:row.formName||row.formId}
  if('keyActive' in row)return {sourceId:row.id,label:row.source}
  if('variant' in row)return {sourceId:row.sourceId,label:row.campaign,landing:{id:row.id,variant:row.variant}}
  return {sourceId:row.id,campaign:row.campaign,formId:row.formId,label:row.campaign||row.source}
}

function SeeLeads({row,t,choose}:{row:SourceRow;t:ShiftCopy;choose:Choice}){
  if(!row.count)return null
  const item=drill(row)
  return <button type="button" onClick={()=>choose(item)} aria-label={t.leads+' · '+item.label+' · '+row.count}>
    {t.leads}<ArrowUpRight size={15}/>
  </button>
}

function ReceiptCount({row,t}:{row:IntakeStatus|LandingStatus;t:ShiftCopy}){
  return <div className="sr-stack">
    <strong>{t.leads} · {row.count}</strong>
    {row.count>0&&<>
      <span className={row.phones<row.count?'sr-warn':''}>{t.hasPhone} · <b>{row.phones}</b></span>
      <span className={row.answers<row.count?'sr-warn':''}>{t.withAnswers} · <b>{row.answers}</b></span>
    </>}
    {'tests' in row&&<span>{t.tests} · {row.tests}</span>}
    {row.lastAt&&<><span>{t.lastNew}</span><CallTimes at={row.lastAt}/></>}
  </div>
}

function CheckIntake({row,t}:{row:IntakeStatus;t:ShiftCopy}){
  const code=row.unresolved?row.errorCode:null
  const tip=code&&code!=='unknown'?t.rejection[code]??t.rejection.source:t.noReceipt
  return <div className="sr-stack">
    {row.errorAt?<><strong className={row.unresolved?'sr-warn':'sr-good'}>{row.unresolved?t.needsReview:t.resolved}</strong>
      <span>{t.lastIssue}</span>
      {row.errorCode&&row.errorCode!=='unknown'&&<bdi dir="ltr" className="sr-error-code">{row.errorCode}</bdi>}
      <CallTimes at={row.errorAt}/>
    </>:!row.count&&<span>{t.noNew}</span>}
    {(!!row.unresolved||!row.count)&&<details className="sr-advice">
      <summary>{t.nextCheck}</summary><p>{tip}</p>
    </details>}
  </div>
}

export function SourceResult({row,t,project,choose,telnyx}:{
  row:SourceRow;t:ShiftCopy;project:string;choose:Choice;telnyx:boolean
}){
  const leads=<SeeLeads row={row} t={t} choose={choose}/>
  if('requiresAnswers' in row)return <li className="sr-grid sr-source">
    <div className="sr-stack">
      <strong>{row.formName||t.metaForm}</strong><bdi dir="ltr">{row.formId}</bdi>
      <span>{project} · {row.source}</span>
      {!row.active&&<span className="sr-warn">{t.inactiveSource}</span>}
    </div>
    <div className="sr-stack">
      <strong>{t.leads} · {row.count}</strong><span>{t.tests} · {row.tests}</span>
      {row.lastAt&&<CallTimes at={row.lastAt}/>}
    </div>
    <div className="sr-stack">
      {row.count>0?<><span className={row.phones<row.count?'sr-warn':''}>{t.hasPhone} · <b>{row.phones}</b></span>
        {row.requiresAnswers===0&&!row.answers?<span>{t.formOptional}</span>:
          <span className={row.requiresAnswers&&row.answers<row.count?'sr-warn':''}>{t.withAnswers} · <b>{row.answers}</b></span>}
      </>:<span>{t.noNew}</span>}
      {row.requiresAnswers===null&&<span>{t.formUnknown}</span>}
    </div>
    <div>{row.count>0?leads:<details className="sr-advice"><summary>{t.nextCheck}</summary><p>{t.noReceipt}</p></details>}</div>
  </li>
  if('keyActive' in row)return <li className="sr-grid sr-source">
    <div className="sr-stack">
      <strong>{row.source}</strong><span>{project}</span>
      {!row.active&&<span className="sr-warn">{t.inactiveSource}</span>}
      <span>{t.intakeKey} · {row.keyActive===null?t.keyAbsent:row.keyActive?t.keyEnabled:t.keyStopped}</span>
    </div>
    <ReceiptCount row={row} t={t}/>
    <div className="sr-stack">
      <strong>{t.lastAccepted}</strong>
      {row.acceptedAt?<CallTimes at={row.acceptedAt}/>:<span>{t.notObserved}</span>}
    </div>
    <div className="sr-stack"><CheckIntake row={row} t={t}/>{leads}</div>
  </li>
  if('variant' in row){
    const variant=row.variant&&Object.hasOwn(variantNames,row.variant)?variantNames[row.variant as keyof typeof variantNames]:t.unattributed
    return <li className="sr-grid sr-source">
      <div className="sr-stack">
        <strong>{row.campaign}</strong><span>{project} · {row.source}</span><bdi dir="ltr">{row.hostname}</bdi>
        {row.archivedAt&&<span>{t.archived}</span>}
      </div>
      <div className="sr-stack">
        <strong className={row.variant?'':'sr-warn'}>{variant}</strong>
        <span>{t.visits} · <b>{row.visits||row.fullDay?row.visits:'—'}</b></span>
        {row.lastVisit&&<><span>{t.lastVisit}</span><CallTimes at={row.lastVisit}/></>}
        {!row.fullDay&&<><span className="sr-warn">{t.partialVisits}</span>
          {row.coverageSince&&<><span>{t.trackedSince}</span><CallTimes at={row.coverageSince}/></>}</>}
      </div>
      <ReceiptCount row={row} t={t}/>
      <div>{leads}</div>
    </li>
  }
  return <li className="sr-grid sr-source">
    <div className="sr-stack">
      <strong>{row.source}</strong><span>{project}</span>
      <span>{row.campaign||'—'}</span>
      {row.formId&&<span>{row.formName||t.metaForm} · <bdi dir="ltr">{row.formId}</bdi></span>}
    </div>
    <div className="sr-stack"><span>{t.leads} · <b>{row.count}</b></span><span>{t.tests} · {row.tests}</span>
      {telnyx&&<span>{t.hasDial} · {row.withCall}</span>}</div>
    <div className="sr-stack"><span>{t.hasPhone} · <b>{row.withPhone}</b></span>
      <span>{t.withAnswers} · <b>{row.withAnswers}</b></span>
      {row.lastAt&&<CallTimes at={row.lastAt}/>}
    </div>
    <div>{leads}</div>
  </li>
}
