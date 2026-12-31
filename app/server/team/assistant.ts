import {z} from 'zod'
import {operations} from './operations/index.ts'
import {assistantPath} from '../../lib/assistant.ts'
import type {ResolvedSiteActor} from '../accounts.ts'
import {parseBalanceCommand} from '../chat-balance.ts'
import {prepareChatBalance,readCoreChat,sendCoreChat} from '../core-chat.ts'
import {languages} from '../../lib/journey.ts'
import {cancelMyAiosJob} from '../aios-agent.ts'
import {readAnswerAvailability} from '../aios-availability.ts'
import {historyState} from './context-history.ts'
import {ownerTools} from './owner.ts'
import {usage} from './usage.ts'
import {workspaceTools} from './catalog.ts'
import {autopilot} from './autopilot.ts'
import {studio} from './studio.ts'
import {leadUpdate} from './leads.ts'
import {assistantLog} from './assistant-log.ts'
import {notebook} from './expedition.ts'
import {assignmentReference,knownIntent} from '../core-chat-facts.ts'
import {RequestDenied} from '../identity.ts'
import type {DecisionEnvironment} from '../owner-decisions.ts'
import {context,forbidden,json,input,invalid,type TeamEnv} from './access.ts'
import {command,journey,mastery,orbitCommand,orientation} from './journey.ts'

// One authenticated edge. The earlier endpoints are wire adapters for
// installed builds and receipts, never alternative assistants or identities.
export function assistantRoute(path:string){
  return [assistantPath,'/api/team/journey','/api/core/chat','/api/core/chat/balance'].includes(path)
}
export async function handleAssistant(req:Request,db:D1Database,actor:ResolvedSiteActor,env:TeamEnv&DecisionEnvironment){
  if(actor.role==='supervisor')throw forbidden()
  const url=new URL(req.url)
  const action=url.pathname==='/api/core/chat'?'record':url.pathname==='/api/core/chat/balance'?'balance':
    url.pathname===assistantPath?url.searchParams.get('operation')??'conversation':'conversation'
  const operationsCount=url.searchParams.getAll('operation').length
  url.searchParams.delete('operation')
  try{
    if(action==='balance'){
      if(req.method!=='POST')throw new RequestDenied(405,'core_method','Use POST for a balance proposal.')
      return json(await prepareChatBalance(db,actor,env,await req.json()))
    }
    if(action==='record'){
      if(req.method==='GET')return json(await readCoreChat(db,actor,Object.fromEntries(url.searchParams)))
      if(req.method==='POST')return json(await sendCoreChat(db,actor,await req.json(),env))
      throw new RequestDenied(405,'core_method','Unsupported method.')
    }
    if(action==='availability'){
      if(req.method!=='GET')throw new RequestDenied(405,'core_method','Use GET.')
      return json(await readAnswerAvailability(db,actor))
    }
    if(action==='cancel'){
      if(req.method!=='POST')throw new RequestDenied(405,'core_method','Use POST.')
      return json(await cancelMyAiosJob(db,actor,await req.json()))
    }
    if(!['conversation','history','leads','tools','studio','autopilot','usage','owner','context','work','orbit','mastery'].includes(action))throw invalid()
    const team=await context(db,actor,env)
    if(action==='mastery'){
      if(operationsCount!==1)throw invalid()
      if(req.method==='GET'){
        if([...url.searchParams.keys()].some(field=>field!=='lang')||url.searchParams.getAll('lang').length>1)throw invalid()
      }else if(req.method!=='POST'||url.search)throw invalid()
      const c=req.method==='GET'?z.enum(languages).parse(url.searchParams.get('lang')??'uk'):await input(req,command)
      const result=await mastery(team,env,c)
      await team.validate()
      return json(result)
    }
    if(action==='orbit'){
      if(url.search||!['GET','POST'].includes(req.method))throw invalid()
      const progress=await orientation(team,req.method==='POST'?await input(req,orbitCommand):undefined)
      await team.validate()
      return json(progress)
    }
    if(action==='work'){
      const result=await operations(req,url,team,env)
      await team.validate()
      return json(result)
    }
    if(action==='context'){
      if(req.method!=='GET'||url.search)throw invalid()
      const result=await historyState(team,env)
      await team.validate()
      return json(result)
    }
    if(action==='owner'){
      const result=await ownerTools(req,url,team,env)
      await team.validate()
      return result
    }
    if(action==='usage'){
      if(!team.owner)throw forbidden()
      if(req.method!=='GET')throw new RequestDenied(405,'core_method','Use GET.')
      const period=url.searchParams.get('days')??'1'
      if(!['1','7','30'].includes(period)||[...url.searchParams].some(([key])=>key!=='days')||url.searchParams.getAll('days').length>1)throw invalid()
      const result=await usage(team,env,Number(period) as 1|7|30)
      await team.validate()
      return json(result)
    }
    if(action==='autopilot'){
      const result=await autopilot(req,url,team,env)
      await team.validate()
      if(req.method==='POST'&&'kind' in result)await historyState(team,env,'work',result)
      return json(result)
    }
    if(action==='studio'){
      const result=await studio(req,url,team)
      await team.validate()
      return json(result)
    }
    if(action==='tools'){
      if(req.method!=='GET')throw new RequestDenied(405,'core_method','Use GET.')
      if(url.search)throw invalid()
      const result=await workspaceTools(team,env,(await notebook(team)).book)
      await team.validate()
      return json(result)
    }
    if(action==='leads'){
      if(req.method!=='GET')throw new RequestDenied(405,'core_method','Use GET.')
      const {project}=z.object({project:z.enum(['garage','adu']).optional()}).strict().parse(Object.fromEntries(url.searchParams))
      const report=await leadUpdate(team,project)
      if(!report)throw forbidden()
      await team.validate()
      return json(report)
    }
    if(action==='history'){
      if(req.method!=='GET')throw new RequestDenied(405,'core_method','Use GET.')
      const {lang,...cursor}=z.object({
        lang:z.enum(languages).default('uk'),before:z.string().datetime(),beforeId:z.guid(),
      }).strict().parse(Object.fromEntries(url.searchParams))
      const {book}=await notebook(team)
      const result=await assistantLog(team,book,lang,cursor)
      await team.validate()
      return json(result)
    }
    // Parse a single bounded payload. CRM facts and accounting proposals
    // use scoped idempotent receipts and are never forwarded to a model.
    const c=req.method==='GET'?z.enum(languages).parse(url.searchParams.get('lang')??'uk'):await input(req,command)
    if(typeof c!=='string'&&c.action==='talk'&&c.intent==='talk'){
      const fact=knownIntent(c.text)
      if(assignmentReference(c.text)||parseBalanceCommand(c.text)||(fact&&fact!=='focus')){
        await sendCoreChat(db,actor,{id:c.nonce,text:c.text,locale:c.lang},env)
        const result=await journey(team,env,c.lang)
        await team.validate()
        return json(result)
      }
    }
    const result=await journey(team,env,c)
    await team.validate()
    if(typeof c!=='string'&&['talk','accept','forget','apply'].includes(c.action)){
      const history=await historyState(team,env,c.action==='forget'?'forget':'dialogue')
      if(history.on&&!history.ready)return json({...result,historyUnavailable:true})
    }
    return json(result)
  }catch(e){
    if(e instanceof z.ZodError||e instanceof SyntaxError)throw new RequestDenied(422,'core_input','Invalid message.')
    throw e
  }
}
