import {financeRecords} from './finance-records.mjs'
import {overview} from './workspace-assistant.mjs'
import {financeOverview} from './finance-overview.mjs'
import {loginCallback,serveWorkerOrder,serveClientPortal,handleSiteApi,handleOfficeApi,resolveSiteActor,reviewActor,handleUsability} from '../runtime/core.mjs'
import {workApi,crmWrite,planEvent,trimWork} from '../runtime/work/events.mjs'
import {lockerApi} from '../runtime/work/locker.mjs'
import {customerApi,maintain} from '../runtime/rooms/handler.mjs'
import {inspect,schemaRoot} from '../runtime/finance/structure.mjs'
import {flexcard} from './flexcard.mjs'
import {financeApi} from '../runtime/finance/index.mjs'
import {productHome,marketingLinks} from '../runtime/suite.mjs'
import {company} from '../runtime/configuration.mjs'
import {studio} from '../runtime/studio.mjs'
import {guestRoute} from './bridge.mjs'
import {protection} from './protection.mjs'
import {development} from './development.mjs'
import {aioLinks} from './aio-links.mjs'
import {summary} from './summary.mjs'
import {priorities} from './priorities.mjs'
import {links,stepUp} from './settings.mjs'
const fail=(status,code)=>Response.json({code},{status})
export async function office(request,instance){
  const {env}=instance
  const {pathname:path}=new URL(request.url)
  trimWork(env.DB.handle)
  if(path==='/team-auth/google'||path==='/team-auth/slack')return loginCallback(request,env)
  if(path==='/api/worker-order')return serveWorkerOrder(request,env.DB)
  if(path==='/api/core/client-portal')return serveClientPortal(request,env.DB)
  if(path.startsWith('/api/bos/')){
    if(path==='/api/bos/mail'){
      if(!env.BOS_MAIL_SERVICE)return fail(404,'mail_unconfigured')
      if(request.method!=='POST')return fail(405,'bad_method')
      const a=await resolveSiteActor(request,env)
      await a.validate(env.DB)
      const op=await request.json()
      if(!['list','open','mark','file','create','toggle','send'].includes(op?.action))return fail(400,'bad_request')
      if(['create','toggle'].includes(op.action)&&instance.context.p.role!=='owner')return fail(403,'not_available')
      const r=await env.BOS_MAIL_SERVICE(op)
      if(!r||r.error)return fail([400,403,404,409,429].includes(r?.error)?r.error:503,r?.code||'mail_unavailable')
      return Response.json(r)
    }
    if(path==='/api/bos/routing'){
      if(!env.BOS_ROUTING||request.method!=='POST'||instance.context.p.role!=='owner')return fail(403,'not_available')
      const a=await resolveSiteActor(request,env)
      await a.validate(env.DB)
      const op=await request.json()
      if(!['assign','overview','lead'].includes(op?.action))return fail(400,'bad_request')
      const r=await env.BOS_ROUTING(op)
      if(r?.error)return fail([400,403,404,409].includes(r.error)?r.error:503,'routing_failed')
      return Response.json(r)
    }
    if(path==='/api/bos/workspace-overview')return overview(request,instance)
    if(path==='/api/bos/development')return development(request,instance)
    if(path==='/api/bos/aio-links')return aioLinks(request,instance)
    if(path==='/api/bos/summary')return summary(request,instance)
    if(path==='/api/bos/priorities')return priorities(request,env)
    if(path==='/api/bos/protection')return protection(request,instance)
    if(guestRoute(path)||path==='/api/bos/clients'||path==='/api/bos/clients/upload'){
      if(!path.endsWith('upload')){
        const data=await request.clone().json()
        if(data?.action==='market'||data?.trading===true)return fail(404,'not_available')
      }
      maintain(env)
      return customerApi(request,env,'leadgen-sites-v1')
    }
    if(path==='/api/bos/locker')return lockerApi(request,env)
    if(path==='/api/bos/step-up')return stepUp(request,env)
    if([schemaRoot,schemaRoot+'.js',schemaRoot+'.json'].includes(path))return inspect(request,env)
    if(path==='/api/bos/flexcard')return flexcard(request,instance)
    if(path==='/api/bos/finance-records')return financeRecords(request,instance)
    if(path==='/api/bos/finance-overview')return financeOverview(request,instance)
    if(path==='/api/bos/finance'||path==='/api/bos/finance-work')return financeApi(request,env)
    if(path==='/api/bos/work'){
      if(request.method==='POST'&&(await request.clone().json()).event==='trading.open')return fail(404,'not_available')
      return workApi(request,env)
    }
    if(path==='/api/bos/company')return company(request,env)
    if(path==='/api/bos/connectors')return links(request,instance)
    if(path==='/api/bos/studio')return studio(request,env)
    if(path==='/api/bos/core')return productHome(request,env)
    return fail(404,'not_available')
  }
  if(path==='/api/leadgen/buying/campaigns')return marketingLinks(request,env)
  if(path.startsWith('/api/office/')){
    const a=await resolveSiteActor(request,env)
    const actorId=await reviewActor(a.workspaceId,a.userId)
    await a.validate(env.DB)
    return handleOfficeApi(request,{DB:env.DB,PLATINUM_PRINCIPAL:{actorId,owner:a.appRole==='owner'}})
  }
  if(path.startsWith('/api/usability/'))return await handleUsability(request,env)??fail(404,'unknown')
  if(path==='/api/team/login-keys')return Response.json({enabled:false})
  const crm=crmWrite(path,request)
  const plan=path==='/api/core/planning'&&request.method==='POST'?request.clone():null
  const r=await handleSiteApi(request,env)
  if(crm&&r.ok)await crm(env).catch(()=>{})
  if(plan&&r.status===201)await planEvent(plan,env).catch(()=>{})
  if(path==='/api/leadgen/session'&&r.ok){
    const session=await r.json()
    return Response.json({...session,...env.workspaceAssistantSeat?{workspaceAssistant:true}:{},...instance.flex?{flexCard:true}:{},chatgptLinked:true,needsDotPairing:false,managed:true})
  }
  return r
}
