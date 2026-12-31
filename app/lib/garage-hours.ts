import {clientZone} from './callback-time.ts'

export const garageHours={
  earlyOperator:{start:8,end:16},
  lateOperator:{start:11,end:19},
} as const
export type GarageAgent=keyof typeof garageHours
export const garageCrew:readonly GarageAgent[]=['earlyOperator','lateOperator']
const localHour=new Intl.DateTimeFormat('en-US',{timeZone:clientZone,hour:'numeric',hourCycle:'h23'})

export function withinGarageHours(now:Date,agent:GarageAgent) {
  const hour=Number(localHour.format(now))
  return hour>=garageHours[agent].start&&hour<garageHours[agent].end
}

export function garageInboundOrder(now: Date, onShift: ReadonlySet<GarageAgent>, lastCaller: GarageAgent|null) {
  const available=(['lateOperator','earlyOperator'] as const).filter(agent=>onShift.has(agent)&&withinGarageHours(now,agent))
  if(lastCaller)return available.includes(lastCaller)?[lastCaller]:available.slice(0,1)
  return available
}

export const transferAfter=20
type Plan={first:GarageAgent|null;next:GarageAgent|null;seconds:number}

/** Shared by the gateway and the admin preview. Only a new landing call can
 * ring both agents. The gateway must still re-check attendance at transfer. */
export function garagePlan(now:Date,onShift:ReadonlySet<GarageAgent>,preferred:GarageAgent|null,
    landing:boolean,reachable:ReadonlySet<GarageAgent>,canTransferToEarly:boolean):Plan {
  // Choose the preferred caller only among agents who still have an assigned
  // line. An open shift can outlive a removed line or a disabled assignment.
  const ready=new Set(garageCrew.filter(agent=>onShift.has(agent)&&reachable.has(agent)))
  const order=garageInboundOrder(now,ready,preferred)
  const first=order[0]??null
  const next=landing&&order.length===2&&first==='lateOperator'&&canTransferToEarly?'earlyOperator':null
  return {first,next,seconds:next?transferAfter:28}
}
