// Wake only viewers of the affected inbox or private execution scope. A wake
// carries no data. The normal authenticated endpoint rereads the latest rows.
import {uid,requireThat as check} from '../rooms/base.mjs'
import {stamp} from './context.mjs'

const channel=(seat,area)=>seat+'/'+area
function audience(ctx){
  return [ctx.scope,...(ctx.owner?[ctx.binding]:[]),...ctx.areas.map(area=>channel(ctx.binding,area))]
}
// Stage inside the same synchronous transaction as the assignment. Its caller
// publishes only after commit. A failed or replayed command emits nothing.
export function touched(ctx,row){
  const area=row.module??ctx.db.prepare('SELECT module FROM bos_ai_agents WHERE workspace=? AND id=? AND binding=?')
    .get(ctx.w,row.agent,row.recipient)?.module
  const audience=ctx.changed??=new Set()
  audience.add(row.sender)
  if(area)audience.add(channel(row.recipient,area))
}
export function updates(){
  const stamps=new Map(),clients=new Map(),seed=uid()
  let stopped=false,count=0
  function cursor(ctx){
    return stamp(seed,ctx.scope,audience(ctx).map(key=>stamps.get(key)??null))
  }
  function commit(ctx){
    if(stopped)return
    const keys=ctx.changed??new Set()
    ctx.changed=undefined
    keys.add(ctx.scope)
    for(const key of keys){
      stamps.delete(key)
      stamps.set(key,uid())
      if(stamps.size>4096)stamps.delete(stamps.keys().next().value)
    }
    for(const group of clients.values()){
      for(const row of group)if(row.keys.some(k=>keys.has(k)))row.finish(true)
    }
  }
  function wait(ctx,prior,signal){
    check(typeof prior==='string'&&/^[a-f0-9]{64}$/.test(prior))
    check(!stopped,503,'ai_interrupted')
    if(signal.aborted)return false
    if(prior!==cursor(ctx))return true
    const seat=ctx.binding,group=clients.get(seat)??new Set()
    check(count<512&&group.size<4,429,'rate')
    return new Promise(resolve=>{
      const abort=()=>item.finish(false)
      const timer=setTimeout(abort,11500)
      const item={keys:audience(ctx),finish(value){
        clearTimeout(timer)
        signal.removeEventListener('abort',abort)
        if(!group.delete(item))return
        count--
        if(!group.size)clients.delete(seat)
        resolve(value)
      }}
      count++
      clients.set(seat,group)
      group.add(item)
      signal.addEventListener('abort',abort,{once:true})
    })
  }
  function close(){
    stopped=true
    for(const group of clients.values())for(const item of group)item.finish(false)
    stamps.clear()
  }
  return {cursor,commit,wait,close}
}
