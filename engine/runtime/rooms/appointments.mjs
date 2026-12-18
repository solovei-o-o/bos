import {uid,requireThat,isId,available,permit,single,current,stamp,emit,time} from './base.mjs'
import {leadScope} from '../core.mjs'

const minute=60000
const finish=(start,minutes)=>new Date(Date.parse(start)+minutes*minute).toISOString()
const open=(ctx)=>ctx.db.prepare('SELECT * FROM bos_appointments WHERE room=? AND until>?').get(ctx.room.id,time())
const memberOf=a=>a.appRole==='owner'?'@owner':a.membershipId
function hostActive(ctx,v){
  if(v.member==='@owner')return true
  if(v.role==='operator'&&v.host!==ctx.room.manager)return false
  const guard=leadScope({workspaceId:ctx.workspace,role:v.role,userId:v.host,
    membershipId:v.member,membershipRevision:v.grant_rev,membershipRole:v.app_role},'l','assigned')
  return !!ctx.db.prepare('SELECT 1 FROM lg_leads l WHERE l.workspace_id=? AND l.id=? AND ('+guard.sql+')')
    .get(ctx.workspace,ctx.room.lead,...guard.args)
}
// Busy information stays on the server. The customer can ask only about
// the finite set of dates offered to this room by the actual host.
function free(ctx,member,start,minutes){
  return Date.parse(start)>Date.now()&&!ctx.db.prepare(`SELECT 1 FROM lg_team_meetings
    WHERE workspace_id=? AND starts<? AND ends>?
      AND (member_id=? OR EXISTS(SELECT 1 FROM json_each(guests) WHERE value=?)) LIMIT 1`)
    .get(ctx.workspace,finish(start,minutes),start,member,member)
}
export function appointment(ctx){
  const v=open(ctx)
  if(!v)return null
  const slots=JSON.parse(v.slots),valid=hostActive(ctx,v)
  return {id:v.id,revision:v.revision,subject:v.subject,slots,minutes:v.minutes,starts:v.starts,
    ends:v.starts?v.until:null,available:v.starts?[]:slots.map(start=>valid&&free(ctx,v.member,start,v.minutes))}
}
export function releaseTime(ctx,reason='',operatorOnly=false){
  const v=open(ctx)
  if(!v||operatorOnly&&v.role!=='operator')return
  ctx.db.prepare("DELETE FROM lg_team_meetings WHERE workspace_id=? AND id=? AND provider='customer'")
    .run(ctx.workspace,v.id)
  ctx.db.prepare("UPDATE bos_result_links SET cancelled=1 WHERE room=? AND kind='meeting' AND item=?").run(v.room,v.id)
  ctx.db.prepare('DELETE FROM bos_appointments WHERE room=?').run(v.room)
  emit(ctx,'timeCancelled',{id:v.id,title:v.subject,text:reason,when:v.starts??undefined})
  stamp(ctx.db,ctx.staff,'appointment.cancel')
}
function offer(ctx,b){
  const {staff,room,db}=ctx
  permit(staff&&!staff.mobileGrant)
  const member=memberOf(staff),{subject,minutes,slots}=b
  requireThat(member&&single(subject,140)&&Number.isInteger(minutes)&&minutes>=10&&minutes<=240&&
    Array.isArray(slots)&&slots.length>=2&&slots.length<=4)
  const now=Date.now()
  requireThat(slots.every((s,i)=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\.000Z$/.test(s)&&
    Date.parse(s)>now&&Date.parse(s)<=now+366*1440*minute&&new Date(s).toISOString()===s&&
    (i===0||s>=finish(slots[i-1],minutes))))
  requireThat(!open(ctx),409,'appointment_exists')
  requireThat(slots.every(s=>free(ctx,member,s,minutes)),409,'time_busy')
  const id=uid()
  db.prepare('DELETE FROM bos_appointments WHERE room=? AND until<=?').run(room.id,time())
  db.prepare(`INSERT INTO bos_appointments(room,id,subject,minutes,slots,until,host,member,grant_rev,role,app_role,revision)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,1)`).run(room.id,id,subject,minutes,JSON.stringify(slots),slots.at(-1),staff.userId,
      member,staff.membershipRevision??0,staff.role,staff.membershipRole??staff.appRole)
  emit(ctx,'timeOffered',{id,title:subject,choices:slots})
  stamp(db,staff,'appointment.offer')
  return {id,revision:1,state:'offered'}
}
export function planTime(ctx,b){
  const {room,db,workspace}=ctx
  if(b.action==='offerTime')return offer(ctx,b)
  requireThat(isId(b.id))
  const v=open(ctx)
  available(v&&v.id===b.id)
  current(b.revision===v.revision)
  if(b.action==='cancelTime'){
    requireThat(single(b.reason,300))
    releaseTime(ctx,b.reason)
    return {id:v.id,revision:v.revision+1,state:'cancelled'}
  }
  permit(!ctx.staff&&b.action==='bookTime')
  const slots=JSON.parse(v.slots)
  requireThat(Number.isInteger(b.index)&&b.index>=0&&b.index<slots.length)
  const starts=slots[b.index],ends=finish(starts,v.minutes)
  current(!v.starts)
  requireThat(hostActive(ctx,v)&&free(ctx,v.member,starts,v.minutes),409,'time_busy')
  const at=time()
  // The only calendar record is a neutral, non-identifying busy block.
  // Neither customer data nor a return link enters an external subscription.
  db.prepare(`INSERT INTO lg_team_meetings(workspace_id,id,member_id,title,starts,ends,link,guests,provider,created_at,updated_at)
    VALUES(?,?,?,'bOS',?,?,NULL,'[]','customer',?,?)`).run(workspace,v.id,v.member,starts,ends,at,at)
  db.prepare('UPDATE bos_appointments SET starts=?,until=?,revision=revision+1 WHERE room=?').run(starts,ends,room.id)
  emit(ctx,'timeBooked',{id:v.id,title:v.subject,when:starts})
  return {id:v.id,revision:v.revision+1,state:'booked'}
}
