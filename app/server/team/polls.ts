import {z} from 'zod'
import {isSpace,departments,type SpaceId} from '../../lib/team.ts'
import {conflict,forbidden,input,invalid,line,type Team,type TeamEnv} from './access.ts'
import {canHighlight,chatSQL} from './messenger-feed.ts'
import {signalChat} from './chat-events.ts'
import {sendRoom} from './messages.ts'

const record={room:z.union([z.enum(['general',...departments]),z.custom<SpaceId>(isSpace)]),id:z.uuid()}
const choices=z.array(z.number().int().min(0).max(9)).max(10).refine(rows=>rows.length===new Set(rows).size)
const poll=z.discriminatedUnion('action',[
  z.object({...record,action:z.literal('create'),question:line(220),mode:z.enum(['single','multiple']),
    options:z.array(line(112)).min(2).max(10).refine(rows=>new Set(rows.map(r=>r.normalize('NFKC').toLowerCase())).size===rows.length)}).strict(),
  z.object({...record,action:z.literal('vote'),choices}).strict(),
  z.object({...record,action:z.literal('close')}).strict(),
])

export async function polls(req:Request,t:Team,env:TeamEnv){
  const p=await input(req,poll),to={room:p.room}
  if(p.action==='create'){
    const result=await sendRoom(t,p.room,{id:p.id,body:p.question,reply:null,poll:{mode:p.mode,options:p.options}})
    if(!result.replayed)await signalChat(env.ASTRA_CHAT,t.actor,to)
    return result
  }
  const {db,fence}=t,sql=chatSQL(t,to)
  const open=`, active AS (SELECT p.mode,p.message_id,p.options,m.editable FROM lines m,ctx
    JOIN lg_chat_polls p ON p.workspace_id=ctx.w AND p.message_id=m.id
    WHERE p.message_id=? AND p.closed_at IS NULL)`
  if(p.action==='close'){
    const done=await sql(open+` UPDATE lg_chat_polls SET closed_at=? WHERE message_id IN
      (SELECT message_id FROM active WHERE editable OR ?) AND ${fence.sql}`,
      [p.id,new Date().toISOString(),Number(canHighlight(t,to)),...fence.values]).run()
    if(!done.meta.changes)throw forbidden()
  }else{
    const live=await sql(open+' SELECT mode,json_array_length(options) AS n FROM active',[p.id]).first<{mode:string;n:number}>()
    if(!live)throw conflict()
    if(p.choices.some(k=>k>=live.n)||live.mode==='single'&&p.choices.length>1)throw invalid()
    // Every ballot replaces all selections in one transaction. Never return
    // identities or other people's individual choices.
    const [, ,checked]=await db.batch([
      sql(open+` DELETE FROM lg_chat_ballots WHERE workspace_id=(SELECT w FROM ctx) AND seat=(SELECT seat FROM access)
        AND message_id IN (SELECT message_id FROM active) AND ${fence.sql}`,[p.id,...fence.values]),
      sql(open+` INSERT INTO lg_chat_ballots(workspace_id,seat,message_id,choice)
        SELECT ctx.w,access.seat,active.message_id,j.value FROM active,access,ctx,json_each(?) j WHERE ${fence.sql}`,
        [p.id,JSON.stringify(p.choices),...fence.values]),
      sql(open+` SELECT 1 FROM active WHERE ${fence.sql}`,[p.id,...fence.values])
    ])
    if(!checked.results.length)throw conflict()
  }
  await signalChat(env.ASTRA_CHAT,t.actor,to,true)
  return {ok:true}
}
