// A Web Lock serializes JS callbacks, not the propagation of localStorage
// between WebKit processes. Elect one tab in a single IndexedDB transaction.
// Only per-member event hashes are kept. They never grant access to a record.
const database='bos.alerts'
const receipts='signals'
const digest=/^[0-9a-f]{64}$/

// true = this tab claimed the event, false = another tab already did,
// null = storage unavailable (use the older best-effort fallback).
export function claimSignal(identity:string,event?:string):Promise<boolean|null>{
  if(!digest.test(identity)||event!==undefined&&!digest.test(event))return Promise.resolve(null)
  return new Promise<boolean|null>(resolve=>{
    let req:IDBOpenDBRequest
    try{req=indexedDB.open(database,1)}catch{resolve(null);return}
    let cancelled=false
    req.onerror=req.onblocked=()=>{cancelled=true;resolve(null)}
    req.onupgradeneeded=()=>{req.result.createObjectStore(receipts)}
    req.onsuccess=()=>{
      const db=req.result
      try{
        if(cancelled)return
        const tx=db.transaction(receipts,'readwrite')
        const store=tx.objectStore(receipts)
        let claimed=false
        tx.onabort=()=>resolve(null)
        tx.oncomplete=()=>resolve(claimed)
        // Clear this profile on sign-out or when system alerts are disabled.
        if(event===undefined){store.delete(identity);return}
        const query=store.get(identity)
        query.onsuccess=()=>{
          const ids:string[]=Array.isArray(query.result)?query.result:[]
          if(ids.includes(event))return
          store.put([...ids.slice(-63),event],identity)
          claimed=true
        }
      }catch{resolve(null)}
      finally{db.close()} // Allows outstanding transactions to finish.
    }
  })
}
