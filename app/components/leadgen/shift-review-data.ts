import type { LineActivity,ReviewLine,ReviewSummary,ReviewSignal,NamedItem } from '../../lib/shift-review'
import { reviewRange } from '../../lib/shift-period'
import type { ShiftCopy } from './shift-review-copy'

export const named=(items:NamedItem[],id:string|null,missing='—')=>items.find(item=>item.id===id)?.name??missing

export function elapsed(start:string,end:string|null){
  if(!end)return null
  const ms=Date.parse(end)-Date.parse(start)
  return Number.isFinite(ms)&&ms>=0?Math.round(ms/1000):null
}

// Report actual elapsed time across midnight, clock changes and desk handoffs.
export function callbackDelay(start:string,end:string,t:ShiftCopy){
  const seconds=elapsed(start,end)
  if(seconds===null)return null
  if(seconds<60)return seconds+' '+t.sec
  const minutes=Math.floor(seconds/60)
  return (minutes>=60?Math.floor(minutes/60)+' '+t.hr+' ':'')+(minutes%60)+' '+t.minute
}

export function totals(rows:LineActivity[]){
  return rows.reduce((r,l)=>({
    outbound:r.outbound+l.outbound,answered:r.answered+l.answered,inbound:r.inbound+l.inbound,
    human:r.human+l.human,voicemail:r.voicemail+l.voicemail,missed:r.missed+l.missed,pending:r.pending+l.pending,
  }),{outbound:0,answered:0,inbound:0,human:0,voicemail:0,missed:0,pending:0})
}
export function browserTotals(rows:ReviewSignal[]){
  const stage=(key:string)=>rows.reduce((n,r)=>n+(r.stage===key?r.count:0),0)
  return {pressed:rows.reduce((n,r)=>n+r.pressed,0),sent:stage('sip_sent'),blocked:stage('blocked'),
    observed:rows.reduce((n,r)=>n+(r.stage==='blocked'?r.count-r.pressed:0),0),fallback:stage('fallback')}
}

export function agentRows(data:ReviewSummary) {
  const keys=new Set([...data.lines,...data.signals].map(row=>row.userId))
  return [...keys].map(userId=>{
    const activity=data.lines.filter(row=>row.userId===userId)
    const signals=data.signals.filter(row=>row.userId===userId)
    return {userId,...totals(activity),browser:signals.length?browserTotals(signals):null}
  }).sort((a,b)=>b.outbound-a.outbound||b.inbound-a.inbound||a.userId.localeCompare(b.userId))
}
export const remaining=(l:ReviewLine)=>l.usage===null||l.quota===null||l.inboundOnly?null:Math.max(0,l.quota-l.usage)
export function hasAnyData(data:ReviewSummary) {
  return Boolean(data.totals.leads||data.totals.tests||data.signals.length||data.totals.incidents||
    data.lines.some(row=>row.inbound||row.outbound||row.pending))
}

function compact(value:string){return value.replace(/[\r\n\t]+/gu,' ').trim()}
export function shiftReport(data:ReviewSummary,t:ShiftCopy){
  if(!data.telnyx)return t.unavailable
  if(!hasAnyData(data))return t.empty
  const a=totals(data.lines),s=data.totals,b=browserTotals(data.signals)
  const range=data.period?reviewRange(data):null
  const first=[range?'LA '+range.la+' · '+t.kyiv+' '+range.kyiv:data.day+' LA',data.projectId&&named(data.desks,data.projectId),data.agentId&&named(data.agents,data.agentId)]
  const rows=[
    first.filter(Boolean).join(' · '),
    t.leads+' '+s.leads+' · '+t.hasDial+' '+(s.leads-s.withoutCall)+' · '+t.untouched+' '+s.withoutCall,
    t.outbound+' '+a.outbound+' · '+t.inbound+' '+a.inbound+' · '+t.human+' '+a.human+' (Telnyx)',
    t.views.missed+' '+a.missed+' · '+t.unreturned+' '+s.unreturned+' · '+t.private+' '+s.unknown,
    ...(s.sameLine||s.otherLine||s.unverifiedLine?[t.returnCall+' · '+t.sameLine+' '+s.sameLine+' · '+t.otherLine+' '+s.otherLine+
      (s.unverifiedLine?' · '+t.unverifiedLine+' '+s.unverifiedLine:'')]:[]),
    t.issues+' '+s.incidents+' · '+t.pending+' '+a.pending+' · '+t.views.notes+' '+s.notes,
    ...(data.signals.length?[t.pressed+' '+b.pressed+' · '+t.sent+' '+b.sent+' · '+t.blockers+' '+b.blocked]:[]),
    ...agentRows(data).filter(r=>r.outbound||r.inbound||r.pending||r.browser).map(row=>
      named(data.agents,row.userId,t.unknown)+' · '+t.outbound+' '+row.outbound+' · '+t.missed+' '+row.missed),
    ...data.lines.filter(r=>r.outbound||r.inbound||r.pending).map(r=>{
      const used=r.usage!==null&&r.quota!==null&&!r.inboundOnly?' · '+t.dayLimit+' '+r.usage+'/'+r.quota:''
      return named(data.agents,r.userId,t.unknown)+' · '+(r.provider==='telnyx'?'Telnyx':'VoiceMOM')+' '+(r.number||'—')+
        ' · '+t.outbound+' '+r.outbound+used
    }),
  ]
  return rows.map(compact).join('\n')
}

// Quote every cell and neutralize spreadsheet formulas including leading spaces,
// line breaks and a plus sign on an E.164 number.
export function reportCell(value:string|number|null) {
  const text=compact(String(value??'')).replace(/^([=+@\-])/u,"'$1")
  return '"'+text.replaceAll('"','""')+'"'
}

export function linesCsv(data:ReviewSummary,t:ShiftCopy) {
  if(!data.telnyx)throw new Error('Incomplete report')
  const range=data.period?reviewRange(data):null
  const rows=[
    [t.date,t.desk,t.agent,'Telnyx / VoiceMOM',t.line,t.outbound,t.inbound,t.missed,t.answered,t.human+' (Telnyx)',
      t.voicemail+' (Telnyx)',t.pending,t.billed,t.limit,t.left,t.lastHour,...(range?[t.period,t.kyiv]:[])],
    ...data.lines.map(l=>[data.day,named(data.desks,l.projectId),named(data.agents,l.userId),
      l.provider==='telnyx'?'Telnyx':'VoiceMOM',l.number,l.outbound,l.inbound,l.missed,l.answered,
      l.provider==='telnyx'?l.human:null,l.provider==='telnyx'?l.voicemail:null,l.pending,l.usage,
      l.inboundOnly?null:l.quota,remaining(l),l.hourlyUsed,...(range?[range.la,range.kyiv]:[])]),
  ]
  return '\uFEFF'+rows.map(r=>r.map(reportCell).join(',')).join('\r\n')+'\r\n'
}
