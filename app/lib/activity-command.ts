import type {Minutes} from './work-pulse'
export function invalidRange(value:string){
  return /^\/activity(?:\s|$)/i.test(value.trim())&&!activityCommand(value)
}
// Only an exact shortcut is a read. Never silently consume a longer question.
export function activityCommand(value:string):Minutes|undefined{
  const match=/^\/activity(?:\s+(15m|1h|8h|24h))?$/i.exec(value.trim())
  if(!match)return
  return ({'15m':15,'1h':60,'8h':480,'24h':1440} as const)[(match[1]||'1h').toLowerCase() as '15m'|'1h'|'8h'|'24h']
}
