// Run the final bundle and a real SQLite Durable Object inside workerd.
// Both the egress service and asset store are isolated from the network.
import {createRequire} from 'node:module'
import {statSync,readdirSync,readFileSync as file,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {synthetic,secret,token,challenge} from './mock.mjs'
import {issuer,prefix} from '../logic.mjs'
const {Miniflare,convertV4MiniflareOptions,Response:MFResponse}=createRequire(import.meta.url)('miniflare')
const target=resolve(process.argv[2])
const config=JSON.parse(file(join(target,'wrangler.jsonc'))),receipt=JSON.parse(file(join(target,'receipt.json')))
const state=mkdtempSync(join(tmpdir(),'bos-x-qa-'))
const provider=synthetic({mode:'timeout',transport:true})
let checkRedirect=true,leaked=false,priceSearches=0
const hash=data=>createHash('sha256').update(data).digest('hex')
const scriptPath=join(target,'worker.mjs')
assert.equal(hash(file(scriptPath)),receipt.worker)
const spawn=()=>new Miniflare(convertV4MiniflareOptions({
  resourcePersistencePath:state,isolatedResourcePersistencePath:state,
  modules:true,script:file(scriptPath,'utf8'),name:config.name,compatibilityDate:config.compatibility_date,
  durableObjects:{ORDERS:{className:'Orders',useSQLite:true}},
  serviceBindings:{ASSETS:async r=>{
    const f=new URL(r.url).pathname.slice(1)
    assert(Object.hasOwn(receipt.assets,f))
    return new MFResponse(file(join(target,'public',f)))
  }},
  outboundService:async r=>{
    if(r.url==='https://console.vast.ai/api/v0/bundles/'){
      priceSearches++
      const qs=await r.json()
      assert.equal(r.method,'POST')
      assert.equal(qs.type,'ondemand')
      assert.equal(qs.allocated_storage,60)
      assert.equal(qs.gpu_ram.gte,32000)
      assert(!r.headers.has('authorization')&&!r.headers.has('cookie'))
      assert(!JSON.stringify(qs).includes(token))
      return new MFResponse(JSON.stringify({offers:[{id:7,machine_id:33,verification:'verified',
        gpu_name:'RTX A6000',gpu_ram:49140,cpu_arch:'amd64',num_gpus:1,geolocation:'Test, NL',
        reliability:.998,cuda_max_good:12.9,compute_cap:860,disk_space:180,rentable:true,rented:false,
        duration:800*3600,dph_total:.5,storage_cost:.3,inet_up_cost:.02,inet_down_cost:.03,
        extra:'private-machine-data'}]}),{headers:{'content-type':'application/json'}})
    }
    if(new URL(r.url).origin!=='https://app.bitlaunch.io'){
      leaked=true
      return new MFResponse(null,{status:404})
    }
    if(checkRedirect)return new MFResponse(null,{status:302,headers:{location:'https://test.invalid/not-the-provider'}})
    const rep=await provider.call(r.url,{method:r.method,headers:{Authorization:r.headers.get('authorization')},
      body:r.method==='POST'?await r.text():undefined}).catch(()=>new Response(null,{status:504}))
    return new MFResponse(await rep.arrayBuffer(),{status:rep.status,headers:Object.fromEntries(rep.headers)})
  }
}))
let worker=spawn()
const start=issuer+prefix
async function api(action,data={}){
  const res=await worker.dispatchFetch(start+'api/'+action,{method:'POST',
    headers:{origin:issuer,'content-type':'application/json','x-bos-setup':'1'},body:JSON.stringify({token,...data})})
  const value=await res.json()
  assert(!JSON.stringify(value).includes(token))
  return value
}
try{
  for(const [name,sha] of Object.entries(receipt.assets)){
    const r=await worker.dispatchFetch(start+(name==='index.html'?'':name))
    if(name.endsWith('.part')){
      assert.equal(r.status,404)
      assert.match(r.headers.get('cache-control'),/no-store/)
      await r.body?.cancel()
      continue
    }
    assert.equal(r.status,200,name)
    assert.equal(hash(Buffer.from(await r.arrayBuffer())),sha)
  }
  for(const [sum,k] of Object.entries(receipt.kits??{})){
    const endpoint=start+'kit/'+sum+'.tar.gz'
    const head=await worker.dispatchFetch(endpoint,{method:'HEAD'})
    assert.equal(head.status,200)
    assert.equal(Number(head.headers.get('content-length')),k.bytes)
    assert.equal(head.headers.get('content-disposition'),'attachment; filename="'+k.file+'"')
    assert.equal(head.headers.get('x-checksum-sha256'),sum)
    const full=await worker.dispatchFetch(endpoint)
    assert.equal(full.status,200)
    assert.equal(hash(Buffer.from(await full.arrayBuffer())),sum)
    const boundary=k.parts[0].bytes
    for(const [range,begin,end] of [['bytes=0-63',0,64],['bytes=-39',k.bytes-39,k.bytes],
      ['bytes='+(boundary-9)+'-'+(boundary+12),boundary-9,boundary+13]]){
      const r=await worker.dispatchFetch(endpoint,{headers:{range}})
      assert.equal(r.status,206)
      assert.equal(r.headers.get('content-range'),'bytes '+begin+'-'+(end-1)+'/'+k.bytes)
      assert.equal(Number(r.headers.get('content-length')),end-begin)
      const row=Buffer.from(await r.arrayBuffer())
      const wanted=Buffer.concat(k.parts.map(({path})=>file(join(target,'public',path)))).subarray(begin,end)
      assert.deepEqual(row,wanted)
    }
    const fail=await worker.dispatchFetch(endpoint,{headers:{range:'bytes='+k.bytes+'-'}})
    assert.equal(fail.status,416)
    console.log('Verified complete and resumed',k.file,k.bytes)
  }
  assert.equal(priceSearches,0)
  for(let i=0;i<2;i++){
    const quote=await worker.dispatchFetch(start+'market.json',{headers:{authorization:token,cookie:token}})
    assert.equal(quote.status,200)
    assert.match(quote.headers.get('cache-control'),/no-store/)
    const rates=await quote.json()
    assert.equal(rates.offers.length,1)
    assert.equal(rates.offers[0].hourly,.5)
    assert.equal(rates.offers[0].region,'Test, NL')
    assert.doesNotMatch(JSON.stringify(rates),/machine_id|private-machine-data|zero-authority/)
  }
  assert.equal(priceSearches,1)
  assert.equal((await worker.dispatchFetch(start+'market.json',{method:'POST'})).status,405)
  for(const path of ['kit/missing.tar.gz','api/order','not-found','bin/test.sh','?token=wrong']){
    const r=await worker.dispatchFetch(start+path)
    assert.ok([404,405].includes(r.status))
    await r.text()
  }
  assert.equal(provider.events.length,0)
  assert.equal((await api('options')).error,'provider')
  assert.equal(leaked,false)
  checkRedirect=false
  const list=await api('options')
  assert.equal(list.release,receipt.release)
  const plan={quote:list.choices[0].id,secret,accept:true,challenge}
  const answers=await Promise.all(Array.from({length:6},()=>api('order',plan)))
  assert.equal(answers.filter(x=>x.status==='unknown').length,1)
  assert.equal(provider.orders.length,1)
  assert.equal(provider.orders[0].initscript.includes(receipt.release+'.sh'),true)
  // Restart, hide the server briefly and replay the pending order.
  provider.orders.pop()
  assert.equal((await api('state',{challenge})).status,'unknown')
  const persisted=readdirSync(state,{recursive:true}).map(s=>join(state,s)).filter(p=>statSync(p).isFile())
  assert.ok(persisted.some(p=>p.endsWith('.sqlite')))
  for(const p of persisted){
    const bytes=file(p)
    for(const text of [token,secret,provider.state.uid,provider.state.ip])assert(!bytes.includes(text))
  }
  await worker.dispose()
  worker=spawn()
  assert.equal((await api('state',{challenge})).status,'unknown')
  assert.equal((await api('recheck',{challenge})).status,'unknown')
  assert.equal((await api('order',plan)).status,'pending')
  assert.equal((await api('order',{...plan,challenge:'f'.repeat(64)})).error,'busy')
  assert.equal(leaked,false)
  assert.equal(provider.orders.length,0)
  assert.equal(priceSearches,1)
  console.log('PASS workerd. Anonymous quotes cached. All assets verified, six simultaneous requests, one provider submission, zero replay after restart.')
}finally{
  await worker.dispose()
  rmSync(state,{force:true,recursive:true})
}
