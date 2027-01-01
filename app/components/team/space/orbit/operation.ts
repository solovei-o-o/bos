import type {Mission} from '../flight'

// Visual states, not work states. Only the authoritative snapshot and the
// phase of the attached thread can trigger them. A tool returning is not a
// successful write and a replay must never celebrate a second time.
export type Cue='rest'|'ponder'|'weave'|'scan'|'offer'|'hold'|'arrival'|'answer'|'commit'|'error'|'replay'
export function cueFor(m:Mission|undefined,phase?:string):Cue{
  if(m?.replay||phase==='replay')return 'replay'
  if(m?.interaction==='error'||phase==='error')return 'error'
  switch(m?.interaction){
    case 'thread':
      switch(phase){
        case 'thinking':return 'ponder'
        case 'acting':return 'weave'
        case 'checking':return 'scan'
        case 'waiting':return 'offer'
        case 'finished':return 'answer'
        case 'stopped':return 'error'
        default:return 'rest'
      }
    case 'arrived':return 'arrival'
    case 'confirmed':return 'commit'
    case 'verified':return 'answer'
    case 'review':return 'offer'
    case 'queued':return 'hold'
    case 'compose':
    case 'submit':return 'weave'
    case 'report':return 'answer'
    case 'inspect':
    case 'fetch':return 'scan'
    default:return 'rest'
  }
}

export const palette:Record<Cue,string>={
  rest:'#c7a6ff',ponder:'#d2a7ff',weave:'#59cdff',scan:'#76ebff',
  offer:'#ffc37a',hold:'#ffc47b',arrival:'#b8e3ff',answer:'#89f3e5',
  commit:'#78ffd1',error:'#ff918e',replay:'#9bafff'
}
