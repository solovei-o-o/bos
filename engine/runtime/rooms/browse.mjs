import {uid,time,digest,requireThat,permit,current,command,rate,isId,stamp,one,emit} from './base.mjs'
import {publicPages} from '../review-sites.mjs'

// One paired navigation surface per case. Browser credentials, field contents,
// raw clicks, media and OS input are outside this protocol. Only the list of
// explicitly saved page addresses, their order and bookmarks survive a restart.
export function browseSchema(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS bos_view_saves (
      room TEXT NOT NULL REFERENCES bos_rooms(id),seat TEXT NOT NULL,tabs TEXT NOT NULL,active INTEGER NOT NULL,
      bookmarks TEXT NOT NULL,updated TEXT NOT NULL,PRIMARY KEY(room,seat));
    CREATE TABLE IF NOT EXISTS bos_view_log (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,room TEXT NOT NULL REFERENCES bos_rooms(id),session TEXT NOT NULL,
      who TEXT NOT NULL,kind TEXT NOT NULL,created TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS bos_view_actions ON bos_view_log(room,seq DESC);
  `)
}
const map=new WeakMap()
function windows(db){
  if(!map.has(db))map.set(db,new Map())
  return map.get(db)
}
export const closeBrowser=(db,id)=>windows(db).delete(id)
const sample=['start','accounts','chart','review'].map(k=>'bos://academy/'+k)
const pages=ctx=>[...sample,...(publicPages(ctx.env.BOS_CUSTOM_URLS)??[]).filter(s=>new URL(s).origin!==ctx.env.LEADGEN_SITE_ORIGIN)]
const fingerprint=(ctx,b)=>digest(JSON.stringify([ctx.person,ctx.session,b.tab]))
const opposite=side=>side==='staff'?'client':'staff'
const allowed=ctx=>!!(ctx.staff&&!ctx.staff.mobileGrant&&
  (ctx.staff.appRole==='owner'||ctx.staff.userId===ctx.room.manager&&ctx.staff.role==='operator'))
const spot=x=>x.tabs[x.active]
const page=x=>spot(x).stack[spot(x).index]
const deck=url=>({stack:[url],index:0})
export const canBrowse=ctx=>!ctx.room.suspended&&(!ctx.staff||allowed(ctx))
const state=(ctx,x)=>ctx.side==='client'?x.guest:x.staff
const owns=(ctx,x,b)=>state(ctx,x)===fingerprint(ctx,b)
function valid(ctx){
  const {db,room}=ctx
  const x=windows(db).get(room.id)
  if(!x)return
  const now=Date.now()
  if(x.until<=now||room.suspended||x.epoch!==room.epoch||x.seat!==room.manager||x.rev!==room.lead_rev||
    x.pages!==JSON.stringify(pages(ctx))||x.phase==='active'&&(now-x.seen.client>30000||now-x.seen.staff>30000)){
    closeBrowser(db,room.id)
    return
  }
  return x
}
export function trimBrowsers(db){
  const now=Date.now()
  for(const [key,x] of windows(db))if(x.until<=now||x.phase==='active'&&Math.min(x.seen.client,x.seen.staff)<now-30000)
    windows(db).delete(key)
}
export function viewHint(ctx){
  if(ctx.staff&&!allowed(ctx))return
  const x=valid(ctx)
  if(!x||x.phase==='private'||ctx.staff&&ctx.person!==x.person)return
  if(ctx.side==='client'&&x.phase==='invited')return {phase:'invited',id:x.id,revision:x.revision,url:page(x),by:x.label,until:x.until}
  return {phase:x.phase,id:x.id,until:x.until,by:x.label,requested:x.transfer===ctx.side}
}
function readSave(ctx,all){
  const row=ctx.db.prepare('SELECT * FROM bos_view_saves WHERE room=? AND seat=?').get(ctx.room.id,ctx.person)
  if(!row)return
  const tabs=JSON.parse(row.tabs).filter(s=>all.includes(s))
  const bookmarks=JSON.parse(row.bookmarks).filter(s=>all.includes(s))
  return {tabs,bookmarks,updated:row.updated,active:Math.min(Math.max(0,tabs.length-1),row.active)}
}
function writeSave(ctx,x){
  ctx.db.prepare(`INSERT INTO bos_view_saves(room,seat,tabs,active,bookmarks,updated) VALUES(?,?,?,?,?,?)
    ON CONFLICT(room,seat) DO UPDATE SET tabs=excluded.tabs,bookmarks=excluded.bookmarks,active=excluded.active,updated=excluded.updated`)
    .run(ctx.room.id,ctx.person,JSON.stringify(x.tabs.map(t=>t.stack[t.index])),x.active,JSON.stringify(x.bookmarks),time())
}
function view(ctx,b,x){
  const isStaff=!!ctx.staff
  const now=Date.now(),all=pages(ctx)
  const saved=isStaff?readSave(ctx,all):undefined
  const base={pages:isStaff?all:undefined,saved,canStart:isStaff,now}
  if(!x||!isStaff&&x.phase==='private')return base
  if(!owns(ctx,x,b)){
    if(!isStaff&&x.phase==='invited')return {...base,offer:viewHint(ctx)}
    return {...base,busy:true,id:x.id,canStop:ctx.person===x.person||!isStaff||ctx.staff?.appRole==='owner'}
  }
  if(b.visible===true)x.seen[ctx.side]=now
  const t=spot(x)
  const shared=x.phase==='active'
  const mark=x.mark&&x.mark.until>now&&x.mark.surface===x.surface?x.mark:undefined
  const remote=opposite(ctx.side)
  return {...base,pages:all,session:{id:x.id,revision:x.revision,phase:x.phase,by:x.label,controller:x.controller,
    online:shared&&now-x.seen[remote]<7500,until:x.until,transfer:x.transfer,surface:x.surface,
    active:x.active,tabs:x.tabs.map(t=>t.stack[t.index]),url:page(x),bookmarks:isStaff?x.bookmarks:undefined,
    back:t.index>0,forward:t.index<t.stack.length-1,mark:shared?mark:undefined}}
}
const point=v=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isInteger(n)&&n>=0&&n<=1000)
function update(ctx,b,x){
  const all=pages(ctx),{db,room,person,side}=ctx
  const op=b.op,now=Date.now()
  const log=(y,kind)=>{
    db.prepare('INSERT INTO bos_view_log(room,session,who,kind,created) VALUES(?,?,?,?,?)')
      .run(room.id,y.id,person,kind,time())
    stamp(db,ctx.staff,'browse.'+kind)
  }
  const receipt=y=>({id:y.id,revision:y.revision,ok:true})
  if(op==='start'||op==='restore'){
    permit(ctx.staff);current(!x)
    trimBrowsers(db)
    requireThat(windows(db).size<192,429,'slow_down')
    const saved=readSave(ctx,all)
    if(op==='restore')current(saved?.tabs.length)
    if(op==='start')requireThat(one(b.url,all))
    const y={id:uid(),revision:1,phase:'private',controller:'staff',person,staff:fingerprint(ctx,b),
      seat:room.manager,rev:room.lead_rev,epoch:room.epoch,until:now+1800000,label:ctx.label,
      pages:JSON.stringify(all),seen:{staff:now,client:0},surface:uid(),bookmarks:saved?.bookmarks??[],
      tabs:op==='restore'?saved.tabs.map(deck):[deck(b.url)],active:op==='restore'?saved.active:0}
    log(y,op)
    windows(db).set(room.id,y)
    return receipt(y)
  }
  if(op==='forget'){
    permit(ctx.staff);current(!x)
    db.prepare('DELETE FROM bos_view_saves WHERE room=? AND seat=?').run(room.id,person)
    stamp(db,ctx.staff,'browse.forget')
    return {ok:true}
  }
  current(x&&isId(b.id)&&b.id===x.id)
  if(op==='stop'){
    permit(!!ctx.staff&&(ctx.person===x.person||ctx.staff.appRole==='owner')||side==='client'&&x.phase!=='private')
    if(x.phase!=='private')emit(ctx,'browse',{state:'closed'})
    log(x,'stop');closeBrowser(db,room.id)
    return {ok:true}
  }
  if(op==='join'||op==='decline'){
    permit(side==='client'&&x.phase==='invited')
    current(b.revision===x.revision)
    if(op==='decline'){
      emit(ctx,'browse',{state:'declined'});log(x,'decline')
      x.phase='private';x.until=now+600000
    }else{
      permit(b.consent===true&&b.url===page(x))
      current(now-x.seen.staff<30000)
      emit(ctx,'browse',{state:'joined'});log(x,'join')
      x.guest=fingerprint(ctx,b);x.phase='active';x.until=now+900000
    }
    x.revision++;x.seen.client=now
    return receipt(x)
  }
  permit(owns(ctx,x,b))
  current(x.revision===b.revision)
  // Work on a copy. Never let invalid navigation mutate the live selection.
  const y=structuredClone(x)
  y.seen[side]=now
  if(op==='invite'){
    permit(ctx.staff)
    current(x.phase==='private')
    y.phase='invited';y.until=now+180000
    emit(ctx,'browse',{state:'invited'})
  }else if(op==='save'||op==='finish'){
    permit(ctx.staff&&x.controller==='staff')
    writeSave(ctx,y)
    if(op==='finish'){
      if(x.phase!=='private')emit(ctx,'browse',{state:'closed'})
      log(x,op);closeBrowser(db,room.id)
      return {ok:true}
    }
  }else if(op==='bookmark'){
    permit(ctx.staff)
    const url=page(y),on=y.bookmarks.includes(url)
    y.bookmarks=on?y.bookmarks.filter(k=>k!==url):[url,...y.bookmarks].slice(0,16)
    writeSave(ctx,y)
  }else if(op==='pass'||op==='accept'||op==='refuse'||op==='withdraw'){
    current(x.phase==='active')
    if(op==='pass'){
      permit(side===x.controller)
      current(!x.transfer);y.transfer=opposite(side)
    }else{
      permit(op==='withdraw'?x.controller===side&&x.transfer:x.transfer===side)
      if(op==='accept'){
        permit(b.consent===true)
        y.controller=side;y.surface=uid();delete y.mark
        emit(ctx,'browse',{state:side==='client'?'given':'returned'})
      }
      delete y.transfer
    }
  }else if(op==='mark'||op==='clear'){
    permit(!!ctx.staff&&x.phase==='active')
    current(b.surface===x.surface)
    if(op==='mark'){
      requireThat(Array.isArray(b.points)&&b.points.length>0&&b.points.length<=64&&b.points.every(point))
      const anchor=b.anchor??'canvas'
      requireThat(one(anchor,['canvas','chart','heading','text','bar','steps','next']))
      y.mark={points:b.points,anchor,surface:x.surface,until:now+6000}
    }else delete y.mark
  }else{
    permit(side===x.controller)
    current(x.phase!=='invited'&&!x.transfer)
    const t=spot(y)
    if(op==='open'||op==='new'){
      requireThat(one(b.url,all))
      if(op==='new'){
        requireThat(y.tabs.length<6,409,'tab_limit')
        y.tabs.push(deck(b.url));y.active=y.tabs.length-1
      }else{
        t.stack=t.stack.slice(0,t.index+1).slice(-19).concat(b.url)
        t.index=t.stack.length-1
      }
    }else if(op==='select'||op==='close'){
      requireThat(Number.isInteger(b.index)&&b.index>=0&&b.index<y.tabs.length)
      if(op==='select')y.active=b.index
      else{
        current(y.tabs.length>1)
        y.tabs.splice(b.index,1)
        y.active=Math.min(y.active-Number(y.active>b.index),y.tabs.length-1)
      }
    }else if(op==='back'){current(t.index>0);t.index--}
    else if(op==='forward'){current(t.index<t.stack.length-1);t.index++}
    else requireThat(op==='reload')
    y.surface=uid();delete y.mark
  }
  if(!['mark','clear','reload'].includes(op))log(y,op)
  y.revision++
  windows(db).set(room.id,y)
  return receipt(y)
}
export function browse(ctx,b){
  permit(!ctx.room.suspended&&(!ctx.staff||allowed(ctx)))
  requireThat(isId(b.tab))
  const x=valid(ctx)
  if(b.op==='view')return view(ctx,b,x)
  return command(ctx,b,'browse/'+ctx.room.id,()=>{
    rate(ctx,'browse',120)
    return update(ctx,b,x)
  })
}
