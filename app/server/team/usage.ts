import {z} from 'zod'
import {dayOffset,kyivDay} from '../../lib/team.ts'
import {forbidden,sha,type Team,type TeamEnv} from './access.ts'
import {who} from './astra.ts'

const name=/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/u
const count=z.number().int().min(0).max(1000000000)
const status=z.object({model:z.string().regex(name),loaded:z.boolean(),active:count,queued:count,
  capacity:count,limit:count,last:z.object({at:z.iso.datetime(),tps:z.number().min(0).max(1e6).nullable(),
    peakGB:z.number().min(0).max(1e6).nullable()}).nullable()})
const cost=z.object({input_tokens:count,output_tokens:count})
export type Meter={model:string;usage?:unknown}
export function localCount(headers:Headers,meter:Meter){
  meter.model=headers.get('x-astra-model')??meter.model
  const input=headers.get('x-astra-input'),output=headers.get('x-astra-output')
  if(input&&output&&/^\d+$/.test(input)&&/^\d+$/.test(output))meter.usage={input_tokens:Number(input),output_tokens:Number(output)}
}
// Count attempts actually made to a provider, including structured responses
// rejected after generation. Unknown usage stays unknown. No model estimation.
export async function recordUsage(t:Team,local:boolean,meter:Meter,start:number,success:boolean){
  const provider=local?'local':'openai',model=name.test(meter.model)?meter.model:provider
  const ok=cost.safeParse(meter.usage)
  const at=new Date()
  await t.db.prepare(`INSERT INTO lg_astra_usage
    (workspace_id,member_id,identity,day,provider,model,requests,failures,metered,input,output,duration_ms,updated_at)
    VALUES (?,?,?,?,?,?,1,?,?,?,?,?,?)
    ON CONFLICT (workspace_id,day,member_id,identity,provider,model) DO UPDATE SET
      requests=requests+1,failures=failures+excluded.failures,metered=metered+excluded.metered,
      input=input+excluded.input,output=output+excluded.output,duration_ms=duration_ms+excluded.duration_ms,
      updated_at=MAX(updated_at,excluded.updated_at)`)
    .bind(t.workspace,t.key,who(t),kyivDay(at),provider,model,success?0:1,ok.success?1:0,
      ok.data?.input_tokens??0,ok.data?.output_tokens??0,Math.max(0,at.getTime()-start),at.toISOString()).run()
}
async function loadStatus(env:TeamEnv){
  if(!env.ASTRA_LOCAL)return null
  const res=await env.ASTRA_LOCAL.fetch('https://coach.invalid/status',{redirect:'manual',signal:AbortSignal.timeout(1200)})
  return res.ok?status.parse(await res.json()):null
}
type Total={member:string;holder:string;person:string|null;userId:string|null;provider:string;model:string;
  requests:number;failures:number;metered:number;input:number;output:number;duration:number;updated:string}
export async function usage(t:Team,env:TeamEnv,days:1|7|30){
  if(!t.owner)throw forbidden()
  const to=kyivDay(),from=dayOffset(to,1-days)
  const [system,rows]=await Promise.all([
    loadStatus(env).catch(()=>null),
    t.db.prepare(`SELECT u.member_id member,u.identity holder,m.name person,m.user_id userId,u.provider,u.model,
      SUM(u.requests) requests,SUM(u.failures) failures,SUM(u.metered) metered,SUM(u.input) input,
      SUM(u.output) output,SUM(u.duration_ms) duration,MAX(u.updated_at) updated
      FROM lg_astra_usage u LEFT JOIN lg_members m ON m.workspace_id=u.workspace_id AND m.id=u.member_id AND m.status='active'
      WHERE u.workspace_id=? AND u.day BETWEEN ? AND ?
      GROUP BY u.identity,u.member_id,u.provider,u.model ORDER BY input+output DESC,u.identity`)
      .bind(t.workspace,from,to).all<Total>()
  ])
  const members=rows.results.map(({member,holder,person,userId,...row})=>{
    const owner=member==='@owner'
    const active=owner?who(t)===holder:!!userId&&sha(JSON.stringify([t.workspace,member,userId]))===holder
    return {...row,person:active?owner?'Founder':person:null}
  })
  const totals=members.reduce((a,r)=>({requests:a.requests+r.requests,failures:a.failures+r.failures,metered:a.metered+r.metered,
    input:a.input+r.input,output:a.output+r.output,duration:a.duration+r.duration}),
    {requests:0,failures:0,metered:0,input:0,output:0,duration:0})
  return {from,to,asOf:new Date().toISOString(),system,members,totals}
}
