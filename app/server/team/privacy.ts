import {z} from 'zod'
import {themes,switches,type Memories,type MyContext} from '../../lib/portrait.ts'
import {kyivDay,dayOffset} from '../../lib/team.ts'
import {audit,conflict,forbidden,input,invalid,line,now,sha,type Team} from './access.ts'
import {personalKey,privateRow} from './expedition.ts'
import {recordEnv} from './private-records.ts'
import {seal,unpack} from './sealed.ts'

export const rowKey=(t:Team)=>sha(JSON.stringify(['bos/return/1',t.workspace,t.key,t.actor.userId,t.actor.membershipRevision??0]))
const table='lg_astra_profile'
const revision=z.int().nonnegative()
const memory=z.discriminatedUnion('action',[
  z.object({action:z.literal('save'),revision,id:z.uuid(),area:z.enum(themes),text:line(240),enabled:z.boolean(),until:z.iso.date().nullable()}).strict(),
  z.object({action:z.literal('setting'),revision,name:z.enum(switches),value:z.boolean()}).strict(),
  z.object({action:z.literal('remove'),revision,id:z.uuid()}).strict(),
  z.object({action:z.literal('clear'),revision}).strict()
])
const defaults=():Memories=>({items:[],flags:{remember:true,recent:true,work:true,attachments:true}})
const scope=(t:Team,rev:number)=>['memory',...personalKey(t),String(rev)]
export async function preferences(t:Team):Promise<MyContext>{
  const row=await t.db.prepare('SELECT revision,preferences FROM '+table+' WHERE '+privateRow)
    .bind(...personalKey(t)).first<{revision:number;preferences:string}>()
  if(!row)return {...defaults(),revision:0}
  const data=JSON.parse(unpack(recordEnv(t),scope(t,row.revision),row.preferences)) as Memories
  return {...data,revision:row.revision}
}
export function usable(data:MyContext,today=kyivDay()){
  return data.flags.remember?data.items.filter(n=>n.enabled&&(!n.until||n.until>=today)):[]
}
export async function myMemory(req:Request,t:Team,sessionEnabled=false):Promise<MyContext>{
  if(t.actor.mobileGrant||new URL(req.url).search)throw forbidden()
  const current=await preferences(t)
  if(req.method==='GET')return current
  const p=await input(req,memory)
  if(p.revision!==current.revision)throw conflict()
  const {items,flags}=current
  const at=now()
  if(p.action==='save'){
    const index=items.findIndex(n=>n.id===p.id)
    if(index<0&&items.length>=24)throw invalid()
    if(p.until&&(p.until<kyivDay()||p.until>dayOffset(kyivDay(),3660)))throw invalid()
    const next={id:p.id,area:p.area,text:p.text,enabled:p.enabled,until:p.until,updated:at}
    if(index<0)items.push(next)
    else items[index]=next
  }
  if(p.action==='setting')flags[p.name]=p.value
  if(p.action==='clear')items.splice(0)
  if(p.action==='remove'){
    const i=items.findIndex(x=>x.id===p.id)
    if(i<0)throw conflict()
    items.splice(i,1)
  }
  const {fence,db}=t,key=personalKey(t),rev=p.revision+1
  const value=seal(recordEnv(t),scope(t,rev),JSON.stringify({items,flags}))
  const [ok]=await db.batch([
    db.prepare(`INSERT INTO ${table}(workspace_id,member_id,identity,preferences,revision,updated_at)
      SELECT ?,?,?,?,?,? WHERE ${fence.sql} AND COALESCE((SELECT revision FROM ${table} WHERE ${privateRow}),0)=?
      ON CONFLICT(workspace_id,member_id,identity) DO UPDATE SET preferences=excluded.preferences,revision=excluded.revision,updated_at=excluded.updated_at`)
      .bind(...key,value,rev,at,...fence.values,...key,p.revision),
    audit(t,'memory.'+p.action,t.key,{revision:rev}),
    ...sessionEnabled&&(p.action==='clear'||(p.action==='setting'&&!p.value&&['remember','recent'].includes(p.name)))?
      [db.prepare('DELETE FROM ym_native_returns WHERE seat=? AND changes()=1').bind(rowKey(t))]:[]
  ])
  if(!ok.meta.changes)throw conflict()
  return {items,flags,revision:rev}
}
