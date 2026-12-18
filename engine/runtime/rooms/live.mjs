import {recordPresence} from './signal-cache.mjs'
import {createHmac} from 'node:crypto'
import {validates,uid,isId,digest,permit,available,requireThat,current,emit,rate,one,destinations} from './base.mjs'

// Signaling and the current aid target live only in this process. No media,
// ICE credentials, SDP or navigation trace belongs in history or a backup.
const offices=new WeakMap()
const rooms=db=>{
  if(!offices.has(db))offices.set(db,new Map())
  return offices.get(db)
}
const other=side=>side==='staff'?'client':'staff'
const binder=(ctx,b)=>digest(JSON.stringify([ctx.session,ctx.person,b.tab]))
const local=env=>['localhost','127.0.0.1'].includes(new URL(env.LEADGEN_SITE_ORIGIN).hostname)
export const mode=env=>env.BOS_TURN_URLS&&env.BOS_TURN_SECRET?'relay':local(env)?'local':'off'
function rtc(ctx,id){
  const policy=mode(ctx.env)
  if(policy==='local')return {iceServers:[],iceTransportPolicy:'all'}
  permit(policy==='relay')
  const username=(Math.floor(Date.now()/1000)+3600)+':'+digest(id+ctx.session).slice(0,25)
  const credential=createHmac('sha1',ctx.env.BOS_TURN_SECRET).update(username).digest('base64')
  return {iceTransportPolicy:'relay',iceServers:[{urls:ctx.env.BOS_TURN_URLS.split(','),username,credential}]}
}
function system(db,id){
  return {db,room:{id},person:'service',label:'bOS',side:'service'}
}
function end(ctx,obj,kind,reason){
  const x=obj[kind]
  if(!x)return
  const seconds=x.live?Math.max(0,Math.floor((Date.now()-x.live)/1000)):0
  emit(ctx,kind+'End',{id:x.id,reason,seconds})
  delete obj[kind]
}
export function stop(db,id,reason='access'){
  const obj=rooms(db).get(id)
  if(!obj)return
  for(const key of ['guide','call'])end(system(db,id),obj,key,reason)
  rooms(db).delete(id)
}
function check(db,id,now=Date.now()){
  const obj=rooms(db).get(id)
  if(!obj)return
  const row=db.prepare(`SELECT r.suspended,r.epoch,l.operator_id FROM bos_rooms r JOIN lg_leads l ON l.id=r.lead WHERE r.id=?`).get(id)
  if(!row||row.suspended||obj.manager!==row.operator_id||obj.epoch!==row.epoch){
    stop(db,id);return
  }
  for(const kind of ['call','guide']){
    const record=obj[kind]
    if(!record)continue
    const quiet=kind==='call'?22000:11500
    const gone=Object.keys(record.tabs).some(side=>record.last[side]<now-quiet)
    if(record.expires<now||gone)end(system(db,id),obj,kind,
      record.phase==='request'?'missed':gone?'disconnected':'expired')
  }
  if(!obj.call&&!obj.guide){rooms(db).delete(id);return}
  return obj
}
export function trimLive(db){
  for(const id of rooms(db).keys())check(db,id)
}
export function incomingCalls(ctx){
  const list=[]
  for(const [id,v] of rooms(ctx.db))if(rings(ctx,id))list.push({room:id,id:v.call.id,at:v.call.opened})
  return list.sort((x,y)=>x.at-y.at)
}
export function rings(ctx,id){
  const c=rooms(ctx.db).get(id)?.call
  return c?.phase==='request'&&c.starter==='client'&&c.expires>Date.now()
}
function project(ctx,b,x,kind){
  if(!x)return null
  const {side}=ctx
  const own=x.tabs[side],incoming=x.starter!==side&&x.phase==='request'
  if(own&&own!==binder(ctx,b)||!own&&!incoming)return {busy:true}
  const result={id:x.id,phase:x.phase,incoming,caller:x.caller,outgoing:x.starter===side,
    live:x.live,opened:x.opened,expires:x.expires,media:x.media}
  if(kind==='guide'){
    if(x.phase==='live'){
      result.focus=x.focus
      result.surface=x.surface
      if(side==='staff'){result.preview=x.preview;result.followed=x.followed}
    }
  }else{
    if(x.phase!=='request'){
      result.sdp=x.starter===side?x.answer:x.offer
      result.peerMuted=!!x.muted[other(side)]
      if(!x.live)result.rtc=rtc(ctx,x.id)
    }
  }
  return result
}
function packet(ctx,b,obj){
  return {call:project(ctx,b,obj?.call,'call'),guide:project(ctx,b,obj?.guide,'guide'),transport:mode(ctx.env)}
}
function validDescription(s,media,relay){
  if(typeof s!=='string'||s.length<80||s.length>50000||!s.startsWith('v=0\r\n')||s.includes('\0')||
      !/^a=fingerprint:sha-256 [A-Fa-f0-9:]{95}\r?$/m.test(s)||!/^a=ice-ufrag:/m.test(s)||!/^a=ice-pwd:/m.test(s))return false
  const lines=s.split(/\r?\n/),m=lines.filter(l=>l.startsWith('m='))
  if(m.length!==(media==='audio'?1:2)||m.filter(l=>l.startsWith('m=audio ')).length!==1||
    m.some(l=>!/^m=(audio|video) \d+ UDP\/TLS\/RTP\/SAVPF /.test(l)))return false
  return !relay||lines.some(l=>l.startsWith('a=candidate:')&&l.includes(' typ relay'))&&
    lines.every(l=>!l.startsWith('a=candidate:')||l.includes(' typ relay'))
}
// Only coarse geometry for a fixed set of navigation elements. Never accept
// DOM, text, pixels, form values or a remote command for arbitrary elements.
const hotspots=['upload','watch','chart-type','books','find-symbol','lab-play','book-terminal','file-input']
function preview(raw,surface,trading){
  if(!surface||raw===undefined)return
  requireThat(validates(raw,['blocks','narrow'])&&typeof raw.narrow==='boolean'&&Array.isArray(raw.blocks)&&raw.blocks.length<=24)
  const seen=new Set(),blocks=[]
  const names=trading?[...destinations,...hotspots]:[...destinations.slice(0,4),'upload','file-input']
  for(const v of raw.blocks){
    requireThat(Array.isArray(v)&&v.length===5&&one(v[0],names)&&!seen.has(v[0])&&
      v.slice(1).every(n=>Number.isInteger(n)&&n>=0&&n<=100)&&v[3]>0&&v[4]>0&&v[1]+v[3]<=100&&v[2]+v[4]<=100)
    seen.add(v[0]);blocks.push(v)
  }
  return {narrow:raw.narrow,blocks}
}
export function live(ctx,b){
  const {db,side,room}=ctx
  requireThat(isId(b.tab))
  permit(!room.suspended)
  const now=Date.now(),key=binder(ctx,b),kind=b.channel,op=b.action
  let obj=check(db,room.id,now)
  if(op==='pulse'){
    requireThat(typeof b.visible==='boolean')
    if(side==='client'&&b.visible&&(!room.seen||room.seen<now-6000))recordPresence(db,room.id,now)
    if(obj){
      const {guide,call}=obj
      if(call?.tabs[side]===key)call.last[side]=now
      if(guide?.tabs[side]===key){
        if(!b.visible)end(ctx,obj,'guide','paused')
        else{
          guide.last[side]=now
          if(side==='client'&&guide.phase==='live'){
            const market=!!db.prepare("SELECT trading FROM bos_reception WHERE singleton=1").get().trading
            const surface=(one(b.surface,destinations)&&(market||destinations.indexOf(b.surface)<4)||b.surface==='care')?b.surface:undefined
            guide.preview=preview(b.preview,surface,market)
            guide.surface=surface
            if(guide.focus?.anchor&&!guide.preview?.blocks.some(x=>x[0]===guide.focus.anchor))guide.focus=undefined
            if(guide.focus&&b.followed===guide.focus.id)guide.followed=b.followed
          }
        }
      }
    }
    return packet(ctx,b,obj)
  }
  requireThat(kind==='guide'||kind==='call')
  if(op==='requestLive'){
    if(kind==='guide')permit(ctx.staff)
    else{
      requireThat(mode(ctx.env)!=='off',409,'no_relay')
      requireThat(one(b.media,['audio','video']))
    }
    rate(ctx,'ring',8,180000)
    if(!obj){
      requireThat(rooms(db).size<300,429,'slow_down')
      obj={manager:room.manager,epoch:room.epoch}
      rooms(db).set(room.id,obj)
    }
    current(!obj[kind])
    // One active call per participant, including from another tab.
    if(kind==='call')for(const active of rooms(db).values())
      current(!active.call||!Object.values(active.call.people).includes(ctx.person))
    const x={id:uid(),opened:now,starter:side,caller:ctx.label,phase:'request',tabs:{[side]:key},last:{[side]:now},
      expires:now+45000,people:{[side]:ctx.person},media:kind==='call'?b.media:null,muted:{}}
    obj[kind]=x
    emit(ctx,kind+'Request',{id:x.id,media:x.media})
    return packet(ctx,b,obj)
  }
  const x=available(obj?.[kind])
  current(x.id===b.id)
  const incoming=x.starter!==side&&x.phase==='request'
  permit(x.tabs[side]===key||incoming)
  if(op==='endLive'){
    end(ctx,obj,kind,incoming?'declined':x.phase==='request'?'canceled':'ended')
  }else if(op==='acceptLive'){
    permit(incoming&&b.consent===true&&b.media===x.media)
    if(kind==='call')for(const active of rooms(db).values())
      current(!active.call||!Object.values(active.call.people).includes(ctx.person))
    x.tabs[side]=key;x.last[side]=now;x.people[side]=ctx.person
    x.phase=kind==='guide'?'live':'connecting'
    if(kind==='guide')x.live=now
    x.expires=now+(kind==='guide'?300000:40000)
    emit(ctx,kind+'Accept',{id:x.id})
  }else if(op==='focus'){
    permit(ctx.staff&&kind==='guide'&&x.phase==='live')
    requireThat(one(b.target,destinations)||b.target==='care')
    if(destinations.indexOf(b.target)>3)permit(db.prepare("SELECT trading FROM bos_reception WHERE singleton=1").get().trading)
    rate(ctx,'pointer',64)
    if(b.anchor!==undefined){
      requireThat(one(b.anchor,hotspots))
      current(x.surface===b.target&&x.preview?.blocks.some(v=>v[0]===b.anchor))
    }
    x.followed=null
    x.focus={target:b.target,id:uid(),anchor:b.anchor}
  }else if(op==='signal'){
    permit(kind==='call'&&x.phase==='connecting')
    const field=x.starter===side?'offer':'answer'
    current(!x[field]&&(field==='offer'||x.offer))
    requireThat(b.type===field&&validDescription(b.sdp,x.media,mode(ctx.env)==='relay'),422,'bad_media')
    x[field]={type:field,sdp:b.sdp}
  }else if(op==='connected'){
    permit(kind==='call'&&x.phase!=='request'&&(x.answer||x.live))
    x.ready??={}
    x.ready[side]=true
    if(!x.live&&x.ready.staff&&x.ready.client){
      x.live=now;x.phase='live';x.expires=now+3300000
      emit(system(db,room.id),'callConnected',{id:x.id,media:x.media})
      delete x.offer;delete x.answer
    }
  }else if(op==='mute'){
    permit(kind==='call'&&x.phase!=='request')
    requireThat(typeof b.muted==='boolean')
    x.muted[side]=b.muted
  }else requireThat(false)
  return packet(ctx,b,obj)
}
