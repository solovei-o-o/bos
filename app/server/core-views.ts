import {z} from 'zod'
import type {ResolvedSiteActor} from './accounts.ts'
import {RequestDenied} from './identity.ts'
import {readMyAiosJob,cancelMyAiosJob} from './aios-agent.ts'
import {readAnswerAvailability} from './aios-availability.ts'
import {readCoreFeed,markFeedRead} from './core-desk.ts'
import {readGrowth,requireGrowthRead} from './core-growth.ts'
import {readAudit} from './core-audit.ts'

type Action=(db:D1Database,actor:ResolvedSiteActor,input:unknown)=>Promise<unknown>
type View={
  get:Action
  post?:Action
  beforeMethodError?:(actor:ResolvedSiteActor)=>void
  method:[string,string]
  input:[string,string]
}
// The authenticated gateway has already parsed this URL. Choose the action
// once, preserving the method, validation and error contract for each view.
const views=new Map<string,View>([
  ['/api/core/feed',{get:readCoreFeed,post:markFeedRead,
    method:['core_method','Unsupported method.'],input:['core_input','Invalid request.']}],
  ['/api/core/aios/job',{get:readMyAiosJob,post:cancelMyAiosJob,
    method:['aios_method','Unsupported method.'],input:['aios_input','Check the question identifier.']}],
  ['/api/core/audit',{get:readAudit,
    method:['audit_method','The journal is read-only.'],input:['audit_input','Invalid filter.']}],
  ['/api/core/growth',{get:readGrowth,beforeMethodError:requireGrowthRead,
    method:['growth_method','Use GET.'],input:['growth_invalid','Check the dates and filters.']}],
])

export async function handleCoreView(request:Request,url:URL,db:D1Database,actor:ResolvedSiteActor){
  if(url.pathname==='/api/core/aios/availability'){
    if(request.method!=='GET')throw new RequestDenied(405,'aios_method','Use GET.')
    return Response.json(await readAnswerAvailability(db,actor),{headers:{'Cache-Control':'private, no-store'}})
  }
  const view=views.get(url.pathname)
  if(!view)return null
  try{
    if(request.method==='GET')return Response.json(await view.get(db,actor,Object.fromEntries(url.searchParams)))
    if(request.method==='POST'&&view.post)return Response.json(await view.post(db,actor,await request.json()))
    // readGrowth checks access on GET. Other methods must also respect this
    // boundary before returning information about supported methods.
    view.beforeMethodError?.(actor)
    throw new RequestDenied(405,...view.method)
  }catch(error){
    if(error instanceof z.ZodError||(view.post&&error instanceof SyntaxError))throw new RequestDenied(422,...view.input)
    throw error
  }
}
