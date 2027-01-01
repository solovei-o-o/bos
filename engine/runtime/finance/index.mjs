import {privateJson as json} from '../private-response.mjs'
import {employee,assistantAccess} from '../work/events.mjs'
import {rate,requireThat,permit} from '../rooms/base.mjs'
import {post} from './post.mjs'
import {read} from './read.mjs'

export async function financeApi(req,env){
  const url=new URL(req.url),db=env.DB.handle
  const input=req.method==='POST'?await req.json().catch(()=>null):null
  const ctx={...await employee(req,env),db}
  const delegated=url.pathname==='/api/bos/finance-work'
  if(delegated){
    permit(assistantAccess(env,ctx.actor))
    ctx.financeWork=true
  }
  if(req.method==='GET')return json(await read(ctx,Object.fromEntries(url.searchParams),env))
  requireThat(!url.search&&req.method==='POST',405,'post_required')
  permit(delegated?['invoice','bill','payroll','receipt','settle','approve','decline','paid','topup',
    'reschedule','cancel','results','spend','credit','transfer','import'].includes(input?.action):
    ctx.owner||ctx.actor.appRole==='finance')
  requireThat(input&&typeof input.action==='string')
  rate({db,person:ctx.key},'finance.event',120)
  await ctx.validate()
  return db.transaction(()=>{
    permit(db.prepare('SELECT 1 WHERE '+ctx.fence.sql).get(...ctx.fence.values))
    return json(post(ctx,input))
  }).immediate()
}
