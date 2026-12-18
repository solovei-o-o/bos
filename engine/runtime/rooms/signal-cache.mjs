// Only counters, partitioned by database and a hash of the freshly checked
// SQL grant. Never store a session, call, message or room here.
const stores=new WeakMap()
const revision=db=>db.prepare('SELECT total_changes() n,(SELECT data_version FROM pragma_data_version) version').get()

export function counters(db){
  const current=revision(db)
  let state=stores.get(db)
  if(!state||state.n!==current.n||state.version!==current.version){
    state={...current,byGrant:new Map()}
    stores.set(db,state)
  }
  return state.byGrant
}

// A visible visitor sends a heartbeat every few seconds. Only this exact
// write is unrelated to the badge query. Do not advance over any other
// mutation, trigger side effect or external commit. Deadlines and grant
// predicates are checked independently on every read.
export function recordPresence(db,room,now){
  const row=db.prepare('UPDATE bos_rooms SET seen=? WHERE id=?').run(now,room)
  const state=stores.get(db)
  if(!state||row.changes!==1||!db.inTransaction)return
  const current=revision(db)
  if(Number.isSafeInteger(current.n)&&current.n===state.n+1&&current.version===state.version)state.n=current.n
}
