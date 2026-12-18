'use client'

import { useEffect,useRef,useState } from 'react'
import { Route } from 'lucide-react'
import { shiftReviewPath,type ReviewEvent,type RouteCheck } from '../../lib/shift-review'
import { useI18n } from '../i18n'
import { jsonBody } from '../api'
import { shiftCopy,type ShiftCopy } from './shift-review-copy'
import { IncomingForLead } from './shift-incoming'
import { CallTimes } from './call-times'
import type { Api } from './types'
import './admin-shift-review.css'

function Count({title,value,max}:{title:string;value:number;max:number}){
  if(max===0)return <span>{title} · <bdi dir="ltr">{value}</bdi></span>
  return <span className={value>=max?'sr-warn':''}>{title} · <bdi dir="ltr">{value} / {max}</bdi></span>
}

function LimitDetails({result,t}:{result:RouteCheck;t:ShiftCopy}){
  const {locale}=useI18n()
  const {limits}=result
  if(!limits||result.attemptsToday===undefined||result.attempts14===undefined)return null
  const pinned=result.pinned?limits.lines.find(line=>line.number===result.line):null
  return <>
    <span>{limits.rotationOnly?(locale==='ru'?'Без лимита CRM':locale==='he'?'ללא הגבלת CRM':'No CRM limit'):limits.shared?t.sharedLead:t.splitLead}</span>
    <Count title={t.limitToday} value={result.attemptsToday} max={limits.dayLimit}/>
    <Count title={t.fortnight} value={result.attempts14} max={limits.fortnightLimit}/>
    {limits.telnyx14!==undefined&&limits.mom14!==undefined&&<span dir="ltr">Telnyx · {limits.telnyx14} / VoiceMOM · {limits.mom14}</span>}
    {limits.ordinaryReviewAt&&<><span>{t.contactReview}</span><CallTimes at={limits.ordinaryReviewAt}/></>}
    <span>{t.vmDays} · {result.voicemailDays}</span>
    {result.status==='limit_day'&&<><span>{t.customerReset}</span><CallTimes at={limits.customerResetAt}/></>}
    {!limits.rotationOnly&&pinned&&pinned.used>=pinned.limit&&<><span>{t.lineReset}</span><CallTimes at={limits.lineResetAt}/></>}
    {pinned?.hourlyResetAt&&pinned.used<pinned.limit&&<>
      <span>{t.reviewHour}</span>
      <CallTimes at={new Date(Math.ceil(Date.parse(pinned.hourlyResetAt)/60000)*60000).toISOString()}/>
    </>}
    {pinned?.pausedUntil&&<><span>{t.paused}</span><CallTimes at={pinned.pausedUntil}/></>}
    <details className="sr-line-detail">
      <summary>{t.lineDetail} · {limits.lines.length}</summary>
      {limits.lines.map(line=><div key={line.number}>
        <strong><bdi dir="ltr">{line.number}</bdi></strong>
        {pinned?.number===line.number&&<span>{t.pinned}</span>}
        <Count title={t.dayLimit+' (LA)'} value={line.used} max={line.limit}/>
        <Count title={t.lastHour} value={line.hourlyUsed} max={line.hourlyLimit}/>
        {line.pausedUntil&&<><span>{t.paused}</span><CallTimes at={line.pausedUntil}/></>}
        {line.pair&&<>
          <b>{t.pairTitle}</b>
          <Count title={t.limitToday} value={line.pair.today} max={line.pair.dayLimit}/>
          <Count title={t.fortnight} value={line.pair.fortnight} max={line.pair.fortnightLimit}/>
        </>}
      </div>)}
      <p>{t.customerZone} · <bdi dir="ltr">{limits.contactZone}</bdi></p>
    </details>
  </>
}

export function RoutePreview({row,api}:{row:Pick<ReviewEvent,'leadId'|'userId'|'projectId'>;api:Api}){
  const {locale}=useI18n()
  const t=shiftCopy(locale)
  const [result,update]=useState<RouteCheck|null>(null)
  const [busy,run]=useState(false),[error,setError]=useState(false)
  const controller=useRef<AbortController|null>(null)
  useEffect(()=>()=>controller.current?.abort(),[])
  if(!row.leadId)return null
  if(!row.userId)return <span>{t.reasons.no_agent}</span>
  async function preview(){
    controller.current?.abort()
    const ctl=new AbortController()
    controller.current=ctl
    run(true);setError(false)
    try{
      const value=await api<RouteCheck>(shiftReviewPath,{method:'POST',signal:ctl.signal,
        ...jsonBody({action:'route',leadId:row.leadId,agentId:row.userId,projectId:row.projectId})})
      if(!ctl.signal.aborted)update(value)
    }catch{if(!ctl.signal.aborted)setError(true)}
    finally{if(!ctl.signal.aborted)run(false)}
  }
  return <div className="sr-stack sr-route">
    <button type="button" className="lr-secondary" disabled={busy} aria-expanded={!!result}
      onClick={()=>result?update(null):void preview()}><Route size={15}/>{busy?t.reload:result?t.close:t.checkRoute}</button>
    {error&&<span role="alert">{t.error}</span>}
    {result&&<div role="status" className="sr-stack">
      <b className={result.status==='eligible'?'sr-good':'sr-warn'}>{t.reasons[result.status]??t.unknown}</b>
      {result.line&&<span>{result.pinned?t.pinned:t.line} · <bdi dir="ltr">{result.line}</bdi></span>}
      <LimitDetails result={result} t={t}/>
      <span>{t.refreshed}</span><CallTimes at={result.at}/><p>{t.routeHint}</p>
    </div>}
    {result?.line&&<IncomingForLead api={api} number={result.line} projectId={row.projectId} leadId={row.leadId}/>}
  </div>
}
