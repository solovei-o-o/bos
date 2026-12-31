// Positions are personal, not read receipts for other users. No prompt, chat
// text, timestamp or user name is written to this table or the event log.
import {check,exact} from './secure.mjs'
export async function positions({db,p,key}){
 const reader=await key.tag('reader',p.id)
 const rows=(await db.prepare('SELECT * FROM bos_cursors WHERE reader=?').bind(reader).all()).results
 const values=await Promise.all(rows.map(async r=>{
   const name=await key.open(['cursor',reader,r.room,r.seq],r.box)
   return [name,r.seq]
 }))
 return Object.fromEntries(values)
}
export async function advance({db,key,p,s},input){
 const {room,seq}=exact(input,['room','seq'])
 check(['dot','session'].includes(room),'denied',403)
 check(Number.isSafeInteger(seq)&&seq>0&&seq<=s.seq,'stale',409)
 const reader=await key.tag('reader',p.id)
 const id=await key.tag('cursor room',reader,room)
 const box=await key.seal(['cursor',reader,id,seq],room)
 // A delayed phone request must not move the desktop backward.
 await db.batch([db.prepare('INSERT INTO bos_cursors(reader,room,seq,box) VALUES(?,?,?,?) ON CONFLICT(reader,room) DO UPDATE SET seq=excluded.seq,box=excluded.box WHERE excluded.seq>bos_cursors.seq').bind(reader,id,seq,box)])
 return {saved:true}
}
