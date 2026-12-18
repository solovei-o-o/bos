import {aduPartnerDesk} from '../lib/adu-partner.ts'
import {garageDesk} from '../lib/garage-visit.ts'
import {reportSchema,type SaleReport} from './sales-close.ts'

const amounts=/^(?:USD\s*|\$\s*)?((?:[1-9]\d{0,8}|[1-9]\d{0,2}(?:,\d{3})+|0)(?:[.,]\d{1,2})?)\s*(?:USD|\$)?\s*(cash|card|check|zelle|transfer|venmo|other)?$/i
function usd(raw:string){
  const found=amounts.exec(raw.trim())
  if(!found)return null
  const digits=found[1].replace(/,(?=\d{3}(?:,|\.|$))/g,'').replace(',','.')
  const [whole,fract='']=digits.split('.')
  return {minor:Number(whole)*100+Number(fract.padEnd(2,'0')),method:found[2]?.toLowerCase()??null}
}

// Extract labelled lines, never an address, date, arbitrary phone-like digits
// or a price mentioned in customer notes. One report per message.
export function parseSaleReport(text:string){
  if(text.length>4096)return null
  const lines=text.replace(/[\u00a0\u202f]/g,' ').split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
  const command=/^\/sold(?:@\w+)?\s+#?([1-9]\d{5,13})(?:\s+(.+))?$/i.exec(lines[0]??'')
  if(command)lines.splice(0,1,'ID: '+command[1],...command[2]?['Total: '+command[2]]:[])
  const find=(pattern:RegExp)=>lines.filter(line=>pattern.test(line))
  const ids=find(/^(?:(?:client|customer)\s+)?ID\b|^#\d/i)
  const totals=find(/^total\b/i),parts=find(/^(?:no parts\b|parts\b)/i),desks=find(/^desk\b/i)
  const phones=find(/^(?:ph|phone)\s*[:#]|^\+?1[\d ().-]{10,22}$/i)
  if(ids.length>1||phones.length>1||totals.length!==1||parts.length>1||desks.length>1)return null
  const id=ids.length?/^(?:(?:(?:client|customer)\s+)?ID\s*[:#]?\s*#?|#)([1-9]\d{5,13})$/i.exec(ids[0])?.[1]:null
  const digits=phones[0]?.replace(/^(?:ph|phone)\s*[:#]\s*/i,'')
  if(digits&&!/^\+?[\d ().-]+$/.test(digits))return null
  const phone=digits?.replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'')
  if((ids.length&&!id)||(phones.length&&!/^[2-9]\d{9}$/.test(phone??''))||(!id&&!phone))return null
  const desk=desks[0]?.replace(/^desk\s*:?\s*/i,'').toLowerCase()
  const projectId=desk==='adu'?aduPartnerDesk:desk==='gd'||desk==='garage doors'?garageDesk:null
  if(desks.length&&!projectId)return null
  const price=usd(totals[0].replace(/^total\s*:?\s*/i,''))
  if(!price||!price.minor)return null
  const part=parts.length ? (/^no parts\.?$/i.test(parts[0])?{minor:0}:usd(parts[0].replace(/^parts\s*:?\s*/i,''))):null
  if(parts.length&&!part)return null
  // Only short, plain descriptions after Total reach the private admin view.
  const after=lines.slice(lines.indexOf(totals[0])+1)
  const work=after.filter(s=>s!==parts[0]&&!/[:@\/+\d$#]|\b(?:phone|notes|address|appt|ph|https?)\b/i.test(s))
  const parsed=reportSchema.safeParse({totalMinor:price.minor,payment:price.method,partsMinor:part?.minor??null,
    workReport:work.join('\n').slice(0,600)||null})
  if(!parsed.success)return null
  return {customer:id?Number(id):null,phone:phone?'+1'+phone:null,projectId,report:parsed.data as SaleReport}
}
