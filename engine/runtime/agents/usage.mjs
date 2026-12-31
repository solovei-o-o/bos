// Aggregate only durable, workspace-wide counters. No receipt, member ID,
// question, answer, model credential or per-person metrics enter this view.
import {permit,time,requireThat as check} from '../rooms/base.mjs'

const blank=()=>({counters:0,local:0,remote:0,vast:0,reported:0,tokens:0,router:0,retired:0,priced:0,nanos:0n})
const pack=({nanos,priced,...detail})=>({...detail,priced,credits:priced?''
  +(nanos/1000000000n)+'.'+(nanos%1000000000n).toString().padStart(9,'0'):null})
const merge=(row,source)=>{
  if(source.provider==='metrics'){row.counters+=source.used;return}
  if(source.provider==='local')row.local+=source.used
  else{
    row.remote+=source.used
    if(source.kind==='openrouter')row.router+=source.used
    if(source.provider==='vast')row.vast+=source.used
    else if(!source.kind)row.retired+=source.used
  }
  row.reported+=source.reported
  row.tokens+=source.tokens
  row.priced+=source.priced??0
  row.nanos+=BigInt(source.credits??'0')
}
export function usage(ctx,window){
  permit(ctx.owner)
  check(['7','30','90'].includes(window))
  const end=time().slice(0,10),ms=Date.parse(end),n=Number(window)
  const days=new Map()
  for(let i=n-1;i>=0;i--)days.set(new Date(ms-i*86400000).toISOString().slice(0,10),blank())
  const start=days.keys().next().value
  const rows=ctx.db.prepare(`SELECT u.provider,p.kind,u.day,u.used,u.reported,u.tokens,c.priced,CAST(c.nanos AS TEXT) credits
    FROM bos_ai_usage u LEFT JOIN bos_ai_costs c ON c.workspace=u.workspace AND c.provider=u.provider AND c.day=u.day
    LEFT JOIN bos_ai_providers p ON p.workspace=u.workspace AND p.id=u.provider
    WHERE u.workspace=? AND u.day BETWEEN ? AND ?`).all(ctx.w,start,end)
  const total=blank()
  for(const row of rows){
    if(!days.has(row.day))continue
    merge(total,row)
    merge(days.get(row.day),row)
  }
  return {start,end,total:pack(total),days:Array.from(days,([date,row])=>({date,...pack(row)}))}
}
