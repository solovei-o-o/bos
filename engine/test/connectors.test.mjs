import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tenant} from './tenant.mjs'
import {randomBytes,randomUUID,createHash,createHmac} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {EventEmitter} from 'node:events'
import {configure,workspace as workspaceId,check} from '../dist/runtime/instance.mjs'
import {mailSetup,readTelnyx} from '../dist/runtime/core.mjs'
import {validateExtra,publicV4,webhookTransport} from '../dist/runtime/connectors.mjs'

const key=()=>randomBytes(32).toString('hex')
const providerId=randomUUID(),token=key(),shift=key(),phoneKey=key()
const sender=secret=>JSON.stringify({[providerId]:{workspaceId,sha256:createHash('sha256').update(secret).digest('hex')}})
const sip='wss://pbx.example.net:8443/rtc'
const cfg={
  LEADGEN_MS_MAIL_CLIENT_ID:randomUUID(),LEADGEN_MS_MAIL_TENANT_ID:randomUUID(),LEADGEN_MS_MAIL_CLIENT_SECRET:key(),
  LEADGEN_WA_PHONE_ID:'1234567890',LEADGEN_WA_GRAPH_VERSION:'v22.0',LEADGEN_WA_LANGUAGE:'en_US',
  LEADGEN_WA_ACCESS_TOKEN:key(),LEADGEN_WA_TEMPLATE:'status',
  LEADGEN_SIP_ROUTES:JSON.stringify({desk:{domain:'pbx.example.net',wss:sip}}),
  LEADGEN_WEBRTC_GATEWAY:JSON.stringify({workspaceId,wss:sip,secret:key(),projects:{desk:'20'}}),
  LEADGEN_WEBRTC_PROJECT_LINES:JSON.stringify({desk:['21']}),
  LEADGEN_TELNYX:JSON.stringify({workspaceId,providerId,wss:'wss://trunk.example.net/ws',key:phoneKey,
    lines:[{number:'+12025550112',extension:'22'}]}),
  LEADGEN_PHONE_MONITOR_KEYS:sender(token),LEADGEN_SHIFT_PROVIDER_KEYS:sender(shift),
  GARAGE_CONVERSION_ROUTES:JSON.stringify([{workspaceId,sourceId:'src',provider:'meta',destination:'123456',accessToken:key()}]),
  META_LEAD_ADS_ROUTES:JSON.stringify([{workspaceId,sourceId:'src',datasetId:'123456',formId:'2',accessToken:key()}]),
  LEADGEN_WEBHOOK_HOSTS:'hooks.example.net,example.org',
  LEADGEN_CLICKUP_CONFIG:JSON.stringify({workspaceId,token:key(),listId:'13',sync:false}),
}
test('company-specific service keys, configured paths and scoped WSS',async t=>{
  const a=await tenant(t,{connectors:cfg}),b=await tenant(t)
  const env=a.current.env
  for(const k of ['CORP_VAULT_KEY_V1','LEADGEN_MAIL_TOKEN_KEY','LEADGEN_EVENTS_SECRET']){
    assert.notEqual(b.current.env[k],env[k])
    assert.throws(()=>configure(a.dir,a.root,{connectors:{[k]:key()}}))
  }
  assert.notEqual(env.LEADGEN_EVENTS_SECRET,env.CORP_VAULT_KEY_V1)
  assert.equal(mailSetup(env).ready,true)
  assert.equal(mailSetup(env).redirectUri,a.origin+'/api/core/shared-mail/oauth/callback')
  assert.equal(readTelnyx(env).lines.length,1)
  assert.equal(env.BOS_EVENT_DELIVERY,undefined)
  assert.equal(env.BOS_CONVERSION_DELIVERY,undefined)
  assert.equal(env.BOS_CLICKUP_SYNC,undefined)
  const raw=readFileSync(join(a.dir,'settings.bos'))
  for(const v of Object.values(cfg).filter(x=>x.length>=30))assert.ok(!raw.includes(v))
  const csp=(await a.query('/crm')).h['content-security-policy']
  assert.match(csp,/connect-src 'self' wss:\/\/pbx\.example\.net:8443 wss:\/\/trunk\.example\.net;/)
  assert.doesNotMatch((await b.query('/crm')).h['content-security-policy'],/wss:/)
  const prior=env.LEADGEN_EVENTS_SECRET
  await a.stop()
  configure(a.dir,a.root,{clear:['LEADGEN_WEBHOOK_HOSTS']})
  await a.start()
  assert.equal(a.current.env.LEADGEN_EVENTS_SECRET,prior)
  assert.equal(a.current.env.LEADGEN_WEBHOOK_HOSTS,undefined)
})
test('telephone reports are server-only and scoped by sender, provider, receiver and timestamp',async t=>{
  const a=await tenant(t,{connectors:cfg})
  const post=(path,credential,body,extra={})=>a.query('/api/leadgen/phone/'+path,{body,headers:{authorization:'Bearer '+credential,...extra},server:true})
  a.db.prepare("INSERT INTO lg_phone_providers(workspace_id,id,name,domain,kind) VALUES(?,?,'LOCAL TEST','pbx.example.net','sip')").run(workspaceId,providerId)
  const body={providerId,observedAt:Date.now(),lines:[{extension:'20',status:'online'}]}
  for(const headers of [{cookie:'session=invalid'},{origin:a.origin},{referer:a.origin},{'x-crm-tab':'x'},{'sec-fetch-site':'same-origin'}])
    assert.equal((await post('telemetry',token,body,headers)).status,403)
  assert.equal((await post('telemetry?bad=1',token,body)).status,403)
  assert.equal((await post('telemetry',shift,body)).status,401)
  assert.equal((await post('telemetry',token,{...body,providerId:randomUUID()})).status,401)
  assert.equal((await post('telemetry',token,{...body,observedAt:Date.now()-95000})).status,422)
  assert.equal((await post('telemetry',token,body)).data?.accepted,true)
  assert.equal((await post('telemetry',token,body)).data?.accepted,false)
  const report=a.db.prepare('SELECT lines_json FROM lg_phone_snapshots').get()
  assert.deepEqual(JSON.parse(report.lines_json),body.lines)
  assert.equal((await post('shift-routing',token,{providerId,extension:'20'})).status,401)
  assert.equal((await post('shift-routing',shift,{providerId,extension:'20'})).data?.available,false)
  const proof=createHmac('sha256',phoneKey).update('telnyx.provider').digest('hex')
  assert.equal((await post('telnyx-provider',proof,{action:'transfer',id:key().slice(0,32),reason:'no_answer'})).data?.available,false)
  assert.ok([401,403].includes((await post('telnyx-provider',key(),{action:'transfer',id:key().slice(0,32),reason:'no_answer'})).status))
})
test('incomplete or ambiguous provider credentials are rejected before writing',()=>{
  const valid=x=>validateExtra(x,workspaceId,check)
  valid({...cfg,BOS_CONVERSION_DELIVERY:'enabled',BOS_EVENT_DELIVERY:'enabled',BOS_CLICKUP_SYNC:'enabled'})
  for(const invalid of [
    {LEADGEN_PHONE_MONITOR_KEYS:sender(token),LEADGEN_SHIFT_PROVIDER_KEYS:sender(token)},
    {LEADGEN_MS_MAIL_CLIENT_SECRET:key()},{LEADGEN_CLICKUP_CONFIG:'{}'},{LEADGEN_WA_TEMPLATE:'status'},
    {LEADGEN_SIP_ROUTES:JSON.stringify({desk:{domain:'pbx.example.net',wss:sip+'?secret=x'}})},
    {LEADGEN_WEBRTC_PROJECT_LINES:cfg.LEADGEN_WEBRTC_PROJECT_LINES},
    {LEADGEN_TELNYX:cfg.LEADGEN_TELNYX.replace(workspaceId,'foreign')},
    {LEADGEN_WEBRTC_GATEWAY:cfg.LEADGEN_WEBRTC_GATEWAY.replace('wss://','ws://')},
    {GARAGE_CONVERSION_ROUTES:JSON.stringify(Array(2).fill(JSON.parse(cfg.GARAGE_CONVERSION_ROUTES)[0]))},
    {META_LEAD_ADS_ROUTES:cfg.META_LEAD_ADS_ROUTES.replace(workspaceId,'foreign')},
    {LEADGEN_WEBHOOK_HOSTS:'localhost'},{LEADGEN_WEBHOOK_HOSTS:'hooks.example.net,HOOKS.example.NET'},
    {BOS_EVENT_DELIVERY:'enabled'},{BOS_CLICKUP_SYNC:'yes'},{BOS_CONVERSION_DELIVERY:'enabled'}
  ])assert.throws(()=>valid(invalid))
})
test('outgoing destinations reject ambiguous DNS and redirects never cause a second request',async()=>{
  for(const address of ['127.0.0.1','0.0.0.0','169.254.169.254','10.0.0.1','172.31.0.1','192.168.0.2','100.100.100.200',
    '::ffff:10.0.0.1','::1','203.0.113.1','224.0.0.1'])assert.equal(publicV4(address),false)
  const ip={family:4,address:'93.184.216.34'},options={method:'POST',headers:{},body:'{}',signal:AbortSignal.timeout(2000)}
  const calls=[]
  const fake=(input,resolve)=>{
    const req=new EventEmitter()
    req.end=body=>{calls.push({...input,body});resolve({statusCode:307,destroy(){}})}
    return req
  }
  const url='https://hooks.example.net/path'
  const blocked=webhookTransport(cfg,async()=>[ip,{family:4,address:'127.0.0.1'}],fake)
  await assert.rejects(blocked(url,options))
  const bound=webhookTransport(cfg,async()=>[ip],fake)
  for(const target of [url+'?q=x',url+'#extra','https://127.0.0.1','https://unlisted.example.net','http://hooks.example.net'])
    await assert.rejects(bound(target,options))
  assert.equal(calls.length,0)
  assert.equal((await bound(url,options)).status,307)
  assert.equal(calls.length,1)
  assert.equal(calls[0].hostname,ip.address)
  assert.equal(calls[0].servername,'hooks.example.net')
  assert.equal(calls[0].headers.host,'hooks.example.net')
  assert.equal(calls[0].rejectUnauthorized,true)
})


import {rooms} from './rooms.mjs'
test('write-only connector editor requires a current owner and a fresh confirmation, keeps the new settings after restart',async t=>{
  const {a,owner,member}=await rooms(t)
  const path='/api/bos/connectors'
  const manager=await member('manager')
  const ask=(cookie,body)=>a.query(path,{headers:{cookie},body})
  const get=async()=>ask(owner.cookie)
  assert.equal((await a.query(path)).status,401)
  assert.equal((await ask(manager.cookie)).status,403)
  assert.equal(a.db.prepare('SELECT count(*) n FROM lg_staff_password_copies').get().n,0)
  const pass=await a.query('/api/admin/leadgen/access/accounts/'+manager.member+'/password',
    {headers:{cookie:owner.cookie},body:{revision:1}})
  assert.equal(pass.status,404)
  const state=await get()
  assert.equal(state.status,200)
  const fields={BOS_TURN_URLS:'turns:relay.example.net:5349',BOS_TURN_SECRET:key()}
  const save={action:'save',id:'calls',fields,revision:state.data.revision,password:a.input.password}
  const send=patch=>ask(owner.cookie,{...save,...patch})
  assert.equal((await ask(manager.cookie,save)).status,403)
  assert.equal((await send({id:'__proto__'})).status,422)
  assert.equal((await send({fields:{...fields,LEADGEN_OWNER_EMAIL:'stranger@example.org'}})).status,422)
  assert.equal((await send({fields:{BOS_TURN_URLS:fields.BOS_TURN_URLS}})).status,422)
  assert.equal((await send({password:key()})).status,403)
  assert.equal(a.current.env.BOS_TURN_SECRET,undefined)
  const response=await send({})
  assert.equal(response.status,200,response.data?.code)
  assert.equal(response.data.providers.find(s=>s.id==='calls').configured,true)
  assert.equal((await send({})).status,409)
  assert.equal(a.current.env.BOS_TURN_SECRET,fields.BOS_TURN_SECRET)
  for(const x of [response,await get(),await a.query('/api/bos/core',{headers:{cookie:owner.cookie}})]){
    assert.ok(!x.raw.includes(fields.BOS_TURN_SECRET))
    assert.ok(!x.raw.includes(a.input.password))
  }
  assert.ok(!readFileSync(join(a.dir,'settings.bos')).includes(fields.BOS_TURN_SECRET))
  await a.stop()
  await a.start()
  assert.equal(a.current.env.BOS_TURN_SECRET,fields.BOS_TURN_SECRET)
  const removed=await send({revision:response.data.revision,action:'remove',fields:{}})
  assert.equal(removed.status,200)
  assert.equal(a.current.env.BOS_TURN_SECRET,undefined)
  assert.equal(removed.data.providers.find(s=>s.id==='calls').configured,false)
  assert.equal(a.db.prepare("SELECT count(*) n FROM lg_core_action_log WHERE operation LIKE 'bos.link.%' AND phase='ok'").get().n,2)
})


test('push generates fresh VAPID keys per company and never displays them',async t=>{
  const publicKeys=new Set()
  for(const {a,owner} of [await rooms(t),await rooms(t)]){
    const query=body=>a.query('/api/bos/connectors',{headers:{cookie:owner.cookie},body})
    const cfg=await query()
    const submit=email=>query({action:'save',id:'push',revision:cfg.data.revision,password:a.input.password,fields:{TEAM_PUSH:email}})
    assert.equal((await submit('not-an-email')).status,422)
    const response=await submit('ops@example.org')
    assert.equal(response.status,200,response.data?.code)
    const {publicKey,privateKey,sealKey,subject}=JSON.parse(a.current.env.TEAM_PUSH)
    assert.equal(Buffer.from(publicKey,'base64url').length,65)
    assert.equal(Buffer.from(privateKey,'base64url').length,32)
    assert.equal(subject,'mailto:ops@example.org')
    assert.match(sealKey,/^[a-f0-9]{64}$/)
    for(const val of [privateKey,sealKey,subject]){
      assert.ok(!response.raw.includes(val))
      assert.ok(!readFileSync(join(a.dir,'settings.bos')).includes(val))
    }
    assert.equal(publicKeys.has(publicKey),false)
    publicKeys.add(publicKey)
  }
})
