// Check staffing where the real identities live. Cluster workers only
// receive the masked process graph. No membership IDs enter a trial result.
import {accountPolicies,directory} from '../identity/store.mjs'
import {graph,identity,orgReport,permissions} from './policy.mjs'
import {eligible,canSee,canStart} from './eligibility.mjs'

export function staffing(ctx,body=ctx.rights.org.body){
  const report=body?orgReport(ctx,body):null
  const byRole=new Map(body?.roles.map(r=>[r.id,r])??[])
  const effective=new Map(report?.effective.map(r=>[r.role,r.duties])??[])
  let data,users
  const candidates=new Map()
  function paths(key){
    if(candidates.has(key))return candidates.get(key)
    if(!data){
      data=directory({db:ctx.db,w:ctx.workspace,env:ctx.env})
      users=new Map(data.users.map(u=>[u.id,u]))
    }
    const user=users.get(key)
    const result=[]
    candidates.set(key,result)
    if(!user)return result
    const {paths:options}=accountPolicies(data,user)
    const seen=new Set()
    for(const policy of options){
      // A revoked browser, a denied method intersection or no approved
      // device when one is required cannot satisfy a slot.
      if(policy.rights.processes!==2)continue
      const {registry,ledger,processes}=policy.rights
      const mask=JSON.stringify([policy.scope,registry,ledger])
      if(seen.has(mask))continue
      seen.add(mask)
      const seat={key,env:ctx.env,workspace:ctx.workspace,owner:key==='@owner',actor:{appRole:user.role},
        limits:{registry,ledger,processes},personal:policy.scope==='mine'}
      seat.rights=permissions(seat,{body},report)
      result.push({mask,seat})
    }
    return result
  }
  function stamp(roles){
    return [...new Set(roles.flatMap(id=>byRole.get(id)?.members??[]))].sort().map(key=>
      [key,paths(key).map(p=>p.mask).sort()])
  }
  function check(def,creator){
    const issues=[]
    const possible=new Map()
    const active={cycle:def.cycle,state:'active',identity:''}
    for(const s of def.steps){
      if(!s.role)continue
      const role=byRole.get(s.role)
      const duty=graph.handles[s.op]
      if(!effective.get(s.role)?.includes(duty)||!role?.members.length){
        issues.push({code:'role',step:s.id})
        continue
      }
      const keys=role.members.filter(k=>paths(k).some(({seat})=>{
        if(!eligible(seat,s,def.cycle))return false
        if(s.id===def.start)return canStart(seat,def)
        if(canSee(seat,active,s))return true
        // A personal scope only covers cases this person starts.
        return (creator===undefined||creator===k)&&canStart(seat,def)&&
          canSee(seat,{...active,identity:identity(seat)},s)
      }))
      possible.set(s.id,keys)
      if(!keys.length)issues.push({code:'access',step:s.id})
    }
    // Roles with different names can still be held by the same individual.
    // The run-time decision check remains authoritative for actual actors.
    for(const s of def.steps){
      const ids=possible.get(s.id)
      if(ids?.length!==1)continue
      const maker=graph.makerFor[s.op]
      if(!maker&&s.op!=='gate')continue
      const sources=def.steps.filter(p=>maker?p.op===maker:p.op!=='branch'&&p.next===s.id)
      if(sources.length&&sources.every(p=>{
        const prior=possible.get(p.id)
        return prior?.length===1&&prior[0]===ids[0]
      }))issues.push({code:'sod',step:s.id})
    }
    return issues
  }
  return {check,stamp,report}
}
