'use client'

import { useEffect, useMemo, useState } from 'react'
import { PhoneIncoming, RefreshCw } from 'lucide-react'
import { garageCrew, garageHours, garagePlan, type GarageAgent } from '../../lib/garage-hours'
import { garageDesk } from '../../lib/garage-visit'
import type { InboundPreview } from '../../lib/inbound-preview'
import { reviewSlots } from '../../lib/shift-period'
import { shiftReviewPath, type ReviewSummary } from '../../lib/shift-review'
import { jsonBody } from '../api'
import { useI18n } from '../i18n'
import { CallTimes } from './call-times'
import { incomingText } from './shift-incoming-copy'
import { shiftCopy } from './shift-review-copy'
import { named } from './shift-review-data'
import type { Api } from './types'

function useCopy(){
  const {locale}=useI18n()
  return {t:shiftCopy(locale),c:incomingText(locale)}
}
function shiftHours(agent:GarageAgent){
  const {start,end}=garageHours[agent]
  return String(start).padStart(2,'0')+':00–'+end+':00 LA'
}

function Recipient({first,next,seconds}:{first:string|null;next:string|null;seconds:number}){
  const {c,t}=useCopy()
  if(!first)return <strong className="sr-warn">{c.none}</strong>
  return <div className="sr-destination">
    <span>{c.first} · <strong><bdi>{first}</bdi></strong></span>
    <span>{next?<>{c.next} · {c.after} {seconds} {t.sec} · <strong><bdi>{next}</bdi></strong></>:c.single}</span>
  </div>
}

function Timeline({value}:{value:InboundPreview}){
  const {c,t}=useCopy()
  const name=(id:string|null)=>id?value.names[id]??(value.garage?.earlyOperator.userId===id?c.early:value.garage?.lateOperator.userId===id?c.late:t.unknown):null
  return <div className="sr-coverage-plan" role="status">
    <CallTimes at={value.at}/>
    {value.kind==='unassigned'?<span className="sr-warn">{c.absent}</span>:<>
      <b>{value.kind==='landing'?c.site:value.kind==='callback'?c.callback:c.direct}</b>
      {value.previous&&<span>{c.previous} · <bdi>{name(value.previous)}</bdi></span>}
      {value.redirectedFrom&&value.redirectedFrom!==value.previous&&<span>{c.changed} · <bdi>{name(value.redirectedFrom)}</bdi></span>}
      <Recipient first={name(value.first)} next={name(value.next)} seconds={value.seconds}/>
      {value.garage?garageCrew.map(agent=>{
        const item=value.garage![agent]
        return <p key={agent}>
          <bdi>{name(item.userId)}</bdi> · <bdi dir="ltr">{shiftHours(agent)}</bdi> · {item.onShift?c.working:c.away}
          {!item.inHours&&<> · {c.notNow}</>}{!item.hasLine&&<> · {c.noLine}</>}
        </p>
      }):<p>{c.directNote}</p>}
    </>}
  </div>
}

type IncomingProps={api:Api;projectId:string;number:string;leadId?:string}
function Check({api,projectId,number,leadId}:IncomingProps){
  const {c,t}=useCopy()
  const [version,refresh]=useState(0)
  const [result,setResult]=useState<InboundPreview|'error'|null>(null)
  useEffect(()=>{
    const controller=new AbortController()
    const timeout=window.setTimeout(()=>{controller.abort();setResult('error')},10000)
    void api<InboundPreview>(shiftReviewPath,{method:'POST',signal:controller.signal,
      ...jsonBody({action:'incoming_preview',projectId,number,leadId})})
      .then(data=>{if(!controller.signal.aborted)setResult(data)})
      .catch(()=>{if(!controller.signal.aborted)setResult('error')})
      .finally(()=>window.clearTimeout(timeout))
    return ()=>{window.clearTimeout(timeout);controller.abort()}
  },[api,projectId,number,leadId,version])
  return <div className="sr-coverage-check">
    {!result?<span role="status">{t.reload}</span>:result==='error'?<p role="alert">{c.error}</p>:<Timeline value={result}/>}
    <p>{leadId?c.hintLead:c.hint}</p>
    {result&&<button type="button" onClick={()=>{setResult(null);refresh(n=>n+1)}}><RefreshCw size={15}/>{c.refresh}</button>}
  </div>
}

export function IncomingForLead(props:IncomingProps) {
  const {c}=useCopy()
  const [open,toggle]=useState(false)
  return <div className="sr-coverage-lead">
    <button type="button" aria-expanded={open} onClick={()=>toggle(!open)}><PhoneIncoming size={16}/>{c.lead}</button>
    {open&&<Check key={JSON.stringify([props.projectId,props.number,props.leadId])} {...props}/>}
  </div>
}

function Schedule({day}:{day:string}) {
  const {c}=useCopy()
  const slots=useMemo(()=>reviewSlots(day),[day])
  const [instant,choose]=useState(()=>slots.find(s=>s.label.startsWith('11:00'))?.start??slots[0].start)
  const [checked,select]=useState({earlyOperator:true,lateOperator:true})
  const shift=new Set(garageCrew.filter(agent=>checked[agent]))
  const when=new Date(instant)
  const label=(agent:GarageAgent|null)=>agent===null?null:agent==='earlyOperator'?c.early:c.late
  return <div className="sr-schedule">
    <p>{c.simulation}</p>
    <div className="sr-hypothesis">
      <label>{c.time} · <bdi dir="ltr">{day}</bdi>
        <select value={instant} dir="ltr" onChange={e=>choose(Number(e.target.value))}>
          {slots.map(s=><option key={s.start} value={s.start}>{s.label}</option>)}
        </select>
      </label>
      <fieldset><legend>{c.available}</legend>
        {garageCrew.map(agent=><label key={agent}>
          <input type="checkbox" checked={checked[agent]}
            onChange={e=>select({...checked,[agent]:e.target.checked})}/>
          {label(agent)} · <bdi dir="ltr">{shiftHours(agent)}</bdi>
        </label>)}
      </fieldset>
    </div>
    <div role="status" aria-label={c.summary}>
      <CallTimes at={when.toISOString()}/>
      <ul className="sr-plans">
        {[null,...garageCrew].map(agent=>{
          const plan=garagePlan(when,shift,agent,!agent,new Set(garageCrew),true)
          return <li key={agent??'site'}>
            <span>{agent?c.from+' · '+label(agent):c.site}</span>
            <Recipient first={label(plan.first)} next={label(plan.next)} seconds={plan.seconds}/>
          </li>
        })}
      </ul>
    </div>
  </div>
}

export function IncomingRoutes({api,data}:{api:Api;data:ReviewSummary}){
  const {c,t}=useCopy()
  const [open,toggle]=useState(false)
  const [lineId,pick]=useState('')
  const lines=data.lines.filter(l=>l.assigned&&l.provider==='telnyx')
  const line=lines.find(l=>l.number===lineId)??lines[0]
  const [scenario,test]=useState(false)
  const hasGarage=data.desks.some(d=>d.id===garageDesk&&(!data.projectId||data.projectId===d.id))
  if(!line&&!hasGarage)return null
  return <>
    <button type="button" className="sr-arrival" aria-expanded={open} onClick={()=>toggle(!open)}>
      <PhoneIncoming size={16}/>{line?c.title:c.scenario}
    </button>
    {open&&<section className="sr-arrival-body" aria-label={c.title}>
      {line&&hasGarage&&<div role="group" aria-label={c.title} className="sr-chips">
        <button type="button" aria-pressed={!scenario} onClick={()=>test(false)}>{c.now}</button>
        <button type="button" aria-pressed={scenario} onClick={()=>test(true)}>{c.scenario}</button>
      </div>}
      {hasGarage&&(scenario||!line)?<Schedule key={data.day} day={data.day}/>:line&&<>
        <label>{c.desk}
          <select value={line.number} onChange={e=>pick(e.target.value)}>
            {lines.map(l=><option value={l.number} key={l.number}>{l.number} · {named(data.desks,l.projectId,t.unknown)}</option>)}
          </select>
        </label>
        <Check key={line.number} api={api} projectId={line.projectId} number={line.number}/>
      </>}
    </section>}
  </>
}
