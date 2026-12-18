// Allow JsSIP a short recovery window. A stalled initial POST also needs a deadline.
export function shouldRenewLine(state:{started:number;lostAt?:number;waiting?:boolean},now:number,initialized:boolean,ready:boolean,busy:boolean){
  if(ready||busy||state.waiting){
    state.lostAt=undefined
    return false
  }
  if(!initialized)return now-state.started>=24000
  state.lostAt??=now
  return now-state.lostAt>=8000
}
