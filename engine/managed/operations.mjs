import {check,one,words,uuid,uid,date,Problem,exact,record} from './secure.mjs'
import {handlesTraffic} from './seats.mjs'
import {confirm} from './office.mjs'
import {load,allow,issue,commit,item,roles,ticket,participant,account} from './store.mjs'

function person(identity,role,now){
  return {id:uuid(),sub:identity.sub,name:identity.name,since:now,active:true,role,prefs:{}}
}
const actor=p=>'activity/'+p.id
export async function plan(ctx,d,now){
  const {s,p,key,identity}=ctx
  const action=d.action,id=uuid()
  if(action==='enroll'){
    check(identity.founder&&!s.seq&&!p,'denied',403)
    ctx.p=person(identity,'owner',now)
    s.people.push(ctx.p)
    for(const r of roles)issue(s,r,now)
    return {action,audience:'owner'}
  }
  if(action==='join'){
    check(!p,'occupied',409)
    const role=await ticket(s,key,d.code,now)
    check(role&&role===d.role&&s.seq>0,'expired',410)
    check(!s.people.some(m=>m.active&&m.role===role)&&s.people.length<24,'occupied',409)
    ctx.p=person(identity,role,now)
    s.people.push(ctx.p)
    delete s.invites[role]
    return {action,detail:role}
  }
  allow(p)
  if(action==='issue'||action==='cancelInvite'){
    allow(p,'owner')
    const role=one(d.role,roles)
    check((s.invites[role]?.until||0)===d.previous,'stale',409)
    if(action==='issue')issue(s,role,now)
    else delete s.invites[role]
    return {action,detail:role,audience:'owner'}
  }
  if(action==='revoke'){
    allow(p,'owner')
    const seat=participant(s,d.id)
    one(seat.role,roles)
    seat.active=false
    delete seat.prefs
    delete seat.sub
    return {action,audience:'owner',target:seat.id,detail:seat.role}
  }
  if(action==='settings'){
    const prefs=exact(d.prefs,['language','quiet','sound','vibrate','compact','contrast','time','motion','start','name','skin','color'])
    for(const k of ['quiet','sound','vibrate','compact','contrast','motion'])if(k in prefs)check(typeof prefs[k]==='boolean')
    if('language' in prefs)one(prefs.language,['uk','ru','en','he'])
    if('time' in prefs)check(/^([01]\d|2[0-3]):[0-5]\d$/.test(prefs.time))
    if('start' in prefs)one(prefs.start,['dot','chat','tasks','costs','space'])
    if('skin' in prefs)one(prefs.skin,['lynx','nova','orbit'])
    if('color' in prefs)one(prefs.color,['violet','mint','ice','rose','sun'])
    if('name' in prefs)p.name=words(prefs.name,42)
    p.prefs={...p.prefs,...prefs}
    return {action,audience:'private/'+p.id}
  }
  if(action==='launch'){
    const detail=one(d.app,['aio','adspower'])
    return {action,detail,audience:actor(p)}
  }
  // Business records are created by the same service used by the full desk.
  // A disconnected gateway must never acknowledge a second, local write.
  if(['task','cost','message'].includes(action)){
    check(ctx.office,'service',503)
    return {action,audience:'private/'+p.id}
  }
  if(action==='ask'){
    const object={id,author:p.id,at:now,text:words(d.text,3600),status:'open',context:!!d.context}
    return {object,kind:'brief',scope:p.id,action,active:true,audience:'private/'+p.id}
  }
  if(['reply','paste','closeBrief','rate','forget'].includes(action)){
    const q=await item(ctx,d.id,'brief')
    check(q.author===p.id,'denied',403)
    if(action==='forget'){
      return {object:{id:q.id,author:p.id,at:q.at,status:'forgotten'},kind:'brief',scope:p.id,action,audience:'private/'+p.id}
    }
    if(action==='rate'){
      check(q.status==='answered','stale',409)
      q.rating=one(d.rating,[1,-1,0])
    }else{
      check(q.status==='open','stale',409)
      q.status=action==='closeBrief'?'closed':'answered'
      if(q.status==='answered'){
        q.answer=words(d.answer,5400)
        q.answered=now
        q.via=action==='paste'?'manual':ctx.transport
        if(d.proposal){
          const pr=exact(d.proposal,['type','title','due','priority'])
          q.proposal={type:one(pr.type,['task','message','cost']),title:words(pr.title,155),due:date(pr.due),priority:one(pr.priority||'normal',['urgent','focus','normal'])}
        }
      }
    }
    return {object:q,kind:'brief',scope:p.id,action,audience:'private/'+p.id}
  }
  throw new Problem('denied',403)
}
export async function mutate(base,d,transport='web'){
  check(record(d)&&base.identity,'signin',401)
  const {db,key,identity}=base
  const op=await key.tag('receipt key',identity.sub,uid(d.op))
  if(transport!=='web')check(d.action==='reply','denied',403)
  else check(d.action!=='reply','denied',403)
  for(let n=0;n<3;n++){
    const s=await load(db,key)
    const ctx={...base,s,p:account(s,identity),transport}
    if(!ctx.p&&!['enroll','join'].includes(d.action))throw new Problem('membership',403)
    if(ctx.p&&await db.prepare('SELECT seq FROM bos_change WHERE op=?').bind(op).first())return {seq:s.seq,repeated:true}
    if(d.action==='launch')check(handlesTraffic(ctx.p?.role),'denied',403)
    const now=Date.now()
    const change=await plan(ctx,d,now)
    if(d.brief!==undefined){
      check(['task','cost','message'].includes(d.action))
      const q=await item(ctx,d.brief,'brief')
      check(q.author===ctx.p.id&&q.status==='answered'&&q.proposal?.type===d.action&&!q.applied,'stale',409)
      // Keep the reference on the private question. Collaborators do not
      // receive its id, prompt, context or model response.
      change.brief={...q,applied:{at:now}}
    }
    if(['task','message','cost'].includes(d.action)){
      change.target=await confirm(ctx,d)
      if(change.brief)change.brief.applied.id=change.target
    }
    let receipt
    try{receipt=await commit(ctx,change,op,now)}catch(error){
      if(error.message!=='stale'||n===2)throw error
      continue
    }
    // A slow reader, expired grant or failed notification must never cause a
    // second write. The D1 batch has committed at this point, including s.seq.
    // Send the signed membership change even when no browser is open.
    if(ctx.office&&['ask','reply','paste','closeBrief','rate','forget','join','revoke','enroll'].includes(change.action)){
      const notice={type:change.action,seq:receipt.seq,at:now}
      const hint=async()=>ctx.office({...ctx,notice},'/api/bos/activity-sync',{op:'changed',seq:receipt.seq})
      const work=hint().catch(()=>{})
      try{if(ctx.defer)ctx.defer(work);else await work}catch{}
      if(change.action==='ask')receipt.notified=true
    }
    return receipt
  }
}
