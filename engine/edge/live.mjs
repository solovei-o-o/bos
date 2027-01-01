// Temporary fan-out for one owner's desktop. Only fixed stage names and
// millisecond timestamps. No access to prompts, actions, workspaces or files.
import {boundedBody,deny} from './bridge.mjs'
const stages=new Set(['ready','thinking','acting','checking','waiting','finished','stopped'])
const id=k=>typeof k==='string'&&/^[a-f0-9]{32}$/.test(k)
const valid64=s=>typeof s==='string'&&/^[a-zA-Z0-9+/]{86,87}={1,2}$/.test(s)&&s.length===88
const unpack=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const prefix=new TextEncoder().encode('bOS/Codex/phase/1\n')
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
const json=data=>Response.json(data,{headers})
const validItem=(row,now)=>Array.isArray(row)&&row.length===3&&id(row[0])&&stages.has(row[1])&&
  Number.isSafeInteger(row[2])&&row[2]<=now+5000&&row[2]>=now-120000

// Signatures on this endpoint have no authority anywhere else, including
// the private /v1/office bridge. Authenticate before touching office state.
export async function publish(req,env){
  const u=new URL(req.url)
  const sig=req.headers.get('X-bOS-Signature')
  if(req.method!=='POST'||u.search||u.origin!==env.BOS_MACHINE_ORIGIN||
    !/^[a-f0-9]{64}$/.test(env.BOS_CODEX_OFFICE||'')||!valid64(env.BOS_CODEX_DEVICE)||
    req.headers.get('Content-Type')!=='application/json'||!valid64(sig)||
    ['Origin','Cookie','Authorization','Sec-Fetch-Site'].some(name=>req.headers.has(name)))return deny()
  try{
    const body=await boundedBody(req,4096)
    const key=await crypto.subtle.importKey('raw',unpack(env.BOS_CODEX_DEVICE),{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
    const message=new Uint8Array(prefix.length+body.length)
    message.set(prefix);message.set(body,prefix.length)
    if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,unpack(sig),message))return deny()
    const data=JSON.parse(new TextDecoder().decode(body))
    const now=Date.now()
    if(!data||Object.keys(data).length!==2||!Number.isSafeInteger(data.at)||Math.abs(data.at-now)>30000||
       !Array.isArray(data.events)||data.events.length>32||!data.events.every(r=>validItem(r,now)))return deny()
    const office=env.COMPANY.get(env.COMPANY.idFromString(env.BOS_CODEX_OFFICE))
    return await office.acceptPhases(data)
  }catch{return deny()}
}

export function relay(){
  // No storage binding. A room only exists for a recently visible owner tab.
  const rooms=new Map()
  let latest=0
  function prune(now){
    for(const [key,room] of rooms)if(room.until<now&&!room.listeners.size)rooms.delete(key)
  }
  return {
    accept({at,events}){
      const now=Date.now()
      prune(now)
      if(at<=latest)return deny(409)
      latest=at
      for(const [key,phase,time] of events){
        const room=rooms.get(key)
        if(!room||time<=(room.last?.at??0))continue
        room.last={phase,at:time}
        // A short, memory-only cursor keeps a fast tool return from
        // overwriting its start while the long poll is reconnecting.
        room.frames.push(room.last)
        if(room.frames.length>32)room.frames.shift()
        for(const wake of room.listeners)wake()
      }
      return json({watch:[...rooms.keys()]})
    },
    async read(bytes){
      let query
      try{query=JSON.parse(new TextDecoder().decode(bytes))}catch{return deny(400)}
      const trail=query?.trail===1
      if(!query||Object.keys(query).length!==(trail?3:2)||!id(query.channel)||!Number.isSafeInteger(query.after)||query.after<0)return deny(400)
      const now=Date.now()
      prune(now)
      const key=query.channel
      if(!rooms.has(key)){
        if(rooms.size>=32)return deny(429)
        rooms.set(key,{listeners:new Set(),frames:[]})
      }
      const room=rooms.get(key)
      if(room.listeners.size>=4)return deny(429)
      room.until=now+20000
      if(!room.last||room.last.at<=query.after){
        await new Promise(resolve=>{
          const wake=()=>{clearTimeout(timer);room.listeners.delete(wake);resolve()}
          const timer=setTimeout(wake,5200)
          room.listeners.add(wake)
        })
      }
      if(!room.last)return new Response(null,{status:204,headers})
      if(!trail)return json(room.last)
      const cutoff=Date.now()-120000
      room.frames=room.frames.filter(frame=>frame.at>=cutoff)
      return json({current:room.last,frames:room.frames.filter(frame=>frame.at>query.after)})
    }
  }
}
