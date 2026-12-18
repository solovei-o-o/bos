export type CampaignMetrics={
  id:string;name:string;visits:number;submitted:number;confirmed:number;confirmedFromSubmitted:number
}
type Cost={id:string;day:string;spend:number;revenue:number|null}
export const daysInRange=(from:string,to:string)=>1+(Date.parse(to)-Date.parse(from))/86400000
export const ratio=(x:number,y:number)=>y?100*x/y:null

// A confirmed lead belongs to its submission cohort even if called later.
// Spend and payout are reported per campaign per UTC day, in integer US cents.
export function analyzePeriod(range:{startDate:string;endDate:string;campaigns:CampaignMetrics[]},costs:Cost[]){
  const {startDate:from,endDate:to,campaigns}=range
  const days=daysInRange(from,to)
  const values=new Map<string,Cost[]>()
  for(const c of costs){
    if(c.day<from||c.day>to)continue
    const group=values.get(c.id)??[]
    group.push(c)
    values.set(c.id,group)
  }
  return campaigns.map(c=>{
    const rows=values.get(c.id)??[]
    const spend=rows.length===days?rows.reduce((v,r)=>v+r.spend,0):null
    const revenue=rows.length===days&&rows.every(r=>r.revenue!==null)?rows.reduce((v,r)=>v+r.revenue!,0):null
    const profit=spend!==null&&revenue!==null?revenue-spend:null
    return {...c,costDays:rows.length,days,spend,revenue,profit,
      cpl:spend!==null&&c.submitted?spend/c.submitted:null,
      cpa:spend!==null&&c.confirmedFromSubmitted?spend/c.confirmedFromSubmitted:null,
      conversion:ratio(c.submitted,c.visits),approval:ratio(c.confirmedFromSubmitted,c.submitted),
      roi:profit!==null&&spend?ratio(profit,spend):null,
      epc:revenue!==null&&c.visits?revenue/c.visits:null}
  })
}
export type Breakdown=ReturnType<typeof analyzePeriod>[number]
export function counts(rows:CampaignMetrics[]){
  return rows.reduce((a,c)=>({visits:a.visits+c.visits,submitted:a.submitted+c.submitted,
    qualified:a.qualified+c.confirmedFromSubmitted}),{visits:0,submitted:0,qualified:0})
}

export type TrafficHour={start:string;visits:number;submitted:number;qualified:number}
export const weekDays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'] as const
export const zones={'UTC':'UTC','America/Los_Angeles':'Los Angeles','America/Chicago':'Chicago','America/New_York':'New York','Europe/Kyiv':'Kyiv'} as const
export type Zone=keyof typeof zones
type Hours={startDate:string;endDate:string;coverageStartedAt:string;asOf?:string;hourly?:TrafficHour[]}

// Scope stays the selected UTC period. Localize each captured hour individually
// so skipped or repeated daylight-saving hours are represented accurately.
export function byHour(data:Hours,zone:Zone){
  const cells=Array.from({length:7*24},(_,i)=>({
    weekday:weekDays[Math.floor(i/24)],hour:i%24,observed:0,visits:0,submitted:0,qualified:0,
  }))
  const clock=new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short',hour:'2-digit',hourCycle:'h23'})
  const rows=new Map(data.hourly?.map(row=>[Date.parse(row.start),row]))
  const covered=Date.parse(data.coverageStartedAt),now=Date.parse(data.asOf??data.coverageStartedAt)
  const end=Date.parse(data.endDate)+86400000
  for(let t=Date.parse(data.startDate);t<end;t+=3600000){
    const row=rows.get(t)
    if(!row&&(t+3600000<=covered||t>now))continue
    const parts=clock.formatToParts(t)
    const day=weekDays.findIndex(d=>d===parts.find(p=>p.type==='weekday')?.value)
    const hour=Number(parts.find(p=>p.type==='hour')?.value)
    const cell=cells[day*24+hour]
    cell.observed++
    if(row){cell.visits+=row.visits;cell.submitted+=row.submitted;cell.qualified+=row.qualified}
  }
  return cells
}
