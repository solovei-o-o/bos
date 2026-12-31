import {receiptReview} from './receipt-report.mjs'
import {workspaceVersion} from '../../app/lib/workspace-version.mjs'
import {version,officeProtocol} from '../managed/seats.mjs'
import {DurableObject} from 'cloudflare:workers'
import {initialize,seat,dotAccess} from './state.mjs'
import {setupPath,launch} from './workspace-launch.mjs'
import {automatic,register,resolution,ownerMatch,isDirectory} from './installation.mjs'
import {workspaceSync,syncPath} from './workspace-sync.mjs'
import {activityLog,activityPath} from './workspace-activity.mjs'
import {provider} from './flexcard-provider.mjs'
import {configured} from './settings.mjs'
import {trafficIngress} from '../runtime/suite.mjs'
import {boundedBody} from './bridge.mjs'
import {office} from './router.mjs'
import {destinationCards} from './destinations.mjs'
import {withPlacement} from './aio-links.mjs'
import {startGrant} from './grants.mjs'
import {publish,relay} from './live.mjs'
import {exchangePath} from './dot-exchange.mjs'
import {linkOffice,dotRoutes,discovery} from './dot-link.mjs'
import {openEnvelope,isPage,isFile,deny,guestRoute} from './bridge.mjs'
import {config} from 'zod/v4/core'
config({jitless:true})
import {policy,applicationPolicy} from '../runtime/browser-policy.mjs'
const privateHeaders={'Cache-Control':'private, no-store','Content-Security-Policy':policy,'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',
 'Permissions-Policy':'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()'}
function safeResponse(r,visit=false,pagePolicy,grant=false,legacy=false){
  const headers=new Headers(r.headers)
  for(const [k,v] of Object.entries(privateHeaders))headers.set(k,v)
  if(pagePolicy)headers.set('Content-Security-Policy',pagePolicy)
  // The last gateway required a literal 7.7.7 response. Support its signed
  // requests during the rolling upgrade without hiding the running release.
  headers.set('X-bOS-Version',legacy?'7.7.7':version)
  headers.set('X-bOS-Release',version)
  headers.set('X-bOS-Web-Release',workspaceVersion)
  headers.set('X-bOS-Protocol',officeProtocol)
  const session=headers.get('Set-Cookie')?.split(';')[0]
  headers.delete('Set-Cookie')
  headers.delete('X-bOS-Visitor')
  headers.delete('X-bOS-Consent')
  if(grant&&session)headers.set('X-bOS-Consent',session)
  if(visit&&session)headers.set('X-bOS-Visitor',session)
  return new Response(r.body,{status:r.status,headers})
}
async function disabledChannel(req){
  const d=await req.json().catch(()=>null)
  return d?.op==='connection'&&Object.keys(d).every(k=>k==='op'||k==='seq')?
    Response.json({linked:false,subscriptions:0,configured:false}):deny()
}
// A company is the transaction boundary: campaign, lead, ledger and audit
// update together. Different companies never borrow an instance or storage.
export class Office extends DurableObject{
  constructor(ctx,env){
    super(ctx,env)
    if(isDirectory(ctx,env))return
    this.live=relay()
    this.reviewReceipt=receiptReview()
    ctx.blockConcurrencyWhile(async()=>{this.state=initialize(ctx.storage)
      this.sync=workspaceSync(this.state.signals)
      this.activity=activityLog(this.state.DB.handle)})
  }
  // Only the validated browser policy leaves this object, never provider
  // settings. Viewers of a service link do not receive the staff allowlist.
  async installation(claim){return register(this.ctx,this.env,claim)}
  async pagePolicy(msg,staff){
    const principal=seat(this.state,this.env,msg)
    if(staff)await ownerMatch(this,msg,principal.owner)
    const {env}=configured(principal)
    return applicationPolicy(staff?env:{BOS_CUSTOM_URLS:env.BOS_CUSTOM_URLS},staff)
  }
  // A source key can submit a lead or visit, never resolve a human identity,
  // create a tenant or read an office. Only the provisioned instance may run.
  async intake(kind,authorization,bytes){
    if(!this.env.BOS_INTAKE_OFFICE||this.env.BOS_INTAKE_OFFICE!==this.ctx.id.toString()||
      !['leads','visits'].includes(kind)||!this.state.DB.handle.prepare('SELECT 1 FROM bos_edge_grants').get())return deny()
    try{
      const req=new Request('https://traffic.invalid/v1/'+kind,{method:'POST',body:bytes,
        headers:{Authorization:authorization,'Content-Type':'application/json','Content-Length':String(bytes.byteLength)}})
      const result=await trafficIngress(req,{DB:this.state.DB})
      return result.status===401?deny():safeResponse(result)
    }catch(e){
      if(__BOS_EDGE_TEST__&&!(e.status>=400&&e.status<500))console.error('Test intake',e.name,e.message)
      return e?.status>=400&&e.status<500?deny():deny(503)
    }
  }
  async acceptPhases(data){
    if(!this.env.BOS_CODEX_DEVICE||this.env.BOS_CODEX_OFFICE!==this.ctx.id.toString())return deny()
    return this.live.accept(data)
  }
  dot(){
    if((!this.pinned&&this.env.BOS_DOT_OFFICE!==this.ctx.id.toString())||
       !this.env.BOS_MACHINE_ORIGIN||!this.env.BOS_PUBLIC_URL)return
    return this.dotLink??=linkOffice(this.ctx.storage,this.env.BOS_MACHINE_ORIGIN,this.env.BOS_PUBLIC_URL,this.env.BOS_DOT_CALLBACK,dotAccess(this.state,{BOS_INSTANCE:this.env.BOS_INSTANCE,BOS_DOT_OFFICE:this.ctx.id.toString()}),this.activity.report,this.env.BOS_CHATGPT_PLUGIN_ID,this.activity.reviewed)
  }
  // Use the native HTTP entry point. Production requests carry Cloudflare
  // ingress metadata and streams which need not cross a generic RPC boundary.
  async fetch(req){
    if(!dotRoutes.has(new URL(req.url).pathname))return deny()
    try{
      if(automatic(this.env)&&!this.pinned)this.pinned=await resolution(this.env)===this.ctx.id.toString()
      return await this.dot()?.external(req)??deny()
    }
    catch(error){if(__BOS_EDGE_TEST__)console.error('Test Dot handler',error.message);return deny(502)}
  }
  async run(msg,bytes){
    try{
      const principal=seat(this.state,this.env,msg)
      if(automatic(this.env)&&!this.pinned){
        await ownerMatch(this,msg,principal.owner)
        if(!this.pinned&&msg.actor!==principal.owner.id)this.pinned=await resolution(this.env)===this.ctx.id.toString()
      }
      principal.env.BOS_SERVER_INTAKE=this.env.BOS_INTAKE_OFFICE===this.ctx.id.toString()&&msg.host===this.env.BOS_MACHINE_ORIGIN?msg.host+'/v1/leads':null
      // Only a private service binding can read a status card. The office
      // process never receives partner credentials or arbitrary lead payloads.
      if(this.env.AIO_DESTINATION_0&&this.env.BOS_INTAKE_OFFICE===this.ctx.id.toString()&&
         this.env.BOS_MACHINE_ORIGIN===msg.host&&[this.env.BOS_PUBLIC_URL,this.env.BOS_SITES_URL].includes(msg.origin)){
        const id=this.ctx.id.toString()
        principal.env.BOS_DESTINATION_STATUS=async owner=>withPlacement(
          await destinationCards(this.env,id,owner&&principal.p.role==='owner'),principal)
        if(principal.p.role==='owner'){
          const read=op=>this.env.AIO_DESTINATION_0.review(id,this.env.BOS_PUBLIC_URL,principal.key('routing/'+principal.p.id),op)
          principal.env.BOS_ROUTING=op=>this.reviewReceipt(op,read,this.env.BOS_RECEIPT_REPORT,id)
        }
      }
      if(this.env.MAIL_SERVICE&&this.env.BOS_INTAKE_OFFICE===this.ctx.id.toString()&&
         this.env.BOS_MACHINE_ORIGIN===msg.host&&[this.env.BOS_PUBLIC_URL,this.env.BOS_SITES_URL].includes(msg.origin)){
        const key=p=>principal.key('mail-member/'+p.id)
        const auth={actor:key(principal.p),role:principal.p.role}
        if(auth.role==='owner')auth.roster=msg.roster.map(p=>({name:p.name,role:p.role,key:key(p)}))
        principal.env.BOS_MAIL_SERVICE=op=>this.env.MAIL_SERVICE.work(this.ctx.id.toString(),this.env.BOS_PUBLIC_URL,auth,op)
      }
      if(this.env.BOT_MANAGER){
        const service=this.env.BOT_MANAGER,scope=principal.key('bot-manager/tenant')
        // The tenant key is never accepted from a browser or model.
        principal.env.BOS_BOT_MANAGER={
          step:action=>service.office(scope,action),
          invoke:(id,method,args)=>service.child(scope,id,method,args)
        }
      }
      const instance=configured(principal)
      if(['owner','finance'].includes(principal.p.role))instance.flex=provider(this.env,this.ctx.id.toString(),msg.origin)
      const {p}=instance.context
      if(p.role==='assistant'&&p.id===this.env.BOS_WORKSPACE_ASSISTANT_ID&&
         (!this.env.BOS_INTAKE_OFFICE||this.env.BOS_INTAKE_OFFICE===this.ctx.id.toString())){
        instance.env.workspaceAssistantSeat=p.id
        instance.financeReader=provider(this.env,this.ctx.id.toString(),msg.origin)
      }
      const req=new Request(new URL(msg.target,msg.origin),{headers:principal.headers,method:msg.method,body:bytes.byteLength?bytes:undefined})
      const live=req.url===msg.origin+'/api/bos/codex'
      if(live&&(msg.method!=='POST'||principal.p.role!=='owner'||msg.origin!==this.env.BOS_PUBLIC_URL||
          !this.env.BOS_CODEX_DEVICE||this.env.BOS_CODEX_OFFICE!==this.ctx.id.toString()))return deny(403)
      const assist=msg.target===exchangePath
      if(assist&&(msg.method!=='POST'||msg.origin!==this.env.BOS_PUBLIC_URL||bytes.byteLength>24576))return deny(403)
      const link=req.url===msg.origin+'/api/bos/dot-live'
      if(link&&(msg.method!=='POST'||msg.origin!==this.env.BOS_PUBLIC_URL||bytes.byteLength>1024))return deny(403)
      const user=principal.key('dot/focus/'+principal.p.id+'/'+principal.p.role)
      let r
      if(msg.target===setupPath)r=await launch(req,msg,principal,this.env,!!this.dot())
      else if(msg.target===activityPath)r=await this.activity.browser(user,req,instance.env,this.dot()?.latest)
      else if(msg.target===syncPath)r=await this.sync.handle(principal,msg,bytes)
      else if(assist)r=await this.dot()?.assist(user,bytes,msg.seq)
      else if(link)r=this.dot()?await this.dot().member(user,bytes,principal.p.role==='owner',msg.seq,msg.feed!==1):await disabledChannel(req)
      else if(live)r=await this.live.read(bytes)
      else r=await office(req,instance)
      if(!r)return deny()
      if(r.ok&&msg.target===syncPath){
        const d=await req.clone().json()
        if(d.op==='follow')await this.activity.connect(user,req,instance.env,this.sync.screen(principal))
        // The gateway asserts this tag only after the private D1 commit.
        // No prompt, user-supplied target or generated answer is relayed.
        if(msg.notice?.type==='ask'&&d.op==='changed'&&d.seq===msg.seq&&msg.notice.seq===msg.seq){
          const send=this.dot()?.notify(user,msg.seq,msg.notice.at)
          if(send){
            const receipt=await send.catch(()=>null)
            if(receipt?.at)await this.sync.personal(principal).catch(()=>{})
          }
        }
        if(msg.notice?.type==='reply'&&d.op==='changed'&&d.seq===msg.seq&&msg.notice.seq===msg.seq){
          await this.activity.reply(user,req,instance.env,msg.seq,msg.notice.at).then(()=>this.sync.worked(principal)).catch(()=>{})
        }
      }
      if(assist&&r.ok&&(await r.clone().json()).ok){
        await this.sync.personal(principal).catch(()=>{})
        if(await this.activity.handoff(req,instance.env,msg.feed!==1).catch(()=>false))
          await this.sync.worked(principal).catch(()=>{})
      }
      if(link&&r.ok&&await this.activity.receipt(user,req,instance.env,r).catch(()=>false)){
        await this.sync.worked(principal).catch(()=>{})
      }
      const current=this.state.DB.handle.prepare('SELECT roster FROM bos_edge_grants WHERE singleton=1').get()
      if(!JSON.parse(current.roster).some(([id,role])=>id===principal.p.id&&role===principal.p.role))return deny(403)
      // Notification failure must never turn a committed action into a retry.
      if(r.ok)await this.sync.committed(principal,msg,bytes,r.status).catch(()=>{})
      return safeResponse(r,guestRoute(msg.target.split('?')[0]),undefined,msg.target===startGrant,!msg.version)
    }catch(error){
      if(__BOS_EDGE_TEST__)console.error('TEST Office',msg.target.split('?')[0],error.stack?.split('\n').slice(0,5))
      const status=Number(error?.status)
      if(status>=400&&status<=499)return Response.json({code:/^[a-z_0-9]{1,55}$/.test(error.code)?error.code:'invalid_request'},{status,headers:privateHeaders})
      return Response.json({code:'service_unavailable'},{status:503,headers:privateHeaders})
    }
  }
}
export default{
  async fetch(req,env){
    const target=new URL(req.url)
    if(dotRoutes.has(target.pathname)&&target.origin===env.BOS_MACHINE_ORIGIN&&
       (automatic(env)||/^[a-f0-9]{64}$/.test(env.BOS_DOT_OFFICE||''))){
      if(!['GET','POST','HEAD','OPTIONS'].includes(req.method))return deny(405)
      if(req.url.length>8192)return deny(414)
      const registered=await resolution(env).catch(()=>null)
      if(!registered)return deny()
      const info=await discovery(req,target)
      if(info)return info
      const headers=new Headers()
      for(const name of ['Authorization','Content-Type','Accept','Origin','MCP-Protocol-Version']){
        if(req.headers.has(name))headers.set(name,req.headers.get(name))
      }
      if(target.pathname==='/oauth/finish'&&req.headers.has('Cookie'))headers.set('Cookie',req.headers.get('Cookie'))
      let body
      if(req.method==='POST'){
        try{body=await boundedBody(req,target.pathname==='/mcp'?32768:16384)}catch{return deny(413)}
      }
      let stage='id'
      try{
        const id=env.COMPANY.idFromString(registered)
        stage='office'
        const office=env.COMPANY.get(id)
        stage='http'
        return await office.fetch(req.url,{method:req.method,headers,body,redirect:'manual'})
      }
      catch(error){
        // Only bounded categories. No URLs, queries, tokens or exception text.
        const category=['disconnected','different request','internal error','overload','resource','limit','metadata','reset','invalid','serializ','namespace','failed','storage','timeout','durable object','rpc','stream','interrupt','recursive','version','actor','destination','fetch','unavailable','header','body'].find(x=>String(error?.message).toLowerCase().includes(x))||'other'
        console.warn('bos-link '+stage+' '+category)
        return deny(503)
      }
    }
    if(target.pathname==='/v1/codex')return publish(req,env)
    if(target.pathname==='/v1/leads'||target.pathname==='/v1/visits'){
      const auth=req.headers.get('Authorization')||''
      if(target.origin!==env.BOS_MACHINE_ORIGIN||!/^[a-f0-9]{64}$/.test(env.BOS_INTAKE_OFFICE||'')||
        req.method!=='POST'||target.search||req.headers.has('Origin')||req.headers.has('Cookie')||
        req.headers.has('Sec-Fetch-Site')||!/^Bearer cdk_[a-f0-9]{64}$/.test(auth)||
        !/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')||''))return deny()
      let bytes
      try{bytes=await boundedBody(req,65536)}catch{return deny(413)}
      try{
        const id=env.COMPANY.idFromString(env.BOS_INTAKE_OFFICE)
        return await env.COMPANY.get(id).intake(target.pathname.slice(4),auth,bytes)
      }catch{return deny(503)}
    }
    let m
    try{m=await openEnvelope(req,env)}catch{return deny()}
    if(!m)return deny()
    const {msg,bytes}=m
    const url=new URL(msg.target,msg.origin)
    if(isFile(url.pathname)||isPage(url.pathname)){
      const page=isPage(url.pathname)
      const seatPage=page&&url.pathname==='/crm'&&['dot','workspace-team'].includes(url.searchParams.get('view'))
      const path=seatPage?'/seat.html':page?['/client','/visit','/work-order'].includes(url.pathname.replace(/\/$/,''))?'/visit.html':'/desk.html':url.pathname
      const r=await env.FILES.fetch(new Request('https://workspace.invalid'+path,{headers:{'Accept':'*/*'}}))
      if(__BOS_EDGE_TEST__&&!r.ok)console.error('TEST asset',path,r.status,r.headers.get('Location'))
      if(!r.ok)return deny()
      if(page){
        try{
          const csp=await env.COMPANY.getByName('office/1/'+msg.tenant).pagePolicy(msg,path==='/desk.html')
          const name=msg.company.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
          if(seatPage){
            const html=(await r.text()).replaceAll('__BOS_COMPANY__',()=>name)
            const overlay=url.searchParams.get('overlay')==='1'
            const safe=safeResponse(new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}}),false,
              overlay?policy.replace("frame-ancestors 'none'","frame-ancestors 'self'"):policy)
            if(overlay)safe.headers.set('X-Frame-Options','SAMEORIGIN')
            safe.headers.set('X-Robots-Tag','noindex, nofollow, noarchive')
            safe.headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=(), usb=()')
            return safe
          }
          if(path==='/desk.html'){
            const html=(await r.text()).replace('<head>',()=>'<head><meta name="bos-workspace" content="'+name+'">')
            return safeResponse(new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}}),false,csp)
          }
          return safeResponse(r,false,csp)
        }catch{return deny(403)}
      }
      const headers=new Headers(r.headers)
      headers.set('X-Content-Type-Options','nosniff')
      headers.set('Cache-Control',url.pathname.startsWith('/assets/')?'private, max-age=31536000, immutable':'private, no-cache')
      return new Response(r.body,{headers})
    }
    return env.COMPANY.getByName('office/1/'+msg.tenant).run(msg,bytes)
  }
}
