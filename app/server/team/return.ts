import {z} from 'zod'
import {conflict,forbidden,input,type Team,type TeamEnv} from './access.ts'
import {chatSeat} from '../chat-key.ts'
import {correspondence} from '../core-comms.ts'
import {guideView} from './guide-view.ts'
import {preferences,rowKey} from './privacy.ts'
import {personalKey,privateRow} from './expedition.ts'
import {loadSpaces} from './room-access.ts'
import {hasKey,seal,unpack} from './sealed.ts'

const layouts=['auto','focus','decisions','detail'] as const
type Settings={style:typeof layouts[number];seen?:string}
const command=z.discriminatedUnion('action',[
  z.object({action:z.literal('arrive')}).strict(),
  z.object({action:z.literal('active')}).strict(),
  z.object({action:z.literal('style'),style:z.enum(layouts),revision:z.int().nonnegative()}).strict()
])
const scope=(seat:string,revision:number)=>['start/1',seat,String(revision)]
const roleStyle=(t:Team)=>t.position==='finance'||t.department==='finance'?'detail':
  t.full||t.monitor||t.approver||t.department==='management'?'decisions':'focus'

// One encrypted cursor, not an attendance history. Activity is a product
// interaction in a foreground window. It cannot establish sleep or a mood.
// Clearing recent activity/remembering in the profile erases the old cursor.
export async function arrival(req:Request,t:Team,env:TeamEnv){
  if(req.method!=='POST'||new URL(req.url).search||t.actor.mobileGrant||!hasKey(env)||!env.BOS_AGENT_STAMP)throw forbidden()
  const p=await input(req,command),seat=rowKey(t)
  const [row,m]=await Promise.all([
    t.db.prepare('SELECT box,revision FROM ym_native_returns WHERE seat=?').bind(seat).first<{box:string;revision:number}>(),
    preferences(t)
  ])
  const settings:Settings=row?JSON.parse(unpack(env,scope(seat,row.revision),row.box)):{style:'auto'}
  const recent=m.flags.remember&&m.flags.recent
  if(!recent)delete settings.seen
  const rev=row?.revision??0,now=Date.now()
  const recommended=roleStyle(t)
  function result(revision:number){
    return {revision,recommended,style:settings.style,layout:settings.style==='auto'?recommended:settings.style}
  }
  if(p.action==='arrive'){
    await loadSpaces(t)
    // An older cursor is deliberately bounded. Do not imply long-term
    // behavioural inference. A new hire gets the last week's team updates.
    const week=7*86400000
    const elapsed=settings.seen?Math.max(0,now-Date.parse(settings.seen)):undefined
    const since=new Date(now-Math.min(elapsed??week,week)).toISOString()
    const {view:v}=await guideView(t,false,since)
    // The shared screen gets a count only. The existing directory checks
    // both membership revisions. Reading this tally never sends a receipt.
    const direct=await correspondence(t.db,t.actor,` SELECT count(*) n FROM visible v
      WHERE kind='chat' AND incoming=1 AND read_at IS NULL AND removed_at IS NULL
        AND created_at>? AND created_at<=?
        AND NOT EXISTS(SELECT 1 FROM lg_chat_state st WHERE st.workspace_id=v.workspace_id
          AND st.seat=? AND st.target=json_array('peer',v.peer_id,v.sender_revision)
          AND (st.muted=1 OR st.archived_through>=v.seq))`,since,v.summary.through,chatSeat(t.actor)).first<number>('n')??0
    const {summary:s,rhythm:r,preferences:pref}=v
    return {...result(rev),from:s.since,through:s.through,first:elapsed===undefined,limited:(elapsed??week)>week,
      away:elapsed===undefined?'new':elapsed<30*60000?'short':elapsed<6*3600000?'break':'long',
      recent,alias:pref.alias,pilot:v.pilotName,voice:pref.voice,
      direct,messages:s.messages,tasks:s.jobs,meetings:s.meetings,direction:s.direction,
      updates:s.items.slice(0,4).map(({kind,label,at,id,day,room})=>({kind,label,at,id,day,room})),
      completed:v.impact.completed,points:v.impact.xp,remaining:v.remaining,
      next:v.next?.title??v.choices[0]?.title??null,firstSetup:!v.setup,
      within:r.within,together:r.together,nextOverlap:r.next?{days:r.next.offset,start:r.next.range[0],end:r.next.range[1]}:null,
      gentle:v.gentle}
  }
  if(p.action==='active'){
    if(!recent||(settings.seen&&Date.parse(settings.seen)>now-90000))return result(rev)
    settings.seen=new Date(now).toISOString()
  }else{
    if(rev!==p.revision)throw conflict()
    settings.style=p.style
  }
  const {db,fence}=t
  const box=seal(env,scope(seat,rev+1),JSON.stringify(settings))
  const ok=await db.prepare(`INSERT INTO ym_native_returns(seat,revision,box)
    SELECT ?,?,? WHERE ${fence.sql} AND coalesce((SELECT revision FROM ym_native_returns WHERE seat=?),0)=?
      AND coalesce((SELECT revision FROM lg_astra_profile WHERE ${privateRow}),0)=?
    ON CONFLICT(seat) DO UPDATE SET revision=excluded.revision,box=excluded.box`)
    .bind(seat,rev+1,box,...fence.values,seat,rev,...personalKey(t),m.revision).run()
  if(!ok.meta.changes)throw conflict()
  return result(rev+1)
}
