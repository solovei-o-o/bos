import {readBinding,writeBinding} from './settings.mjs'
import {callbackPort,ownerDevice} from './codex-login.mjs'
import {isWorkspacePlugin} from '../../app/lib/chatgpt-workspace.mjs'
// The default focus grant provides counts and times. An additional explicit
// grant and each selected question are required for private draft exchange.
import {exchange,assistScope,exchangeTools,consentRequired} from './dot-exchange.mjs'
import {activityCard,activityDescriptor} from './activity-card.mjs'
import {workspaceVersion} from '../../app/lib/workspace-version.mjs'
import {dotEvents} from './dot-events.mjs'
import {OAuthProvider} from '@cloudflare/workers-oauth-provider'
import {boundedBody,deny} from './bridge.mjs'
import {threadCard,threadMeta,renderResult,canStream,liveResult,renderFrame} from './thread-card.mjs'
import {threadFlow,validCounts,equalCounts,exact as only} from './dot-flow.mjs'
import {extension,taskChannel,supportsTasks} from './dot-tasks.mjs'
import {randomBytes,timingSafeEqual} from 'node:crypto'
import {Buffer} from 'node:buffer'

const scope='focus:read'
export const dotRoutes=new Set(['/mcp','/authorize','/oauth/token','/oauth/register','/oauth/finish',
 '/.well-known/oauth-authorization-server','/.well-known/oauth-protected-resource','/.well-known/oauth-protected-resource/mcp'])
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
const id=()=>randomBytes(24).toString('hex')
const valid=v=>typeof v==='string'&&/^[a-f0-9]{48}$/.test(v)
const same=(a,b)=>valid(a)&&valid(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
const parse=b=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b))
const day=86400
const cookie='__Host-bos-dot-auth'
const jump=(url,proof='')=>new Response(null,{status:303,headers:{Location:url,'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
 'Set-Cookie':cookie+'='+proof+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(proof?'360':'0')}})

// The provider uses get/put/delete/list only. Give it a separate prefix in
// Durable Object key-value storage, not a second copy of office records.
// Provider-managed hashes and wrapped grants are TTL-bound. Never route
// caller-controlled keys to storage outside this adapter.
function store(storage){
 const ns='dot-link-v1/'
 const key=k=>{
   if(typeof k!=='string'||k.length>500||!k.length)throw Error('key')
   return ns+k
 }
 return {
  async get(k,options){
   const item=await storage.get(key(k))
   if(!item||item.until<=Date.now())return null
   return (options?.type??options)==='json'?JSON.parse(item.data):item.data
  },
  async put(k,data,options={}){
   if(typeof data!=='string'||data.length>32000)throw Error('size')
   const until=options.expiration?options.expiration*1000:Date.now()+1000*(options.expirationTtl??30*day)
   if(!Number.isFinite(until))throw Error('ttl')
   await storage.put(key(k),{data,until,metadata:options.metadata??null})
  },
  async delete(k){await storage.delete(key(k))},
  async list({prefix='',cursor,limit=1000}={}){
   const batch=await storage.list({prefix:ns+prefix,...(cursor?{startAfter:key(cursor)}:{}),limit:Math.min(limit,1000)})
   const keys=[]
   let last
   for(const [name,item] of batch){
     last=name.slice(ns.length)
     if(item.until>Date.now())keys.push({name:last,metadata:item.metadata,expiration:Math.floor(item.until/1000)})
   }
   const end=batch.size<Math.min(limit,1000)
   return {keys,list_complete:end,...(!end?{cursor:last}:{})}
  },
  async sweep(){
   const now=Date.now(),first=await storage.get(ns+'sweep')
   if(first?.until>now)return
   const rows=await storage.list({prefix:ns,...(first?.after?{startAfter:first.after}:{}),limit:96})
   const expired=[...rows].filter(([name,item])=>name!==ns+'sweep'&&item.until<=now).map(([name])=>name)
   if(expired.length)await storage.delete(expired)
   await storage.put(ns+'sweep',{until:now+60_000,after:rows.size===96?[...rows.keys()].at(-1):null})
  }
 }
}

const tool={
 name:'bos_cloud_focus',title:'bOS · Cloud 3D',
 description:'Check my private bOS Cloud 3D priorities and Dot queue now. Report exact queue, review, task and expense counts and confirmed steps in this thread. Counts and status times only. No writes, messages or customer data. Do not equate an inbox check with completing a task.',
 inputSchema:{type:'object',properties:{},additionalProperties:false},
 annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
 securitySchemes:[{type:'oauth2',scopes:[scope]}],
 _meta:threadMeta
}
const follow={
 name:'bos_dot_follow',title:'Dot · Перебіг роботи в 3D',
 description:'Show confirmed Dot phases live here. Call after=0 once. Emit each step and any confirmed pickup individually as soon as received with Kyiv time. Immediately follow each returned watchAfter value concurrently as after, otherwise use the current cursor. Deduplicate by phase and time. Stop at verified with exact totals. Never repeat the check or show keys. Read only.',
 inputSchema:{type:'object',properties:{after:{type:'integer',minimum:0}},required:['after'],additionalProperties:false},
 annotations:tool.annotations,securitySchemes:tool.securitySchemes,_meta:{...threadMeta,
   'openai/toolInvocation/invoking':'Dot · чекаю зміну стану в 3D','openai/toolInvocation/invoked':'Dot · стан у 3D'}
}
function session(){
 const flow=threadFlow()
 const viewers=new Set()
 // Codex and Chrome can show the same live read. They may independently
 // return identical results a few ms apart. Only the first resolves the MCP
 // call. A bounded, per-seat acknowledgement contains no record text.
 const acknowledgements=new Map()
 const forget=()=>{
   for(const [run,item] of acknowledgements)if(item.until<=Date.now())acknowledgements.delete(run)
 }
 let work,last=0
 const trace=job=>({steps:job.steps.map(({phase,at})=>({phase,at})),channel:job.channel})
 const acknowledge=(job,details)=>json(details?{ok:true,...trace(job)}:{ok:true})
 function flush(){for(const wake of [...viewers])wake()}
 function mark(phase){
   if(!work||work.steps.some(s=>s.phase===phase))return
   // Discovery and an active read have different deadlines. The first
   // signed-in pickup and the first inbox acknowledgement each buy one
   // bounded window. Retries, other tabs and host polls cannot extend it.
   if(phase==='reading'||phase==='inbox'){
     const job=work
     clearTimeout(job.discovery)
     clearTimeout(job.timer)
     job.timer=setTimeout(()=>{
       if(work===job)finish({status:'unavailable'})
     },phase==='reading'?20_000:28_000)
   }
   const step={phase,at:Date.now()}
   work.steps.push(step)
   flow.step(work.steps)
   for(const observe of work.observers)observe(step)
 }
 function finish(value,seq){
   if(!work)return
   clearTimeout(work.timer)
   clearTimeout(work.discovery)
   const job=work
   work=undefined
   const cursor=flow.complete(job.id,seq,value,job.steps)
   job.resolve({value,steps:job.steps,cursor})
 }
 return {
  async watch(after){
    if(viewers.size>=6)return deny(429)
    if(!work||work.id===after)await new Promise(resolve=>{
      const wake=()=>{clearTimeout(timer);viewers.delete(wake);resolve()}
      const timer=setTimeout(wake,9000)
      viewers.add(wake)
    })
    if(!work||work.id===after)return json({linked:true,...(flow.visible(after)?{follow:true}:{})})
    mark('reading')
    return json({linked:true,run:work.id,...trace(work)})
  },
  async start(observe,channel='summary'){
    if(work){
      if(work.observers.size>=8)return {value:{status:'busy'},steps:[]}
      for(const step of work.steps)observe(step)
      work.observers.add(observe)
      return work.promise
    }
    if(Date.now()-last<1400)return {value:{status:'busy'},steps:[]}
    forget()
    last=Date.now()
    const {promise,resolve}=Promise.withResolvers()
    // Allow a reconnect between long polls. A closed or background tab
    // should get a launch link without waiting for a full receipt timeout.
    const job=work={id:id(),channel,promise,resolve,steps:[],observers:new Set([observe])}
    job.discovery=setTimeout(()=>{
      if(work===job&&job.steps.length===1)finish({status:'panel_required'})
    },1800)
    mark('queued')
    flush()
    return promise
  },
  inbox(run,details=false){
    // The second panel can reach its inbox just after the first returns.
    // Acknowledge that exact run only. Never reopen it or add a late step.
    forget()
    if(acknowledgements.has(run))return acknowledge(acknowledgements.get(run),details)
    if(!work||!same(work.id,run)||!work.steps.some(s=>s.phase==='reading'))return deny(409)
    mark('inbox')
    return acknowledge(work,details)
  },
  receipt(run,counts,seq,details=false){
    if(!valid(run)||seq!==undefined&&(!Number.isSafeInteger(seq)||seq<0)||
      counts!==null&&!validCounts(counts,seq!==undefined))return deny(400)
    forget()
    if(!work||!same(work.id,run)){
      const prior=acknowledgements.get(run)
      if(prior&&counts&&equalCounts(prior.counts,counts))return acknowledge(prior,details)
      return deny(409)
    }
    if(counts&&seq!==undefined&&!work.steps.some(s=>s.phase==='inbox'))return deny(409)
    if(counts)mark('verified')
    if(counts)acknowledgements.set(run,{counts,until:Date.now()+15000,...trace(work)})
    const response=acknowledge(work,details)
    finish(counts?{status:'verified',...counts,at:new Date(work.steps.at(-1).at).toISOString()}:{status:'unavailable'},seq)
    return response
  },
  sync(run,seq,counts){
    if(!valid(run)||!validCounts(counts,true))return deny(400)
    return flow.sync(run,seq,counts)?json({ok:true}):deny(409)
  },
  async follow(after,channel='cursor'){
    if(after===0){
      if(work)return flow.initial()
      // start() publishes the queued step synchronously, before any
      // network waits. Every subsequent call follows this one read.
      const read=this.start(()=>{},channel)
      if(work){
        const job=work,queued=flow.initial()
        // A watch that was already listening resumes on the same turn.
        // Pass its actual acknowledgement on the first flight. A late or
        // absent watch never gets a speculative "reading" phase.
        await Promise.resolve()
        const pickup=job.steps[1]
        if(queued.steps.length===1&&pickup?.phase==='reading')return {...queued,pickup}
        return queued
      }
      return (await read).value
    }
    const result=flow.follow(after)
    flush()
    return result
  },
  stop(){finish({status:'disconnected'});flow.stop();acknowledgements.clear();flush()}
 }
}

function providerConfig(machine){
 return {
   apiRoute:'/mcp',authorizeEndpoint:'/authorize',tokenEndpoint:'/oauth/token',clientRegistrationEndpoint:'/oauth/register',
   scopesSupported:[scope,assistScope,'offline_access'],requiredScopes:[scope],clientIdMetadataDocumentEnabled:false,
   resourceMetadata:{resource:machine+'/mcp',authorization_servers:[machine]},
   accessTokenTTL:1800,refreshTokenTTL:30*day,clientRegistrationTTL:90*day
 }
}
// Discovery and the anonymous challenge have no reason to cross the network
// to an office. Use the same library to advertise the exact issuer and scopes.
export async function discovery(req,url){
 if(req.headers.has('Origin')&&req.headers.get('Origin')!=='https://chatgpt.com')return deny()
 const metadata=url.pathname.startsWith('/.well-known/')
 if(metadata&&!['GET','HEAD','OPTIONS'].includes(req.method))return deny(405)
 if(!metadata&&(url.pathname!=='/mcp'||req.headers.has('Authorization')))return
 const unavailable={fetch:()=>deny(401)}
 const provider=new OAuthProvider({...providerConfig(url.origin),apiHandler:unavailable,defaultHandler:unavailable})
 const res=await provider.fetch(new Request(url.origin+url.pathname,{method:req.method}),{},{})
 // The base challenge requires only counters. The additional tool-specific
 // scope is supported but must never become mandatory for existing grants.
 if(req.method!=='GET'||!res.ok||!url.pathname.startsWith('/.well-known/oauth-protected-resource'))return res
 const metadataBody=await res.json()
 const headers=new Headers(res.headers)
 headers.delete('Content-Length')
 headers.delete('ETag')
 return Response.json({...metadataBody,scopes_supported:[scope,assistScope]},{headers})
}
export function linkOffice(storage,machine,site,callback,access,report,plugin,reviewed){
 const directory=isWorkspacePlugin(plugin)?{plugin}:{}
 const callbacks=new Set(['https://chatgpt.com/connector_platform_oauth_redirect','https://chat.openai.com/aip/g-oauth/callback'])
 if(typeof callback==='string'&&/^https:\/\/chatgpt\.com\/connector\/oauth\/[A-Za-z0-9_-]{10,100}$/.test(callback))callbacks.add(callback)
 const kv=store(storage)
 const tasks=taskChannel(kv)
 const sessions=new Map(),pending=new Map()
 const panel=user=>{
   if(!sessions.has(user))sessions.set(user,session())
   return sessions.get(user)
 }
 const slot=user=>'connection:'+user
 const current=async(user,link)=>same(await kv.get(slot(user)),link)&&!!access.resolve(user)
 const desktop=ownerDevice(storage,access,current,same)
 const note=user=>'last-review:'+user
 // The panel may miss a wake or the office may hibernate. One sealed
 // summary per opaque seat, outside the journal. Its lifetime never slides.
 const unpack=(user,value)=>{
   if(!value)return
   try{return readBinding(access.reviewKey,note(user),value)}catch{return}
 }
 const latest=async user=>{
   const row=unpack(user,await kv.get(note(user)))
   if(!row||row.check.at<=Date.now()-90000)return
   const active=row.check.source==='codex'?desktop.active:current
   if(await active(user,row.grant))return {reader:row.reader,check:row.check}
 }
 const rememberCheck=(user,grant)=>(reader,check,ceiling)=>storage.transaction(async tx=>{
   const cache=store(tx),name=note(user)
   const prev=unpack(user,await cache.get(name))
   if(prev){
     const last=prev.check
     if(check.at<last.at)return false
     if(same(grant,prev.grant)&&reader===prev.reader&&check.at-last.at<30000&&
       check.source===last.source&&check.minutes===last.minutes&&check.total===last.total&&
       check.participants===last.participants&&ceiling===prev.ceiling)return false
   }
   const until=check.at+90000
   if(until<=Date.now())return false
   const sealed=writeBinding(access.reviewKey,name,{grant,reader,check,ceiling})
   await cache.put(name,sealed,{expiration:until/1000})
   return true
 })
 const assistKey=user=>'assist:'+user
 const assisted=async(user,link)=>!!link&&same(await kv.get(assistKey(user)),link)&&await current(user,link)
 const relay=exchange({active:assisted})
 const events=dotEvents({kv,key:access.key,active:current})
 const auth=async(req,env)=>{
   const u=new URL(req.url)
   if(req.method!=='GET')return deny()
   const oauth=env.OAUTH_PROVIDER
   for(const [key,row] of pending)if(row.until<=Date.now())pending.delete(key)
   if(u.pathname==='/authorize'){
     if(pending.size>=16)return deny(429)
     const request=await oauth.parseAuthRequest(req)
     const port=callbackPort(request.redirectUri)
     if((!callbacks.has(request.redirectUri)&&!port)||!request.state||request.resource!==machine+'/mcp'||
        request.codeChallengeMethod!=='S256'||!request.codeChallenge||
        !request.scope.includes(scope)||request.scope.some(s=>![scope,assistScope,'offline_access'].includes(s)))return deny(400)
     const client=await oauth.lookupClient(request.clientId)
     if(!client||!client.redirectUris?.includes(request.redirectUri))return deny(400)
     if(port&&(request.scope.includes(assistScope)||client.clientName!=='Codex'))return deny(403)
     const local=port?await desktop.reserve(request.redirectUri):undefined
     if(port&&!local)return deny(403)
     const ref=id(),proof=id()
     pending.set(ref,{proof,request,local,name:String(client.clientName||'ChatGPT').replace(/[\p{C}]/gu,'').slice(0,64),until:Date.now()+360000})
     return jump(site+'/crm?view=space&mode=cloud&connectDot='+ref,proof)
   }
   if(u.pathname!=='/oauth/finish')return deny()
   const ref=u.searchParams.get('ref'),row=pending.get(ref)
   const value=(req.headers.get('Cookie')||'').split(/;\s*/).find(c=>c.startsWith(cookie+'='))?.slice(cookie.length+1)
   if(!row||!same(row.proof,value)||!same(row.receipt,u.searchParams.get('receipt'))||!row.user)return deny(403)
   pending.delete(ref)
   const user=row.user,link=id()
   const privateDraft=row.request.scope.includes(assistScope)
   if(privateDraft&&!row.assist)return deny(403)
   if(!access.resolve(user)||row.local&&!await desktop.authorized(user,row.local))return deny(403)
   const {redirectTo}=await oauth.completeAuthorization({request:row.request,userId:user,scope:row.request.scope,
     metadata:{kind:row.local?'codex-read':privateDraft?'focus-and-private-drafts':'focus'},
     props:row.local?{user,link,client:'device'}:{user,link}})
   const redirect=new URL(redirectTo)
   if(redirect.origin+redirect.pathname!==row.request.redirectUri)return deny(403)
   if(row.local){
     if(!callbackPort(row.request.redirectUri)||!await desktop.save(user,row.local,link))return deny(403)
     return jump(redirectTo)
   }
   if(!callbacks.has(row.request.redirectUri))return deny(403)
   await desktop.revoke(user)
   await kv.delete(note(user))
   panel(user).stop()
   relay.clear(user)
   const prior=await kv.get(slot(user))
   if(privateDraft)await kv.put(assistKey(user),link,{expirationTtl:30*day})
   else await kv.delete(assistKey(user))
   await kv.put(slot(user),link,{expirationTtl:30*day})
   if(prior)await events.clear(user,prior)
   return jump(redirectTo)
 }
 const rpc=async(req,_env,ctx)=>{
   if(req.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}})
   const {user,link}=ctx.props
   const local=ctx.props.client==='device'
   const member=local?desktop.active:current
   if(!ctx.auth?.scope.includes(scope)||!await member(user,link))return deny(403)
   const d=parse(await boundedBody(req,32768))
   if(!object(d)||d.jsonrpc!=='2.0')return deny(400)
   const reply=result=>json({jsonrpc:'2.0',id:d.id,result})
   const error=(code,message)=>json({jsonrpc:'2.0',id:d.id,error:{code,message}})
   const info={name:'bos-cloud-focus',version:workspaceVersion,title:'bOS Cloud 3D'}
   const capabilities={tools:{},resources:{},...(!local?{events:{}}:{})}
   if(d.method==='initialize')return reply({protocolVersion:['2025-03-26','2025-06-18','2025-11-25','2026-07-28'].includes(d.params?.protocolVersion)?d.params.protocolVersion:'2025-11-25',serverInfo:info,capabilities})
   if(d.method==='server/discover')return reply({resultType:'complete',serverInfo:info,capabilities:{...capabilities,extensions:{[extension]:{}}},supportedVersions:['2026-07-28','2025-11-25']})
   if(['tasks/get','tasks/cancel','tasks/update'].includes(d.method)){
     const state=await tasks.lookup(link,d.params?.taskId,d.method)
     if(!await member(user,link))return deny(403)
     return state?reply(state):error(-32602,'Unknown task')
   }
   if(['events/list','events/subscribe','events/unsubscribe'].includes(d.method)){
     if(local)return error(-32601,'Events are unavailable to native readers')
     const result=await events.run(user,link,d.method,d.params)
     if(!await member(user,link))return deny(403)
     return result.error?json({jsonrpc:'2.0',id:d.id,error:result.error}):reply(result)
   }
   if(d.method==='notifications/initialized')return new Response(null,{status:202})
   if(d.method==='ping')return reply({})
   if(d.method==='tools/list')return reply({tools:[tool,follow,activityDescriptor,...(local?[]:exchangeTools)]})
   if(d.method==='resources/list')return reply({resources:[threadCard.resource,activityCard.resource]})
   if(d.method==='resources/templates/list')return reply({resourceTemplates:[]})
   if(d.method==='resources/read'){
     const uri=d.params?.uri
     if(uri===activityCard.resource.uri||uri==='ui://bos/work-pulse-v1.html')return reply({contents:[{...activityCard.content,uri}]})
     return [threadCard.resource.uri,'ui://bos/cloud-check-v6.html','ui://bos/cloud-check-v5.html','ui://bos/cloud-check-v4.html','ui://bos/cloud-check-v3.html','ui://bos/cloud-check-v2.html','ui://bos/cloud-check-v1.html'].includes(uri)?
       reply({contents:[{...threadCard.content,uri}]}):error(-32002,'Unknown resource')
   }
   if(d.method!=='tools/call')return error(-32601,'Method not found')
   if(exchangeTools.some(t=>t.name===d.params?.name)){
     if(local)return error(-32601,'Read-only connection')
     if(!ctx.auth.scope.includes(assistScope)||!await assisted(user,link))return reply(consentRequired(machine))
     const data=await relay.rpc(user,link,d.params.name,d.params.arguments??{})
     if(!await assisted(user,link))return deny(403)
     if(!data)return error(-32602,'Invalid private draft')
     return reply({isError:['unavailable','expired','conflict'].includes(data.status),
       content:[{type:'text',text:JSON.stringify(data)}]})
   }
   if(d.params?.name===activityDescriptor.name){
     const stamp={}
     const result=report(user,d.params.arguments??{},stamp)
     if(!result)return error(-32602,'Invalid time window')
     if(!await member(user,link))return deny(403)
     // Only authenticated MCP reads get an ephemeral receipt. The sender
     // may be ChatGPT or native Codex. The transport cannot identify a chat
     // or prove that a message was rendered in a particular conversation.
     if(result.status==='verified'&&reviewed){
       await reviewed(user,result,stamp,local?'codex':'chatgpt',rememberCheck(user,link)).catch(()=>{})
       if(!await member(user,link))return deny(403)
     }
     return reply({isError:false,structuredContent:result,content:[{type:'text',text:JSON.stringify(result)}]})
   }
   if(d.params?.name===follow.name){
     const args=d.params.arguments
     if(!only(args,'after')||!Number.isSafeInteger(args.after)||args.after<0)return error(-32602,'Unknown cursor')
     if(args.after===0&&supportsTasks(d.params?._meta)){
       await kv.sweep()
       const task=await tasks.create(link,panel(user))
       if(!await member(user,link))return deny(403)
       return reply(task)
     }
     const token=d.params?._meta?.progressToken
     const stream=canStream(req,token)
     const data=await panel(user).follow(args.after,stream?'progress':'cursor')
     if(!await member(user,link))return deny(403)
     return stream?renderFrame({id:d.id,token,data}):reply(liveResult(data))
   }
   if(d.params?.name!==tool.name||!only(d.params.arguments??{}))return error(-32602,'Unknown operation')
   const open=site+'/crm?view=space&mode=cloud&run=priorities'
   return renderResult({req,id:d.id,token:d.params?._meta?.progressToken,open,
     start:observe=>panel(user).start(observe,canStream(req,d.params?._meta?.progressToken)?'progress':'summary'),authorized:async()=>member(user,link)})
 }
 const provider=new OAuthProvider({
   ...providerConfig(machine),apiHandler:{fetch:rpc},defaultHandler:{fetch:auth},
   async clientRegistrationCallback({clientMetadata:m}){
     const denied={code:'invalid_redirect_uri',description:'Use the approved callback and enable the matching registration in bOS.'}
     if(callbackPort(m.redirect_uris?.[0]))return await desktop.enroll(m)?undefined:denied
     if(!Array.isArray(m.redirect_uris)||!m.redirect_uris.length||m.redirect_uris.some(u=>!callbacks.has(u)))return denied
     // Keep the 10-minute window across idle actor restarts without making
     // it sliding. Consume each slot once, even for simultaneous attempts.
     const approved=await storage.transaction(async tx=>{
       const row=await tx.get('dot-link-v1/enroll')
       if(!row||row.until<=Date.now()||row.remaining<1)return false
       await tx.put('dot-link-v1/enroll',{...row,remaining:row.remaining-1})
       return true
     })
     if(!approved)return denied
   }
 })
 return {
  latest,
  async external(req){
   try{
     const u=new URL(req.url)
     if(u.origin!==machine||!dotRoutes.has(u.pathname)||!['GET','POST','HEAD','OPTIONS'].includes(req.method)||
       req.headers.has('Origin')&&req.headers.get('Origin')!=='https://chatgpt.com')return deny()
     if(req.method==='POST'&&u.pathname!=='/mcp'){
       const body=await boundedBody(req,16384)
       req=new Request(req.url,{method:'POST',headers:req.headers,body})
     }
     if(req.method==='POST'&&u.pathname!=='/mcp')await kv.sweep()
     return await provider.fetch(req,{OAUTH_KV:kv},{})
   }catch(error){if(__BOS_EDGE_TEST__)console.error('Test Dot protocol',error.message);return deny(400)}
  },
  async notify(user,seq,at){
   const key=await kv.get(slot(user))
   if(key&&await assisted(user,key))relay.expect(user,key)
   return key?events.notify(user,key,seq,at):{status:'disconnected'}
  },
  async assist(user,bytes,seq){
   let input
   try{input=parse(bytes)}catch{return deny(400)}
   const link=await kv.get(slot(user))
   if(!link)return deny(403)
   return relay.web(user,link,input,seq)
  },
  async member(user,bytes,isOwner,seq,legacy=false){
   let d
   try{d=parse(bytes)}catch{return deny(400)}
   if(!object(d))return deny(400)
   if(['codex-open','codex-close','codex-status'].includes(d.op)&&only(d,'op')){
     if(!isOwner)return deny(403)
     const base=await kv.get(slot(user))
     if(d.op==='codex-close')await desktop.revoke(user)
     if(d.op==='codex-open'){
       const result=await desktop.arm(user,base)
       return result?json(result):deny(409)
     }
     return json(await desktop.status(user,base))
   }
   if(d.op==='enroll'&&only(d,'op')){
     if(!isOwner)return deny(403)
     const until=Date.now()+600000
     await storage.put('dot-link-v1/enroll',{until,remaining:8})
     return json({endpoint:machine+'/mcp',until})
   }
   if(d.op==='disconnect'&&only(d,'op')){
     const grant=await kv.get(slot(user))
     await kv.delete(slot(user))
     await kv.delete(note(user))
     if(isOwner)await desktop.revoke(user)
     relay.clear(user)
     await kv.delete(assistKey(user))
     if(grant)await events.clear(user,grant)
     panel(user).stop()
     return json({linked:false})
   }
   if(['inspect','allow','decline'].includes(d.op)&&(only(d,'op','ref')||
     d.op==='allow'&&((only(d,'op','ref','assist')&&d.assist===true)||(only(d,'op','ref','local')&&d.local===true)))&&valid(d.ref)){
     const row=pending.get(d.ref)
     if(!row||row.until<=Date.now()||row.user)return deny(410)
     const assist=row.request.scope.includes(assistScope)
     if(row.local&&(!isOwner||!await desktop.authorized(user,row.local)))return deny(403)
     if(d.op==='inspect')return json({name:row.name,host:new URL(row.request.redirectUri).hostname,scope,
       ...(row.local?{port:callbackPort(row.request.redirectUri)}:{}),...(assist?{assist:true}:{})})
     if(d.op==='decline'){
       pending.delete(d.ref)
       if(row.local)await desktop.revoke(user)
       return json({ok:true})
     }
     if(assist!==(d.assist===true)||!!row.local!==(d.local===true))return deny(403)
     row.assist=assist
     row.user=user;row.receipt=id()
     return json({next:machine+'/oauth/finish?ref='+d.ref+'&receipt='+row.receipt})
   }
   const key=await kv.get(slot(user))
   if(d.op==='status'&&only(d,'op'))return json({linked:!!key})
   if(d.op==='connection'&&only(d,'op'))return json({...directory,...await events.status(user,key),
     ...(await assisted(user,key)?{assist:true}:{})})
   if(d.op==='connection'&&only(d,'op','seq')){
     if(!Number.isSafeInteger(d.seq)||d.seq<1||d.seq>seq)return deny(400)
     const link=await events.status(user,key)
     const notice=await events.receipt(user,key,d.seq)
     return json({...directory,...link,notice:notice?{status:notice.status,at:notice.at}:null,
       ...(await assisted(user,key)?{assist:true,exchange:relay.state(user,key,d.seq),offers:relay.offered(user,key)}:{})})
   }
   if(d.op==='dispatch'&&only(d,'op','seq')){
     if(!Number.isSafeInteger(d.seq)||d.seq<1||d.seq>seq)return deny(400)
     if(!key)return json({status:'disconnected'})
     const saved=await events.receipt(user,key,d.seq)
     if(saved)return json(saved)
     // Current gateways dispatch from the commit itself. Old gateways can
     // only hint about the latest signed revision of the user's own seat.
     if(!legacy||d.seq!==seq)return deny(409)
     if(await assisted(user,key))relay.expect(user,key)
     return json(await events.notify(user,key,d.seq))
   }
   if(!key)return json({linked:false})
   if(d.op==='watch'&&only(d,'op','after')&&(d.after===''||valid(d.after)))return panel(user).watch(d.after)
   const details=d.trace===true?['trace']:[]
   if(d.op==='inbox'&&only(d,'op','run',...details)&&valid(d.run))return panel(user).inbox(d.run,d.trace)
   if(d.op==='receipt'&&(only(d,'op','run','counts',...details)||only(d,'op','run','counts','seq',...details)))return panel(user).receipt(d.run,d.counts,d.seq,d.trace)
   if(d.op==='sync'&&only(d,'op','run','counts','seq'))return panel(user).sync(d.run,d.seq,d.counts)
   return deny(400)
  }
 }
}
