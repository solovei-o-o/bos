import {erpGraph as graph,evaluateOrganization} from '../core.mjs'
import {canUse} from '../market/policy.mjs'
import {append} from '../work/events.mjs'
import {digest,requireThat as check,permit,validates,isId,single,time} from '../rooms/base.mjs'
import {logOperation} from '../suite.mjs'
import {text} from '../finance/common.mjs'

export {check,graph,permit,isId,time,text}
export function fields(obj,keys){
  check(validates(obj,keys)&&Object.keys(obj).length===keys.length)
}
export const strict=(b,keys)=>fields(b,['action','requestId',...keys])
export const optional=(s,n=180)=>s===''?'':text(s,n)
export const keyCode=s=>{check(single(s,32)&&/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(s),422,'bad_code');return s.toUpperCase()}
export const whole=(s,lo=0,hi=1000000)=>{check(Number.isSafeInteger(s)&&s>=lo&&s<=hi);return s}
export const month=s=>{check(typeof s==='string'&&/^20\d\d-(?:0[1-9]|1[012])$/.test(s));return s}
export const enabled=(ctx,app)=>check(canUse(ctx.env,app),404,'package_inactive')
export const memberId=s=>s==='@owner'||isId(s)
export function roster(ctx){
  return [{id:'@owner',name:'Owner',role:'owner'},...ctx.db.prepare(`SELECT id,name,app_role role FROM lg_members
    WHERE workspace_id=? AND status='active' AND user_id IS NOT NULL ORDER BY name,id`).all(ctx.workspace)]
}
export function organization(ctx){
  const row=ctx.db.prepare(`SELECT d.id,d.live version,v.body FROM bos_erp_designs d JOIN bos_erp_versions v
    ON v.design=d.id AND v.version=d.live WHERE d.workspace=? AND d.kind='organization'`).get(ctx.workspace)
  if(!row)return {id:'',version:0,body:null}
  return {...row,body:JSON.parse(row.body)}
}
export function orgReport(ctx,body){
  const units=ctx.db.prepare("SELECT id FROM bos_erp_master WHERE workspace=? AND kind='unit' AND state='active'").all(ctx.workspace)
  return evaluateOrganization(body,roster(ctx),units.map(u=>u.id))
}
export function permissions(ctx,org=organization(ctx),rows=org.body?orgReport(ctx,org.body):null){
  const staffFinance=ctx.owner||ctx.actor.appRole==='finance'
  const limit=ctx.limits
  const finance=staffFinance&&canUse(ctx.env,'finance')&&(!limit||!!limit.ledger)
  const access=rows?.access.find(a=>a.member===ctx.key)
  // Honor revocations and IAM downgrades on *every* request. No extra
  // permissions are granted to an assigned seat with a broken role graph.
  const valid=!rows?.issues.some(i=>i.member===ctx.key||(!i.member&&(!i.role||access?.roles.includes(i.role))))
  let granted=org.body?(valid?access?.duties??[]:[]):['work','request','design']
  if(!org.body&&staffFinance)granted=['work','design','receive','prepare','post','release','report']
  if(ctx.owner)granted=graph.duties
  const duties=granted.filter(d=>(finance||!graph.restricted.includes(d))&&(!limit||
    (d==='design'?limit.studio:d==='master'||d==='hire'?limit.registry:
    graph.restricted.includes(d)?limit.ledger:limit.processes)))
  const canFinance=finance&&duties.some(d=>graph.restricted.includes(d))
  return {duties,roles:valid?access?.roles??[]:[],org,finance:canFinance,
    canDesign:canUse(ctx.env,'processStudio')&&duties.includes('design'),canPost:finance&&(!limit||limit.ledger===2)&&duties.includes('post'),
    canReview:finance&&(!limit||limit.ledger===2)&&duties.includes('review'),canReport:finance&&duties.includes('report'),
    canHire:duties.includes('hire'),canMaster:(!limit||limit.registry===2)&&duties.includes('master')}
}
export const has=(ctx,d)=>ctx.rights.duties.includes(d)
export const allow=(ctx,d)=>permit(has(ctx,d))
export const roleSet=ctx=>new Set(ctx.rights.org.body?.roles.map(r=>r.id)??[])
export const principal=ctx=>'erp/'+ctx.workspace+'/'+ctx.key+'/'+ctx.actor.userId
export const identity=ctx=>digest(principal(ctx))
export function log(ctx,event,target,revision,details={}){
  const at=time()
  ctx.db.prepare(`INSERT INTO bos_erp_audit(workspace,member,event,target,revision,details,at) VALUES(?,?,?,?,?,?,?)`)
    .run(ctx.workspace,ctx.key,event,target,revision,JSON.stringify(details),at)
  logOperation(ctx.db,ctx.actor,'bos.erp.'+event,at)
  // The public activity stream never includes the diagram, names or amounts.
  const code=event.startsWith('run.')?
    (details.state==='completed'?'run.completed':details.state==='paused'?'run.paused':
     ['stopped','declined','cancelled'].includes(details.state)?'run.stopped':
     event==='run.start'?'run.start':event==='run.next'?'run.advance':'run'):
    ['studio.save','studio.test','studio.submit','studio.publish'].includes(event)?event:event.split('.')[0]
  append(ctx.db,ctx.actor,'erp.'+code,'server',Date.now(),'erp/'+ctx.nonce+'/'+code)
}
export const own=(ctx,row)=>row.identity===identity(ctx)
export function distinct(ctx,row){
  check(row&&row.actor!==ctx.actor.userId&&row.member!==ctx.key,403,'independent_reviewer')
}
