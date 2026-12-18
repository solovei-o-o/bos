import {employee} from '../work/events.mjs'
import {rate,requireThat,permit} from '../rooms/base.mjs'
import {post} from './post.mjs'
import {read} from './read.mjs'

export async function financeApi(req,env){
  const url=new URL(req.url),db=env.DB.handle
  const input=req.method==='POST'?await req.json().catch(()=>null):null
  const ctx={...await employee(req,env),db}
  const json=body=>Response.json(body,{headers:{'Cache-Control':'private, no-store'}})
  if(req.method==='GET')return json(await read(ctx,Object.fromEntries(url.searchParams),env))
  requireThat(!url.search&&req.method==='POST',405,'post_required')
  permit(ctx.owner||ctx.actor.appRole==='finance')
  requireThat(input&&typeof input.action==='string')
  rate({db,person:ctx.key},'finance.event',120)
  await ctx.validate()
  return db.transaction(()=>{
    permit(db.prepare('SELECT 1 WHERE '+ctx.fence.sql).get(...ctx.fence.values))
    return json(post(ctx,input))
  }).immediate()
}
