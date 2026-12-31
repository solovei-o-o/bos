import {levelFor} from '../../../lib/astra.ts'

// An initial sample, correction or replay establishes a baseline. No award
// is inferred from clicks, elapsed time, drafts or repeated receipts.
export function earned(from:number|undefined,xp:number|undefined,eligible:boolean){
  if(!eligible||from===undefined||xp===undefined||!Number.isSafeInteger(from)||!Number.isSafeInteger(xp)||from<0||xp<from)return null
  if(xp===from)return
  const level=levelFor(xp).level
  return {xp:xp-from,level:level>levelFor(from).level?level:undefined}
}

// Ingest deltas when the state arrives, even if a panel currently owns
// the canvas. A suspended renderer must not replay old XP on its next frame.
export class AwardClock{
  private started=-Infinity
  private score?:number
  age=Infinity
  rankUp=false
  update(xp:number|undefined,eligible:boolean,now:number){
    const value=earned(this.score,xp,eligible)
    this.score=xp
    if(value===null)this.stop()
    else if(value){
      this.started=now
      this.rankUp=value.level!==undefined
    }
  }
  tick(now:number,quiet:boolean){
    if(quiet)this.stop()
    else this.age=Math.max(0,now-this.started)/1000
  }
  stop(){
    this.started=-Infinity
    this.age=Infinity
    this.rankUp=false
  }
}
