import test from 'node:test'
import assert from 'node:assert/strict'
import {cachedMarket,fetchMarket,readMarket} from '../market.mjs'
import {application} from '../service.mjs'
import {prefix,issuer} from '../logic.mjs'
import {autoUsage,daysFor,hoursFor,pauseChoices,compare,defaults,estimate,examples,gpuDisk,hour,horizon,officeBill,referenceVPS} from '../prices.mjs'
import {offers as privateOffers} from '../../../engine/runtime/x/vast.mjs'
import {costLabels} from '../ui/price-words.mjs'

const start=Date.UTC(2027,3,1)
const good={verified:true,rentable:true,rented:false,cpu_arch:'amd64',id:10,machine_id:9001,
  gpu_name:'RTX 5090',gpu_ram:32607,num_gpus:1,disk_space:94,reliability:.995,
  dph_total:.39,storage_cost:.36,inet_up_cost:.03,inet_down_cost:.009,
  cuda_max_good:12.8,compute_cap:1100,duration:950*3600,geolocation:'Test, NL'}
const rows=(...patches)=>({offers:patches.map((delta,i)=>({...good,id:i+1,...delta}))})
const gpu=readMarket(rows({}),start).offers[0]
const plan=referenceVPS
const near=(x,target)=>assert.ok(Math.abs(x-target)<.000001,x+' vs '+target)
const access='synthetic-key-for-fixture-only'
test('the public filter and first eight prices match the signed owner installer, without an account',async()=>{
  const data=rows({gpu_ram:31999},{verification:'unverified'},{rentable:false},{rented:true},{cpu_arch:'aarch64'},
    {num_gpus:2},{reliability:.9899},{disk_space:59},{duration:86000},{compute_cap:750},
    {cuda_max_good:12.7},{dph_total:0},{storage_cost:undefined},{inet_up_cost:null},
    ...Array.from({length:11},(_,i)=>({gpu_name:'L40 '+i,dph_total:1-.02*i})))
  let expected
  const privateRows=await privateOffers(access,'35b',async(url,init)=>{
    expected=JSON.parse(init.body)
    return Response.json(data)
  })
  const {offers,additional}=await fetchMarket(async(url,init)=>{
    assert.equal(url,'https://console.vast.ai/api/v0/bundles/')
    assert.equal(init.method,'POST')
    assert.equal(init.redirect,'manual')
    assert.deepEqual(Object.keys(init.headers).sort(),['accept','content-type'])
    assert.deepEqual(JSON.parse(init.body),expected)
    assert.equal(expected.allocated_storage,gpuDisk)
    assert.equal(expected.gpu_ram.gte,32000)
    return Response.json(data)
  })
  assert.equal(offers.length,8)
  assert.equal(additional.length,3)
  const rates=({gpu,region,ram,hourly,storage,up,down})=>({gpu,region,ram,hourly,storage,up,down})
  assert.deepEqual(offers.map(rates),privateRows.map(rates))
  for(const g of [...offers,...additional])assert.deepEqual(Object.keys(g).sort(),[...Object.keys(rates(g)),'ends'].sort())
})
test('untrusted offer fields, tokens, cookies, account identifiers and upstream errors stay out of public prices',async()=>{
  const app=application({release:'a'.repeat(64),files:{},call:async(url,init)=>{
    assert.equal(new URL(url).hostname,'console.vast.ai')
    assert.doesNotMatch(JSON.stringify(init),/fixture-only/)
    return Response.json(rows({hostname:'test.internal',extra:'sensitive',ip:'127.0.0.1'}))
  }})
  const get=(path,method='GET')=>app(new Request(issuer+prefix+path,{method,headers:{authorization:access,cookie:access}}))
  const res=await get('market.json')
  assert.equal(res.status,200)
  assert.match(res.headers.get('cache-control'),/no-store/)
  const body=await res.text()
  assert.doesNotMatch(body,/fixture-only|127\.0\.0\.1|test\.internal|sensitive|machine_id|"id"/)
  assert.equal(JSON.parse(body).offers.length,1)
  assert.equal(await (await get('market.json','HEAD')).text(),'')
  assert.equal((await get('market.json','POST')).status,405)
  assert.equal((await get('market.json?token=test')).status,404)
  assert.equal((await get('_cache/market-35b-v2')).status,404)
  await assert.rejects(fetchMarket(async()=>Response.redirect('https://example.invalid/elsewhere',302)))
  await assert.rejects(fetchMarket(async()=>Response.json({error:'internal error'},{status:429})))
  await assert.rejects(fetchMarket(async()=>Response.json({offers:[],'trace':'x'.repeat(1050000)})))
  await assert.rejects(fetchMarket(async()=>Response.json({offers:'not an array'})))
})
test('only normalized anonymous quotes are cached. Throttling and a disabled cache fail safely',async()=>{
  const store=new Map()
  const cache={match:async k=>store.get(k)?.clone(),put:async(k,v)=>store.set(k,v)}
  let lookup=0
  const query=async()=>{lookup++;return Response.json(rows({private:'private-value'}))}
  const first=await cachedMarket(cache,query)
  assert.deepEqual(first,await cachedMarket(cache,query))
  assert.equal(lookup,1)
  const [key,value]=Array.from(store.entries())[0]
  assert.equal(key,issuer+prefix+'_cache/market-35b-v2')
  assert.doesNotMatch(await value.clone().text(),/private-value|machine_id/)
  assert.equal(value.headers.get('cache-control'),'public, max-age=120')
  const bad=async()=>{lookup++;throw Error('offline')}
  store.set(key,Response.json({until:0,value:first}))
  assert.equal(await cachedMarket(cache,bad),null)
  assert.equal(await cachedMarket(cache,bad),null)
  assert.equal(lookup,2)
  assert.equal((await cachedMarket({},query)).offers.length,1)
})
test('BitLaunch cap is per UTC calendar month, including starts near short February',()=>{
  near(officeBill(plan,2,start,false),.156)
  near(officeBill(plan,720,start,false),52)
  near(officeBill(plan,720,Date.UTC(2026,11,29,20,5),false),56.056)
  near(officeBill(plan,720,Date.UTC(2027,0,31),false),52+48*.078)
  near(officeBill(plan,720,Date.UTC(2027,0,31),true),52)
  near(officeBill(plan,720,Date.UTC(2027,5,15),false),56.16)
  near(officeBill({...plan,hourly:12,monthly:25},720,start,true),8.64)
})
test('active storage is counted once, stopped storage and network independently, over the whole term',()=>{
  const work={...defaults,scenario:'work'}
  const x=estimate(plan,gpu,work,start)
  near(x.office,52)
  near(x.traffic,.30)
  near(x.compute,.39*176)
  near(x.idle,.36*60/720*544)
  near(x.total,52+.39*176+.3+.36*60/720*544)
  const idle=estimate(plan,gpu,{...work,work:32,idle:.8,up:2,down:80},start)
  near(idle.idle,.8*60/720*688)
  near(idle.traffic,.78)
  near(estimate(plan,gpu,{...defaults,scenario:'month'},start).total,52+.39*720+.3)
  near(estimate(plan,gpu,{...defaults,scenario:'trial'},start).total,.156+.78+.3)
})
test('ranking accounts for data costs, duplicates, incompatible boards, real time to expiry and term',()=>{
  const market=readMarket(rows({dph_total:.18,duration:719.98*3600},
    {dph_total:.1,end_date:start/1000+12*3600},{gpu_name:'CMP 170HX'},{gpu_name:'RTX 4090'},
    {dph_total:.25,inet_down_cost:4},{},{duration:951*3600},{dph_total:.43,gpu_name:'L40S'}),start)
  const month=compare(plan,market,{...defaults,scenario:'month'},start)
  assert.equal(month.short,2)
  assert.equal(month.unusual,2)
  assert.equal(month.rows.length,3)
  assert.equal(month.rows[0].hourly,.39)
  assert.equal(month.rows[0].available,951)
  assert.equal(compare(plan,market,{...defaults,scenario:'work'},start).rows.length,3)
  assert.equal(compare(plan,market,{...defaults,scenario:'trial'},start).rows[0].hourly,.1)
  assert.equal(compare(plan,market,defaults,start+235*hour).rows.length,0)
  assert.equal(compare(plan,examples,defaults,start).rows.length,1)
  for(const strings of Object.values(costLabels))assert.ok(strings.length===4&&strings.every(Boolean))
})

test('real four-week alternative and 30-day market prices stay separate',()=>{
  const data=rows(...Array.from({length:8},(_,i)=>({gpu_name:'L40 '+i,duration:719*3600})),{gpu_name:'RTX A6000',dph_total:.58})
  const market=readMarket(data,start)
  const priced=compare(plan,market,defaults,start)
  assert.equal(priced.rows.length,0)
  assert.equal(priced.additional.length,1)
  assert.equal(priced.additional[0].marketOnly,true)
  const shorter={...defaults,...horizon(true,176),scenario:'month'}
  const offered=compare(plan,market,shorter,start)
  assert.equal(offered.rows.length,8)
  assert.equal(offered.rows[0].run,672)
  assert.equal(offered.rows[0].marketOnly,undefined)
  const shift=estimate(plan,gpu,{...shorter,scenario:'work'},start)
  assert.equal(shift.run,160)
  near(shift.idle,512*.36/12)
  assert.equal(horizon(true,709).work,671)
  assert.equal(horizon(false,160).work,176)
  assert.equal(estimate(plan,gpu,{...shorter,scenario:'trial'},start).run,2)
})

test('auto is the default and every timer matches a supported server setting',()=>{
  assert.equal(defaults.scenario,'auto')
  assert.equal(defaults.pause,5)
  assert.deepEqual(pauseChoices,[2,5,10,15,30])
  assert.equal(daysFor(defaults),22)
  assert.equal(daysFor({...defaults,weeks:true}),20)
  assert.equal(daysFor({...defaults,weeks:true,onDays:30}),28)
  for(const pause of pauseChoices){
    const inputs={...defaults,pause,onDays:1,sessions:1,active:5}
    const use=autoUsage(inputs)
    assert.equal(use.minutes,10+1+5+pause)
    near(hoursFor(inputs),use.minutes/60)
  }
})
test('30 day example uses paid starts, a single download, one grace period per team session and the same GPU for comparison',()=>{
  const at=Date.UTC(2026,11,30,7,55)
  const ada={hourly:.4377777777777778,storage:2/15,down:1/768,up:1/768}
  const x=estimate(plan,ada,defaults,at)
  const usage=autoUsage(defaults)
  assert.deepEqual(usage,{days:22,starts:264,minutes:2914,capped:false,active:1320,waiting:1320,loading:274})
  near(x.office,55.198)
  near(x.run,2914/60)
  near(x.traffic,31/768)
  near(x.compute,2914/60*ada.hourly)
  near(x.idle,8*(720-2914/60)/720)
  assert.equal(x.total.toFixed(2),'83.96')
  assert.equal(x.full.toFixed(2),'370.44')
  const doubled=estimate(plan,ada,{...defaults,idle:4/15},at)
  assert.equal(doubled.total.toFixed(2),'91.42')
  near(doubled.full,x.full)
  near(doubled.idle,2*x.idle)
  near(estimate(plan,ada,{...defaults,scenario:'month'},at).total,x.full)
  near(estimate(plan,ada,{...defaults,calendar:true},at).total,x.total-3.198)
  near(estimate(plan,ada,{...defaults,warm:0,initial:0},at).run,44)
  near(hoursFor({...defaults,onDays:1,sessions:2,active:0.5,warm:0.3,initial:0}),11.6/60)
  near(estimate(plan,ada,{...defaults,pause:2},at).run,x.run-264*3/60)
})
test('empty months are billed only for the office and disk. Paused-disk quotes can reverse savings and change the best choice',()=>{
  for(const zero of [{onDays:0},{sessions:0}]){
    const bill=estimate(plan,gpu,{...defaults,...zero},start)
    assert.equal(bill.run,0)
    assert.equal(bill.compute,0)
    assert.equal(bill.traffic,0)
    near(bill.total,52+60*.36)
  }
  const both={offers:[{...gpu,gpu:'Cheap GPU',hourly:.30,storage:2},{...gpu,gpu:'Cheap disk',hourly:.4,storage:.1}]}
  assert.equal(compare(plan,both,defaults,start).rows[0].gpu,'Cheap disk')
  assert.equal(compare(plan,both,{...defaults,scenario:'month'},start).rows[0].gpu,'Cheap GPU')
  const expensive=estimate(plan,gpu,{...defaults,idle:6},start)
  assert(expensive.full<expensive.total)
  near(estimate(plan,gpu,{...defaults,idle:0},start).idle,0)
})
test('daily usage cannot spill onto idle days, even with a long initial warm-up',()=>{
  const i={...defaults,onDays:3,sessions:1,active:1432,warm:1,pause:5,initial:10}
  assert.equal(autoUsage(i).minutes,1440+2*1438)
  assert.equal(autoUsage(i).capped,true)
  const busy={...i,sessions:480}
  near(estimate(plan,gpu,busy,start).run,72)
  const full=estimate(plan,gpu,{...busy,onDays:30,weeks:true},start)
  near(full.run,672)
  near(full.total,full.full)
  assert.equal(full.idle,0)
  for(const weeks of [true,false])for(const pause of pauseChoices)for(const sessions of [0,1,6,40,87,480]){
    const x=estimate(plan,gpu,{...defaults,weeks,sessions,pause},start)
    assert.ok(x.run>=0&&x.run<=x.span&&x.idle>=0)
    near(x.total,x.compute+x.office+x.traffic+x.idle)
  }
})
