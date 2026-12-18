import {z} from 'zod'
import {chatTarget,type ChatFolder} from '../../lib/messenger.ts'
import {chatSeat} from '../chat-key.ts'
import {conflict,input,invalid,line,now,type Team,type TeamEnv} from './access.ts'
import {signalChat} from './chat-events.ts'
import {chatSQL,destination,revision} from './messenger-feed.ts'

const command=z.discriminatedUnion('action',[
  z.object({action:z.literal('save'),id:z.uuid(),revision,title:line(40),targets:z.array(destination).min(1).max(160)}).strict(),
  z.object({action:z.literal('remove'),id:z.uuid(),revision}).strict()
])
export async function readFolders(t:Team){
  const {results}=await chatSQL(t)(` SELECT f.id,f.title,f.revision,(
    SELECT json_group_array(x.value) FROM json_each(f.targets) x JOIN allowed a ON a.ref=x.value
  ) targets FROM ctx,access JOIN lg_chat_folders f ON f.workspace_id=ctx.w AND f.seat=access.seat
    ORDER BY f.updated_at,f.id`,[],true).all<Omit<ChatFolder,'targets'>&{targets:string}>()
  return {folders:results.map(f=>({...f,targets:JSON.parse(f.targets) as string[]}))}
}
export async function folders(req:Request,t:Team,env:TeamEnv){
  if(req.method==='GET')return readFolders(t)
  const p=await input(req,command)
  const {db,workspace,fence}=t
  const targets=p.action==='save'?p.targets.map(chatTarget):[]
  if(targets.length!==new Set(targets).size)throw invalid()
  const data=JSON.stringify(targets)
  const written=await (p.action==='remove'?
    db.prepare(`DELETE FROM lg_chat_folders WHERE workspace_id=? AND seat=? AND id=? AND revision=? AND ${fence.sql}`)
      .bind(workspace,chatSeat(t.actor),p.id,p.revision,...fence.values):
    chatSQL(t)(` INSERT INTO lg_chat_folders(workspace_id,seat,id,title,targets,revision,updated_at)
      SELECT ctx.w,access.seat,?,?,?,?+1,? FROM ctx,access
      WHERE ${fence.sql} AND (SELECT count(*) FROM json_each(?) x JOIN allowed a ON a.ref=x.value)=?
      AND ((?=0 AND (SELECT count(*) FROM lg_chat_folders f WHERE f.workspace_id=ctx.w AND f.seat=access.seat)<20)
        OR EXISTS(SELECT 1 FROM lg_chat_folders f WHERE f.workspace_id=ctx.w AND f.seat=access.seat AND f.id=? AND f.revision=?))
      ON CONFLICT(workspace_id,seat,id) DO UPDATE SET title=excluded.title,targets=excluded.targets,revision=excluded.revision,
        updated_at=excluded.updated_at WHERE revision=?`,
      [p.id,p.title,data,p.revision,now(),...fence.values,data,targets.length,p.revision,p.id,p.revision,p.revision],true)).run()
  if(!written.meta.changes)throw conflict()
  await signalChat(env.ASTRA_CHAT,t.actor,undefined,true)
  return {ok:true}
}
