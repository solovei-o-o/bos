// Isolated provider contracts. No external API or paid GPU.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomBytes,X509Certificate,createPrivateKey} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,readFileSync,readdirSync,rmSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {layout,provision} from '../dist/runtime/x/provision.mjs'
import {offers,confirm} from '../dist/runtime/x/vast.mjs'
import {broker} from '../dist/runtime/x/relay.mjs'
const key=()=>randomBytes(32).toString('hex')
const digest=s=>createHash('sha256').update(s).digest('hex')
const hour=3600000
const spec={id:1234,machine_id:9001,verification:'verified',rentable:true,rented:false,cpu_arch:'amd64',
  num_gpus:1,gpu_name:'Example 48',geolocation:'Example region',gpu_ram:49152,disk_space:1000,compute_cap:890,
  reliability:.999,dph_total:.61,storage_cost:.08,inet_up_cost:.002,inet_down_cost:.001,cuda_max_good:12.8,duration:86400*3}
function simulator(){
  const state={gpu:[{...spec}],key:key(),payments:[],mode:'accept'}
  const call=async(url,{method,headers,body,redirect})=>{
    if(redirect!=='error'||headers.authorization!=='Bearer '+state.key)throw Error('wrong account')
    const data=JSON.parse(body)
    if(url==='https://console.vast.ai/api/v0/bundles/'&&method==='POST'){
      state.filter=data
      return Response.json({offers:state.gpu})
    }
    if(url!=='https://console.vast.ai/api/v0/asks/1234/'||method!=='PUT')throw Error('wrong offer')
    state.payments.push(data)
    if(state.mode==='decline')return Response.json({success:false},{status:402})
    if(state.mode==='interruption')throw Error('synthetic receipt lost')
    return Response.json({success:true,new_contract:7845})
  }
  return {state,call}
}
async function self(t,age=hour,selected='vast',prepare){
  const home=mkdtempSync(join(tmpdir(),'bos-x-setup-'))
  t.after(()=>rmSync(home,{recursive:true,force:true}))
  const cert=join(home,'test.crt'),privateFile=join(home,'test.key')
  const bytes=execFileSync('openssl',['req','-config',fileURLToPath(new URL('../dist/runtime/localhost.cnf',import.meta.url)),
    '-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-x509','-days','1',
    '-addext','subjectAltName=DNS:office.test'],{stdio:['ignore','pipe','pipe']})
  writeFileSync(cert,new X509Certificate(bytes).toString(),{mode:0o600})
  writeFileSync(privateFile,createPrivateKey(bytes).export({format:'pem',type:'pkcs8'}),{mode:0o600})
  const paths=layout({BOS_HOME:home,BOS_TLS_CERT_FILE:cert,BOS_TLS_KEY_FILE:privateFile,BOS_ORIGIN:'https://office.test',
    BOS_MASTER_FILE:join(home,'keys','master'),BOS_DATA_DIR:join(home,'office')})
  const code=key(),challenge=digest(code),expires=Date.now()+age
  writeFileSync(paths.grant,JSON.stringify({selected,expires,challenge}),{mode:0o600})
  const {state,call}=simulator()
  const controller=await provision(paths,{call,prepare})
  t.after(()=>controller.stop())
  const info={code,model:'35b',key:state.key}
  const submit=async(quote,extra)=>controller.handle({...info,op:'install',company:'Synthetic company',email:'test@example.test',
    password:key(),consent:true,quote,...extra})
  const plans=()=>controller.handle({...info,op:'list'}).then(x=>x.offers)
  return {state,code,challenge,plans,submit,controller,paths,call}
}
for(const [profile,compute] of [['web','none'],['4b','server'],['9b','server'],['35b','server']]){
  test('activate '+profile+' without an external machine request',async t=>{
    const downloads=[]
    const {paths,controller,code}=await self(t,hour,profile,async(_home,model)=>downloads.push(model))
    const {phase,selected}=await controller.handle({op:'state',code})
    assert.equal(selected,profile)
    assert.equal(phase,'ready')
    assert.deepEqual(downloads,profile==='web'?[]:[profile])
    const result=await controller.handle({op:'install',code,company:'Test team',email:'qa@example.test',password:key()})
    assert.equal(result.installed,true)
    assert.equal(result.gpu,undefined)
    assert.equal(controller.result.compute,compute)
    assert.equal(controller.result.model,profile)
    assert.ok(!existsSync(paths.grant))
    assert.ok(existsSync(join(paths.root,'workspace.db')))
  })
}

test('Only capable verified hosts and a fresh exact GPU quote can be selected',async()=>{
  const {call,state}=simulator()
  state.gpu.push(...[{rentable:false},{rented:true},{verification:'unverified'},{verified:false},{cpu_arch:'arm64'},
    {duration:60},{cuda_max_good:11.2},{num_gpus:2},{gpu_ram:24576},{reliability:.92},{inet_up_cost:null},{disk_space:35}]
    .map((x,i)=>({...spec,id:i+1,...x})))
  const list=await offers(state.key,'35b',call)
  assert.deepEqual(list.map(s=>s.id),[1234])
  assert.equal(state.filter.allocated_storage,60)
  assert.equal(state.filter.type,'ondemand')
  const quote=list[0].quote
  state.gpu[0].duration--
  assert.equal((await confirm(state.key,'35b',quote,call)).gpu,'Example 48')
  for(const column of ['storage_cost','inet_up_cost','dph_total','inet_down_cost','machine_id']){
    state.gpu[0][column]+=1
    await assert.rejects(confirm(state.key,'35b',quote,call),{issue:'price'})
    state.gpu[0][column]=spec[column]
  }
  assert.equal(state.payments.length,0)
})
test('Consent, current quote and initial owner are mandatory before any paid request',async t=>{
  const {state,plans,submit,paths}=await self(t)
  const [{quote}]=await plans()
  await assert.rejects(submit(quote,{consent:false}),{issue:'format'})
  await assert.rejects(submit(quote,{code:key()}),{issue:'link'})
  await assert.rejects(submit(quote,{password:'short'}),{issue:'identity'})
  state.gpu[0].dph_total+=.01
  await assert.rejects(submit(quote),{issue:'price'})
  assert.equal(state.payments.length,0)
  assert.ok(!existsSync(paths.state)&&!existsSync(paths.root))
  assert.ok(!readdirSync(paths.home).some(x=>x.startsWith('.office-')))
})
test('A provider decline leaves the customer free to choose a new offer',async t=>{
  const {state,plans,submit,paths}=await self(t)
  const [{quote}]=await plans()
  state.mode='decline'
  await assert.rejects(submit(quote),{issue:'declined'})
  assert.ok(!existsSync(paths.state)&&!existsSync(paths.root))
  assert.ok(existsSync(paths.grant))
  state.mode='accept'
  assert.equal((await submit(quote)).gpu.receipt,'accepted')
  assert.equal(state.payments.length,2)
})
for(const mode of ['accept','interruption'])test('One office and one payment survive a double submit and restart · '+mode,async t=>{
  const {state,plans,submit,controller,paths,call,code}=await self(t)
  state.mode=mode
  const [{quote}]=await plans()
  const password=key()
  const pair=await Promise.allSettled([submit(quote,{password}),submit(quote,{password})])
  assert.equal(pair.filter(x=>x.status==='fulfilled').length,1)
  assert.equal(pair.find(x=>x.status==='rejected').reason.issue,'busy')
  const receipt=pair.find(x=>x.status==='fulfilled').value
  assert.equal(receipt.installed,true)
  assert.equal(receipt.gpu.receipt,mode==='accept'?'accepted':'unknown')
  assert.equal(state.payments.length,1)
  const order=state.payments[0]
  assert.equal(order.disk,60)
  assert.ok(order.cancel_unavail)
  assert.equal(order.runtype,'args')
  assert.match(order.image,/@sha256:[a-f0-9]{64}$/)
  assert.match(order.env,/^-e BOS_X_TICKET=[a-f0-9]{64}$/)
  assert.match(order.args[2],/runuser -u bosgpu/)
  const artifact=readFileSync(new URL('../dist/runtime/x/compute.mjs',import.meta.url))
  assert.ok(order.args[2].includes(digest(artifact)))
  execFileSync('/bin/bash',['-n'],{input:order.args[2]})
  for(const secret of [state.key,code,password,'test@example.test','Synthetic company'])assert.ok(!JSON.stringify(order).includes(secret))
  assert.ok(!existsSync(paths.grant))
  const status=readFileSync(paths.state,'utf8')+readFileSync(join(paths.ai,'device.json'),'utf8')
  for(const secret of [state.key,code,password,order.env.split('=')[1],'test@example.test'])assert.ok(!status.includes(secret))
  await assert.rejects(submit(quote),{issue:'taken'})
  const recovery=await provision(paths,{call})
  assert.equal(recovery.existing.id,controller.result.id)
  assert.equal(recovery.existing.compute,'vast')
  assert.equal(state.payments.length,1)
  assert.equal(broker(paths.ai,'35b').availability(),'pairing')
})
test('Expired setup material never starts a paid resource',async t=>{
  const {plans,state,controller}=await self(t,-100)
  assert.equal(controller.publicStatus(),null)
  await assert.rejects(plans(),{issue:'expired'})
  assert.equal(state.payments.length,0)
})
test('On-demand installation creates one stopped disk, seals the control key and delays initial pairing until first use',async t=>{
  const {state,plans,submit,paths,call}=await self(t)
  const [{quote}]=await plans()
  const auto={idleMinutes:5,powerConsent:true}
  await assert.rejects(submit(quote,{idleMinutes:5}),{issue:'format'})
  await assert.rejects(submit(quote,{...auto,consent:false}),{issue:'format'})
  await assert.rejects(submit(quote,{...auto,idleMinutes:1}),{issue:'format'})
  assert.deepEqual(state.payments,[])
  const receipt=await submit(quote,auto)
  const [order]=state.payments
  assert.equal(order.target_state,'stopped')
  assert.equal(order.cancel_unavail,false)
  assert.equal(receipt.gpu.id,7845)
  assert.equal(receipt.gpu.deferred,true)
  assert.equal(receipt.gpu.powerIssue,undefined)
  const onDisk=readFileSync(join(paths.ai,'vast.bos'))
  for(const s of [JSON.stringify(receipt),JSON.stringify(order),readFileSync(paths.state,'utf8'),onDisk]){
    assert.ok(!s.includes(state.key))
  }
  const device=JSON.parse(readFileSync(join(paths.ai,'device.json'),'utf8'))
  assert.equal(device.until,0)
  assert.equal(device.deferred,true)
  const recovery=await provision(paths,{call})
  assert.equal(recovery.existing.gpu.id,7845)
  await assert.rejects(submit(quote,auto),{issue:'taken'})
  assert.equal(state.payments.length,1)
})
test('An ambiguous dormant order never authorizes control or another purchase',async t=>{
  const {state,plans,submit,paths}=await self(t)
  const [{quote}]=await plans()
  state.mode='interruption'
  const extra={idleMinutes:10,powerConsent:true}
  const receipt=await submit(quote,extra)
  assert.equal(receipt.gpu.receipt,'unknown')
  assert.equal(existsSync(join(paths.ai,'vast.bos')),false)
  await assert.rejects(submit(quote,extra),{issue:'taken'})
  assert.equal(state.payments.length,1)
})

test('A selected office reaches the encrypted installation but never reaches the GPU provider',async t=>{
  const {status}=await import('../dist/runtime/instance.mjs')
  const {keyfile}=await import('../dist/runtime/credentials.mjs')
  const {state,plans,submit,paths,call}=await self(t)
  const [{quote}]=await plans()
  const packages={format:'bos.pack/1',modules:[],apps:['studio'],connectors:['openproject','bookstack']}
  await assert.rejects(submit(quote,{packages:{...packages,account:'external'}}),{issue:'format'})
  assert.equal(state.payments.length,0)
  assert.ok(!existsSync(paths.state)&&!existsSync(paths.root))
  await submit(quote,{packages})
  assert.equal(state.payments.length,1)
  for(const external of [state.payments,state.filter])assert.doesNotMatch(JSON.stringify(external),/openproject|bookstack|bos\.pack|studio/i)
  const recovery=await provision(paths,{call})
  assert.equal(recovery.existing.compute,'vast')
  assert.equal(state.payments.length,1)
  const master=keyfile(paths.credentials,paths.root)
  try{
    const c=status(paths.root,master)
    assert.deepEqual(c.packages,{...packages,apps:['campaigns','studio']})
    assert.equal(c.serviceBindings,undefined)
    for(const file of [paths.state,join(paths.root,'settings.bos')])
      assert.doesNotMatch(readFileSync(file).toString('utf8'),/openproject|bookstack|bos\.pack|studio/i)
  }finally{master.fill(0)}
})
