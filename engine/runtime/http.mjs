import {workerPath} from './x/wire.mjs'
import edition from '../package.json' with {type:'json'}
import {endpoint} from './listener.mjs'
import {company} from './configuration.mjs'
import {transport} from './transport.mjs'
import {serveRequests} from './http-lifecycle.mjs'
import {protectionView} from './protection.mjs'
import {officePackages} from './market/inventory.mjs'
import {ownerLinks} from './owner-links.mjs'
import {applicationPolicy,policy} from './browser-policy.mjs'
import {officeAccess} from './identity/gateway.mjs'
import {inactive} from './market/policy.mjs'
export {applicationPolicy}
import {lockerApi} from './work/locker.mjs'
import {workApi,planEvent,trimWork,crmWrite} from './work/events.mjs'
import {serveWorkerOrder,serveClientPortal,runClickUpSync,drainEventQueue,drainGarageConversions,drainNativeMetaConversions} from './core.mjs'
import {signedBrief} from './rooms/brief.mjs'
import {customerApi,maintain,trimCalls} from './rooms/handler.mjs'
import {studio} from './studio.mjs'
import {localWorker} from './local-model.mjs'
import {localDesk,notifyAgent} from './local-desk.mjs'

import {crewApi,joinCrew,finishCrew} from './crew.mjs'
import {inspect,schemaRoot} from './finance/structure.mjs'
import {financeApi} from './finance/index.mjs'
import {trafficIngress,productHome,marketingLinks} from './suite.mjs'
import {createServer} from 'node:https'
import {nativeStart,nativeReturn,marker} from './native.mjs'
import {readFileSync,lstatSync} from 'node:fs'
import {join,extname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {assetName,assetDigest} from './asset-index.mjs'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {check,local,site,verifyCertificate,workspace} from './instance.mjs'
import {deskAddress,frontierTool,trimFrontier,trimGoogleRequests,syncTelegram,handleOfficeApi,reviewActor,handleUsability,observeWorkflow,isMeasuredWrite,withTabSession,handleSiteApi,resolveSiteActor,loginCallback,calendarFeed,deliverLater,watchWallets,drainAlerts,refreshCalendars} from './core.mjs'

export {deskAddress}
const base=fileURLToPath(new URL('../web/',import.meta.url))
const accept=new Set(['accept','accept-language','content-type','content-length','cookie','origin','range','referer','sec-fetch-site','sec-fetch-mode','sec-fetch-dest','x-crm-tab','x-bos-if-current','x-astra-panel','x-garage-call','x-ym-history-line','user-agent'])
const scopedLinks=new Map([['/api/worker-order',/^Bearer job_[a-f0-9]{64}$/],['/api/core/client-portal',/^Bearer hnd_[a-f0-9]{64}$/]])
const providers=new Set(['telemetry','shift-routing','shift-events','telnyx-provider'].map(v=>'/api/leadgen/phone/'+v))
const allowed=/^\/api\/(?:team|core|office|leadgen|admin\/leadgen|usability|bos)\//
const blocked=/^\/api\/(?:core\/(?:client-portal|public-pages)|(?:admin\/)?leadgen\/(?:internal|ingress|provision|release|diagnostics)|team\/(?:auth\/device|replica|records))(?:\/|$)/
const types={'.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.avif':'image/avif','.woff2':'font/woff2','.json':'application/json','.txt':'text/plain; charset=utf-8'}
const common={'Cache-Control':'private, no-store','Content-Security-Policy':policy,'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin',
  'Permissions-Policy':'camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), publickey-credentials-get=(self), publickey-credentials-create=(self)'}
const fail=(code,name='unavailable')=>Response.json({code:name},{status:code})
// Only entries whose bytes passed the build digest check can opt into
// public caching. Never infer that privilege from a URL or route headers.
const publicFiles=new WeakMap()
export function resources(hasCare=()=>false){
  const files=new Map()
  const {index,entry,routes}=JSON.parse(readFileSync(new URL('web.json',import.meta.url),'utf8'))
  function variant(name,id){
    const path=join(base,name)
    check(lstatSync(path).isFile(),'Missing static asset')
    const bytes=readFileSync(path)
    check(assetDigest(bytes)===id,'Incorrect static asset digest')
    return bytes
  }
  for(const [f,meta] of Object.entries(index)){
    const type=types[extname(f)]
    check(type&&assetName(f),'Unknown static asset')
    const raw=variant(f,meta.id)
    const compressed=meta.br?variant(f+'.br',meta.br):null
    files.set('/'+f,{type,raw,compressed,id:meta.id,br:meta.br})
  }
  check(/^\/assets\/bos-main-[\w-]+\.js$/.test(entry),'Invalid entry point')
  const script=files.get(entry).id
  const version=id=>Buffer.from(id,'base64').toString('base64url').slice(0,22)
  const hints=Object.fromEntries(Object.entries(routes).map(([route,paths])=>[route,paths.map(path=>{
    const f=files.get(path)
    check(f&&path.startsWith('/assets/')&&path.endsWith('.js'),'Invalid module hint')
    return '<link rel="modulepreload" crossorigin="anonymous" href="'+path+'" integrity="sha384-'+f.id+'">'
  }).join('')]))
  function html(route,first){
    const path=first?'/signin.css':route==='staff'?'/app.css':'/service.css'
    const css=files.get(path).id,full=files.get('/app.css').id
    const pending=first?' data-office-sheet="/app.css?v='+version(full)+'" data-office-hash="sha384-'+full+'"':''
    return `<!doctype html><html lang="uk" data-bos-local="1"${hasCare()?' data-bos-care="1"':''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"><meta name="theme-color" content="#10131c"><title>Workspace bOS</title><link rel="icon" href="/ym-notify/mark.svg"><link rel="manifest" href="/ym-notify/manifest.json"><link rel="stylesheet" href="${path}?v=${version(css)}" integrity="sha384-${css}"${pending}>${hints[route]??''}</head><body><div id="root"></div><script type="module" src="${entry}" integrity="sha384-${script}"></script></body></html>`
  }
  return function asset(path,request){
    if(path==='/'||path==='/work'||path==='/work/')return new Response(null,{status:302,headers:{Location:deskAddress,'Cache-Control':'no-store'}})
    if(/^\/(?:crm|admin|manager|buyer|tech|access|operations|owner|core|visit|client|work-order)\/?$/.test(path)){
      const page=new URL(request.url).pathname.replace(/\/$/,'')
      // /client can carry a private dispatch fragment. Let the client
      // select that route instead of preloading either possible interface.
      const route=page==='/visit'?'guest':page==='/work-order'?'job':page==='/tour'?'tour':page==='/client'?'':'staff'
      return new Response(html(route,route==='staff'&&!request.headers.has('cookie')),{headers:{'Content-Type':'text/html; charset=utf-8'}})
    }
    if(path==='/_health')return Response.json({ready:true,workspace:'bOS'})
    const f=files.get(path)
    if(!f)return null
    const br=f.compressed&&(request.headers.get('accept-encoding')??'').split(',').some(s=>/^br(?:\s*;\s*q\s*=\s*(?:1(?:\.0*)?|0?\.\d*[1-9]\d*))?$/i.test(s.trim()))
    const etag='"'+(br?f.br:f.id)+'"'
    const fixed=path.startsWith('/assets/')||(path==='/app.css'||path==='/signin.css'||path==='/service.css')&&new URL(request.url).search==='?v='+version(f.id)
    const headers={'Content-Type':f.type,'Cache-Control':fixed?'public, max-age=31536000, immutable':'public, no-cache',ETag:etag,Vary:'Accept-Encoding'}
    if(br)headers['Content-Encoding']='br'
    const same=(request.headers.get('if-none-match')??'').split(',').some(value=>{
      const tag=value.trim()
      return tag==='*'||tag===etag||tag==='W/'+etag
    })
    const bytes=br?f.compressed:f.raw
    if(!same)headers['Content-Length']=String(bytes.length)
    // The HTTPS server writes the immutable buffer directly. A consumer
    // using the fetch interface receives a separate copy only on demand.
    const body=same||request.method==='HEAD'?null:new ReadableStream({
      pull(controller){controller.enqueue(Buffer.from(bytes));controller.close()}
    },{highWaterMark:0})
    const result=new Response(body,{status:same?304:200,headers})
    publicFiles.set(result,bytes)
    return result
  }
}

export function router(instance){
  const {env}=instance
  const asset=resources(()=>!!instance.care)
  return async req=>{
    const u=new URL(req.url),path=u.pathname
    if(path===workerPath)return instance.relay?.(req)??fail(404)
    if(['GET','HEAD'].includes(req.method)){
      if(path==='/app-login'||path.startsWith('/team-auth/')){
        const handoff=nativeReturn(req,env)
        if(handoff)return handoff
      }
      const staticResponse=asset(path,req)
      if(staticResponse)return staticResponse
      if(path==='/team-auth/openai')return finishCrew(req,env,workspace)
      if(path==='/team-auth/apple'||path==='/team-auth/google'||path==='/team-auth/finish'||path==='/team-auth/slack')return await loginCallback(req,env)??fail(404)
      if(path.startsWith('/team-calendar/'))return await calendarFeed(req,env)??fail(404)
    }
    if(path==='/v1/leads'||path==='/v1/visits')return trafficIngress(req,env)
    if(path==='/api/bos/crew-join')return joinCrew(req,env,workspace)
    if(path==='/api/bos/brief'&&!u.search&&req.headers.get('origin')===u.origin)return signedBrief(req,env,workspace)
    if(path==='/api/team/frontier-tool'){
      if(req.method!=='POST'||req.headers.has('cookie')||u.search!=='?account=crm'||
         req.headers.get('origin')!==u.origin||Number(req.headers.get('content-length')||0)>8192)return fail(403)
      return frontierTool(req,env,(t,event)=>notifyAgent(env.DB.handle,t,event))
    }
    if(path==='/api/worker-order')return serveWorkerOrder(req,env.DB)
    if(path==='/api/core/client-portal')return serveClientPortal(req,env.DB)
    if(path==='/api/bos/visit'||path==='/api/bos/client'||path==='/api/bos/client/upload')return customerApi(req,env,workspace)
    if(!allowed.test(path)||blocked.test(path))return fail(404)
    return withTabSession(req,request=>officeAccess(request,instance,async()=>{
      // This service also supports a neutral signal poll from an older tab.
      // Its handler applies per-action installation and role checks together.
      if(path==='/api/bos/clients')return customerApi(request,env,workspace)
      if(inactive(instance.inventory,path,request.method)){
        const actor=await resolveSiteActor(request,env)
        await actor.validate(env.DB)
        return Response.json({code:'package_inactive'},{status:404,headers:{'Cache-Control':'private, no-store'}})
      }
      if(path.startsWith('/api/bos/desk/')||path==='/api/bos/priorities'||path==='/api/bos/workspace-activity')return localDesk(request,instance)
      if(path==='/api/bos/clients/upload')return customerApi(request,env,workspace)
      if(path==='/api/bos/locker')return lockerApi(request,env)
      if(path==='/api/bos/crew')return crewApi(request,env)
      if([schemaRoot,schemaRoot+'.js',schemaRoot+'.json'].includes(path))return inspect(request,env)
      if(path==='/api/bos/finance')return financeApi(request,env)
      if(path==='/api/bos/work')return workApi(request,env)
      if(path==='/api/bos/company')return company(request,env)
      if(path==='/api/bos/development')return (await import('./lab/handler.mjs')).development(request,instance)
      if(path==='/api/bos/readiness'){
        const actor=await resolveSiteActor(request,env)
        await actor.validate(env.DB)
        if(actor.appRole!=='owner'||actor.mobileGrant)return fail(403,'owner_required')
        if(request.method!=='GET')return fail(405,'invalid_method')
        if(new URL(request.url).search)return fail(400,'invalid_query')
        const {readiness}=await import('./readiness.mjs')
        await actor.validate(env.DB)
        return Response.json(readiness(instance),{headers:{'Cache-Control':'private, no-store'}})
      }
      if(path==='/api/bos/care')return (await import('./care/service.mjs')).careView(request,instance)
      if(path==='/api/bos/protection')return protectionView(request,instance)
      if(path==='/api/bos/packages')return officePackages(request,instance)
      if(path==='/api/bos/connectors')return ownerLinks(request,instance)
      if(path==='/api/bos/enterprise')return (await import('./erp/api.mjs')).enterprise(request,instance)
      if(path==='/api/bos/studio')return studio(request,env)
      if(path==='/api/bos/core')return productHome(request,env)
      if(path==='/api/leadgen/buying/campaigns')return marketingLinks(request,env)
      if(path.startsWith('/api/office/')){
        const actor=await resolveSiteActor(request,env)
        const actorId=await reviewActor(actor.workspaceId,actor.userId)
        await actor.validate(env.DB)
        return handleOfficeApi(request,{DB:env.DB,PLATINUM_PRINCIPAL:{actorId,owner:actor.appRole==='owner'}})
      }
      if(path.startsWith('/api/usability/'))return await handleUsability(request,env)??fail(404)
      const crm=crmWrite(path,request)
      const kind=path==='/api/team/workflows'?'flow':path==='/api/team/task'?'step':path==='/api/core/planning'?'plan':null
      const plan=kind&&request.method==='POST'?request.clone():null
      const response=await handleSiteApi(request,env)
      if(crm&&response.ok)await crm(env).catch(()=>{})
      if(plan&&response.ok&&(
        kind==='step'||kind==='plan'&&response.status===201||kind==='flow'&&!(await response.clone().json()).replayed
      ))await planEvent(plan,env,kind).catch(()=>{})
      if(path==='/api/team/login-keys'&&request.method==='GET'&&response.ok&&local(u)&&req.headers.get('user-agent')?.includes(marker))
        return Response.json({enabled:false})
      if(path==='/api/team/auth/start')return nativeStart(req,response,env)
      if(path==='/api/team/auth/options'&&req.headers.get('user-agent')?.includes(marker)&&local(u)&&response.ok){
        // A self-signed loopback certificate is pinned only in the desktop app.
        // Safari cannot use it in a platform passkey or OAuth sheet.
        return Response.json({chatgpt:false,google:false})
      }
      if(isMeasuredWrite(request))await observeWorkflow(request,env,response.status).catch(()=>{})
      return response
    }))
  }
}
const limitFor=path=>path==='/api/bos/packages'?8192:path==='/api/bos/care'?128:path==='/api/bos/desk/follow'?256:path==='/api/bos/development'?8192:path.startsWith('/api/bos/crew')?2048:path==='/api/bos/locker'?8192:path==='/api/bos/brief'?24576:path==='/api/team/frontier-tool'?8192:['/api/team/chat-file','/api/team/ap-document','/api/bos/client/upload','/api/bos/clients/upload'].includes(path)?7*1024*1024:131072
const singletonHeaders=['host','authorization','cookie','origin','content-type','content-encoding','sec-fetch-site',
  'x-crm-tab','x-bos-if-current','x-astra-panel','x-garage-call','x-ym-history-line']
// Reserve the declared body or, for chunked requests, the route ceiling.
// Four concurrent full uploads still leave room for ordinary chat and login.
function requestBudget(){
  const MiB=1024*1024
  let used=0,bulk=0
  return bytes=>{
    const upload=bytes>131072?bytes:0
    if(used+bytes>32*MiB||bulk+upload>28*MiB)return null
    used+=bytes
    bulk+=upload
    return ()=>{used-=bytes;bulk-=upload}
  }
}
async function cancellable(route,url,init,res){
  const controller=new AbortController()
  const cancel=()=>controller.abort()
  res.once('close',cancel)
  try{
    if(res.destroyed)cancel()
    return await route(new Request(url,{...init,signal:controller.signal}))
  }finally{res.off('close',cancel)}
}
async function run(req,origin,route,reserve,res){
  const fields=req.headersDistinct
  if(singletonHeaders.some(key=>fields[key]?.length>1))return fail(400)
  if(req.headers.host!==origin.host||!req.url?.startsWith('/')||req.url.startsWith('//')||/[\u0000-\u0020\\#]/.test(req.url))return fail(421)
  const u=URL.parse(req.url,origin)
  if(!u||u.origin!==origin.origin||/%(?:00|2f|5c)/i.test(u.pathname))return fail(400)
  const headers=new Headers(),method=req.method
  for(const [k,v] of Object.entries(req.headers))if(accept.has(k)||k==='accept-encoding'||k==='if-none-match')headers.set(k,v)
  headers.set('cf-connecting-ip',req.socket.remoteAddress||'shared')
  if(!['GET','HEAD','POST','PUT','PATCH','DELETE'].includes(method))return fail(405)
  const mutating=method!=='GET'&&method!=='HEAD'
  const link=scopedLinks.get(u.pathname)
  if(link){
    const token=req.headers.authorization
    if(!['GET','POST'].includes(method)||u.search||headers.has('cookie')||headers.has('x-crm-tab')||
      !['same-origin',null].includes(headers.get('sec-fetch-site'))||
      (headers.has('origin')&&headers.get('origin')!==origin.origin)||typeof token!=='string'||!link.test(token))return fail(404,'unavailable')
    headers.set('authorization',token)
  }
  const compute=u.pathname===workerPath
  const provider=compute||providers.has(u.pathname)
  if(provider&&!mutating)return fail(405)
  if(mutating){
    const ingress=u.pathname==='/v1/leads'||u.pathname==='/v1/visits'
    if(ingress||provider){
      // This separate S2S transport has no cookies, browser or tab authority.
      if(method!=='POST'||u.search||headers.has('cookie')||headers.has('origin')||headers.has('referer')||
          headers.has('sec-fetch-site')||headers.has('x-crm-tab'))return fail(403,'server_only')
      const credential=req.headers.authorization
      if(provider){
        const pattern=compute||u.pathname.endsWith('/telnyx-provider')?/^Bearer [a-f0-9]{64}$/:/^Bearer [A-Za-z0-9_-]{32,128}$/
        if(typeof credential!=='string'||!pattern.test(credential))return fail(401,'provider_required')
      }else if(typeof credential!=='string'||!/^Bearer cdk_[0-9a-f]{64}$/.test(credential))return fail(401,'source_required')
      headers.set('authorization',credential)
    }else if(headers.get('origin')!==origin.origin||!['same-origin','none',null].includes(headers.get('sec-fetch-site')))return fail(403,'origin')
    const encoding=req.headers['content-encoding']
    if(encoding!==undefined&&encoding.toLowerCase()!=='identity')return fail(415)
    if(headers.get('content-type')?.split(';')[0].toLowerCase().trim()!=='application/json')return fail(415)
    const max=link?10000:provider?65536:ingress?(u.pathname==='/v1/leads'?32768:2048):limitFor(u.pathname)
    const known=headers.has('content-length')
    const capacity=known?Number(headers.get('content-length')):max
    if(!Number.isSafeInteger(capacity)||capacity<0||capacity>max)return fail(413)
    const release=reserve(capacity)
    if(!release)return Response.json({code:'busy'},{status:503,headers:{'Retry-After':'1'}})
    let bytes,size=0
    try{
      bytes=Buffer.allocUnsafe(capacity)
      for await(const data of req.iterator({destroyOnReturn:false})){
        if(size+data.length>capacity)return fail(413)
        data.copy(bytes,size)
        size+=data.length
      }
      if(!req.complete||known&&size!==capacity)return fail(400)
      const body=bytes.subarray(0,size)
      if(![workerPath,'/api/bos/client','/api/bos/clients','/api/bos/desk/follow'].includes(u.pathname))return await route(new Request(u,{method,headers,body}))
      return await cancellable(route,u,{method,headers,body},res)
    }finally{
      bytes?.fill(0,0,size)
      release()
    }
  }
  if(req.headers['transfer-encoding']||Number(req.headers['content-length'])>0)return fail(400)
  if(u.pathname==='/api/team/chat-watch'||u.pathname==='/api/bos/agents'&&u.searchParams.get('view')==='updates')return cancellable(route,u,{method,headers},res)
  return route(new Request(u,{method,headers}))
}
export function makeServer(instance,route=router(instance)){
  const {c,env}=instance,u=site(c.origin)
  const cert=verifyCertificate(u,c.tls)
  const reserve=requestBudget()
  const server=createServer({
    ...transport(c),
    maxHeaderSize:24000,headersTimeout:15000,requestTimeout:45000,keepAliveTimeout:5000,handshakeTimeout:12000,
  })
  async function serve(req,res){
    let out
    try{out=await run(req,u,route,reserve,res)}
    catch(e){
      // A cancelled navigation can close a partially written request.
      // Only suppress that incoming socket reset, never a handler failure.
      if(!req.complete&&req.aborted&&res.destroyed&&e?.code==='ECONNRESET')return
      const known=e.name==='RequestDenied'&&Number.isInteger(e.status)
      out=fail(known?e.status:500,known?e.code:'internal')
      if(!known)process.stderr.write('bOS request failed ('+safeCode(e)+')\n')
    }
    try{
      if(res.destroyed)return
      const staffPage=req.method==='GET'&&/^\/(?:crm|buyer|admin|owner|core|manager|tech|operations|access)\/?$/.test(req.url.split('?')[0])
      const h={...common,'Content-Security-Policy':applicationPolicy(env,staffPage)}
      if(!local(u))h['Strict-Transport-Security']='max-age=31536000'
      const bytes=publicFiles.get(out)
      for(const [k,v] of out.headers){
        if(k.startsWith('access-control-')||['set-cookie','server','referrer-policy','x-frame-options','strict-transport-security',
          'permissions-policy','cross-origin-resource-policy','x-content-type-options','connection','transfer-encoding'].includes(k))continue
        if(!bytes&&['cache-control','expires','surrogate-control','cdn-cache-control'].includes(k))continue
        const key=Object.keys(h).find(n=>n.toLowerCase()===k)??k
        h[key]=v
      }
      const cookies=out.headers.getSetCookie()
      if(cookies.length)h['Set-Cookie']=cookies
      if(!req.readableEnded&&(req.headers['transfer-encoding']||Number(req.headers['content-length'])>0))h.Connection='close'
      h['X-bOS-Web-Release']=edition.version
      res.writeHead(out.status,h)
      if(req.method==='HEAD'||!out.body){await out.body?.cancel();res.end()}
      else if(bytes)res.end(bytes)
      else await pipeline(Readable.fromWeb(out.body),res)
    }catch{res.destroy()}
  }
  server.maxConnections=200
  server.maxRequestsPerSocket=200
  server.setTimeout(120000,s=>s.destroy())
  return {cert,u,...serveRequests(server,serve)}
}
export const safeCode=e=>/^SQLITE_[A-Z_]{1,60}$/.test(e?.code)?e.code:'unavailable'
export function clocks(env){
  const current=async (id,sub)=>!!await(id==='owner'?
    env.DB.prepare('SELECT 1 FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND email=? AND subject=?')
      .bind(workspace,env.LEADGEN_OWNER_EMAIL,sub):
    env.DB.prepare("SELECT 1 FROM lg_members WHERE workspace_id=? AND id=? AND user_id=? AND status='active'")
      .bind(workspace,id,sub)).first()
  const jobs=[],busy=new Set()
  function start(name,ms,fn){
    let running
    jobs.push(setInterval(()=>{
      if(running)return
      running=Promise.resolve().then(fn).catch(()=>process.stderr.write('bOS '+name+' unavailable\n')).finally(()=>{busy.delete(running);running=null})
      busy.add(running)
    },ms).unref())
  }
  start('work',3600000,()=>trimWork(env.DB.handle))
  start('media',5000,()=>trimCalls(env))
  start('rooms',300000,()=>maintain(env))
  start('messenger',15000,()=>deliverLater(env,current))
  start('notifications',30000,()=>env.TEAM_PUSH&&drainAlerts(env))
  start('calendars',20000,()=>refreshCalendars(env,current))
  start('watch',300000,()=>watchWallets(env))
  start('grants',3600000,()=>Promise.all([trimFrontier(env.DB),trimGoogleRequests(env.DB,workspace)]))
  start('events',30000,()=>env.BOS_EVENT_DELIVERY==='enabled'&&drainEventQueue(env.DB,env,{workspaceId:workspace,limit:5}))
  start('clickup',300000,()=>env.BOS_CLICKUP_SYNC==='enabled'&&runClickUpSync(env))
  start('ads',60000,()=>env.BOS_CONVERSION_DELIVERY==='enabled'&&env.GARAGE_CONVERSION_ROUTES&&drainGarageConversions(env))
  start('lead-ads',60000,()=>env.BOS_CONVERSION_DELIVERY==='enabled'&&env.META_LEAD_ADS_ROUTES&&drainNativeMetaConversions(env))
  start('telegram',60000,()=>syncTelegram(env,workspace))
  return async()=>{for(const job of jobs)clearInterval(job);await Promise.allSettled(busy)}
}
// All listening sockets of an office share one clock, queue, model and
// cluster connection. A second listener must never replay startup recovery
// over in-flight work. The original owner waits for every request on close.
const offices=new WeakMap()
async function attach(group,instance,address,route){
  if(group.closing)throw new Error('Office is closing')
  const {server,cert,u,stop}=makeServer(instance,route)
  const ready=new Promise((ok,fail)=>{
    server.once('error',fail)
    server.listen({host:address.host,port:address.port},()=>{server.off('error',fail);ok()})
  })
  let closing
  function detach(){
    return closing??=ready.then(()=>stop(),()=>{}).finally(()=>group.sockets.delete(detach))
  }
  group.sockets.add(detach)
  try{
    await ready
    if(group.closing)throw new Error('Office is closing')
    return {server,cert,u,stop:detach}
  }catch(error){await detach();throw error}
}
async function initialize(group,instance,address,settings){
  if(process.env.BOS_CLUSTER_DIR){
    const {connectCluster}=await import('./cluster/index.mjs')
    instance.cluster=group.cluster=await connectCluster(instance)
  }
  instance.agent=group.model=localWorker(settings.model)
  const {createRunner}=await import('./agents/jobs.mjs')
  instance.coreAgents=group.runner=createRunner(instance)
  instance.relay=settings.relay
  const socket=await attach(group,instance,address,settings.route)
  if(!settings.disableJobs)group.end=clocks(instance.env)
  return socket
}
async function shutdown(group,instance){
  try{
    const cleanup=[...group.sockets,group.end,()=>group.runner?.stop(),()=>group.model?.stop()]
    const done=await Promise.allSettled(cleanup.map(async close=>close?.()))
    const error=done.find(row=>row.status==='rejected')
    if(error)throw error.reason
  }finally{
    try{await group.cluster?.close()}finally{
      if(instance.cluster===group.cluster)delete instance.cluster
      offices.delete(instance)
    }
  }
}
export async function listen(instance,settings={}){
  const address=endpoint(site(instance.c.origin),settings)
  const active=offices.get(instance)
  if(active){
    await active.ready
    if(settings.model||settings.relay)throw new Error('Extra listeners cannot replace the office model')
    return attach(active,instance,address,settings.route)
  }
  const group={sockets:new Set()}
  offices.set(instance,group)
  function stop(){return group.closing??=shutdown(group,instance)}
  group.ready=initialize(group,instance,address,settings)
  try{return {...await group.ready,stop}}catch(error){await stop();throw error}
}
