import {transport} from './transport.mjs'
import {protectionView} from './protection.mjs'
import {ownerLinks} from './owner-links.mjs'
import {publicPages} from './review-sites.mjs'
import {lockerApi} from './work/locker.mjs'
import {workApi,planEvent,trimWork,crmWrite} from './work/events.mjs'
import {socketOrigins} from './connectors.mjs'
import {serveWorkerOrder,serveClientPortal,runClickUpSync,drainEventQueue,drainGarageConversions,drainNativeMetaConversions} from './core.mjs'
import {signedBrief} from './rooms/brief.mjs'
import {customerApi,maintain,trimCalls} from './rooms/handler.mjs'
import {studio} from './studio.mjs'
import {crewApi,joinCrew,finishCrew} from './crew.mjs'
import {financeApi} from './finance/index.mjs'
import {trafficIngress,productHome,marketingLinks,logOperation} from './suite.mjs'
import {createServer} from 'node:https'
import {nativeStart,nativeReturn,marker} from './native.mjs'
import {readFileSync,lstatSync} from 'node:fs'
import {join,extname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {check,documentInput,local,site,verifyCertificate,workspace} from './instance.mjs'
import {frontierTool,trimFrontier,trimGoogleRequests,syncTelegram,handleOfficeApi,reviewActor,handleUsability,observeWorkflow,isMeasuredWrite,withTabSession,handleSiteApi,resolveSiteActor,loginCallback,calendarFeed,deliverLater,watchWallets,drainAlerts,refreshCalendars} from './core.mjs'

const base=fileURLToPath(new URL('../web/',import.meta.url))
const accept=new Set(['accept','accept-language','content-type','content-length','cookie','origin','range','referer','sec-fetch-site','sec-fetch-mode','sec-fetch-dest','x-crm-tab','x-bos-if-current','x-astra-panel','x-garage-call','x-ym-history-line','user-agent'])
const scopedLinks=new Map([['/api/worker-order',/^Bearer job_[a-f0-9]{64}$/],['/api/core/client-portal',/^Bearer hnd_[a-f0-9]{64}$/]])
const providers=new Set(['telemetry','shift-routing','shift-events','telnyx-provider'].map(v=>'/api/leadgen/phone/'+v))
const allowed=/^\/api\/(?:team|core|office|leadgen|admin\/leadgen|usability|bos)\//
const blocked=/^\/api\/(?:core\/(?:client-portal|public-pages)|(?:admin\/)?leadgen\/(?:internal|ingress|provision|release|diagnostics)|team\/(?:auth\/device|replica|records))(?:\/|$)/
const types={'.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.avif':'image/avif','.woff2':'font/woff2','.json':'application/json','.txt':'text/plain; charset=utf-8'}
const policy="default-src 'none'; script-src 'self'; manifest-src 'self'; base-uri 'none'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; frame-src 'self' blob:; form-action 'self'; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'"
// Permit a wallet pairing only in installations whose administrator has
// configured their own relay project. No wallet SDK runs during login.
export function applicationPolicy(env,staffPage=false){
  const sockets=socketOrigins(env)
  const result=sockets.length?policy.replace("connect-src 'self'","connect-src 'self' "+sockets.join(' ')):policy
  const pages=[...(publicPages(env.BOS_CUSTOM_URLS)??[])]
  if(staffPage&&!env.BOS_LOCAL_REHEARSAL)pages.push('https://app.aio.tech')
  const embed=pages.length?result.replace("frame-src 'self' blob:","frame-src 'self' blob: "+pages.join(' ')):result
  if(!env.TEAM_REOWN_PROJECT_ID)return embed
  const verify=' https://verify.walletconnect.com https://verify.walletconnect.org'
  return embed.replace("connect-src 'self'","connect-src 'self' wss://relay.walletconnect.org wss://relay.walletconnect.com https://rpc.walletconnect.org"+verify)
    .replace("frame-src 'self' blob:","frame-src 'self' blob:"+verify)
}
const common={'Cache-Control':'private, no-store','Content-Security-Policy':policy,'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin',
  'Permissions-Policy':'camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), publickey-credentials-get=(self), publickey-credentials-create=(self)'}
const fail=(code,name='unavailable')=>Response.json({code:name},{status:code})
// Only entries whose bytes passed the build digest check can opt into
// public caching. Never infer that privilege from a URL or route headers.
const publicFiles=new WeakMap()
export function resources(){
  const files=new Map()
  const hash=data=>createHash('sha384').update(data).digest('base64')
  const {index,entry,routes}=JSON.parse(readFileSync(new URL('web.json',import.meta.url),'utf8'))
  function variant(name,id){
    const path=join(base,name)
    check(lstatSync(path).isFile(),'Missing static asset')
    const bytes=readFileSync(path)
    check(hash(bytes)===id,'Incorrect static asset digest')
    return bytes
  }
  for(const [f,meta] of Object.entries(index)){
    const type=types[extname(f)]
    check(type&&/^[\w./@-]+$/.test(f)&&!f.startsWith('/')&&!f.includes('..'),'Unknown static asset')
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
    return `<!doctype html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"><meta name="theme-color" content="#10131c"><title>Workspace bOS</title><link rel="icon" href="/ym-notify/mark.svg"><link rel="manifest" href="/ym-notify/manifest.json"><link rel="stylesheet" href="${path}?v=${version(css)}" integrity="sha384-${css}"${pending}>${hints[route]??''}</head><body><div id="root"></div><script type="module" src="${entry}" integrity="sha384-${script}"></script></body></html>`
  }
  return function asset(path,request){
    if(path==='/')return new Response(null,{status:302,headers:{Location:'/crm'}})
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

async function company(req,env){
  const actor=await resolveSiteActor(req,env)
  await actor.validate(env.DB)
  const db=env.DB.handle
  const owner=actor.appRole==='owner',read=db.prepare('SELECT revision,at,content FROM bos_documents ORDER BY revision DESC LIMIT 1')
  const view=row=>({revision:row.revision,at:row.at,...JSON.parse(row.content),owner})
  if(req.method==='GET')return Response.json(view(read.get()))
  if(!owner||req.method!=='POST')return fail(403)
  let body,doc
  try{body=await req.json();doc=documentInput(body)}catch{return fail(422,'invalid_company')}
  await actor.validate(env.DB)
  return db.transaction(()=>{
    const now=read.get()
    if(body.revision!==now.revision)return Response.json({code:'stale',message:'Оновіть сторінку. Інший адміністратор уже змінив документи.'},{status:409})
    db.prepare('INSERT INTO bos_documents VALUES(?,?,?,?)').run(now.revision+1,actor.userId,new Date().toISOString(),JSON.stringify(doc))
    db.prepare("UPDATE lg_core_nodes SET title=?,mutation_id=? WHERE workspace_id=? AND id='core'").run(doc.company,crypto.randomUUID(),workspace)
    logOperation(db,actor,'bos.standards')
    return Response.json(view(read.get()))
  }).immediate()
}
export function router(instance){
  const {env}=instance
  const asset=resources()
  return async req=>{
    const u=new URL(req.url),path=u.pathname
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
      return frontierTool(req,env)
    }
    if(path==='/api/worker-order')return serveWorkerOrder(req,env.DB)
    if(path==='/api/core/client-portal')return serveClientPortal(req,env.DB)
    if(path==='/api/bos/visit'||path==='/api/bos/client'||path==='/api/bos/client/upload')return customerApi(req,env,workspace)
    if(!allowed.test(path)||blocked.test(path))return fail(404)
    return withTabSession(req,async request=>{
      if(path==='/api/bos/clients'||path==='/api/bos/clients/upload')return customerApi(request,env,workspace)
      if(path==='/api/bos/locker')return lockerApi(request,env)
      if(path==='/api/bos/crew')return crewApi(request,env)
      if(path==='/api/bos/finance')return financeApi(request,env)
      if(path==='/api/bos/work')return workApi(request,env)
      if(path==='/api/bos/company')return company(request,env)
      if(path==='/api/bos/development')return (await import('./lab/handler.mjs')).development(request,instance)
      if(path==='/api/bos/protection')return protectionView(request,instance)
      if(path==='/api/bos/connectors')return ownerLinks(request,instance)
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
      const plan=path==='/api/core/planning'&&request.method==='POST'?request.clone():null
      const response=await handleSiteApi(request,env)
      if(crm&&response.ok)await crm(env).catch(()=>{})
      if(plan&&response.status===201)await planEvent(plan,env).catch(()=>{})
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
    })
  }
}
const limitFor=path=>path==='/api/bos/development'?8192:path.startsWith('/api/bos/crew')?2048:path==='/api/bos/locker'?8192:path==='/api/bos/brief'?24576:path==='/api/team/frontier-tool'?8192:['/api/team/chat-file','/api/team/ap-document','/api/bos/client/upload','/api/bos/clients/upload'].includes(path)?7*1024*1024:131072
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
  const provider=providers.has(u.pathname)
  if(provider&&!mutating)return fail(405)
  if(mutating){
    const ingress=u.pathname==='/v1/leads'||u.pathname==='/v1/visits'
    if(ingress||provider){
      // This separate S2S transport has no cookies, browser or tab authority.
      if(method!=='POST'||u.search||headers.has('cookie')||headers.has('origin')||headers.has('referer')||
          headers.has('sec-fetch-site')||headers.has('x-crm-tab'))return fail(403,'server_only')
      const credential=req.headers.authorization
      if(provider){
        const pattern=u.pathname.endsWith('/telnyx-provider')?/^Bearer [a-f0-9]{64}$/:/^Bearer [A-Za-z0-9_-]{32,128}$/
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
      if(!['/api/bos/client','/api/bos/clients'].includes(u.pathname))return await route(new Request(u,{method,headers,body}))
      return await cancellable(route,u,{method,headers,body},res)
    }finally{
      bytes?.fill(0,0,size)
      release()
    }
  }
  if(req.headers['transfer-encoding']||Number(req.headers['content-length'])>0)return fail(400)
  if(u.pathname==='/api/team/chat-watch')return cancellable(route,u,{method,headers},res)
  return route(new Request(u,{method,headers}))
}
export function makeServer(instance,route=router(instance)){
  const {c,env}=instance,u=site(c.origin)
  const cert=verifyCertificate(u,c.tls)
  const reserve=requestBudget()
  const requests=new Set()
  const server=createServer({
    ...transport(c),
    maxHeaderSize:24000,headersTimeout:15000,requestTimeout:45000,keepAliveTimeout:5000,handshakeTimeout:12000,
  },(req,res)=>{
    // A socket can disappear before its asynchronous handler. The office
    // still owns any transactions, streams and audit work until this settles.
    const done=serve(req,res)
    requests.add(done)
    done.then(()=>requests.delete(done),()=>{requests.delete(done);res.destroy()})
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
      res.writeHead(out.status,h)
      if(req.method==='HEAD'||!out.body){await out.body?.cancel();res.end()}
      else if(bytes)res.end(bytes)
      else await pipeline(Readable.fromWeb(out.body),res)
    }catch{res.destroy()}
  }
  server.maxConnections=200
  server.maxRequestsPerSocket=200
  server.setTimeout(120000,s=>s.destroy())
  return {server,cert,u,drain:()=>Promise.allSettled(requests)}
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
export async function listen(instance,settings={}){
  const {server,cert,u,drain}=makeServer(instance,settings.route)
  const host=settings.bind??'127.0.0.1',port=Number(settings.port??(u.port||443))
  check(['127.0.0.1','0.0.0.0'].includes(host)&&Number.isInteger(port)&&port>=0&&port<=65535,'Invalid bind address or port')
  check(host==='127.0.0.1'||!local(u),'Local-only TLS needs a loopback listener')
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen({host,port},()=>{server.off('error',fail);ok()})})
  const end=settings.disableJobs?async()=>{}:clocks(instance.env)
  let stopped
  async function stop(){
    const wait=new Promise(ok=>server.close(ok))
    await end()
    server.closeAllConnections()
    await wait
    await drain()
  }
  return {server,cert,u,stop:()=>stopped??=stop()}
}
