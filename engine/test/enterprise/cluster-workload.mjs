import https from 'node:https'
import {readFileSync,writeFileSync} from 'node:fs'
import {randomUUID as uuid} from 'node:crypto'
import {strict as assert} from 'node:assert'
// Invoked from the root of a pinned kit by cluster-lab.sh only.
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {isIP} from 'node:net'
const folder=process.env.QA_FOLDER
assert.ok(folder&&isIP(process.env.QA_OFFICE)&&/^bos-qa-[a-f0-9]{14}(-copy)?$/.test(process.env.NS))
const {erpGraph}=await import(pathToFileURL(resolve('runtime/core.mjs')))
const auth='/api/leadgen/auth/login',app='/api/bos/enterprise',host='studio.example.test',origin='https://'+host
const phase=process.argv[2]
let cookie
async function send(path,body=null,status=200){
  const payload=body?JSON.stringify(body):null
  return new Promise((ok,fail)=>{
    const req=https.request({hostname:process.env.QA_OFFICE,port:8443,servername:host,ca:readFileSync(join(folder,'site.crt')),
      minVersion:'TLSv1.3',ecdhCurve:'X25519MLKEM768',method:body?'POST':'GET',agent:false,path,headers:{Host:host,
      ...(payload?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload),origin}:{}),...(cookie?{cookie}:{})}},res=>{
      if(path===auth)cookie=res.headers['set-cookie']?.[0]?.split(';')[0]
      let s=''
      res.on('data',d=>s+=d)
      res.on('end',()=>{try{
        const data=JSON.parse(s);assert.equal(res.statusCode,status,JSON.stringify([phase,path.split('?')[0],body?.action,res.statusCode,data.code??data.error]))
        ok(data)
      }catch(e){fail(e)}})
    })
    req.setTimeout(15500,()=>req.destroy(new Error('TIMEOUT')))
    req.on('error',fail);req.end(payload)
  })
}
await send(auth,{login:'owner@example.test',password:process.env.QA_PASS})
assert.ok(cookie)
const post=(action,body={},status)=>send(app,{action,requestId:uuid(),...body},status)
const state=await send(app)
console.log(phase,state.storage,state.cluster)
assert.equal(state.storage,'postgres')
const agents=await send('/api/bos/agents?view=home')
assert.deepEqual(agents.outbound,phase==='recovered'?[]:['openrouter'])
assert.ok(agents.agents.some(x=>x.kind==='core'))
console.log('PROVIDER_POLICY',phase,agents.outbound.length)
if(phase==='start'){
  assert.equal(state.cluster.cache,true)
  const input={entity:'SYNTHETIC HQ',unit:'SYNTHETIC Sales',cost:'SYNTHETIC expenses',profit:'SYNTHETIC income',requestId:uuid()}
  await post('setup',input)
  assert.equal((await post('setup',input)).replayed,true)
  await post('setup',{...input,entity:'changed action'},409)
  const body=erpGraph.template('funnel','SYNTHETIC funnel',(op,i)=>'STEP '+(i+1))
  const row=await post('save',{body,id:null,revision:0})
  writeFileSync(join(folder,'row'),JSON.stringify({input,body,row}))
}
const {row,body,input}=JSON.parse(readFileSync(join(folder,'row')))
assert.equal((await post('setup',input)).replayed,true)
assert.deepEqual((await send(app+'?view=design&id='+row.id)).body,body)
if(phase==='fallback')assert.equal(state.cluster.cache,false)
if(phase==='renew'){assert.equal(state.cluster.completed,4);assert.equal(state.records.cards.length,4)}
if(phase==='recovered'){assert.equal(state.cluster.completed,5);assert.equal(state.records.cards.length,4)}
if(phase==='durable'){assert.equal(state.cluster.completed,3);assert.equal(state.records.cards.length,4)}
const simulation={id:row.id,revision:row.revision,input:{amount:50_000,volume:1000,decline:'',currency:'USD'},requestId:uuid()}
let t
if(phase==='parallel'){
  const pair=Promise.all([post('simulate',simulation),post('simulate',simulation)])
  await new Promise(ok=>setTimeout(ok,330))
  const checkpoint=Date.now()
  const readWhilePending=(await send(app)).cluster
  console.log('READ_WITHOUT_WORKERS',Date.now()-checkpoint,readWhilePending.pending)
  assert.ok(Date.now()-checkpoint<3000)
  assert.equal(readWhilePending.pending,1)
  writeFileSync(join(folder,'qa-parallel'),'ready')
  const results=await pair
  assert.equal(results.filter(r=>r.replayed).length,1)
  assert.equal(results[0].seq,results[1].seq)
  t=results[0]
}else t=await post('simulate',simulation)
assert.equal(t.state,'completed')
const design=await send(app+'?view=design&id='+row.id)
assert.equal(design.tests[0].result.volume,81)
const steps=await send(app+'?view=history&id='+row.id)
assert.ok(steps.rows.length>=2)
console.log('RESULTS',phase,steps.rows.length,design.tests.length,design.tests[0].result.volume)
