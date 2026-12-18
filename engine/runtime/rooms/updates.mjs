// A bounded wake-up, not a subscription to messages. No event payload or
// account record enters this table. A fresh authorization check and query
// decide what, if anything, the waiting browser can fetch.
const pools=new WeakMap()
export function waitForUpdate(db,view,signal){
  let pool=pools.get(db)
  if(!pool){pool=new Set();pools.set(db,pool)}
  if(pool.size>=48||signal.aborted)return null
  let room=0,session=0
  for(const w of pool){
    if(w.room===view.room&&w.staff===view.staff)room++
    if(w.session===view.session)session++
  }
  if(room>=6||session>=2)return null
  return new Promise(resolve=>{
    const finish=()=>{
      clearTimeout(timer)
      signal.removeEventListener('abort',finish)
      pool.delete(entry)
      resolve()
    }
    const timer=setTimeout(finish,15000)
    const entry={room:view.room,session:view.session,staff:view.staff,finish}
    signal.addEventListener('abort',finish,{once:true})
    pool.add(entry)
  })
}
export function notify(db,id,staffOnly){
  const pool=pools.get(db)
  if(!pool?.size)return
  // The event is written inside a synchronous transaction. Promise handlers
  // run after it returns. Only a new query can observe committed rows.
  for(const w of pool)if(w.room===id&&(!staffOnly||w.staff))w.finish()
}
