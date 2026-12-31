// A bounded wake-up, not a subscription to messages. No event payload or
// account record enters this table. Only the server chooses the channels.
// Clients check permissions again and read committed data after every wake.
function updates(max,roomMax,sessionMax,timeout){
  const pools=new WeakMap()
  function wait(db,view,signal){
    let pool=pools.get(db)
    if(!pool){pool=new Set();pools.set(db,pool)}
    if(pool.size>=max||signal.aborted)return null
    let room=0,session=0
    for(const w of pool){
      if(w.room===view.room&&w.staff===view.staff)room++
      if(w.session===view.session)session++
    }
    if(room>=roomMax||session>=sessionMax)return null
    return new Promise(resolve=>{
      const finish=()=>{
        clearTimeout(timer)
        signal.removeEventListener('abort',finish)
        pool.delete(entry)
        resolve()
      }
      const timer=setTimeout(finish,timeout)
      const entry={room:view.room,session:view.session,staff:view.staff,second:view.second,finish}
      signal.addEventListener('abort',finish,{once:true})
      pool.add(entry)
    })
  }
  function wake(db,id,staffOnly){
    const pool=pools.get(db)
    if(!id||!pool?.size)return
    // A write may still roll back. Promise callbacks run after this
    // synchronous transaction returns. No caller receives the write itself.
    for(const w of pool)if((w.room===id||w.second===id)&&(!staffOnly||w.staff))w.finish()
  }
  return {wait,wake}
}
// Independent budgets, so staff tabs never take up visitor connections.
export const {wait:waitForUpdate,wake:notify}=updates(48,6,2,15000)
export const {wait:waitForDesk,wake:refreshDesk}=updates(768,8,6,10500)
