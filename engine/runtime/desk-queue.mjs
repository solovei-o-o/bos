// Private room drafts live in the company's encrypted volume. Neither work
// events nor certificates, MCP clients or another seat receive these strings.
import {availableRoom} from './market/policy.mjs'
import {seal,unpack,containsCredential} from './core.mjs'
import {refreshDesk} from './rooms/updates.mjs'
import {words} from './desk-views.mjs'
import {digest,uid,isId,validates,one,permit,rate,requireThat} from './rooms/base.mjs'

export function installDesk(db){
  db.exec(`CREATE INDEX IF NOT EXISTS bos_desk_work ON bos_work_events(workspace,seq DESC) WHERE source!='demo';
    CREATE INDEX IF NOT EXISTS bos_desk_mine ON bos_work_events(workspace,person,identity,seq DESC) WHERE source!='demo';
    CREATE TABLE IF NOT EXISTS bos_desk_items(
    seat TEXT NOT NULL, seq INTEGER NOT NULL, id TEXT NOT NULL, state TEXT NOT NULL, box TEXT NOT NULL,
    PRIMARY KEY(seat,seq), UNIQUE(seat,id));
    CREATE INDEX IF NOT EXISTS bos_desk_open ON bos_desk_items(seat,state,seq);
    CREATE TABLE IF NOT EXISTS bos_desk_ops(
      seat TEXT NOT NULL, op TEXT NOT NULL, signature TEXT NOT NULL, seq INTEGER NOT NULL, id TEXT NOT NULL,
      PRIMARY KEY(seat,op));
    CREATE INDEX IF NOT EXISTS bos_desk_revision ON bos_desk_ops(seat,seq);`)
}
const scope=(k,id,seq,state)=>['desk/1',k,id,String(seq),state]
const record=({db,k,env},id)=>{
  const r=db.prepare('SELECT * FROM bos_desk_items WHERE seat=? AND id=?').get(k,id)
  return r&&JSON.parse(unpack(env,scope(k,id,r.seq,r.state),r.box))
}
const save=({db,k,env},item,seq)=>{
  const box=seal(env,scope(k,item.id,seq,item.status),JSON.stringify({...item,seq}))
  db.prepare('INSERT OR REPLACE INTO bos_desk_items(seat,seq,id,state,box) VALUES(?,?,?,?,?)').run(k,seq,item.id,item.status,box)
}
export function revision({db,k}){
  return db.prepare('SELECT coalesce(max(seq),0) n FROM bos_desk_ops WHERE seat=?').get(k).n
}
export function waiting({db,k}){
  return db.prepare("SELECT count(*) n FROM bos_desk_items WHERE seat=? AND state='open'").get(k).n
}
export function page(ctx,before=Number.MAX_SAFE_INTEGER,states=false,active=false){
  const {db,k,env}=ctx,limit=states?96:32
  const rows=db.prepare(`SELECT * FROM bos_desk_items WHERE seat=? AND seq<? ${active?"AND state='open'":''} ORDER BY seq DESC LIMIT ?`).all(k,before,limit+1)
  const list=rows.slice(0,limit).map(r=>{
    const v=JSON.parse(unpack(env,scope(k,r.id,r.seq,r.state),r.box))
    if(!states){
      if(['queued','processing'].includes(v.delivery)&&!ctx.worker.busy(k,v.id))v.delivery='interrupted'
      return v
    }
    const {id,seq,status,at,answered}=v
    return {id,seq,status,at,answered}
  })
  return {list,more:rows.length>limit}
}
export function receipt(ctx,d){
  const {db,k}=ctx
  requireThat(isId(d.op))
  const prior=db.prepare('SELECT * FROM bos_desk_ops WHERE seat=? AND op=?').get(k,d.op)
  if(prior){
    requireThat(prior.signature===digest(JSON.stringify(d)),409,'reused_operation')
    return {seq:prior.seq,id:prior.id,repeated:true,notified:true}
  }
}
function commit(ctx,d,id,item){
  const {db,k}=ctx,seq=revision(ctx)+1
  if(item)save(ctx,item,seq)
  db.prepare('INSERT INTO bos_desk_ops VALUES(?,?,?,?,?)').run(k,d.op,digest(JSON.stringify(d)),seq,id)
  refreshDesk(db,'private/'+k)
  return {seq,id,notified:true}
}
export function logAction(ctx,d,id){
  return ctx.db.transaction(()=>receipt(ctx,d)??commit(ctx,d,id)).immediate()
}
// Forward only the exact exchange picked by this person. Look it up again at
// execution and retry time so a forgotten message cannot be silently included.
const tag=/^(?:#bOS\/[a-z]+\n(?:#thread\/[0-9a-f-]{36}\n)?)?/
const subject=text=>tag.exec(text)[0]||'#bOS/dot\n'
function selectedTurn(ctx,q){
  if(q.replyTo===undefined)return
  requireThat(isId(q.replyTo))
  const prior=record(ctx,q.replyTo)
  requireThat(prior?.status==='answered'&&prior.via==='local'&&prior.answer&&
    subject(prior.text)===subject(q.text),409,'context_changed')
  return [{role:'user',content:prior.text.replace(tag,'')},{role:'assistant',content:prior.answer}]
}
const transitions=['ask','closeBrief','forget','retry','stop']
export function submit(ctx,d,worker){
  const {db,k,role}=ctx
  requireThat(one(d.action,transitions))
  const prior=receipt(ctx,d)
  if(prior)return prior
  rate({db,person:k},'desk',48)
  const ask=d.action==='ask'
  const draft=ask&&d.mode==='draft'
  requireThat(validates(d,ask?['action','text','context','op','replyTo','mode','route']:
    d.action==='retry'?['action','id','op','route']:['action','id','op']))
  requireThat(d.mode===undefined||draft&&worker.processor&&d.replyTo===undefined&&!d.context)
  if(ask||d.action==='retry')requireThat(d.route===worker.route,409,'compute_changed')
  let v
  if(ask){
    const text=words(d.text,3600)
    requireThat(!containsCredential(text)&&typeof d.context==='boolean')
    const room=text.split('\n',1)[0].match(/^#bOS\/([a-z]+)$/)?.[1]??'dot'
    permit(availableRoom(ctx.env,room))
    permit(['dot','team','plan','standards'].includes(room)||role==='owner'&&one(room,['finance','traffic','leads'])||
      role==='finance'&&room==='finance'||role==='buyer'&&room==='traffic'||['buyer','assistant'].includes(role)&&room==='expenses')
    v={id:uid(),text,context:d.context,status:'open',at:Date.now()}
    if(d.replyTo!==undefined)v.replyTo=d.replyTo
  }else{
    requireThat(isId(d.id))
    v=record(ctx,d.id)
    requireThat(v,404,'missing')
    if(d.action==='forget')v={id:d.id,at:v.at,status:'forgotten'}
    else{
      requireThat(v.status==='open',409,'closed')
      if(d.action==='closeBrief')v={id:d.id,at:v.at,status:'closed'}
      else if(d.action==='stop'){
        requireThat(worker.busy(k,d.id),409,'already_finished')
        v.delivery='stopped'
      }else requireThat(worker.available&&!worker.busy(k,d.id),409,'in_flight')
    }
  }
  if(v.status==='open'&&d.action!=='stop'){
    if(v.replyTo!==undefined){
      requireThat(worker.available,409,'model_unavailable')
      selectedTurn(ctx,v)
    }
    if(!draft)worker.ready(k)
    requireThat(waiting(ctx)<64||!ask,429,'too_many_open')
    v.delivery=worker.available&&!draft?'queued':'draft'
    if(v.delivery==='queued')v.processor=worker.processor
  }
  const done=db.transaction(()=>commit(ctx,d,v.id,v)).immediate()
  if(v.status!=='open'||d.action==='stop')worker.cancel(k,v.id)
  else if(worker.available&&!draft){
    // Only explicit input, the optional selected exchange and opt-in counts.
    // Plain text out. Never replay a previous draft on restart.
    let expected=done.seq
    worker.start(ctx,v,async (answer,processor)=>{
      await ctx.t.validate()
      db.transaction(()=>{
        const row=record(ctx,v.id)
        if(row?.status!=='open'||row.seq!==expected)return
        try{selectedTurn(ctx,row)}catch{answer=undefined}
        const update={...row,delivery:'interrupted'}
        if(answer&&!containsCredential(answer)){
          try{
            update.answer=words(answer,5400)
            Object.assign(update,{status:'answered',via:'local',answered:Date.now(),delivery:'done',processor})
          }catch{}
        }
        commit(ctx,{action:'complete',op:uid()},row.id,update)
      }).immediate()
    },()=>db.transaction(()=>{
      // This callback runs only when a worker slot is available. Verify the
      // exact question again and publish the start to its own private feed.
      const row=record(ctx,v.id)
      requireThat(row?.status==='open'&&row.seq===expected&&row.delivery==='queued',409,'changed')
      const turn=selectedTurn(ctx,row)
      expected=commit(ctx,{action:'begin',op:uid()},row.id,{...row,delivery:'processing'}).seq
      return turn
    }).immediate(),()=>{
      const row=record(ctx,v.id)
      requireThat(row?.status==='open'&&row.seq===expected&&row.delivery==='processing',409,'changed')
      return selectedTurn(ctx,row)
    })
  }
  return done
}
