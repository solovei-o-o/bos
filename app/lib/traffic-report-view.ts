import type {TrafficDocument,TrafficEvent,TrafficSnapshot} from './traffic-reports'

export function financeSourceName(project:string,source:string) {
  return source===project||source.startsWith(project+' · ')?source:project+' · '+source
}

export const financeTimeZone = 'America/Los_Angeles'
export function financeDay(epochMs:number, timeZone=financeTimeZone) {
  return new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone}).format(epochMs)
}

// Selecting an event changes only the version being read. No write controls
// are available on an archived report, even during another user's edit.
export function reportView(doc:TrafficDocument,history:TrafficEvent[],selectedId?:string) {
  const requested=selectedId ? history.find(e=>e.kind==='published' && e.id===selectedId && e.reportId===doc.reportId) : undefined
  const archived=!!selectedId && (!!doc.pending || requested?.id!==doc.published?.id)
  const event=archived?requested:doc.pending?.data?doc.pending:doc.published
  const previous=event && history.find(e=>e.reportId===doc.reportId && e.kind==='published' && e.version===event.version-1)
  return {archived,event,previous}
}

const stamp=(from:string,to:string)=>{
  const years=from.slice(0,4)!==to.slice(0,4)
  const label=(d:string)=>d.slice(8,10)+'.'+d.slice(5,7)+(years?'.'+d.slice(0,4):'')
  if(from===to)return label(to)
  return (from.slice(0,7)===to.slice(0,7)?from.slice(8,10):label(from))+'–'+label(to)
}
const usd=(minor:number)=>(minor/100).toFixed(2).replace(/\.00$/,'')+'$'
const oneLine=(label:string)=>label.replace(/\s+/g,' ').trim()

// Copy only a published snapshot, never the mutable live totals for a cabinet.
// Use CRM leads as counted at submission, not the buyer's comparison column.
export function formatSubmittedReport(snapshot:TrafficSnapshot) {
  const byDesk=new Map<string,{name:string;spend:number;leads:number}>()
  for(const line of snapshot.lines) {
    const row=byDesk.get(line.projectId)??{name:oneLine(line.project),spend:0,leads:0}
    row.spend+=line.amountMinor
    row.leads+=line.received
    byDesk.set(line.projectId,row)
  }
  const when=stamp(snapshot.from,snapshot.to)
  const charges=snapshot.feeMinor+snapshot.setupMinor
  const header=['Agent '+oneLine(snapshot.fundingName)+' · '+when]
  if(snapshot.topupMinor)header.push('Top-up - '+usd(snapshot.topupMinor)+(snapshot.legacyTopupId?' (already recorded)':''))
  if(snapshot.feeMinor)header.push('Agent fee - '+usd(snapshot.feeMinor))
  if(snapshot.setupMinor)header.push('Setup and accounts - '+usd(snapshot.setupMinor))
  const rows=Array.from(byDesk.values(),row=>[
    row.name+' '+when,
    'Spend - '+usd(row.spend),
    'Leads - '+row.leads,
    'CPL - '+(row.leads?usd(Math.round(row.spend/row.leads)):'—'),
  ].join('\n'))
  const totals=[
    'Total ADS spend - '+usd(snapshot.spendMinor),
    'Agent tech + fee spend - '+usd(charges),
    'Available budget - '+usd(snapshot.balanceAfterMinor),
  ]
  return [header.join('\n'),...rows,totals.join('\n')].join('\n\n')
}
