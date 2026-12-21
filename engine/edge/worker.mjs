import {version,officeProtocol} from '../managed/seats.mjs'
import {DurableObject} from 'cloudflare:workers'
import {initialize,seat} from './state.mjs'
import {provider} from './flexcard-provider.mjs'
import {configured} from './settings.mjs'
import {trafficIngress} from '../runtime/suite.mjs'
import {boundedBody} from './bridge.mjs'
import {office} from './router.mjs'
import {startGrant} from './grants.mjs'
import {publish,relay} from './live.mjs'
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
  headers.set('X-bOS-Protocol',officeProtocol)
  const session=headers.get('Set-Cookie')?.split(';')[0]
  headers.delete('Set-Cookie')
  headers.delete('X-bOS-Visitor')
  headers.delete('X-bOS-Consent')
  if(grant&&session)headers.set('X-bOS-Consent',session)
  if(visit&&session)headers.set('X-bOS-Visitor',session)
  return new Response(r.body,{status:r.status,headers})
}
// A company is the transaction boundary: campaign, lead, ledger and audit
// update together. Different companies never borrow an instance or storage.
export class Office extends DurableObject{
  constructor(ctx,env){
    super(ctx,env)
    this.live=relay()
    ctx.blockConcurrencyWhile(async()=>{this.state=initialize(ctx.storage)})
  }
  // Only the validated browser policy leaves this object, never provider
  // settings. Viewers of a service link do not receive the staff allowlist.
  async pagePolicy(msg,staff){
    const {env}=configured(seat(this.state,this.env,msg))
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
  async run(msg,bytes){
    try{
      const principal=seat(this.state,this.env,msg)
      principal.env.BOS_SERVER_INTAKE=this.env.BOS_INTAKE_OFFICE===this.ctx.id.toString()&&msg.host===this.env.BOS_MACHINE_ORIGIN?msg.host+'/v1/leads':null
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
      const req=new Request(new URL(msg.target,msg.origin),{headers:principal.headers,method:msg.method,body:bytes.byteLength?bytes:undefined})
      const live=req.url===msg.origin+'/api/bos/codex'
      if(live&&(msg.method!=='POST'||principal.p.role!=='owner'||msg.origin!==this.env.BOS_PUBLIC_URL||
          !this.env.BOS_CODEX_DEVICE||this.env.BOS_CODEX_OFFICE!==this.ctx.id.toString()))return deny(403)
      const r=live?await this.live.read(bytes):await office(req,instance)
      if(!r)return deny()
      const current=this.state.DB.handle.prepare('SELECT roster FROM bos_edge_grants WHERE singleton=1').get()
      if(!JSON.parse(current.roster).some(([id,role])=>id===principal.p.id&&role===principal.p.role))return deny(403)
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
      const path=page?['/client','/visit','/work-order'].includes(url.pathname.replace(/\/$/,''))?'/visit.html':'/desk.html':url.pathname
      const r=await env.FILES.fetch(new Request('https://workspace.invalid'+path,{headers:{'Accept':'*/*'}}))
      if(__BOS_EDGE_TEST__&&!r.ok)console.error('TEST asset',path,r.status,r.headers.get('Location'))
      if(!r.ok)return deny()
      if(page){
        try{
          const csp=await env.COMPANY.getByName('office/1/'+msg.tenant).pagePolicy(msg,path==='/desk.html')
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
