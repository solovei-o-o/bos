import {createHmac,generateKeySync} from 'node:crypto'

// Internal Fetcher binding for a single, local bOS office. No network
// requests. The authenticated team API alone supplies these address hashes
// and must check membership again before handing its cursor to a tab.
const digest=/^[a-f0-9]{64}$/
const reject=status=>new Response(null,{status})
export function teamSignals({timeout=12000,replaceOldest=false}={}){
  const key=generateKeySync('hmac',{length:256})
  const changes=new Map(),waiting=new Set()
  let revision=0
  function cursor(keys){
    // Each half is opaque. The UI uses the first for new messages and
    // the second for silent changes such as reactions and drafts.
    const part=name=>createHmac('sha256',key)
      .update(JSON.stringify([name,keys.map(k=>[k,changes.get(k)?.[name]??0])]))
      .digest('hex').slice(0,32)
    return part('messages')+part('quiet')
  }
  function changed(keys,quiet){
    ++revision
    for(const k of keys){
      const value=changes.get(k)??{}
      value[quiet?'quiet':'messages']=revision
      changes.delete(k)
      changes.set(k,value)
      if(changes.size>4096)changes.delete(changes.keys().next().value)
    }
    for(const w of waiting)if(keys.some(k=>w.keys.includes(k)))w.finish()
    return reject(204)
  }
  function watch(keys,client,since,signal){
    if(typeof client!=='string'||!/^[a-f0-9]{32}$/.test(client)||
      typeof since!=='string'||since!==''&&!digest.test(since))return reject(400)
    if(signal?.aborted)return reject(408)
    const current=cursor(keys)
    if(current!==since)return new Response(current)
    let count=0,oldest
    for(const w of waiting)if(w.keys[0]===keys[0]){
      if(w.client===client){
        if(!replaceOldest)return reject(409)
        w.finish();continue
      }
      oldest??=w
      ++count
    }
    // The browser falls back to authorized polling if all slots are busy.
    if(count>=6&&replaceOldest)oldest.finish()
    else if(count>=6||waiting.size>=128)return reject(503)
    return new Promise(resolve=>{
      const finish=()=>{
        clearTimeout(timer)
        signal?.removeEventListener('abort',finish)
        waiting.delete(entry)
        resolve(signal?.aborted?reject(408):new Response(cursor(keys)))
      }
      const timer=setTimeout(finish,timeout)
      const entry={keys,client,finish}
      signal?.addEventListener('abort',finish,{once:true})
      waiting.add(entry)
    })
  }
  return Object.freeze({
    async fetch(url,{method,body,signal}){
      if(method!=='POST'||typeof body!=='string'||body.length>52000)return reject(400)
      let data
      try{data=JSON.parse(body)}catch{return reject(400)}
      const keys=data?.keys
      if(!Array.isArray(keys)||!keys.length||keys.length>768||keys.some(k=>typeof k!=='string'||!digest.test(k)))return reject(400)
      if(url==='https://chat.internal/change'&&keys.length<=2&&typeof data.quiet==='boolean')return changed(keys,data.quiet)
      if(url==='https://chat.internal/watch')return watch(keys,data.client,data.since,signal)
      return reject(404)
    }
  })
}
