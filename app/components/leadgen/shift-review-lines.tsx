'use client'

import { ChevronRight } from 'lucide-react'
import type { ReviewLine,ReviewSummary } from '../../lib/shift-review'
import { IncomingRoutes } from './shift-incoming'
import type { Api } from './types'
import { CallTimes } from './call-times'
import { agentRows,named,remaining } from './shift-review-data'
import type { ShiftCopy } from './shift-review-copy'

type Props={data:ReviewSummary;t:ShiftCopy;selectAgent:(id:string)=>void}
function DailyUsage({line,t}:{line:ReviewLine;t:ShiftCopy}){
  const left=remaining(line)
  if(line.inboundOnly)return <span>{t.incomingOnly}</span>
  if(line.quota===null&&line.usage!==null)return <div className="sr-usage">
    <span>LA · {line.usage}</span>
    {line.hourlyUsed!==null&&<small>{t.lastHour} · {line.hourlyUsed}</small>}
    {line.pausedUntil&&<div className="sr-warn">{t.paused}<CallTimes at={line.pausedUntil}/></div>}
  </div>
  if(line.usage===null||line.quota===null||left===null)return <>—</>
  const hourly=line.hourlyUsed!==null&&line.hourlyLimit!==null
  return <div className="sr-usage">
    <div><bdi>{line.usage} / {line.quota}</bdi>
      <span className={left===0?'sr-warn':''}>{t.left} {left}</span></div>
    <progress aria-label={t.dayLimit+' · '+line.number} max={line.quota} value={Math.min(line.quota,line.usage)} data-full={!left}/>
    {line.pausedUntil&&<div className="sr-warn">{t.paused}<CallTimes at={line.pausedUntil}/></div>}
    {hourly&&<small className={line.hourlyUsed!>=line.hourlyLimit!?'sr-warn':''}>{t.lastHour} · <bdi>{line.hourlyUsed} / {line.hourlyLimit}</bdi></small>}
  </div>
}

function Agent({id,data,t,selectAgent}:Props&{id:string}) {
  const label=named(data.agents,id,t.unknown)
  if(!id||!data.agents.some(r=>r.id===id)||data.agentId===id)return <strong>{label}</strong>
  return <button type="button" onClick={()=>selectAgent(id)} className="sr-link">{label}<ChevronRight size={14}/></button>
}

export function LineResults(props:Props&{api:Api;byAgent:boolean;group:(active:boolean)=>void}) {
  const {data,t,byAgent,group}=props
  const headers=byAgent?[t.agent,t.pressed,t.sent,t.rejected,t.outbound,t.inbound,t.missed,t.human,t.pending]:
    [t.agent+' / '+t.line,t.outbound,t.dayLimit,t.inbound,t.missed,t.answered,t.human,t.voicemail,t.pending]
  const missing=data.signalsSince>=data.until
  return <>
    <div className="sr-line-switch">
      <div className="sr-segment" role="group" aria-label={t.views.lines}>
        <button type="button" aria-pressed={!byAgent} onClick={()=>group(false)}>{t.byLine}</button>
        <button type="button" aria-pressed={byAgent} onClick={()=>group(true)}>{t.byAgent}</button>
      </div>
      <IncomingRoutes key={data.generatedAt} data={data} api={props.api}/>
    </div>
    <div className="sr-scroll" role="region" aria-label={byAgent?t.byAgent:t.byLine} tabIndex={0}>
      <table className="sr-table" data-agents={byAgent}>
        <thead><tr>{headers.map(title=><th key={title} scope="col">{title}</th>)}</tr></thead>
        <tbody>{byAgent?agentRows(data).map(a=>{
          const values=[a.browser?.pressed,a.browser?.sent,a.browser?.blocked,a.outbound,data.telnyx?a.inbound:null,data.telnyx?a.missed:null,data.telnyx?a.human:null,a.pending]
          return <tr key={a.userId}>
            <th scope="row"><Agent {...props} id={a.userId}/></th>
            {values.map((n,i)=><td key={i} data-label={headers[i+1]}>{n??'—'}</td>)}
          </tr>
        }):data.lines.map(l=>{
          const tel=l.provider==='telnyx'
          return <tr key={JSON.stringify([l.userId,l.projectId,l.provider,l.number])}>
            <th scope="row"><div className="sr-stack">
              <Agent {...props} id={l.userId}/>
              <span><bdi dir="ltr">{l.number||'—'}</bdi> · {tel?'Telnyx':'VoiceMOM'}</span>
              <span>{named(data.desks,l.projectId)}{tel&&!l.assigned&&data.day===data.today?' · '+t.pastLine:''}</span>
            </div></th>
            <td data-label={t.outbound}><b>{l.outbound}</b></td>
            <td data-label={t.dayLimit} className="sr-quota"><DailyUsage line={l} t={t}/></td>
            {[tel?l.inbound:null,tel?l.missed:null,l.answered,tel?l.human:null,tel?l.voicemail:null,l.pending].map((value,i)=>
              <td data-label={headers[i+3]} key={i} className={value&&(i===1||i===5)?'sr-warn':''}>{value??'—'}</td>)}
          </tr>
        })}</tbody>
      </table>
    </div>
    {!(byAgent?agentRows(data).length:data.lines.length)&&<p className="sr-empty">{data.telnyx?t.empty:t.limited}</p>}
    <div className="sr-help"><p>{t.callHint}</p><p>{byAgent?t.pressHint:t.lineHint}</p>
      {byAgent&&missing&&<p>{t.oldSignals}</p>}</div>
  </>
}

export function BrowserIssues(props:Props) {
  const {t,data}=props
  const rows=data.signals.filter(r=>r.stage==='blocked')
  const headers=[t.agent,t.reason,t.total,t.observed,t.last]
  return <section className="sr-browser">
    <h2>{t.blockers}</h2><p>{t.pressHint}</p>
    {rows.length?<div className="sr-scroll" tabIndex={0} role="region" aria-label={t.blockers}>
      <table className="sr-table sr-issues">
        <thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(s=><tr key={JSON.stringify([s.userId,s.projectId,s.reason])}>
          <th scope="row"><Agent {...props} id={s.userId}/><small>{named(data.desks,s.projectId)}</small></th>
          <td data-label={t.reason}>{s.reason?t.reasons[s.reason]??t.unknown:t.unknown}</td>
          <td data-label={t.total}>{s.count}</td>
          <td data-label={t.observed}>{s.count-s.pressed}</td>
          <td data-label={t.last}><CallTimes at={s.lastAt}/></td>
        </tr>)}</tbody>
      </table>
    </div>:<p className="sr-empty">{t.empty}</p>}
  </section>
}
