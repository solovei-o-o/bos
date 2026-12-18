import type { TelnyxOutboundPause } from './telnyx.ts'

export const normalCeiling=80
export const holdDurations=[1,3,7,14] as const
export const holdReasons=['spam','sound','service'] as const
export type HoldReason=typeof holdReasons[number]
export type HoldEvent={
  revision:number;at:string;author:string;days:number;until:string|null;reason:HoldReason|'resume'
}
export type LimitEvent={
  revision:number;at:string;author:string;previous:number;limit:number
}
export type LineProgress={
  step:number;activeDays:number;qualifiedDays:number;attempts:number;connections:number;errors:number
  reason:'new'|'inactive'|'volume'|'quality'|'errors'|'pace'|'steady'
  next?:{step:number;days:number;credit:number}
  recent?:{date:string;attempts:number;recipients:number;connections:number;errors:number}[]
}
export type LineBudget=LineProgress & {
  reviewAt?:string
  recentFault?:{failed:number;total:number}
  revision:number;limit:number;ceiling:number;used:number;hourlyUsed:number;hourlyLimit:number;log:LimitEvent[]
}
export type PoolEntry={
  number:string;extension:string|null;manager:string|null;desk:string|null;enabled:number
  rotationOnly?:boolean;managed?:boolean;outboundPause?:TelnyxOutboundPause;inboundOnly?:boolean
  control?:{agentId:string;projectId:string;revision:number;paused:boolean}
  log?:HoldEvent[]
  budget?:LineBudget
}
export type NumberPool={pool:PoolEntry[];configured:boolean;checkedAt:string}
