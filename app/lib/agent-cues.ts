import {areas,clients,type Area,type Client} from './frontier'
export type AgentCue={client:Client;area:Area;review:boolean;at:number}
const listeners=new Set<(cue:AgentCue)=>void>()

// Receipts are authenticated and window-local. Never turn arbitrary page
// events or a work log entry into an agent action.
export function listenToAgents(receive:(cue:AgentCue)=>void){
  listeners.add(receive)
  return ()=>{listeners.delete(receive)}
}
export function localCues(){
  let after=0,seen=new Set<string>()
  return (checked:number,receipts?:unknown,enabled=true)=>{
    const earlier=after
    after=checked
    if(!enabled||!earlier||earlier>checked||!Array.isArray(receipts)||document.hidden)return
    const accepted=new Set<string>()
    for(const entry of receipts.slice(-8)){
      if(!entry||!areas.includes(entry.area)||!clients.includes(entry.client)||typeof entry.review!=='boolean'||
        !Number.isSafeInteger(entry.at)||entry.at>checked||checked-entry.at>8000)continue
      const {client,area,review,at}=entry
      const stamp=[client,area,review,at].join('/')
      accepted.add(stamp)
      if(seen.has(stamp)||at<earlier)continue
      seen.add(stamp)
      for(const listener of listeners)listener({client,area,review,at})
    }
    seen=accepted
  }
}
