import {sha256Hex as digest} from '../core.mjs'
import {randomUUID,randomBytes} from 'node:crypto'
import {notify} from './updates.mjs'
import {logOperation} from '../suite.mjs'

export const uid=randomUUID
export const token=()=>randomBytes(32).toString('base64url')
export {digest}
export const time=()=>new Date().toISOString()
export const isId=s=>typeof s==='string'&&/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(s)
export const isToken=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(s)
export const one=(s,list)=>typeof s==='string'&&list.includes(s)
export function requireThat(value,status=422,code='invalid_input'){
  if(!value)throw Object.assign(new Error(code),{name:'RequestDenied',status,code})
  return value
}
export const available=x=>requireThat(x,404,'not_available')
export const current=x=>requireThat(x,409,'stale')
export const permit=x=>requireThat(x,403,'access_denied')
export function validates(o,keys){
  return o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k))
}
export const single=(s,max,min=1)=>typeof s==='string'&&s.trim()===s&&s.length>=min&&s.length<=max&&!/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(s)
export const paragraph=(s,max,min=1)=>typeof s==='string'&&s.trim()===s&&s.length>=min&&s.length<=max&&
  !/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(s.replace(/[\n\t]/g,''))
export const label=(s,n)=>String(s||'').replace(/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/gu,' ').trim().slice(0,n)
export const destinations=['home','messages','documents','decisions','terminal','portfolio','orders','ledger','alerts','payments','activity','bonds','accounts','watchlist','lab']
export const stamp=(db,staff,action)=>{if(staff)logOperation(db,staff,'bos.'+action)}
export function emit(ctx,kind,body={},visibility='shared'){
  const {db,room,side,person,label:name}=ctx
  const at=time()
  const {lastInsertRowid:seq}=db.prepare(`INSERT INTO bos_events(room,visibility,author,side,label,kind,body,at)
    VALUES(?,?,?,?,?,?,?,?)`).run(room.id,visibility,person,side,name,kind,JSON.stringify(body),at)
  db.prepare('UPDATE bos_rooms SET updated=? WHERE id=?').run(at,room.id)
  notify(db,room.id,visibility==='staff'&&kind!=='suspend')
  return seq
}
// No content from a counterparty is executed as a command. Run mutations in
// the caller's SQL transaction. Store only replay-safe public reference IDs.
export function command(ctx,b,scope,fn){
  const {db,person}=ctx
  requireThat(isId(b.requestId))
  const hash=digest(JSON.stringify(b))
  const old=db.prepare('SELECT * FROM bos_commands WHERE principal=? AND request_id=?').get(person,b.requestId)
  if(old){
    requireThat(old.scope===scope&&old.digest===hash,409,'request_id_reused')
    return {...JSON.parse(old.receipt),replayed:true}
  }
  const result=fn()
  const safe=Object.fromEntries(Object.entries(result).filter(([k,v])=>['id','revision','seq','ok','state','lot'].includes(k)
    &&(typeof v==='number'||v===true||isId(v)||k==='state'&&typeof v==='string'&&/^[a-z-]{2,24}$/.test(v))))
  db.prepare('INSERT INTO bos_commands VALUES(?,?,?,?,?,?)').run(person,b.requestId,scope,hash,JSON.stringify(safe),Date.now())
  return result
}
export function controls(ctx){
  const {staff}=ctx
  return !!staff&&(staff.role==='admin'||staff.role==='sales_head')
}

// Each feature gets its own weak registry. Closing a company can release
// its state without sharing entries across modules or storing them on disk.
export function mapsByDatabase(){
  const stores=new WeakMap()
  return db=>{
    let rows=stores.get(db)
    if(!rows){rows=new Map();stores.set(db,rows)}
    return rows
  }
}
const rates=mapsByDatabase()
export function rate(ctx,kind,cap,ms=60000){
  const buckets=rates(ctx.db)
  const key=kind+'|'+ctx.person,now=Date.now()
  let bucket=buckets.get(key)
  if(!bucket||bucket.end<=now){
    if(buckets.size>=4096)for(const [id,old] of buckets)if(old.end<=now)buckets.delete(id)
    requireThat(buckets.size<4096,429,'slow_down')
    buckets.set(key,bucket={n:0,end:now+ms})
  }
  requireThat(++bucket.n<=cap,429,'slow_down')
}
export function expireRoomAccess(db){
  const at=Date.now()
  db.prepare('DELETE FROM bos_guest_sessions WHERE expires<=?').run(at)
  db.prepare('DELETE FROM bos_invitations WHERE expires<=?').run(at)
  db.prepare('DELETE FROM bos_commands WHERE at<?').run(at-30*86400000)
  db.prepare('DELETE FROM bos_paper_quotes WHERE expires<=?').run(at)
}
