import {accessPolicy as acl,teamDigest,passwordSessionDigest,resolveSiteActor} from '../core.mjs'
import {canUse} from '../market/policy.mjs'
import {digest,requireThat as check,permit,time} from '../rooms/base.mjs'
import {logOperation} from '../suite.mjs'

const capability={tasks:'plan',people:'staff',agents:'agentHub',leads:'leads',processes:'erp',ledger:'finance',registry:'erp',studio:'processStudio'}
export const available=env=>acl.features.filter(f=>!capability[f]||canUse(env,capability[f]))
const ruleColumns='target,ref id,value'
const deviceColumns='id,member,name,substr(fingerprint,1,12) code,state status,created,seen last'
const parseRule=r=>({target:r.target,id:r.id,rule:JSON.parse(r.value)})
export function listGroups(db,w){
  const groups=db.prepare('SELECT id,label name FROM bos_access_groups WHERE workspace=? ORDER BY label,id').all(w)
  const map=new Map(groups.map(g=>[g.id,Object.assign(g,{members:[]})]))
  for(const a of db.prepare('SELECT category,member FROM bos_access_people WHERE workspace=? ORDER BY member').all(w))
    map.get(a.category)?.members.push(a.member)
  return groups
}
export function policyTable({db,w,env}){
  const devices=db.prepare('SELECT '+deviceColumns+' FROM bos_access_devices WHERE workspace=? ORDER BY created DESC,id').all(w)
  const groups=listGroups(db,w)
  const rules=db.prepare('SELECT '+ruleColumns+' FROM bos_access_rules WHERE workspace=? ORDER BY target,ref').all(w).map(parseRule)
  return {devices,groups,rules,active:available(env)}
}
// Forecast available browser paths, without minting a session or proof.
// A path means access could be granted, not that anybody is currently signed in.
export function accountPolicies(data,user){
  const base=acl.calculate(data,user)
  if(!base.requiresProof||user.id==='@owner')return {base,paths:base.blocked?[]:[base]}
  const paths=data.devices.filter(d=>d.member===user.id&&d.status==='approved')
    .map(d=>acl.calculate(data,user,d.id)).filter(p=>!p.blocked)
  return {base,paths}
}
export function directory({db,w,env}){
  const users=[{id:'@owner',role:'owner',name:'Owner',unit:'',roles:[]},
    ...db.prepare(`SELECT m.id,m.app_role role,m.name,coalesce(p.department,'') unit
     FROM lg_members m LEFT JOIN lg_team_profiles p ON p.workspace_id=m.workspace_id AND p.member_id=m.id
     WHERE m.workspace_id=? AND m.status='active' AND m.user_id IS NOT NULL ORDER BY m.name,m.id`).all(w).map(u=>({...u,roles:[]}))]
  const lookup=new Map(users.map(u=>[u.id,u]))
  const org=db.prepare(`SELECT v.body FROM bos_erp_designs d JOIN bos_erp_versions v
     ON d.id=v.design AND d.live=v.version WHERE d.workspace=? AND d.kind='organization'`).get(w)
  if(org)for(const {members,id,title:name} of JSON.parse(org.body).roles)for(const key of members)lookup.get(key)?.roles.push({id,name})
  const {devices,groups,rules,active}=policyTable({db,w,env})
  const revision=digest(JSON.stringify([users,devices.map(({last,...d})=>d),groups,rules,active,version(db,w)]))
  return {users,groups,devices,rules,active,revision}
}
export const version=(db,w)=>db.prepare('SELECT COALESCE(max(seq),0) epoch FROM bos_access_audit WHERE workspace=?').get(w).epoch
export function audit(ctx,action,target,ref,summary={}){
  const at=time()
  ctx.db.prepare(`INSERT INTO bos_access_audit(workspace,member,action,target,ref,at,summary)
    VALUES(?,?,?,?,?,?,?)`).run(ctx.w,ctx.key,action,target,ref,at,JSON.stringify(summary))
  logOperation(ctx.db,ctx.actor,'bos.access.'+action,at)
}
export function identity(ctx){
  return digest(JSON.stringify(['access-identity/1',ctx.env.LEADGEN_SITE_ORIGIN,ctx.w,ctx.key,ctx.actor.userId]))
}
function proofFor(ctx){
  return ctx.db.prepare(`SELECT device,expires FROM bos_access_proofs WHERE workspace=? AND issuer=?
    AND subject=? AND expires>?`).get(ctx.w,ctx.issuer,ctx.subject,Date.now())
}
function rulesFor(db,w,key,role){
  const groups=db.prepare('SELECT category id FROM bos_access_people WHERE workspace=? AND member=?').all(w,key).map(g=>({...g,members:[key]}))
  const rules=db.prepare(`SELECT ${ruleColumns} FROM bos_access_rules WHERE workspace=? AND
   ((target='member' AND ref=?) OR (target='role' AND ref=?) OR target='all' OR
    (target='group' AND ref IN (SELECT category FROM bos_access_people WHERE workspace=? AND member=?)) OR
    (target='device' AND ref IN (SELECT id FROM bos_access_devices WHERE workspace=? AND member=?))) ORDER BY target,ref`)
    .all(w,key,role,w,key,w,key).map(parseRule)
  return {groups,rules}
}
export function policyFor(env,w,key,role,proof,method){
  const db=env.DB.handle
  const devices=db.prepare('SELECT '+deviceColumns+' FROM bos_access_devices WHERE workspace=? AND member=?').all(w,key)
  const data={...rulesFor(db,w,key,role),devices,active:available(env)}
  const policy=acl.calculate(data,{id:key,role},proof?.device,method)
  return {policy,device:devices.find(d=>d.id===proof?.device)}
}
// Signed agents, exports and bearer feeds have no live interactive device
// proof. A bounded seat cannot inherit a pre-restriction token.
export function unbounded(env,w,key){
  if(key==='@owner'||key==='owner')return true
  const row=env.DB.handle.prepare(`SELECT app_role role FROM lg_members WHERE workspace_id=? AND id=?
    AND status='active' AND user_id IS NOT NULL`).get(w,key)
  if(!row)return false
  return !rulesFor(env.DB.handle,w,key,row.role).rules.some(r=>acl.restrictions(r.rule))
}
export function readProof(ctx){
  const proof=proofFor(ctx)
  const {policy,device}=policyFor(ctx.env,ctx.w,ctx.key,ctx.role,proof,ctx.method)
  const stamp=digest(JSON.stringify([ctx.subject,ctx.role,ctx.actor.membershipRevision,policy,device?.id,device?.status]))
  return {policy,device,stamp,expires:proof?.expires??0}
}
export function current(ctx){
  const latest=readProof(ctx)
  check(latest.stamp===ctx.stamp&&!latest.policy.blocked,403,'access_changed')
}
export async function connect(req,instance){
  const env=instance.env
  const keyHash=teamDigest(req)??passwordSessionDigest(req)
  check(keyHash,401,'sign_in_required')
  // Only authenticate here. Each native handler still evaluates the real
  // request's role and scope, including the supervisor allow-list.
  const probe=new Request(new URL('/api/leadgen/session',req.url),{headers:{cookie:req.headers.get('cookie')??''}})
  const actor=await resolveSiteActor(probe,env)
  return bindActor(instance,actor,keyHash,new URL(req.url).origin)
}
// Only an already authenticated actor reaches this function. Non-interactive
// readers must revalidate their session and recompute the full device policy.
export async function bindActor(instance,actor,keyHash,origin){
  const env=instance.env,db=env.DB.handle
  permit(!actor.mobileGrant)
  const key=actor.appRole==='owner'?'@owner':actor.membershipId
  const role=actor.membershipRole??actor.appRole
  permit(key&&role)
  await actor.validate(env.DB)
  const ctx={actor,db,env,w:actor.workspaceId,owner:key==='@owner',key,role,method:actor.authMethod,
    issuer:digest('browser-proof/v1/'+keyHash),origin}
  ctx.subject=identity(ctx)
  return Object.assign(ctx,readProof(ctx))
}
export function browser(ctx){
  const {device,policy,expires,stamp}=readProof(ctx)
  const count=ctx.db.prepare("SELECT count(*) n FROM bos_access_devices WHERE workspace=? AND member=? AND state='pending'").get(ctx.w,ctx.key).n
  const user=ctx.owner?'Owner':ctx.actor.label
  const fields={id:ctx.key,user,role:ctx.role,owner:ctx.owner,method:ctx.method,handle:ctx.subject,device,expires,stamp,pending:count}
  // Do not leak group identifiers to employees. An otherwise blocked caller
  // receives only sign-in requirements and their own device status.
  if(policy.blocked)return {...fields,policy:{...acl.selected(),methods:policy.methods,rights:acl.rights(0),
    mode:'blocked',blocked:policy.blocked,managed:true,requiresProof:policy.requiresProof,via:[],conflict:false}}
  return {...fields,policy:{...policy,via:[]}}
}
