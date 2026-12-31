import {check,Problem,record,uuid,exact,uid} from './secure.mjs'
import {allow,account,item,load,query,waiting} from './store.mjs'
import {mutate} from './operations.mjs'

import {version} from './seats.mjs'
import {playbook,rulebookVersion} from '../../app/lib/operating-model.mjs'
import {tools} from './tools.mjs'
export async function priorities(ctx){
  check(ctx.office,'service',503)
  const {progress,...value}=await ctx.office(ctx,'/api/bos/priorities')
  const clean=({id,...row})=>row
  return {...value,role:ctx.p.role,tasks:value.tasks.map(clean),expenses:value.expenses.map(clean)}
}
export async function invoke(ctx,name,input,via){
  allow(ctx.p)
  if(name==='bos_dot_reply'){
    const d=exact(input,['id','answer','proposal'])
    const q=await item(ctx,uid(d.id),'brief')
    check(q.author===ctx.p.id,'denied',403)
    if(q.status==='answered'&&q.answer===d.answer)return {delivered:true,id:q.id}
    await mutate(ctx,{...d,action:'reply',op:uuid()},via)
    return {delivered:true,id:q.id}
  }
  if(name==='bos_my_work'){
    const view=input?.view===undefined?'priorities':input.view
    exact(input,['view',...(view==='finance'?['currency']:view==='traffic'?['channel']:view==='standards'?['locale']:[])])
    if(view==='priorities')return priorities(ctx)
    const fields=tools.find(t=>t.name===name).inputSchema.properties
    for(const [k,v] of Object.entries(input))check(fields[k].enum.includes(v))
    if(view==='standards')return {version:rulebookVersion,source:'bOS',sections:playbook(input?.locale)}
    check(ctx.office,'service',503)
    check(ctx.p.role==='owner'||view==='finance'&&ctx.p.role==='finance'||view==='traffic'&&ctx.p.role==='buyer','denied',403)
    return ctx.office(ctx,'/api/bos/summary?'+new URLSearchParams(input))
  }
  if(name==='bos_dot_inbox'){
    if(via==='webmcp'&&input?.countOnly===true){
      exact(input,['countOnly'])
      const count=await waiting(ctx)
      return {pending:count,more:false}
    }
    exact(input,['id'])
    const rows=input.id===undefined?await query(ctx,'brief',{active:true,limit:15}):{list:[await item(ctx,uid(input.id),'brief')],more:false}
    const questions=rows.list.filter(q=>q.status==='open').map(q=>({id:q.id,question:q.text,at:q.at,shareContext:q.context}))
    return {questions,more:rows.more,...(questions.some(q=>q.shareContext)?{work:await priorities(ctx)}:{})}
  }
  throw new Problem('unknown')
}
export async function mcp(d,base){
  const id=typeof d?.id==='string'||Number.isSafeInteger(d?.id)?d.id:null
  const answer=result=>({jsonrpc:'2.0',id,result})
  const error=(code,message)=>({jsonrpc:'2.0',id,error:{code,message}})
  if(!record(d)||d.jsonrpc!=='2.0'||typeof d.method!=='string')return error(-32600,'Invalid request')
  const info={name:'bos-team',version,title:'bOS Infinity'}
  if(d.method==='server/discover')return answer({serverInfo:info,supportedVersions:['2026-07-28'],capabilities:{tools:{}}})
  if(d.method==='initialize')return answer({protocolVersion:['2025-03-26','2025-06-18','2025-11-25','2026-07-28'].includes(d.params?.protocolVersion)?d.params.protocolVersion:'2026-07-28',serverInfo:info,capabilities:{tools:{}}})
  if(d.method==='notifications/initialized')return null
  if(d.method==='ping')return answer({})
  if(d.method==='tools/list')return answer({tools})
  if(d.method!=='tools/call')return error(-32601,'Method not found')
  if(!tools.some(t=>t.name===d.params?.name))return error(-32602,'Unknown tool')
  try{
    check(base.identity,'signin',401)
    const s=await load(base.db,base.key)
    const result=await invoke({...base,s,p:account(s,base.identity)},d.params.name,d.params.arguments??{},'mcp')
    return answer({content:[{type:'text',text:JSON.stringify(result)}]})
  }catch(e){
    return answer({isError:true,content:[{type:'text',text:e instanceof Problem?e.message:'Unavailable'}]})
  }
}
