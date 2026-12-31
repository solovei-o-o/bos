import {teamDigest,passwordSessionDigest} from '../core.mjs'
import {permit,requireThat as check,rate} from '../rooms/base.mjs'
import {privateJson as json} from '../private-response.mjs'
import {connect,browser,current} from './store.mjs'
import {readDirectory,administer} from './admin.mjs'
import {challenge,prove} from './devices.mjs'

const unauthenticated=new Set(['/api/leadgen/auth/login','/api/leadgen/auth/logout','/api/team/auth/options',
  '/api/team/auth/passkey/begin','/api/team/auth/passkey/finish'])
const pathOf=req=>new URL(req.url).pathname
const access='/api/bos/access'
const dedicated=new Set([access,'/api/bos/enterprise','/api/bos/period','/api/bos/assigned','/api/bos/agents'])
async function service(req,ctx){
  rate({db:ctx.db,person:ctx.subject},'access',240)
  const search=new URL(req.url).search
  if(req.method==='GET'){
    if(search==='?view=me'||search==='?view=boot')return json(browser(ctx))
    if(search==='?view=directory')return json(readDirectory(ctx))
    check(false)
  }
  check(req.method==='POST'&&!search,405,'method')
  const b=await req.json().catch(()=>null)
  await ctx.actor.validate(ctx.env.DB)
  if(b?.action==='challenge')return json(challenge(ctx,b))
  if(b?.action==='prove')return json(await prove(ctx,b))
  return json(administer(ctx,b))
}
export async function officeAccess(req,instance,next){
  const path=pathOf(req)
  if(unauthenticated.has(path))return next()
  if(path==='/api/team/auth/start'&&req.method==='POST'){
    const purpose=(await req.clone().json().catch(()=>null))?.purpose
    if(purpose==='login')return next()
  }
  const cookie=passwordSessionDigest(req)??teamDigest(req)
  const boot=path===access&&req.method==='GET'&&new URL(req.url).search==='?view=boot'
  if(boot&&!cookie)return json({session:false})
  const special=dedicated.has(path)
  if(!cookie){
    check(!special,401,'sign_in_required')
    return next()
  }
  const db=instance.env.DB.handle
  // Zero extra identity work on an unconfigured office. An active policy
  // makes *all* authenticated paths subject to this server-side boundary.
  if(!special&&!db.prepare('SELECT 1 FROM bos_access_rules LIMIT 1').get()&&
      !db.prepare('SELECT 1 FROM bos_access_proofs LIMIT 1').get())return next()
  const ctx=await connect(req,instance).catch(error=>{
    if(boot&&error?.name==='RequestDenied'&&[401,403].includes(error.status))return null
    throw error
  })
  if(!ctx)return json({session:false})
  if(path===access)return service(req,ctx)
  check(!ctx.policy.blocked,403,'access_'+ctx.policy.blocked)
  let response
  if(path==='/api/bos/assigned'){
    const {assigned}=await import('./assigned.mjs')
    response=await assigned(req,instance,ctx)
  }else if(path==='/api/bos/agents'){
    const {hub}=await import('../agents/api.mjs')
    response=await hub(req,instance,ctx)
  }else if(path==='/api/bos/period'){
    const {periodService}=await import('../erp/period.mjs')
    response=await periodService(req,instance,ctx)
  }else if(path==='/api/bos/enterprise'){
    const {enterprise}=await import('../erp/api.mjs')
    response=await enterprise(req,instance,ctx)
  }else{
    // Private apps, aggregate dashboards, history and files are deliberately
    // closed by default. A scoped profile never gets the full workspace JSON.
    check(!ctx.policy.managed,403,'access_scope')
    response=await next()
  }
  if(response.ok){
    if(ctx.policy.managed||special)await ctx.actor.validate(ctx.env.DB)
    current(ctx)
  }
  return response
}
