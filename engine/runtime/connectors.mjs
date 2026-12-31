import {infraKeys,validateInfra} from './infrastructure.mjs'
import {publicPages} from './review-sites.mjs'
import {createHmac,createPrivateKey} from 'node:crypto'
import {isIPv4} from 'node:net'
import {lookup} from 'node:dns/promises'
import {request} from 'node:https'
import {pushConfig,approvedWebhookHosts,validateWebhookEndpoint,whatsAppReady,clickUpConfigured,sipProvider,readBrowserGateway,
  readTelnyx,mailSetup,conversionRoutes,nativeRoutes} from './core.mjs'

const graph=['LEADGEN_MS_MAIL_CLIENT_ID','LEADGEN_MS_MAIL_CLIENT_SECRET','LEADGEN_MS_MAIL_TENANT_ID']
const whatsapp=['LEADGEN_WA_ACCESS_TOKEN','LEADGEN_WA_GRAPH_VERSION','LEADGEN_WA_LANGUAGE','LEADGEN_WA_PHONE_ID',
  'LEADGEN_WA_TEMPLATE','LEADGEN_WA_TICKET_TEMPLATE']
const senders=['LEADGEN_PHONE_MONITOR_KEYS','LEADGEN_SHIFT_PROVIDER_KEYS']
export const extraKeys=[...infraKeys,'BOS_CUSTOM_URLS',...graph,...whatsapp,...senders,'LEADGEN_SIP_ROUTES','LEADGEN_WEBRTC_GATEWAY','LEADGEN_WEBRTC_PROJECT_LINES',
  'LEADGEN_TELNYX','LEADGEN_TELNYX_HIDDEN_CALL_IDS','LEADGEN_TELNYX_ROUND_ROBIN_USERS','VOICEMOM_API_KEY',
  'VOICEMOM_RECORDINGS_RELAY_TOKEN','GARAGE_CONVERSION_ROUTES','META_LEAD_ADS_ROUTES','LEADGEN_WEBHOOK_HOSTS',
  'BOS_CLICKUP_SYNC','BOS_EVENT_DELIVERY','BOS_CONVERSION_DELIVERY']
const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i
const project=id=>/^[A-Za-z0-9][\w.-]{0,127}$/.test(id)&&!Object.hasOwn(Object.prototype,id)
const decoded=v=>{try{return JSON.parse(v)}catch{return null}}
const unique=a=>Array.isArray(a)&&a.length&&new Set(a).size===a.length
const map=(v,valid)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length>0&&
  Object.entries(v).every(([key,row])=>valid(key,row))
function secureSocket(s){
  const url=typeof s==='string'&&URL.parse(s)
  return url&&url.protocol==='wss:'&&url.port!=='0'&&!url.username&&!url.password&&!url.search&&!url.hash&&
    /^wss:\/\/[a-z\d.-]+(:\d+)?$/i.test(url.origin)&&!s.includes('?')&&!s.includes('#')
}
export function socketOrigins(env){
  const routes=decoded(env.LEADGEN_SIP_ROUTES)??{}
  return [...new Set([decoded(env.LEADGEN_WEBRTC_GATEWAY),decoded(env.LEADGEN_TELNYX),...Object.values(routes)]
    .map(c=>c?.wss).filter(secureSocket).map(s=>new URL(s).origin))]
}
export function validateExtra(input,workspace,check){
  validateInfra(input,check)
  if(input.BOS_CUSTOM_URLS)check(publicPages(input.BOS_CUSTOM_URLS)?.length>0,'Expected a list of public HTTPS pages without query strings')
  if(input.TEAM_PUSH)check(pushConfig(input),'Invalid push configuration')
  if(input.BOS_SLACK_TEAM_ID)check(/^T[A-Z0-9]{4,30}$/.test(input.BOS_SLACK_TEAM_ID)&&
    /^\d{3,24}\.\d{3,24}$/.test(input.BOS_SLACK_CLIENT_ID),'Invalid Slack workspace or client')
  if(input.BOS_OPENAI_CLIENT_ID)check(/^[\w.-]{4,255}$/.test(input.BOS_OPENAI_CLIENT_ID),'Invalid identity client')
  if(input.ASTRA_MODEL)check(/^[A-Za-z0-9][\w.:-]{0,120}$/.test(input.ASTRA_MODEL),'Invalid model ID')
  if(input.BOS_APPLE_KEY){
    let curve
    try{curve=createPrivateKey(input.BOS_APPLE_KEY).asymmetricKeyDetails?.namedCurve}catch{}
    check(curve==='prime256v1'&&input.BOS_APPLE_KEY.startsWith('-----BEGIN PRIVATE KEY-----')&&
      /^[a-zA-Z0-9.-]{3,255}$/.test(input.BOS_APPLE_SERVICE_ID)&&[input.BOS_APPLE_TEAM_ID,input.BOS_APPLE_KEY_ID].every(v=>/^[A-Z0-9]{10}$/.test(v)),
      'Invalid Apple Services ID, identifiers or signing key')
  }
  if(graph.some(k=>input[k]))check(mailSetup({...input,LEADGEN_SITE_ORIGIN:'https://example.com',
    LEADGEN_MAIL_TOKEN_KEY:Buffer.alloc(32).toString('base64url')}).ready,'Incomplete Microsoft 365 mail configuration')
  if(whatsapp.some(k=>input[k]))check(whatsAppReady(input)&&whatsapp.slice(4).every(k=>
    !input[k]||/^[a-z0-9_]{1,120}$/.test(input[k])),'Invalid WhatsApp template configuration')
  if(input.LEADGEN_CLICKUP_CONFIG)check(clickUpConfigured(input.LEADGEN_CLICKUP_CONFIG,workspace),'Invalid ClickUp configuration')
  const secrets=new Set()
  for(const key of senders)if(input[key])check(map(decoded(input[key]),(id,row)=>{
    if(!uuid.test(id)||row?.workspaceId!==workspace||typeof row.sha256!=='string'||!/^[0-9a-f]{64}$/.test(row.sha256)||
       secrets.has(row.sha256)||Object.keys(row).length!==2)return false
    secrets.add(row.sha256)
    return true
  }),'Invalid or reused telephone sender key')
  if(input.LEADGEN_SIP_ROUTES)check(map(decoded(input.LEADGEN_SIP_ROUTES),(id,row)=>project(id)&&
    sipProvider(row)&&(row.wss===undefined||secureSocket(row.wss))),'Invalid SIP routes')
  const gw=readBrowserGateway(input.LEADGEN_WEBRTC_GATEWAY,workspace)
  if(input.LEADGEN_WEBRTC_GATEWAY)check(gw&&secureSocket(gw.wss)&&map(gw.projects,id=>project(id)),'Invalid WebRTC gateway')
  if(input.LEADGEN_WEBRTC_PROJECT_LINES)check(gw&&map(decoded(input.LEADGEN_WEBRTC_PROJECT_LINES),(id,lines)=>
    Object.hasOwn(gw.projects,id)&&unique(lines)&&lines.length<=100&&lines.every(l=>typeof l==='string'&&/^\d{1,12}$/.test(l))),
    'Invalid WebRTC project lines')
  if(input.VOICEMOM_RECORDINGS_RELAY_TOKEN)check(gw&&input.VOICEMOM_API_KEY,'Incomplete recording relay')
  const telnyx=readTelnyx(input)
  if(input.LEADGEN_TELNYX)check(telnyx?.workspaceId===workspace&&secureSocket(telnyx.wss),'Invalid Telnyx gateway')
  for(const [key,fn] of [['LEADGEN_TELNYX_HIDDEN_CALL_IDS',id=>/^[a-f\d]{32}$/.test(id)],
    ['LEADGEN_TELNYX_ROUND_ROBIN_USERS',project]])if(input[key]){
    const ids=input[key].split(',')
    check(telnyx&&unique(ids)&&ids.length<=100&&ids.every(fn),'Invalid Telnyx scope')
  }
  check(socketOrigins(input).length<=20,'Too many SIP origins')
  if(input.LEADGEN_WEBHOOK_HOSTS){
    const hosts=input.LEADGEN_WEBHOOK_HOSTS.split(',').map(h=>h.trim().toLowerCase())
    check(hosts.length<=50&&hosts.length===approvedWebhookHosts(input).length,'Invalid or duplicate webhook hosts')
  }
  for(const key of ['GARAGE_CONVERSION_ROUTES','META_LEAD_ADS_ROUTES'])if(input[key]){
    const raw=decoded(input[key])
    const groups=key==='GARAGE_CONVERSION_ROUTES'?Object.values(conversionRoutes(input[key])):[nativeRoutes(input[key])]
    const entries=groups.flatMap(m=>[...m.values()])
    check(Array.isArray(raw)&&raw.length>0&&raw.length===entries.length&&entries.every(Boolean)&&
      raw.every(r=>r?.workspaceId===workspace&&typeof r.sourceId==='string'&&project(r.sourceId)),'Invalid or duplicate ad destinations')
  }
  for(const [key,ready] of [['BOS_CLICKUP_SYNC',input.LEADGEN_CLICKUP_CONFIG],['BOS_EVENT_DELIVERY',input.LEADGEN_WEBHOOK_HOSTS],
    ['BOS_CONVERSION_DELIVERY',input.GARAGE_CONVERSION_ROUTES||input.META_LEAD_ADS_ROUTES]]){
    if(input[key])check(ready&&input[key]==='enabled','Scheduler needs a connection and explicit opt-in')
  }
}

// Derive one independent key per service, installation and format. Configuration cannot import or override them.
export function serviceKeys(c){
  const derive=(purpose,format='hex')=>createHmac('sha256',Buffer.from(c.service.ASTRA_DATA_KEY,'hex'))
    .update(JSON.stringify(['bos/config/1',c.id,purpose])).digest(format)
  return {CORP_VAULT_KEY_V1:derive('vault'),LEADGEN_MAIL_TOKEN_KEY:derive('mail','base64url'),
    LEADGEN_EVENTS_SECRET:derive('webhook')}
}

// Public IPv4 only. Reject mixed or ambiguous RRsets before opening a socket.
// The HTTPS request connects to the chosen literal IP and checks TLS against the approved name.
export function publicV4(address){
  if(!isIPv4(address))return false
  const [a,b,c]=address.split('.').map(Number)
  return a!==0&&a!==10&&a!==127&&a<224&&!(a===100&&b>=64&&b<=127)&&!(a===169&&b===254)&&
    !(a===172&&b>=16&&b<=31)&&!(a===192&&(b===168||b===0&&(c===0||c===2)||b===88&&c===99))&&
    !(a===198&&(b===18||b===19||b===51&&c===100))&&!(a===203&&b===0&&c===113)
}
export function webhookTransport(env,resolve=lookup,send=request){
  return async (endpoint,init)=>{
    const url=new URL(validateWebhookEndpoint(endpoint,env))
    if(init?.method!=='POST'||typeof init.body!=='string'||Buffer.byteLength(init.body)>131072||!init.signal)throw Error('Invalid webhook')
    init.signal.throwIfAborted()
    const results=await resolve(url.hostname,{family:4,all:true,verbatim:true})
    init.signal.throwIfAborted()
    if(!results.length||!results.every(r=>r.family===4&&publicV4(r.address)))throw Error('Webhook host unavailable')
    return new Promise((resolve,reject)=>{
      const req=send({hostname:results[0].address,port:443,servername:url.hostname,method:'POST',
        path:url.pathname,headers:{...init.headers,host:url.hostname},agent:false,rejectUnauthorized:true,signal:init.signal,
        minVersion:'TLSv1.2',maxHeaderSize:16000,timeout:8000},res=>{
          const status=res.statusCode
          res.destroy()
          if(status>=200&&status<600)resolve(new Response(null,{status}))
          else reject(Error('Webhook response unavailable'))
        })
      req.once('timeout',()=>req.destroy(Error('Webhook timeout')))
      req.once('error',reject)
      req.end(init.body)
    })
  }
}
