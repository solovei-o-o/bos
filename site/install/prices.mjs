// Rates are in USD. BitLaunch returns thousandths of a dollar per hour.
// The reference is public plan data only. /api/options replaces it as soon
// as the owner has selected a server from the actual account catalogue.
export const referenceVPS=Object.freeze({
  provider:'BitLaunch',name:'Nibble-4096',cpu:2,ram:4096,disk:100,hourly:78,monthly:52,
  asOf:'2026-12-30T07:56:11Z'
})
import {diskFor} from '../../engine/runtime/x/catalog.mjs'
export const cpuPlans={
  '4b':{...referenceVPS,name:'Nibble-8192',ram:8192,cpu:4,disk:150,hourly:156,monthly:104},
  '9b':{...referenceVPS,name:'Nibble-16384',ram:16384,cpu:6,disk:300,hourly:310,monthly:208}
}
export const gpuDisk=diskFor('35b'),quoteTTL=120
export const hour=3600000,windowHours=720
export const scenarios=['auto','work','month','trial']
export const pauseChoices=Object.freeze([2,5,10,15,30])
export const defaults=Object.freeze({
  scenario:'auto',work:176,down:30,up:1,idle:null,calendar:false,weeks:false,
  onDays:null,sessions:12,active:5,pause:5,warm:1,initial:10
})
export const limits={
  down:[0,100000],up:[0,100000],work:[1,719],idle:[0,10000],
  onDays:[0,30],sessions:[0,480],active:[0.1,1440],warm:[0,120],initial:[0,1440]
}
export const durationFor=({scenario,weeks})=>scenario==='trial'?2:weeks?672:windowHours
export const daysFor=({weeks,onDays})=>Math.min(onDays??(weeks?20:22),weeks?28:30)

// One session spans the team's first approved request through the final
// response, including short gaps and overlapping turns. Only an actual
// stop creates another session. Provider loading before active is excluded.
// Use tenths of a minute for short turns. Cap each day separately
// so a very busy day cannot use time from days without any requests.
export function autoUsage(input){
  const days=daysFor(input)
  const {sessions,active,pause,warm,initial}=input
  const starts=days*sessions
  const perDay=sessions*Math.round((active+warm+pause)*10)
  const first=starts?Math.round(initial*10):0
  const raw=days*perDay+first
  const used=days*Math.min(14400,perDay)+Math.min(first,Math.max(0,14400-perDay))
  return {days,starts,minutes:used/10,capped:used<raw,active:starts*active,waiting:starts*pause,loading:starts*warm+first/10}
}
export const hoursFor=i=>i.scenario==='auto'?autoUsage(i).minutes/60:
  i.scenario==='work'?Math.min(i.work,durationFor(i)-1):durationFor(i)
export function horizon(weeks,work){
  return {weeks,work:work===176||work===160?weeks?160:176:Math.min(work,weeks?671:719)}
}

// One documented example per term for use when the public API is offline.
// These are *historical* rates. No availability, region or live ID is implied.
export const examples={
  at:Date.parse('2026-12-29T20:47:08Z'),
  offers:[
    {gpu:'RTX 5000Ada',ram:32760,hourly:.4377777777777778,storage:2/15,down:1/768,up:1/768},
    {gpu:'RTX 5090',ram:32607,hourly:.4111111111111111,storage:2/15,down:1/192,up:1/192,trialOnly:true}
  ]
}

// Normalized public sample. Do not retain IDs or imply availability.
const fallback={
  "4b": {
    "at": 1798644878857,
    "offers": [
      {
        "gpu": "RTX 3060 laptop",
        "ram": 12288,
        "hourly": 0.08148148148148147,
        "storage": 0.2666666666666666,
        "down": 0.013333333333333334,
        "up": 0.013333333333333334
      }
    ]
  },
  "9b": {
    "at": 1798644879770,
    "offers": [
      {
        "gpu": "RTX 3060",
        "ram": 12288,
        "hourly": 0.07081481481481482,
        "storage": 0.2666666666666666,
        "down": 0.0026041666666666665,
        "up": 0.005208333333333333
      }
    ]
  }
}
export const examplesFor=model=>fallback[model]??examples
export const downloadFor=model=>model==='35b'?30:model==='9b'?14:11

export function officeBill(plan,hours,at,calendar){
  const rate=plan.hourly/1000
  if(calendar)return Math.min(plan.monthly,rate*hours)
  // 720 hours can intersect three UTC calendar months (e.g. Jan, Feb, Mar).
  let total=0,left=hours,cursor=at
  while(left>0){
    const start=new Date(cursor)
    const next=Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,1)
    const part=Math.min(left,Math.ceil((next-cursor)/hour))
    total+=Math.min(plan.monthly,part*rate)
    left-=part
    cursor+=part*hour
  }
  return total
}

export function estimate(plan,gpu,inputs,at){
  const {down,up,calendar}=inputs
  const run=hoursFor(inputs),span=durationFor(inputs)
  const office=officeBill(plan,span,at,calendar)
  const capped=officeBill(plan,span,at,true)
  // Vast's dph_total already includes allocated_storage while the GPU runs.
  // The actual stopped-disk rate can differ. The owner can override the proxy.
  const compute=run*gpu.hourly
  const idleRate=inputs.idle??gpu.storage
  const disk=diskFor(inputs.model??'35b')
  const idle=(span-run)*disk*idleRate/windowHours
  // No model download or traffic for a brand new office with zero starts.
  const traffic=run?down*gpu.down+up*gpu.up:0
  const total=office+compute+idle+traffic
  // Compare the same physical offer, term, VPS cap and traffic assumptions.
  const full=office+span*gpu.hourly+traffic
  return {total,office,capped,compute,idle,idleRate,traffic,run,span,full,disk}
}

export const priceKey=g=>JSON.stringify([g.gpu,g.region,g.ram,g.hourly,g.storage,g.down,g.up])
export function compare(plan,market,inputs,at){
  const groups=new Map(),span=durationFor(inputs)
  let short=0,unusual=0
  for(const gpu of market.offers){
    // Avoid recommending mining boards or non-standard 32/48 GB conversions.
    if(/^CMP\b/i.test(gpu.gpu)||gpu.ram>=32000&&/^(?:GTX|RTX)[ -]?(?:30[789]0|40[789]0|50[678]0)/i.test(gpu.gpu)){
      unusual++
      continue
    }
    const available=gpu.ends?Math.floor((gpu.ends-at)/hour):null
    if(available!==null?available<span:gpu.trialOnly&&span>2){short++;continue}
    const key=priceKey(gpu)
    const previous=groups.get(key)
    if(previous&&previous.available>=available)continue
    groups.set(key,{...gpu,key,available,...estimate(plan,gpu,inputs,at)})
  }
  const rows=[...groups.values()].sort((a,b)=>a.total-b.total||b.available-a.available||b.ram-a.ram)
  const additional=market.additional?.length?compare(plan,{offers:market.additional},inputs,at).rows
    .filter(r=>!groups.has(r.key)).map(r=>({...r,marketOnly:true})):[]
  return {rows,short,unusual,additional}
}
