import {command,available,current,isId,permit,rate,requireThat,stamp,time,validates} from './base.mjs'
import {estimatedZones} from './area-zones.mjs'
import {joins} from './reception.mjs'

export function contactSchema(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS bos_contact_zones(
      lead TEXT PRIMARY KEY REFERENCES lg_leads(id) ON DELETE CASCADE,
      workspace TEXT NOT NULL, zone TEXT, updated TEXT NOT NULL, editor TEXT NOT NULL, version INTEGER NOT NULL);
  `)
}
function lookup(ctx,lead){
  requireThat(isId(lead))
  const {db,workspace:w,staff,scope}=ctx
  permit(staff)
  const row=available(db.prepare(`SELECT l.id,l.operator_id manager,l.phone,l.revision,z.version,z.zone
    FROM lg_leads l`+joins+`
    LEFT JOIN bos_contact_zones z ON z.lead=l.id AND z.workspace=l.workspace_id
    WHERE l.workspace_id=? AND l.id=? AND l.is_test=0 AND l.quality_status='valid'
    AND l.duplicate_of IS NULL AND (`+scope.sql+')').get(w,lead,...scope.args))
  permit(staff.role!=='operator'||staff.userId===row.manager)
  return row
}
const result=({phone,revision,zone,version})=>({zone,version:version??0,record:revision,estimate:estimatedZones(phone)})
export function contactTime(ctx){
  const {db,staff,room}=ctx
  if(!staff||!room||staff.role==='operator'&&staff.userId!==room.manager)return
  const row=db.prepare(`SELECT l.phone,l.revision,z.version,z.zone FROM lg_leads l
      LEFT JOIN bos_contact_zones z ON z.lead=l.id AND z.workspace=l.workspace_id
      WHERE l.workspace_id=? AND l.id=? AND l.is_test=0 AND l.quality_status='valid' AND l.duplicate_of IS NULL`).get(ctx.workspace,room.lead)
  return row?result(row):undefined
}
function timeZone(value){
  if(typeof value!=='string'||value.length>64||!/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z][A-Za-z0-9_+.-]*){1,2})$/.test(value))return false
  try{new Intl.DateTimeFormat('en-US',{timeZone:value});return true}catch{return false}
}
export function contact(ctx,b){
  const {db,workspace:w,staff}=ctx
  const row=lookup(ctx,b.lead)
  if(b.action==='contactTime'){
    requireThat(validates(b,['action','requestId','lead']))
    return result(row)
  }
  permit(!staff.mobileGrant)
  requireThat(validates(b,['action','requestId','lead','version','zone','record','room'])&&
    b.action==='changeZone'&&(b.zone===null||timeZone(b.zone)))
  if(b.room)current(!!db.prepare('SELECT 1 FROM bos_rooms WHERE id=? AND lead=? AND workspace=?').get(b.room,b.lead,w))
  return command(ctx,b,'zone/'+row.id,()=>{
    current((row.version??0)===b.version&&b.record===row.revision)
    rate(ctx,'contact.zone',40)
    const revision=b.version+1
    current(db.prepare(`INSERT INTO bos_contact_zones(lead,workspace,zone,updated,editor,version) VALUES(?,?,?,?,?,?)
      ON CONFLICT(lead) DO UPDATE SET zone=excluded.zone,updated=excluded.updated,editor=excluded.editor,version=excluded.version
      WHERE bos_contact_zones.version=? AND bos_contact_zones.workspace=?`).run(row.id,w,b.zone,time(),ctx.person,revision,b.version,w).changes===1)
    stamp(db,staff,'case.zone')
    return {revision}
  })
}
