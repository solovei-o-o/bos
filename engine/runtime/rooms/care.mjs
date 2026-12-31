// Manager–customer workflows. Commands are accepted only inside an already
// authorized room transaction. All balances are training journals, in cents.
import {requireThat,permit,available,current,single,paragraph,uid,time,emit,stamp,rate,one,isId,command,controls,destinations} from './base.mjs'
import {replay} from './replay.mjs'
import {createBook,account,books,overview,pending,reserved,post} from './books.mjs'
import {prices,exact,multiply,find} from './markets.mjs'

export function careSchema(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS bos_coaching(
      room TEXT PRIMARY KEY REFERENCES bos_rooms(id),main TEXT NOT NULL UNIQUE REFERENCES bos_practice_books(id),
      trial TEXT NOT NULL UNIQUE REFERENCES bos_practice_books(id),public_book TEXT,expires INTEGER NOT NULL DEFAULT 0,
      owner TEXT,epoch INTEGER,seat_revision INTEGER,revision INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS bos_care_requests(
      id TEXT PRIMARY KEY,room TEXT NOT NULL REFERENCES bos_rooms(id),kind TEXT NOT NULL,state TEXT NOT NULL,
      author TEXT NOT NULL,body TEXT NOT NULL,answer TEXT NOT NULL DEFAULT '{}',expires INTEGER,
      created TEXT NOT NULL,updated TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1);
    CREATE INDEX IF NOT EXISTS bos_care_by_room ON bos_care_requests(room,created DESC,id);
    CREATE INDEX IF NOT EXISTS bos_care_by_author ON bos_care_requests(author,kind,created DESC);
    CREATE TABLE IF NOT EXISTS bos_paper_bonds(
      id TEXT PRIMARY KEY,room TEXT NOT NULL REFERENCES bos_rooms(id),book TEXT NOT NULL REFERENCES bos_practice_books(id),
      code TEXT NOT NULL,principal INTEGER NOT NULL CHECK(principal>0),coupon INTEGER NOT NULL,
      opened INTEGER NOT NULL,matures INTEGER NOT NULL,closed INTEGER,paid INTEGER);
    CREATE INDEX IF NOT EXISTS bos_bonds_by_room ON bos_paper_bonds(room,book,opened DESC);
    CREATE TRIGGER IF NOT EXISTS bos_close_coaching AFTER UPDATE OF trading ON bos_reception
      WHEN new.trading=0 BEGIN
        UPDATE bos_coaching SET public_book=NULL,owner=NULL,expires=0,revision=revision+1 WHERE public_book IS NOT NULL;
      END;
  `)
}

const trial=ctx=>permit(ctx.db.prepare('SELECT trading FROM bos_reception WHERE singleton=1').get().trading)
const record=ctx=>ctx.db.prepare('SELECT * FROM bos_coaching WHERE room=?').get(ctx.room.id)
const active=(ctx,row)=>!!row?.public_book&&row.expires>Date.now()&&row.owner===ctx.room.manager&&
  ctx.room.epoch===row.epoch&&ctx.room.lead_rev===row.seat_revision
const client=ctx=>{permit(!ctx.staff&&ctx.side==='client')}
const adviser=ctx=>{
  permit(ctx.staff&&!ctx.staff.mobileGrant&&(controls(ctx)||ctx.staff.userId===ctx.room.manager))
}
const bank=(ctx,row,which)=>{
  requireThat(row&&one(which,['main','trial']))
  return account({...ctx,person:'guest/'+ctx.room.id},row[which])
}
const bondTerms=[{code:'SIM-30',days:30,bps:350},{code:'SIM-90',days:90,bps:480},{code:'SIM-365',days:365,bps:510}]

export function enrol(ctx){
  client(ctx);trial(ctx)
  const row=record(ctx)
  if(row)return {ok:true}
  const previous=books(ctx)
  function make(name,opening){
    for(let k=1;k<=21;k++){
      const label=name+(k>1?' '+k:'')
      if(!previous.some(b=>b.label.toLowerCase()===label.toLowerCase()))
        return createBook(ctx,{paper:true,label,opening}).id
    }
    requireThat(false)
  }
  const main=previous[0]?.id??make('Main · DEMO',0),virtual=make('Virtual · DEMO',1_000_000)
  ctx.db.prepare('INSERT INTO bos_coaching(room,main,trial) VALUES(?,?,?)').run(ctx.room.id,main,virtual)
  return {ok:true}
}
const valid='(expires IS NULL OR expires>?)'
function requestView(row){
  const {body,answer,expires,state,...rest}=row
  return {...rest,body:JSON.parse(body),answer:JSON.parse(answer),expires,state:(state==='open'||state==='started')&&expires&&expires<=Date.now()?'expired':state}
}
export function attention(ctx){
  const {db,room,staff}=ctx
  if(room.suspended)return {}
  const result=db.prepare(`SELECT count(*) n FROM bos_care_requests WHERE room=? AND ${valid} AND
    ${staff?"((kind IN ('deposit','withdraw') AND state='open') OR (kind IN ('exercise','verify') AND state='sent'))":
     "(kind IN ('verify','guide','exercise') AND state IN ('open','started'))"}`).get(room.id,Date.now())
  if(staff)return {count:result.n}
  const first=db.prepare(`SELECT id,body,revision,expires FROM bos_care_requests
    WHERE room=? AND kind='guide' AND state='open' AND ${valid} ORDER BY created,id LIMIT 1`).get(room.id,Date.now())
  return {count:result.n,guide:first?{...first,body:JSON.parse(first.body)}:undefined}
}
function details(ctx,b){
  const {db,room,staff}=ctx
  if(staff)adviser(ctx)
  const now=Date.now(),r=record(ctx)
  const ready=!!db.prepare('SELECT trading FROM bos_reception WHERE singleton=1').get().trading
  const shared=ready&&active(ctx,r)&&(!staff||room.manager===staff.userId||!room.manager&&staff.appRole==='owner')?r.public_book:null
  const permitted=ready&&r?(staff?(shared?[shared]:[]):['main','trial']):[]
  const accounts=permitted.map(which=>{
    const book=bank(ctx,r,which),summary=overview(db,book,prices(db,book),now)
    const bonds=db.prepare('SELECT id,code,principal,coupon,opened,matures,closed,paid FROM bos_paper_bonds WHERE room=? AND book=? ORDER BY opened DESC LIMIT 80').all(room.id,book.id)
    const invested=db.prepare('SELECT coalesce(sum(principal),0) n FROM bos_paper_bonds WHERE room=? AND book=? AND closed IS NULL').get(room.id,book.id).n
    return {which,id:staff?undefined:book.id,cash:book.cash,revision:book.revision,holdings:summary.holdings,totals:summary.totals,
      openOrders:summary.orders.filter(o=>o.status==='open').map(({symbol,side,units,price,kind})=>({symbol,side,units,price,kind})),
      invested,bonds}
  })
  const fields='id,kind,state,body,answer,expires,revision,created,updated'
  const filter=b.before!==undefined
  if(filter)requireThat(isId(b.before))
  const cursor=filter?available(db.prepare('SELECT created FROM bos_care_requests WHERE id=? AND room=?').get(b.before,room.id)):null
  const items=db.prepare('SELECT '+fields+' FROM bos_care_requests WHERE room=?'+(filter?' AND (created,id)<(?,?)':'')+
    ' ORDER BY created DESC,id DESC LIMIT 26').all(room.id,...(cursor?[cursor.created,b.before]:[]))
  const more=items.length>25
  if(more)items.pop()
  const queue=filter?[]:db.prepare(`SELECT ${fields} FROM bos_care_requests WHERE room=? AND state IN ('open','sent','started') AND ${valid}
    ORDER BY created DESC,id DESC LIMIT 40`).all(room.id,now)
  return {paper:true,ready,now,seatRevision:room.lead_rev,accounts,terms:bondTerms,shared,until:shared?r.expires:null,enrolled:!!r,
    revision:r?.revision??0,canCheck:controls(ctx),requests:items.map(requestView),pending:queue.map(requestView),more}
}

function open(ctx,b){
  const {db,room,person}=ctx
  const kind=b.op,now=Date.now()
  const count=db.prepare(`SELECT count(*) n FROM bos_care_requests WHERE room=? AND kind=? AND state IN ('open','sent','started') AND ${valid}`)
    .get(room.id,kind,now).n
  requireThat(count<(kind==='guide'?3:kind==='verify'?1:5),409,'request_limit')
  let body,expires=null
  if(kind==='guide'||kind==='exercise'||kind==='verify'){
    adviser(ctx)
    requireThat(single(b.title,80)&&paragraph(b.text,760))
    body={title:b.title,text:b.text}
    if(kind!=='verify'){
      requireThat([900,3600,14400,86400].includes(b.ttl))
      requireThat(db.prepare("SELECT count(*) n FROM bos_care_requests WHERE author=? AND kind IN ('guide','exercise') AND created>?")
        .get(person,new Date(now-3600000).toISOString()).n<30,429,'slow_down')
      expires=now+b.ttl*1000
      if(kind==='guide'){
        requireThat(one(b.target,destinations)&&single(b.button,46))
        if(destinations.indexOf(b.target)>3)trial(ctx)
        body={...body,target:b.target,button:b.button}
      }else{
        trial(ctx)
        body={...body,target:'lab',symbol:find(b.symbol).id}
      }
    }
  }else{
    client(ctx);trial(ctx)
    requireThat(one(kind,['withdraw','deposit'])&&b.paper===true&&b.confirm===true&&
      one(b.channel,['bank','crypto'])&&exact(b.cents,100_000_000))
    const book=bank(ctx,record(ctx),'main')
    current(book.revision===b.revision)
    if(kind==='withdraw')requireThat(book.cash-b.cents>=reserved(pending(db,book.id)),409,'not_enough_cash')
    body={cents:b.cents,channel:b.channel,paper:true}
  }
  const id=uid(),at=time()
  db.prepare(`INSERT INTO bos_care_requests(id,room,author,kind,state,body,expires,created,updated)
    VALUES(?,?,?,?,'open',?,?,?,?)`).run(id,room.id,person,kind,JSON.stringify(body),expires,at,at)
  emit(ctx,'care',{id,kind,state:'open',title:body.title})
  stamp(db,ctx.staff,'case.'+kind)
  return {id,state:'open',revision:1}
}
function change(ctx,b){
  const {db,room,staff}=ctx
  requireThat(isId(b.id))
  const row=available(db.prepare('SELECT * FROM bos_care_requests WHERE room=? AND id=?').get(room.id,b.id))
  const {kind,body,answer,state:before}=requestView(row)
  current(row.revision===b.revision&&(before==='open'||before==='sent'||before==='started'))
  let state
  if(b.op==='finish'){
    client(ctx);trial(ctx)
    current(kind==='exercise'&&before==='started')
    requireThat(b.confirm===true&&b.paper===true&&paragraph(b.comment,420,0))
    const {scores,terms}=replay({...b,symbol:body.symbol},Date.parse(row.created))
    answer.exercise={terms,scores,comment:b.comment}
    state='sent'
  }else if(b.op==='cancel'){
    permit(ctx.person===row.author)
    current(before==='open'||before==='started')
    state='cancelled'
  }else if(b.op==='respond'){
    client(ctx)
    requireThat(one(kind,['guide','exercise','verify'])&&one(b.choice,['open','dismiss','submit']))
    current(before==='open'||before==='started'&&b.choice==='dismiss')
    if(b.choice==='submit'){
      requireThat(kind==='verify'&&isId(b.file))
      const file=available(db.prepare("SELECT id,title,hash FROM bos_files WHERE id=? AND room=? AND side='client' AND author=?")
        .get(b.file,room.id,ctx.person))
      answer.file=file
      state='sent'
    }else{
      if(b.choice==='open'){
        requireThat(kind!=='verify')
        if(destinations.indexOf(body.target)>3)trial(ctx)
      }
      state=b.choice==='open'?(kind==='exercise'?'started':'opened'):'dismissed'
    }
  }else{
    adviser(ctx)
    requireThat(b.op==='review'&&one(b.choice,['approve','decline'])&&
      paragraph(b.note,460,b.choice==='approve'?0:1))
    answer.note=b.note
    state=b.choice==='approve'?'approved':'declined'
    if(kind==='exercise')current(before==='sent'&&!!answer.exercise)
    else if(kind==='verify'){
      current(before==='sent')
      available(db.prepare("SELECT id FROM bos_files WHERE id=? AND room=? AND hash=? AND side='client'")
        .get(answer.file.id,room.id,answer.file.hash))
    }else{
      permit(controls(ctx))
      requireThat(one(kind,['deposit','withdraw'])&&b.paper===true&&b.confirm===true)
      if(state==='approved'){
        trial(ctx)
        // The signed-in client fixed amount, direction and account at creation.
        // An approver cannot supply a beneficiary, address, price or account.
        const book=bank(ctx,record(ctx),'main'),delta=kind==='withdraw'?-body.cents:body.cents
        requireThat(book.cash+delta>=reserved(pending(db,book.id)),409,'not_enough_cash')
        post(db,book,{kind,delta,capital:delta,operation:row.id})
        answer.receipt=row.id
      }
    }
  }
  current(db.prepare("UPDATE bos_care_requests SET state=?,answer=?,updated=?,expires=CASE WHEN ?='sent' THEN NULL ELSE expires END,revision=revision+1 WHERE id=? AND room=? AND revision=?")
    .run(state,JSON.stringify(answer),time(),state,row.id,room.id,b.revision).changes===1)
  emit(ctx,'care',{id:row.id,kind,state,title:body.title})
  stamp(db,staff,'case.'+kind+'.'+state)
  return {id:row.id,state,revision:b.revision+1}
}
export function revokeView(ctx){
  const {db,room}=ctx
  db.prepare('UPDATE bos_coaching SET public_book=NULL,owner=NULL,expires=0,revision=revision+1 WHERE room=? AND public_book IS NOT NULL').run(room.id)
}
function consent(ctx,b){
  client(ctx)
  const {room,db}=ctx,r=record(ctx)
  requireThat(r&&r.revision===b.revision,409,'stale')
  if(b.op==='unshare')revokeView(ctx)
  else{
    trial(ctx)
    requireThat(b.confirm===true&&one(b.which,['main','trial']))
    // A transfer or role change between the consent prompt and submission
    // invalidates the prompt. The customer can see who this grants access to.
    current(b.seatRevision===room.lead_rev)
    db.prepare(`UPDATE bos_coaching SET public_book=?,owner=?,expires=?,epoch=?,seat_revision=?,revision=revision+1
      WHERE room=?`).run(b.which,room.manager,Date.now()+900000,room.epoch,room.lead_rev,room.id)
  }
  emit(ctx,'care',{kind:b.op})
  return {ok:true}
}
function bond(ctx,b){
  client(ctx);trial(ctx)
  const {room,db}=ctx,book=bank(ctx,record(ctx),b.which)
  requireThat(b.paper===true&&b.confirm===true)
  current(book.revision===b.revision)
  const now=Date.now()
  if(b.op==='subscribe'){
    const term=available(bondTerms.find(t=>t.code===b.code))
    requireThat(exact(b.cents,100_000_000,10000)&&b.cents%10000===0)
    requireThat(book.cash-b.cents>=reserved(pending(db,book.id)),409,'not_enough_cash')
    const id=uid(),coupon=multiply(b.cents,term.days*term.bps,3650000)
    db.prepare('INSERT INTO bos_paper_bonds(id,room,book,code,principal,coupon,opened,matures) VALUES(?,?,?,?,?,?,?,?)')
      .run(id,room.id,book.id,term.code,b.cents,coupon,now,now+term.days*86400000)
    post(db,book,{kind:'subscribe',operation:id,delta:-b.cents,capital:-b.cents})
    return {id}
  }
  requireThat(b.op==='redeem'&&isId(b.id))
  const pos=available(db.prepare('SELECT * FROM bos_paper_bonds WHERE id=? AND room=? AND book=?').get(b.id,room.id,book.id))
  current(!pos.closed)
  const gain=pos.matures<=now?pos.coupon:0,delta=pos.principal+gain
  db.prepare('UPDATE bos_paper_bonds SET closed=?,paid=? WHERE id=?').run(now,delta,pos.id)
  post(db,book,{kind:'redeem',delta,capital:pos.principal,gain})
  return {id:pos.id}
}
export function care(ctx,b){
  permit(!ctx.room.suspended)
  if(ctx.staff)adviser(ctx)
  if(b.op==='view')return details(ctx,b)
  if(b.op==='replay'){
    client(ctx);trial(ctx)
    rate(ctx,'replay',75)
    const row=b.id===undefined?null:available(isId(b.id)&&ctx.db.prepare("SELECT * FROM bos_care_requests WHERE room=? AND id=? AND kind='exercise'")
      .get(ctx.room.id,b.id))
    if(row)current(requestView(row).state==='started')
    // The same exercise always sees the same 83 completed bars.
    return replay(row?{...b,symbol:JSON.parse(row.body).symbol}:b,row?Date.parse(row.created):Date.UTC(2026,9,18,19,51))
  }
  return command(ctx,b,'care/'+ctx.room.id,()=>{
    rate(ctx,'care',54)
    switch(b.op){
      case 'enrol':return enrol(ctx)
      case 'share':case 'unshare':return consent(ctx,b)
      case 'guide':case 'exercise':case 'verify':case 'withdraw':case 'deposit':return open(ctx,b)
      case 'finish':case 'cancel':case 'respond':case 'review':return change(ctx,b)
      case 'subscribe':case 'redeem':return bond(ctx,b)
      default:requireThat(false)
    }
  })
}
