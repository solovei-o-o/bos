import {canUse} from '../market/policy.mjs'
import {graph,has,own} from './policy.mjs'

const sensitive=kind=>['books','forecast'].includes(kind)
export function canSee(ctx,row,next){
  if(ctx.owner)return true
  if(ctx.personal&&!own(ctx,row))return false
  if(sensitive(row.cycle)&&!ctx.rights.finance)return false
  if(row.cycle==='people'&&!ctx.rights.canHire&&!(next?.role&&ctx.rights.roles.includes(next.role)&&next.op!=='candidate'))return false
  if(own(ctx,row))return true
  if(ctx.rights.finance&&graph.moneyCycles.includes(row.cycle))return true
  if(!next||row.state!=='active')return false
  if(next.role)return ctx.rights.roles.includes(next.role)&&has(ctx,graph.handles[next.op])
  return ['approve','receive','hire'].includes(graph.handles[next.op])&&has(ctx,graph.handles[next.op])
}
export function eligible(ctx,s,kind){
  if(!s||!has(ctx,graph.handles[s.op]))return false
  if(ctx.limits){
    if(ctx.limits.processes!==2)return false
    if(graph.restricted.includes(graph.handles[s.op])&&ctx.limits.ledger!==2)return false
    if(graph.handles[s.op]==='hire'&&ctx.limits.registry!==2)return false
  }
  if(graph.moneyCycles.includes(kind)&&!canUse(ctx.env,'finance'))return false
  if(s.op==='adopt'&&!ctx.owner)return false
  if(s.op==='report'&&!ctx.rights.canReport)return false
  if(s.role&&!ctx.rights.roles.includes(s.role))return false
  return true
}
export function canStart(ctx,spec){
  const cycle=spec.cycle
  if(ctx.limits&&!ctx.limits.registry&&!['funnel','custom'].includes(cycle))return false
  if(cycle==='organization'||sensitive(cycle)&&!ctx.rights.finance||cycle==='people'&&!ctx.rights.canHire)return false
  return eligible(ctx,spec.steps.find(step=>step.id===spec.start),cycle)
}
