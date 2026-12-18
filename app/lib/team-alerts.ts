import type {Room} from './team.ts'

export const alertTopics=['chat','mail','tasks','calendar','finance','calls'] as const
export type AlertTopic=typeof alertTopics[number]
export type AlertKind='room'|'message'|'mail'|'task'|'due'|'late'|'invite'|'meeting'|'review'|'approved'|'declined'|'matched'|'settle'|'clarify'|'callback'
export type WorkAlert={
  id:string
  topic:AlertTopic
  kind:AlertKind
  at:string
  href:string
  read:boolean
  title?:string
  attention?:boolean
  count?:number
  room?:Room
  day?:string
}
export type AlertFeed={
  rows:WorkAlert[]
  publicKey:string|null
  identity:string
}

export function arrivals<T extends Pick<WorkAlert,'id'|'read'|'topic'>>(rows:T[],previous:ReadonlySet<string>|null,topics:readonly AlertTopic[]){
  // The initial load establishes a baseline. A read receipt, a category
  // change, or a focus change is not a new event.
  return previous===null?[]:rows.filter(r=>!r.read&&!previous.has(r.id)&&topics.includes(r.topic))
}

export function rememberAlerts(previous:ReadonlySet<string>|null,rows:Pick<WorkAlert,'id'>[]){
  const ids=new Set(previous)
  for(const row of rows){ids.delete(row.id);ids.add(row.id)}
  return new Set([...ids].slice(-256))
}
