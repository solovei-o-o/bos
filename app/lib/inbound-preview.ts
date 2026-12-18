import type { GarageAgent } from './garage-hours'

export type InboundPreview={
  at:string
  names:Record<string,string>
  kind:'direct'|'landing'|'callback'|'unassigned'
  first:string|null
  next:string|null
  seconds:number
  previous:string|null
  redirectedFrom:string|null
  garage?:Record<GarageAgent,{userId:string;onShift:boolean;inHours:boolean;hasLine:boolean}>
}
