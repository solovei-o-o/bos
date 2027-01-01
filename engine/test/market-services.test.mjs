import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,rmSync,chmodSync,symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {privateConnectors} from '../dist/runtime/market/private.mjs'
import {randomUUID} from 'node:crypto'
import {EventEmitter} from 'node:events'
import {Readable} from 'node:stream'
import {forms,target,inspectService} from '../dist/runtime/market/services.mjs'
import {publicGet} from '../dist/runtime/market/transport.mjs'
import {serviceIds} from '../dist/runtime/core.mjs'
import {rooms} from './rooms.mjs'

const date='2026-01-02T03:04:05.000Z', server='team.example.org'
const record='101',accessKey=randomUUID(),page=randomUUID()
const update={kind:'updated',value:date}
const count=(kind,value)=>({kind,value})
const basic=(user,key=accessKey)=>'Basic '+Buffer.from(user+':'+key).toString('base64')
const bearer='Bearer '+accessKey
const cases={
  bitbucket:[{record:'demo/project'},'api.bitbucket.org/2.0/repositories/demo/project?fields=full_name,updated_on',bearer,
    {full_name:'Demo/project',updated_on:'2026-01-02T03:04:05.000000+00:00'},update],
  gitea:[{server,record:'demo/project'},server+'/api/v1/repos/demo/project','token '+accessKey,
    {full_name:'demo/project',updated_at:date},update],
  asana:[{},'app.asana.com/api/1.0/projects/101?opt_fields=gid,archived',bearer,
    {data:{gid:record,archived:false}},count('project','active')],
  openproject:[{server},server+'/api/v3/projects/101',basic('apikey'),
    {id:101,_type:'Project',active:false},count('project','archived')],
  hubspot:[{},'api.hubapi.com/crm/v3/objects/companies/101?properties=hs_lastmodifieddate',bearer,
    {id:record,updatedAt:date,archived:false},update],
  espocrm:[{server},server+'/api/v1/Account/101',accessKey,{id:record,deleted:false,modifiedAt:'2026-01-02 03:04:05'},update],
  notion:[{record:page},'api.notion.com/v1/pages/'+page.replaceAll('-',''),bearer,
    {id:page,object:'page',in_trash:false,last_edited_time:date},update],
  bookstack:[{server,user:'testTokenID'},server+'/api/books/101','Token testTokenID:'+accessKey,{id:101,updated_at:date},update],
  zendesk:[{server:'team.zendesk.com'},'team.zendesk.com/api/v2/tickets/101',bearer,{ticket:{id:101,status:'hold'}},count('ticket','hold')],
  zammad:[{server},server+'/api/v1/tickets/101','Token token='+accessKey,{id:101,state_id:2},count('stateId',2)],
  bitly:[{record:'bit.ly/Test'},'api-ssl.bitly.com/v4/bitlinks/bit.ly/Test/clicks/summary?unit=day&units=-1',bearer,
    {total_clicks:0},count('clicks',0)],
  shlink:[{server},server+'/rest/v3/short-urls/101',accessKey,{shortCode:record,visitsSummary:{total:332}},count('visits',332)],
  mailchimp:[{server:'us21',accessKey:accessKey+'-us21'},'us21.api.mailchimp.com/3.0/lists/101?fields=id,stats.member_count',
    basic('bos',accessKey+'-us21'),{id:record,stats:{member_count:34}},count('members',34)],
  listmonk:[{server,user:'office'},server+'/api/lists/101',basic('office'),
    {data:{id:101,subscriber_count:54,subscriber_statuses:{confirmed:21,unconfirmed:4,unsubscribed:2}}},count('members',21)],
}
const fields=id=>({record,accessKey,...cases[id][0]})
test('Every package in the connector catalog has a complete adapter',()=>{
  assert.deepEqual(Object.keys(cases).sort(),[...serviceIds].sort())
  assert.deepEqual(Object.keys(forms).sort(),[...serviceIds].sort())
})
for(const [id,[,route,auth,data,metric]] of Object.entries(cases)){
  test(id+' · fixed read, field allow-list and a minimal receipt',async()=>{
    const expected=target(id,fields(id))
    assert.equal(expected.url,'https://'+route)
    assert.equal(expected.headers.authorization??expected.headers['x-api-key'],auth)
    assert.ok(!expected.url.includes(accessKey))
    let runs=0
    const receipt=await inspectService(id,fields(id),async(url,request)=>{
      runs++
      assert.equal(url,expected.url)
      assert.equal(request.method,'GET')
      assert.equal(request.redirect,'error')
      assert.equal(request.credentials,'omit')
      assert.equal(request.cache,'no-store')
      return Response.json({...data,subject:'TEST_PRIVATE',owner:{name:'TEST_PRIVATE'},accessKey})
    })
    assert.deepEqual(receipt?.metric,metric)
    assert.equal(runs,1)
    assert.ok(!JSON.stringify(receipt).includes(accessKey)&&!JSON.stringify(receipt).includes('TEST_PRIVATE'))
    for(const bad of [{},{id:102},{...data,error:'TEST_PRIVATE'},{error:1}]){
      assert.equal(await inspectService(id,fields(id),async()=>Response.json(bad)),null)
    }
    assert.throws(()=>target(id,{...fields(id),extra:'hidden'}))
    assert.throws(()=>target(id,{...fields(id),accessKey:''}))
    assert.throws(()=>target(id,{...fields(id),record:'a/..#'}))
  })
}
test('Only hostnames and prescribed tenant domains are accepted',async()=>{
  for(const name of ['10.0.0.1','http://'+server,'example.org:8080',server+'/admin','user@'+server,'[::1]',
    'localhost','host.local','host.internal','a.lan','cloud.example..org','https://'+server+'?next=1','https://'+server+'#id']){
    assert.throws(()=>target('zammad',{...fields('zammad'),server:name}))
  }
  for(const name of [server,'team.zendesk.com.example.org','zendesk.com','a.b.zendesk.com'])
    assert.throws(()=>target('zendesk',{...fields('zendesk'),server:name}))
  assert.throws(()=>target('mailchimp',{...fields('mailchimp'),server:'us1'}))
})
test('DNS, HTTPS and response checks fail closed without contacting the network',async()=>{
  const flags={method:'GET',headers:{},signal:AbortSignal.timeout(1000)}
  let opened=0
  const get=(entries,status=200,body='{}',type='application/json')=>publicGet(async()=>entries.map(address=>({address,family:4})),(opts,done)=>{
    opened++
    assert.equal(opts.hostname,'1.1.1.1')
    assert.equal(opts.servername,server)
    assert.equal(opts.headers.host,server)
    assert.equal(opts.agent,false)
    assert.equal(opts.rejectUnauthorized,true)
    const req=new EventEmitter()
    req.end=()=>done(Object.assign(Readable.from([Buffer.from(body)]),{statusCode:status,headers:{'content-type':type}}))
    return req
  })('https://'+server+'/item',flags)
  for(const entries of [[],['127.0.0.1'],['1.1.1.1','169.254.169.254'],['100.127.0.10'],['10.32.0.1']])await assert.rejects(get(entries))
  assert.equal(opened,0)
  assert.deepEqual(await (await get(['1.1.1.1'])).json(),{})
  for(const [status,body,type] of [[307],[401],[200,'a'.repeat(530000)],[200,'{}','text/html']])
    await assert.rejects(get(['1.1.1.1'],status,body,type))
  for(const response of [new Response('{}'),Response.redirect('https://example.org/'),Response.json([{}]),Response.json({total_clicks:-1}),
    Response.json({total_clicks:1e28}),Response.json({total_clicks:0,title:'x'.repeat(540000)})]){
    assert.equal(await inspectService('bitly',fields('bitly'),async()=>response),null)
  }
})
test('Installed services require owner consent, survive restart and disconnect without leaking provider credentials',async t=>{
  const {a,owner,member}=await rooms(t)
  const manager=await member('manager'),password=a.input.password
  const request=(path,body,who=owner)=>a.query('/api/bos/'+path,{headers:{cookie:who.cookie},body})
  const view=async()=> (await request('packages')).data
  let revision=(await view()).revision
  const apply=async connectors=>{
    const r=await request('packages',{revision,password,packages:{format:'bos.pack/1',modules:['Workspace'],apps:[],connectors}})
    if(r.status===200)revision=r.data.revision
    return r
  }
  const link=async(id,action='save',who=owner,values=action==='save'?fields(id):{})=>{
    const r=await request('connectors',{revision,password,id,fields:values,action},who)
    if(r.status===200)revision=r.data.revision
    return r
  }
  let calls=0
  const fixture=async(url,options)=>{
    calls++
    const c=Object.values(cases).find(([,route])=>'https://'+route===url)
    assert.ok(c)
    assert.equal(options.method,'GET')
    return Response.json({...c[3],notes:'TEST_PRIVATE'})
  }
  a.current.serviceFetch=fixture
  assert.equal((await link('asana')).status,422)
  assert.equal((await apply(serviceIds)).status,200)
  assert.equal((await link('asana','save',manager)).status,403)
  assert.equal(calls,0)
  for(const id of serviceIds){
    const r=await link(id)
    assert.equal(r.status,200,id+': '+r.data.code)
    assert.deepEqual(r.data.providers.find(s=>s.id===id).checked.metric,cases[id][4])
    assert.equal(JSON.stringify(r.data).includes('TEST_PRIVATE'),false)
    assert.equal(JSON.stringify(r.data).includes(accessKey),false)
  }
  assert.equal(calls,serviceIds.length)
  assert.deepEqual((await view()).linked,serviceIds)
  assert.equal((await apply([])).data.code,'disconnect_first')
  await a.stop()
  await a.start()
  a.current.serviceFetch=fixture
  assert.deepEqual((await view()).linked,serviceIds)
  const recheck=async()=>{
    const result=await link('asana','verify')
    assert.equal(result.status,200)
    return result.data.providers.find(s=>s.id==='asana').checked
  }
  const once=await recheck()
  assert.deepEqual(once.prior.metric,cases.asana[4])
  assert.deepEqual((await recheck()).prior,{at:once.at,metric:once.metric})
  assert.equal((await link('asana')).data.providers.find(s=>s.id==='asana').checked.prior,undefined)
  const current=await link('asana','save',owner,{...fields('asana'),record:'999'})
  assert.equal(current.status,424)
  assert.equal(a.current.c.serviceBindings.asana.record,record)
  a.current.serviceFetch=async()=>Response.json({error:'expired'},{status:401})
  assert.equal((await link('asana','verify')).status,424)
  const stale=(await request('connectors')).data.providers.find(p=>p.id==='asana')
  assert.equal(stale.checked,undefined)
  assert.ok(stale.configured)
  for(const id of serviceIds)assert.equal((await link(id,'remove')).status,200)
  assert.equal((await apply([])).status,200)
  assert.deepEqual((await view()).linked,[])
  assert.equal(a.current.c.serviceBindings?.asana,undefined)
  assert.equal((await link('asana','verify')).status,422)
})

function localPins(t){
  const dir=mkdtempSync(join(tmpdir(),'bos-private-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'private.json')
  const pin={host:server,ipv4:'10.45.0.8'}
  const write=(value={bookstack:pin})=>writeFileSync(file,JSON.stringify(value),{mode:0o600})
  write()
  return {pin,file,write}
}
test('A server operator can authorize one exact private address for a self-hosted service',async t=>{
  const {pin,file,write}=localPins(t)
  assert.equal(privateConnectors().size,0)
  assert.deepEqual(privateConnectors(file).get('bookstack'),pin)
  assert.throws(()=>privateConnectors('relative.json'))
  for(const name of ['asana','notion','bitbucket','other','toString']){
    write({[name]:pin})
    assert.throws(()=>privateConnectors(file))
  }
  for(const override of [{port:80},{host:'https://'+server},{host:'localhost'},{host:'10.1.1.1'},
    ...['127.0.0.1','169.254.169.254','1.1.1.1','172.32.0.1','192.169.0.1','10.5.0.1/16','::1'].map(ipv4=>({ipv4}))]){
    write({bookstack:{...pin,...override}})
    assert.throws(()=>privateConnectors(file))
  }
  if(process.platform!=='win32'){
    write()
    chmodSync(file,0o644)
    assert.throws(()=>privateConnectors(file))
    chmodSync(file,0o600)
    symlinkSync(file,file+'.alias')
    assert.throws(()=>privateConnectors(file+'.alias'))
  }
  let opened=0
  const get=publicGet(()=>assert.fail('Private origins must not use DNS'),(opt,done)=>{
    opened++
    assert.equal(opt.hostname,pin.ipv4)
    assert.equal(opt.port,443)
    assert.equal(opt.servername,pin.host)
    assert.equal(opt.headers.host,pin.host)
    assert.equal(opt.rejectUnauthorized,true)
    const req=new EventEmitter()
    req.end=()=>done(Object.assign(Readable.from([Buffer.from('{}')]),{statusCode:200,headers:{'content-type':'application/json'}}))
    return req
  },pin)
  const options={method:'GET',headers:{},signal:AbortSignal.timeout(2000)}
  await assert.rejects(get('https://different.example.org/',options))
  assert.equal(opened,0)
  assert.equal((await get('https://'+server+'/',options)).status,200)
  assert.equal(opened,1)
})
test('Changing or removing a private route invalidates checks and never forwards an old key',async t=>{
  const {a,owner}=await rooms(t)
  const {pin,file,write}=localPins(t)
  const password=a.input.password
  const request=(path,body)=>a.query('/api/bos/'+path,{headers:{cookie:owner.cookie},body})
  const id='bookstack'
  const view=async()=> (await request('connectors')).data.providers.find(v=>v.id===id)
  const revision=async()=> (await request('packages')).data.revision
  const edit=async(action,values={})=>request('connectors',{revision:await revision(),password,id,fields:values,action})
  a.current.inventory.loadPrivate(file)
  assert.equal((await request('packages',{revision:await revision(),password,packages:{format:'bos.pack/1',modules:[],apps:[],connectors:[id]}})).status,200)
  let calls=0
  a.current.serviceFetch=async url=>{
    calls++
    assert.equal(url,'https://'+cases.bookstack[1])
    return Response.json(cases.bookstack[3])
  }
  assert.equal((await view()).internal,true)
  assert.equal((await edit('save',{...fields(id),server:'other.example.org'})).status,422)
  assert.equal(calls,0)
  assert.equal((await edit('save',fields(id))).status,200)
  const receipt=await view()
  assert.ok(receipt.checked&&receipt.configured&&receipt.internal)
  for(const secret of [accessKey,pin.ipv4,server])assert.ok(!JSON.stringify(receipt).includes(secret))
  assert.equal(calls,1)
  write({bookstack:{...pin,ipv4:'192.168.3.6'}})
  for(const path of [file,undefined]){
    a.current.inventory.loadPrivate(path)
    assert.equal((await view()).checked,undefined)
    assert.equal((await edit('verify')).status,424)
    assert.equal(calls,1)
  }
  assert.equal((await edit('remove')).status,200)
  assert.equal((await view()).configured,false)
})

test('listmonk · one confirmed subscription stays one even with the 6.2 aggregate. Invalid stats never turn into a zero.',async()=>{
  const read=(n,groups)=>inspectService('listmonk',fields('listmonk'),async()=>Response.json({
    data:{id:101,subscriber_count:n,subscriber_statuses:groups}
  }))
  for(const [total,groups,confirmed] of [
    [0,{},0],[2,{confirmed:1},1],[1,{confirmed:1},1],[2,{unconfirmed:1,unsubscribed:1},0],
    [9,{confirmed:4,unconfirmed:3,unsubscribed:2},4]
  ])assert.deepEqual((await read(total,groups)).metric,count('members',confirmed))
  for(const [n,bad] of [[2,undefined],[0,null],[0,[]],[0,{pending:0}],[7,{confirmed:1}],[1,{confirmed:'1'}],
    [0,{confirmed:-2,unsubscribed:2}],[1,{confirmed:.5}],[1,{}],[Number.MAX_SAFE_INTEGER+1,{confirmed:Number.MAX_SAFE_INTEGER+1}]]){
    assert.equal(await read(n,bad),null)
  }
})
