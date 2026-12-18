import {decisions as outcomes,assess,tie,acceptLink} from './outcome.mjs'
import {appointment,planTime,releaseTime} from './appointments.mjs'
import {createHmac,generateKeySync} from 'node:crypto'
import {uid,time,isId,one,permit,available,current,requireThat,single,paragraph,controls,stamp,emit,destinations,rate} from './base.mjs'
import {describe,publicSettings} from './reception.mjs'

const supportStages=['new','working','waiting','resolved','closed']
export const isFree=ctx=>ctx.staff?.role==='operator'&&ctx.room.manager!==ctx.staff.userId
export function managers(ctx){
  const {staff,workspace,room}=ctx
  if(!staff)return
  const all=ctx.db.prepare(`SELECT DISTINCT m.user_id id,m.name
    FROM lg_members m JOIN lg_operator_grants g ON g.workspace_id=m.workspace_id AND g.user_id=m.user_id
    WHERE m.workspace_id=? AND m.status='active' AND m.app_role IN ('manager','desk_supervisor')
    AND g.active=1 AND g.project_id=? AND EXISTS(SELECT 1 FROM json_each(m.project_ids_json) WHERE value=g.project_id)
    ORDER BY m.name`).all(workspace,room.project)
  return controls(ctx)?all:all.filter(m=>m.id===staff.userId)
}
export function assign(ctx,b){
  const {db,staff,workspace:w,room:r}=ctx
  permit(staff&&(controls(ctx)||!r.manager&&b.manager===staff.userId))
  const target=b.manager===null?null:available(managers(ctx).find(m=>m.id===b.manager))
  current(r.lead_rev===b.leadRevision&&r.manager!==b.manager)
  const at=time()
  current(db.prepare(`UPDATE lg_leads SET operator_id=?,revision=revision+1,last_mutation_id=?,updated_at=?
    WHERE workspace_id=? AND id=? AND revision=?`).run(b.manager,b.requestId,at,w,r.lead,r.lead_rev).changes===1)
  db.prepare(`INSERT INTO lg_events(id,workspace_id,lead_id,type,data_json,actor_id,occurred_at)
    VALUES(?,?,?,'assigned',?,?,?)`).run(uid(),w,r.lead,JSON.stringify({operatorId:b.manager}),staff.userId,at)
  db.prepare("DELETE FROM bos_invitations WHERE room=? AND issuer LIKE 'seat/%'").run(r.id)
  releaseTime(ctx,'',true)
  emit(ctx,'assigned',{manager:target?.name??null})
  stamp(db,staff,'case.assign')
  return {ok:true}
}

// This key only survives the current process. The opaque validator is
// scoped to a single authorized reader. Re-read all visible rows even if
// it matches. Do not retain a second copy of the conversation anywhere.
const revisions=new WeakMap()
function revisionKey(db){
  if(!revisions.has(db))revisions.set(db,generateKeySync('hmac',{length:256}))
  return revisions.get(db)
}
function historyView(ctx,b){
  const before=b.before??Number.MAX_SAFE_INTEGER
  requireThat(Number.isSafeInteger(before)&&before>0)
  const tagged=b.before===undefined&&b.history!==undefined
  if(tagged)requireThat(typeof b.history==='string'&&(b.history===''||/^[A-Za-z0-9_-]{43}$/.test(b.history)))
  const filter=ctx.staff?'':" AND visibility='shared'"
  const rows=ctx.db.prepare(`SELECT seq,visibility,side,author,label,kind,body,at FROM bos_events
    WHERE room=?${filter} AND seq<? ORDER BY seq DESC LIMIT 81`).all(ctx.room.id,before)
  const page={more:rows.length>80}
  if(page.more)rows.pop()
  if(tagged){
    page.history=createHmac('sha256',revisionKey(ctx.db)).update(JSON.stringify(
      [ctx.workspace,ctx.session,ctx.person,ctx.side,ctx.room.id,rows])).digest('base64url')
    if(b.history===page.history)return {...page,sameHistory:true}
  }
  return {...page,events:rows.reverse().map(({author,body,...e})=>({...e,mine:author===ctx.person,body:JSON.parse(body)}))}
}
export function state(ctx,b){
  const {db,staff,room:r,person}=ctx
  const page=historyView(ctx,b)
  if(b.before!==undefined)return page
  const personal=db.prepare('SELECT body,revision,updated FROM bos_personal WHERE room=? AND person=?').get(r.id,person)
  const reads=db.prepare(`SELECT max(seq) n FROM bos_reads WHERE room=? AND person LIKE ?`).get(r.id,staff?'guest/%':'seat/%').n??0
  const decisions=outcomes(ctx)
  const key=db.prepare('SELECT hash IS NOT NULL secured FROM bos_client_keys WHERE room=?').get(r.id)
  // A lookup handle, never a credential. A fresh authorized staff state is
  // required after navigation. Suspension, changed assignment or a new
  // session must not revive the former draft.
  const composer=staff&&!r.suspended?createHmac('sha256',revisionKey(ctx.db))
    .update(JSON.stringify(['composer/v1',ctx.workspace,ctx.session,person,r.id,r.epoch,r.manager,r.lead_rev]))
    .digest('base64url'):undefined
  return {appointment:appointment(ctx),brand:publicSettings(ctx,true),case:describe(ctx,r),self:{side:ctx.side,label:ctx.label,composer,
    canAssign:controls(ctx),canDisable:!!(staff&&staff.appRole==='owner'),canInvite:staff?!key:true,
    hasKey:!staff?!!key?.secured:undefined,managers:managers(ctx),personal:personal??{body:'',revision:0}},
    decisions,readByOther:reads,...page}
}
export function readThrough(ctx,b){
  const {db,room:r,person}=ctx
  requireThat(Number.isSafeInteger(b.seq)&&b.seq>0)
  available(db.prepare("SELECT 1 FROM bos_events WHERE room=? AND seq=? AND visibility='shared'").get(r.id,b.seq))
  db.prepare(`INSERT INTO bos_reads VALUES(?,?,?) ON CONFLICT(room,person)
    DO UPDATE SET seq=excluded.seq WHERE seq<excluded.seq`).run(r.id,person,b.seq)
  return {ok:true}
}
export function collaborate(ctx,b){
  const {db,room:r,staff,side,person}=ctx
  const client=side==='client'
  rate(ctx,'work',55)
  switch(b.action){
    case 'offerTime':case 'bookTime':case 'cancelTime':return planTime(ctx,b)
    case 'message':{
      const target=b.target??null
      requireThat(paragraph(b.text,4000)&&(!target||one(target,destinations)))
      if(target){
        permit(staff)
        if(destinations.indexOf(target)>3)permit(publicSettings(ctx,true).trading)
      }
      if(b.reply!==undefined)available(Number.isSafeInteger(b.reply)&&db.prepare("SELECT 1 FROM bos_events WHERE room=? AND seq=? AND visibility='shared'").get(r.id,b.reply))
      const seq=emit(ctx,'message',{text:b.text,target,reply:b.reply})
      return {seq}
    }
    case 'personal':{
      requireThat(paragraph(b.text,3500,0))
      const rev=db.prepare('SELECT revision FROM bos_personal WHERE room=? AND person=?').get(r.id,person)?.revision??0
      current(b.revision===rev)
      db.prepare(`INSERT INTO bos_personal VALUES(?,?,?,?,?)
        ON CONFLICT(room,person) DO UPDATE SET revision=excluded.revision,body=excluded.body,updated=excluded.updated`)
        .run(r.id,person,rev+1,b.text,time())
      return {revision:rev+1}
    }
    case 'note':{
      permit(staff)
      requireThat(paragraph(b.text,3000))
      return {seq:emit(ctx,'note',{text:b.text},'staff')}
    }
    case 'track':{
      permit(staff)
      requireThat(one(b.stage,supportStages)&&single(b.nextStep,300,0)&&
        (b.followAt===null||single(b.followAt,30)&&Number.isFinite(Date.parse(b.followAt))&&new Date(b.followAt).toISOString()===b.followAt))
      current(b.revision===r.revision)
      db.prepare(`UPDATE bos_rooms SET revision=revision+1,stage=?,next_step=?,follow_at=? WHERE id=?`).run(b.stage,b.nextStep,b.followAt,r.id)
      if(r.stage!==b.stage)emit(ctx,'stage',{stage:b.stage})
      if(r.next_step!==b.nextStep||r.follow_at!==b.followAt)emit(ctx,'follow',{when:b.followAt,text:b.nextStep},'staff')
      stamp(db,staff,'case.track')
      return {revision:r.revision+1}
    }
    case 'access':{
      permit(staff?.appRole==='owner')
      requireThat(typeof b.disabled==='boolean')
      current(b.revision===r.revision&&Boolean(r.suspended)!==b.disabled)
      db.prepare('UPDATE bos_rooms SET suspended=?,epoch=epoch+1,revision=revision+1 WHERE id=?').run(+b.disabled,r.id)
      for(const table of ['bos_guest_sessions','bos_invitations'])
        db.prepare('DELETE FROM '+table+' WHERE room=?').run(r.id)
      if(b.disabled)releaseTime(ctx)
      emit(ctx,b.disabled?'suspend':'resume',{},'staff')
      stamp(db,staff,'case.access')
      return {revision:r.revision+1}
    }
    case 'assess':return assess(ctx,b)
    case 'propose':{
      requireThat(paragraph(b.question,420)&&Array.isArray(b.choices)&&b.choices.length>=2&&b.choices.length<=4&&
        b.choices.every(x=>single(x,175))&&new Set(b.choices.map(x=>x.toLowerCase())).size===b.choices.length)
      requireThat(db.prepare(`SELECT count(*) n FROM bos_decisions WHERE room=? AND state IN
        ('proposed','chosen','review','changes')`).get(r.id).n<12,409,'too_many_open')
      const at=time(),id=uid()
      db.prepare(`INSERT INTO bos_decisions(id,room,author,initiator,question,choices,state,revision,created,updated)
        VALUES(?,?,?,?,?,?,'proposed',1,?,?)`).run(id,r.id,person,side,b.question,JSON.stringify(b.choices),at,at)
      emit(ctx,'proposed',{id,text:b.question,choices:b.choices})
      return {id,revision:1}
    }
    case 'choose':
    case 'withdraw':
    case 'decline':
    case 'deliver':
    case 'review':{
      requireThat(isId(b.id))
      const d=available(db.prepare('SELECT * FROM bos_decisions WHERE room=? AND id=?').get(r.id,b.id))
      current(d.revision===b.revision)
      // An initiation is a request. The counterparty chooses. The team
      // produces the result, the customer checks and rates it.
      let next,body={id:b.id}
      if(b.action==='choose'){
        permit(side!==d.initiator)
        current(d.state==='proposed')
        const options=JSON.parse(d.choices)
        requireThat(Number.isInteger(b.choice)&&b.choice>=0&&b.choice<options.length)
        d.choice=b.choice;next='chosen';body.text=options[b.choice]
      }else if(b.action==='withdraw'||b.action==='decline'){
        permit(b.action==='withdraw'?d.author===person:d.initiator!==side)
        current(d.state==='proposed')
        requireThat(paragraph(b.text??'',660,0))
        next=b.action==='withdraw'?'withdrawn':'declined';body.text=d.reason=b.text??''
      }else if(b.action==='deliver'){
        permit(staff)
        current(['chosen','changes'].includes(d.state))
        requireThat(paragraph(b.text,3000))
        tie(ctx,b.id,b.link)
        next='review';body.text=d.result=b.text
      }else{
        permit(client)
        current(d.state==='review')
        requireThat(typeof b.approve==='boolean'&&paragraph(b.text,900,b.approve?0:1)&&
          (!b.approve||Number.isInteger(b.rate)&&b.rate>=1&&b.rate<=5))
        if(b.approve)acceptLink(ctx,b.id,b.checked)
        next=b.approve?'accepted':'changes';body.text=d.feedback=b.text
        body.rate=d.rate=b.approve?b.rate:null
      }
      db.prepare(`UPDATE bos_decisions SET state=?,choice=?,reason=?,result=?,rate=?,feedback=?,revision=revision+1,updated=? WHERE id=?`)
        .run(next,d.choice,d.reason,d.result,d.rate,d.feedback,time(),b.id)
      emit(ctx,next,body)
      stamp(db,staff,'decision.'+next)
      return {revision:d.revision+1,state:next}
    }
    default:requireThat(false)
  }
}
