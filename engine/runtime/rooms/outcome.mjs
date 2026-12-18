import {time,isId,one,requireThat,available,current,rate} from './base.mjs'
import {openDocument} from './documents.mjs'

// Evidence comes from an existing, shared object in this conversation. The
// caller cannot supply the title, appointment time or verification result.
export function tie(ctx,decision,link){
  const {room,db}=ctx
  db.prepare('DELETE FROM bos_result_links WHERE decision=? AND room=?').run(decision,room.id)
  if(link==null)return
  requireThat(isId(link.id)&&one(link.kind,['document','meeting']))
  const {id,kind}=link
  let details
  if(kind==='document'){
    const v=openDocument(ctx,{id})
    current(v.status==='signed'&&v.hash===link.hash)
    details={name:v.content.title,hash:v.hash,revision:v.revision}
  }else{
    const v=available(db.prepare('SELECT * FROM bos_appointments WHERE id=? AND room=?').get(id,room.id))
    current(!!v.starts&&v.revision===link.revision&&v.until>time())
    details={name:v.subject,starts:v.starts,revision:v.revision}
  }
  db.prepare('INSERT INTO bos_result_links(decision,room,kind,item,details) VALUES(?,?,?,?,?)')
    .run(decision,room.id,kind,id,JSON.stringify(details))
}
export function acceptLink(ctx,decision,checked){
  const row=ctx.db.prepare('SELECT * FROM bos_result_links WHERE decision=? AND room=?').get(decision,ctx.room.id)
  if(!row){current(checked==null);return}
  requireThat(!row.cancelled,409,'meeting_cancelled')
  current(checked===row.item)
  const d=JSON.parse(row.details)
  if(row.kind==='document'){
    const doc=openDocument(ctx,{id:row.item})
    current(doc.hash===d.hash&&doc.revision===d.revision&&doc.status==='signed')
  }
  // A booking confirms an agreed time only. Its completion is a separate
  // human judgement. The time snapshot survives a subsequent appointment.
}
export function decisions(ctx){
  return ctx.db.prepare(`SELECT d.id,d.initiator,d.question,d.choices,d.choice,d.reason,d.result,d.rate,d.feedback,
    d.state,d.revision,d.created,d.updated,l.kind,l.item,l.details,l.cancelled,f.verdict
    FROM bos_decisions d
    LEFT JOIN bos_result_links l ON l.decision=d.id AND l.room=d.room
    LEFT JOIN bos_result_feedback f ON f.decision=d.id AND f.person=?
    WHERE d.room=? ORDER BY (d.state IN ('accepted','declined','withdrawn')) ASC,d.updated DESC LIMIT 72`)
    .all(ctx.person,ctx.room.id)
    .map(({kind,item,details,cancelled,verdict,...d})=>({...d,choices:JSON.parse(d.choices),
      ...(kind?{link:{...JSON.parse(details),kind,id:item,cancelled:!!cancelled}}:{}),
      ...(verdict?{assessment:verdict}:{})}))
}
export function assess(ctx,b){
  const {room,db,person}=ctx
  requireThat(isId(b.id)&&one(b.verdict,['helpful','improve','clear']))
  rate(ctx,'assess',40)
  const d=available(db.prepare('SELECT state,revision FROM bos_decisions WHERE room=? AND id=?').get(room.id,b.id))
  current(d.state==='accepted'&&b.revision===d.revision)
  if(b.verdict==='clear')db.prepare('DELETE FROM bos_result_feedback WHERE decision=? AND person=?').run(b.id,person)
  else db.prepare(`INSERT INTO bos_result_feedback VALUES(?,?,?,?) ON CONFLICT(decision,person)
    DO UPDATE SET verdict=excluded.verdict,updated=excluded.updated`).run(b.id,person,b.verdict,time())
  return {ok:true}
}
