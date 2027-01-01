// The same signed month book is used by AP and the general ledger. A
// constrained seat needs only the close receipt, never the underlying AP data.
import {apPeriods} from '../core.mjs'
import {employee} from '../work/events.mjs'
import {privateJson} from '../private-response.mjs'
import {requireThat as check,permit,rate} from '../rooms/base.mjs'
import {current} from '../identity/store.mjs'
import {enabled,permissions} from './policy.mjs'

export async function periodService(req,instance,auth){
  const t=await employee(req,auth.env)
  const {db,policy}=auth,write=req.method==='POST'
  check(write||req.method==='GET',405,'method')
  const action=write?(await req.clone().json().catch(()=>null))?.action:null
  const verify=()=>{
    current(auth)
    enabled(auth,'erp')
    permit(t.key===auth.key&&policy.rights.ledger>=(write?2:1))
    const r=permissions({...t,db,env:auth.env,limits:policy.managed?policy.rights:undefined})
    permit(r.finance)
    if(write)permit(['lock','reopen'].includes(action)?r.duties.includes('prepare'):r.canReview)
  }
  verify()
  rate({db,person:auth.subject},'ledger.period',90)
  const adapter=Object.create(t.db)
  adapter.prepare=t.db.prepare.bind(t.db)
  adapter.batch=statements=>{
    verify()
    return t.db.batch(statements)
  }
  const receipt=await apPeriods(req,{...t,db:adapter})
  await t.validate()
  verify()
  if(write)return privateJson({ok:true})
  const {hash,revision,month,state,pending,canEndorse,proposedBy}=receipt
  return privateJson({hash,revision,month,state,pending,canEndorse,proposedBy})
}
