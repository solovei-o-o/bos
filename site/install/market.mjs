// Read-only quote for the public page. No key, account or user-specific
// filters ever enter this request. The signed VPS makes its own selection.
import {bounded,issuer,prefix} from './logic.mjs'
import {gpuQuery} from '../../engine/runtime/x/catalog.mjs'
import {quoteTTL} from './prices.mjs'

const label=v=>typeof v==='string'?v.replace(/[^\p{L}\d +(),._-]/gu,'').trim().slice(0,90):''
const id=v=>Number.isSafeInteger(v)&&v>0
const metric=v=>Number.isFinite(v)&&v>=0
const price=v=>metric(v)&&v<=10000

// Preserve the eight-slot sort order in engine/runtime/x/vast.mjs.
// A contract test checks this against the real installer without a rental.
export function readMarket(data,at,model='35b'){
  const query=gpuQuery(model),minRam=query.gpu_ram.gte,gpuDisk=query.allocated_storage
  if(!Array.isArray(data?.offers)||data.offers.length>query.limit)throw Error('Market data unavailable')
  const rows=[]
  for(const v of data.offers){
    if(!id(v?.id)||!id(v.machine_id)||v.rentable!==true||v.rented!==false||
      !(v.verification==='verified'||v.verification===undefined&&v.verified===true)||v.verified===false||
      !['amd64','x86_64'].includes(v.cpu_arch)||v.num_gpus!==1||!label(v.gpu_name)||!label(v.geolocation)||
      ![v.gpu_ram,v.disk_space,v.reliability,v.cuda_max_good,v.compute_cap,v.duration].every(metric)||
      ![v.dph_total,v.storage_cost,v.inet_up_cost,v.inet_down_cost].every(price)||
      v.duration<86400||v.cuda_max_good<12.8||v.compute_cap<800||v.reliability<.99||v.reliability>1||
      v.dph_total===0||v.gpu_ram<minRam||v.disk_space<gpuDisk)continue
    const ends=Math.floor(Math.min(at+v.duration*1000,v.end_date==null?Infinity:v.end_date*1000))
    if(!id(ends)||ends<=at)continue
    rows.push({id:v.id,gpu:label(v.gpu_name),region:label(v.geolocation),ram:v.gpu_ram,
      hourly:v.dph_total,storage:v.storage_cost,down:v.inet_down_cost,up:v.inet_up_cost,ends})
  }
  const prices=rows.sort((a,b)=>a.hourly-b.hourly||a.id-b.id).map(({id,...plan})=>plan)
  // Never mix the remaining market sample into the private wizard's list.
  return {at,offers:prices.slice(0,8),additional:prices.slice(8)}
}

export async function fetchMarket(call=fetch,model='35b'){
  const query=gpuQuery(model)
  const at=Date.now()
  const response=await call('https://console.vast.ai/api/v0/bundles/',{
    method:'POST',headers:{'content-type':'application/json',accept:'application/json'},
    // Workers with the current compatibility date support manual redirects.
    // Accept only the direct marketplace response. Never follow a Location.
    body:JSON.stringify(query),redirect:'manual',signal:AbortSignal.timeout(7000)
  })
  if(response.status!==200){
    await response.body?.cancel()
    throw Error('Market unavailable')
  }
  return readMarket(await bounded(response.body,1024*1024),at,model)
}

// Cloudflare cache entries are independent of request headers or identity.
// Keep even a failed lookup briefly to avoid hammering an unavailable vendor.
export async function cachedMarket(cache,call=fetch,model='35b'){
  const cacheKey=issuer+prefix+'_cache/market-'+model+'-v2'
  if(cache){
    try{
      const cached=await cache.match(cacheKey)
      if(cached){
        const {until,value}=await cached.json()
        if(until>Date.now())return value
      }
    }catch{/* Pricing works without the edge cache. */}
  }
  const value=await fetchMarket(call,model).catch(()=>null)
  if(cache){
    const ttl=value?quoteTTL:15
    try{
      await cache.put(cacheKey,Response.json({until:Date.now()+ttl*1000,value},{
        headers:{'Cache-Control':'public, max-age='+ttl}
      }))
    }catch{/* Cache failures must not block installation. */}
  }
  return value
}
