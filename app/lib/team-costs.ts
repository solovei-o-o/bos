import {dayOffset,units} from './team.ts'

export type DailyCost={id:string;day:string;spend:number;revenue:number|null;revision:number}
type Campaign={id:string;name:string}
export const uploadLimit=250
const headers=['campaign_id','campaign','date_utc','spend_usd','payout_usd','revision']
const key=(r:{id:string;day:string})=>r.id+'/'+r.day
export function costSheet(campaigns:Campaign[],costs:DailyCost[],from:string,to:string){
  const existing=new Map(costs.map(c=>[key(c),c]))
  const data=[headers]
  for(const campaign of campaigns){
    for(let day=from;day<=to;day=dayOffset(day,1)){
      const row=existing.get(campaign.id+'/'+day)
      data.push([campaign.id,campaign.name.replace(/[\r\n]+/g,' '),day,row?(row.spend/100).toFixed(2):'',
        row?.revenue!=null?(row.revenue/100).toFixed(2):'',String(row?.revision??0)])
    }
  }
  return data
}
// This template allows doubled quotes and quoted delimiters, one physical line
// per record. Campaign names are comments. Only a scoped CID can key a write.
function columns(line:string,separator:string){
  const cells:string[]=[]
  let value='',quoted=false,closed=false
  for(let i=0;i<line.length;i++){
    const c=line[i]
    if(c==='"'){
      if(quoted&&line[i+1]==='"'){value+=c;i++}
      else if(quoted){quoted=false;closed=true}
      else if(!value&&!closed)quoted=true
      else return []
    }else if(!quoted&&c===separator){cells.push(value.trim());value='';closed=false}
    else if(closed&&c.trim())return []
    else value+=c
  }
  return quoted?[]:[...cells,value.trim()]
}
export function readCosts(csv:string,campaigns:Campaign[],costs:DailyCost[],from:string,to:string){
  const lines=csv.trim().split(/\r\n?|\n/)
  const separator=[',',';','\t'].find(c=>columns(lines[0],c).join('|')===headers.join('|'))
  if(!separator)throw Error('Use the original template with all six headers.')
  const existing=new Map(costs.map(c=>[key(c),c]))
  const permitted=new Set(campaigns.map(c=>c.id))
  const rows:DailyCost[]=[],seen=new Set<string>()
  const cents=(v:string,line:number)=>{
    const amount=units(v,'USD')
    if(amount==null||Number(amount)>100_000_000_000)throw Error('Row '+line+' · Enter a non-negative USD amount with at most two decimal places.')
    return Number(amount)
  }
  for(let i=1;i<lines.length;i++){
    if(!lines[i].trim())continue
    const fields=columns(lines[i],separator)
    const [id,,day,spend,payout,revision]=fields
    const prefix='Row '+(i+1)+' · '
    if(fields.length!==headers.length)throw Error(prefix+'Check the six columns.')
    if(!permitted.has(id))throw Error(prefix+'Choose a campaign in the current report.')
    if(!/^\d{4}-\d\d-\d\d$/.test(day)||day<from||day>to||!Number.isFinite(Date.parse(day))||dayOffset(day,0)!==day)
      throw Error(prefix+'Use an ISO date in the selected UTC range.')
    const k=id+'/'+day,old=existing.get(k)
    if(seen.has(k))throw Error(prefix+'This campaign and date appear twice.')
    seen.add(k)
    if(!spend&&!payout)continue
    const row={id,day,spend:cents(spend,i+1),revenue:payout?cents(payout,i+1):null,revision:old?.revision??0}
    if(old?.spend===row.spend&&old.revenue===row.revenue)continue
    if(revision!==String(row.revision))throw Error(prefix+'Amounts changed since export. Download a new template.')
    rows.push(row)
    if(rows.length>uploadLimit)throw Error('Import up to '+uploadLimit+' changed rows at once.')
  }
  if(!rows.length)throw Error('No changed amounts found.')
  return rows
}
