import {accessPolicy as acl} from '../core.mjs'
import {uid,requireThat as check,current,isId,one,permit,rate,single,command} from '../rooms/base.mjs'
import {fields} from '../erp/policy.mjs'
import {audit,directory} from './store.mjs'

const exact=(b,...keys)=>fields(b,['action','requestId','revision',...keys])
const unique=(arr,allowed,max=allowed.length)=>Array.isArray(arr)&&arr.length<=max&&
   new Set(arr).size===arr.length&&arr.every(i=>one(i,allowed))
export function validateRule(r,root){
  fields(r,['mode','front','methods','verified','fields','scope','rights'])
  check(one(r.mode,acl.modes)&&one(r.front,acl.layouts)&&unique(r.methods,acl.signIns)&&
    r.methods.length>0&&typeof r.verified==='boolean'&&unique(r.fields,acl.fields)&&one(r.scope,acl.scopes))
  fields(r.rights,acl.features)
  for(const f of acl.features)check((acl.writable(f)?[0,1,2]:[0,1]).includes(r.rights[f]))
  if(root)permit(!acl.restrictions(r))
  return r.mode==='selected'?r:{...acl.native(),front:r.front,mode:r.mode,verified:r.verified,methods:r.methods}
}
function saveRule(ctx,data,target,id,value){
  let root=false
  const {db,w}=ctx
  check(one(target,acl.targets))
  if(target==='all')check(id==='*')
  if(target==='member')check(id!=='@owner'&&data.users.some(u=>u.id===id))
  if(target==='role')check(one(id,acl.positions))
  if(target==='group')check(data.groups.some(g=>g.id===id))
  if(target==='device'){
    const device=data.devices.find(d=>d.id===id)
    current(device?.status==='approved'||(!value&&device?.status==='revoked'))
    root=device.member==='@owner'
  }
  const old=data.rules.find(r=>r.target===target&&r.id===id)?.rule
  const rule=value===null?null:validateRule(value,root)
  if(rule){
    db.prepare('INSERT OR REPLACE INTO bos_access_rules VALUES(?,?,?,?)').run(w,target,id,JSON.stringify(rule))
  }else{
    current(db.prepare('DELETE FROM bos_access_rules WHERE workspace=? AND target=? AND ref=?').run(w,target,id).changes)
  }
  audit(ctx,rule?'set':'reset',target,id,{before:old??null,after:rule})
}
function change(ctx,b){
  const {db,w}=ctx
  const data=directory(ctx)
  current(data.revision===b.revision)
  let id=b.id
  if(b.action==='group'){
    exact(b,'id','name','members')
    check(single(b.name,66)&&unique(b.members,data.users.filter(u=>u.id!=='@owner').map(u=>u.id),500))
    check(id===null||data.groups.some(g=>g.id===id))
    const fold=b.name.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ')
    check(fold&&fold.length<=128&&!db.prepare("SELECT 1 FROM bos_access_groups WHERE workspace=? AND fold=? AND id!=?").get(w,fold,id??''),409,'group_name')
    if(id)db.prepare('UPDATE bos_access_groups SET label=?,fold=? WHERE workspace=? AND id=?').run(b.name,fold,w,id)
    else{
      check(data.groups.length<250,409,'group_limit')
      id=uid()
      db.prepare('INSERT INTO bos_access_groups VALUES(?,?,?,?)').run(w,id,b.name,fold)
    }
    const before=data.groups.find(g=>g.id===id)
    db.prepare('DELETE FROM bos_access_people WHERE workspace=? AND category=?').run(w,id)
    const insert=db.prepare('INSERT INTO bos_access_people VALUES(?,?,?)')
    for(const member of b.members)insert.run(w,id,member)
    audit(ctx,b.id?'edit':'create','group',id,{before:before?.members??[],after:b.members})
  }else if(b.action==='remove'){
    exact(b,'id')
    const group=data.groups.find(g=>g.id===id)
    current(group)
    if(data.rules.some(r=>r.target==='group'&&r.id===id))saveRule(ctx,data,'group',id,null)
    current(db.prepare('DELETE FROM bos_access_groups WHERE workspace=? AND id=?').run(w,id).changes)
    audit(ctx,'remove','group',id,{before:group.members})
  }else if(b.action==='rule'){
    exact(b,'target','id','rule')
    saveRule(ctx,data,b.target,id,b.rule)
  }else if(b.action==='approve'){
    exact(b,'id','code','rule')
    const device=data.devices.find(d=>d.id===id)
    current(device?.status==='pending')
    check(device.code===b.code,409,'device_code')
    const member=data.users.find(u=>u.id===device.member)
    current(member&&member.id!=='@owner')
    current(db.prepare("UPDATE bos_access_devices SET state='approved' WHERE workspace=? AND id=? AND state='pending'").run(w,id).changes)
    device.status='approved'
    if(b.rule!==null)saveRule(ctx,data,'device',id,b.rule)
    audit(ctx,'approve','device',id,{member:member.id})
  }else if(b.action==='revoke'){
    exact(b,'id')
    current(db.prepare("UPDATE bos_access_devices SET state='revoked' WHERE workspace=? AND id=? AND state!='revoked'").run(w,id).changes)
    // A revocation outlives the short proof, so even an unbounded seat
    // must reauthenticate before reusing a previously attached session.
    db.prepare('UPDATE bos_access_proofs SET expires=? WHERE workspace=? AND device=?')
      .run(Date.now()+366*86400000,w,id)
    audit(ctx,'revoke','device',id)
  }else if(b.action==='signOut'){
    exact(b,'id')
    permit(id!=='@owner'&&data.users.some(u=>u.id===id))
    const n=db.prepare('DELETE FROM lg_password_sessions WHERE workspace_id=? AND member_id=?').run(w,id).changes+
      db.prepare('DELETE FROM lg_team_sessions WHERE workspace_id=? AND member_id=?').run(w,id).changes
    db.prepare('DELETE FROM bos_access_proofs WHERE workspace=? AND device IN (SELECT id FROM bos_access_devices WHERE workspace=? AND member=?)').run(w,w,id)
    audit(ctx,'signOut','member',id,{count:n})
  }else check(false)
  return {ok:true,id}
}
export function readDirectory(ctx){
  permit(ctx.owner)
  const data=directory(ctx)
  const history=ctx.db.prepare(`SELECT seq,member,action,target,ref id,at,summary FROM bos_access_audit
    WHERE workspace=? ORDER BY seq DESC LIMIT 50`).all(ctx.w).map(a=>({...a,summary:JSON.parse(a.summary)}))
  // Pairing requires the employee's screen. Keep the pending code out of
  // the owner's response and history, even when the owner has full access.
  const devices=data.devices.map(v=>v.status==='pending'?{...v,code:''}:v)
  return {...data,devices,history}
}
export function administer(ctx,b){
  permit(ctx.owner)
  check(isId(b?.requestId))
  const person='access/'+ctx.subject
  rate({db:ctx.db,person},'access.write',70)
  return ctx.db.transaction(()=>command({db:ctx.db,person},b,'access',()=>change(ctx,b))).immediate()
}
