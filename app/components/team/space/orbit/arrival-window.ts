import type {Area,Arrival,AnswerTarget,Notice} from '../activity'
import type {Subject} from './conversations'

export type Reading={room:Subject;thread?:string;anchor?:number}
const matches=(item:AnswerTarget,at:Reading)=>item.room===at.room&&item.thread===at.thread

// A local job and a Cloud reply use the same private routing. Projecting
// a chart or changing rooms never consumes a different thread's animation.
export function arrivalWindow(updates:Arrival[],at:Reading|undefined,here:Area|undefined,local:boolean){
  const other:AnswerTarget[]=[]
  let found:Arrival|undefined
  let count=0
  let fresh=false
  for(const entry of updates){
    if(at){
      if(!entry.target)continue
      if(!matches(entry.target,at)){
        if(!entry.saved&&!entry.presented)other.push(entry.target)
        continue
      }
    }else if(local&&here&&(entry.feed!=='reply'||entry.area!==here))continue
    if(entry.target&&!entry.presented)fresh=true
    if(!found||at?.anchor&&entry.target?.anchor===at.anchor)found=entry
    count++
  }
  return {first:found,more:count>1,other,fresh}
}

export function projectArrival(first:Arrival,at?:Reading):Notice{
  if(!at||!first.target)return first
  // A proposal in Dot can point at its destination. A reply received in
  // a room with a stationary camera stays with the person reading there.
  return at.room!=='dot'?{...first,area:at.room}:first
}

// Returning to the conversation acknowledges only this transient indicator.
// Server receipts, delivery state and the conversation are unchanged.
export function presented(updates:Arrival[],at:Reading){
  return updates.some(a=>a.target&&!a.presented&&matches(a.target,at))
    ?updates.map(a=>a.target&&!a.presented&&matches(a.target,at)?{...a,presented:true}:a)
    :updates
}
