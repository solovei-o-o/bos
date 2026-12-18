import {randomUUID,createHash} from 'node:crypto'
import {employee} from '../work/events.mjs'
import {permit,requireThat,validates,paragraph,current,rate} from '../rooms/base.mjs'
import {local,site} from '../instance.mjs'
import {logOperation} from '../suite.mjs'
import {deviceSeat,containsCredential} from '../core.mjs'
import {catalogue,readFile,ready,review,revision,stage} from './source.mjs'
import {lastNews,reviewNews} from './news.mjs'

const session=new WeakMap()
const known=['proposal','policy','privacy','source','syntax','ambiguous','invalid','model','locked','setup','changed','closed','unverified','signedOut','stale','install']
const safe=e=>known.includes(e?.message)?e.message:'unavailable'
const json=data=>Response.json(data,{headers:{'cache-control':'private, no-store'}})
const present=r=>r&&({id:r.id,file:r.file,phase:r.phase,model:r.model,issue:r.issue,created:r.created,
  ...(r.phase==='review'?{preview:r.change.preview,receipt:r.change.receipt}:{}),result:r.result})
const control=['admin','devops','founder_assistant','buying_head','sales_head','desk_supervisor','supervisor','shift_lead','project_manager','tech']
const notDone=j=>j&&['account','writing','checking','preparing','saving'].includes(j.phase)
const hash=s=>createHash('sha256').update(s).digest('hex')
function forget(office,j){
  if(session.get(office)!==j)return
  clearTimeout(j.timer)
  session.delete(office)
  j.cancel.abort()
  j.change=null
}

export async function development(req,instance){
  requireThat(!new URL(req.url).search,400)
  const {env,lab}=instance,db=env.DB.handle
  const t=await employee(req,env)
  const {actor}=t
  const owner=t.owner&&!!actor.email&&actor.email.toLowerCase()===env.LEADGEN_OWNER_EMAIL?.toLowerCase()
  permit(!env.BOS_LOCAL_REHEARSAL&&(owner||!t.owner&&control.includes(actor.membershipRole??actor.appRole)))
  const seat=deviceSeat(t)
  // Bind drafts to both the authorization revision and the initiating session.
  const who=hash(JSON.stringify([seat,t.revision,req.headers.get('cookie')]))
  const existing=session.get(env)
  const mine=existing?.who===who?existing:undefined
  const native=!!(owner&&lab&&local(site(instance.c.origin)))
  const available=native&&ready(lab.root)
  if(req.method==='GET'){
    const news=lastNews(env)
    let update
    if(available&&news?.verified&&!mine){
      // Only typed constants can enter this suggestion. The branch action
      // always recomputes the change against the same committed snapshot.
      try{
        const snapshot=await readFile(lab.root,'provider')
        const change=revision(snapshot,news)
        update={receipt:snapshot.receipt,preview:change.preview}
      }catch{/* up to date, modified or unrecognized source */}
    }
    await t.validate()
    return json({native,owner,available,files:available?catalogue:{},news,update,job:present(mine)})
  }
  requireThat(req.method==='POST',405)
  permit(owner)
  const input=await req.json().catch(()=>null)
  requireThat(input&&typeof input.action==='string')
  const {action}=input
  const fields=(...keys)=>requireThat(validates(input,['action',...keys]))
  const validate=async()=>{
    await t.validate()
    permit(db.prepare('SELECT 1 WHERE '+t.fence.sql).get(...t.fence.values))
  }
  const log=event=>logOperation(db,actor,'bos.review.'+event)
  if(action==='news'){
    fields('manual')
    requireThat(typeof input.manual==='boolean')
    rate({db,person:t.key},'review.news',15)
    await validate()
    const news=await reviewNews(env,input.manual,lab?.fetcher)
    await validate()
    return json({news})
  }
  permit(available)
  rate({db,person:t.key},'review.action',24)
  if(action==='discard'){
    fields('id')
    current(mine&&mine.id===input.id&&mine.phase!=='saving')
    await validate()
    current(session.get(env)===mine&&mine.phase!=='saving')
    forget(env,mine)
    log('discard')
    return json({ok:true})
  }
  if(action==='stage'){
    fields('id','receipt')
    current(mine&&mine.id===input.id&&mine.phase==='review'&&mine.change.receipt===input.receipt)
    mine.phase='saving'
    const check=async()=>{
      await validate()
      current(session.get(env)===mine&&mine.phase==='saving'&&!mine.cancel.signal.aborted)
    }
    try{
      await check()
      log('requested')
      mine.result=await stage(lab.root,mine.change,input.receipt,check)
      mine.change=null;mine.phase='done'
      log('saved')
    }catch(e){
      if(!mine.result){mine.phase='failed';mine.issue=safe(e);mine.change=null}
    }
    await validate()
    return json({job:present(mine)})
  }
  requireThat(['source','start','rules'].includes(action))
  if(action==='source')fields('file')
  else if(action==='rules'){fields('receipt');current(lastNews(env)?.verified)}
  else{
    fields('file','receipt','prompt','persistent')
    requireThat(paragraph(input.prompt,1600)&&!containsCredential(input.prompt))
    requireThat(!Object.hasOwn(input,'persistent')||typeof input.persistent==='string'&&/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(input.persistent))
  }
  const file=action==='rules'?'provider':input.file
  requireThat(typeof file==='string'&&Object.hasOwn(catalogue,file)&&!(file==='provider'&&action==='start'))
  let snapshot
  try{snapshot=await readFile(lab.root,file)}catch(e){requireThat(false,409,safe(e))}
  await validate()
  if(action==='source')return json({snapshot})
  current(input.receipt===snapshot.receipt)
  const previous=session.get(env)
  current(!notDone(previous)&&previous?.phase!=='review')
  if(previous)forget(env,previous)
  rate({db,person:t.key},'review.turn',8)
  const job={id:randomUUID(),who,created:Date.now(),file,cancel:new AbortController(),phase:'preparing'}
  const active=()=>session.get(env)===job&&!job.cancel.signal.aborted
  job.timer=setTimeout(()=>forget(env,job),15*60000)
  job.timer.unref()
  session.set(env,job)
  const guard=async()=>{await validate();current(active())}
  const phase=(name,model)=>{if(active()){job.phase=name;if(model)job.model=model}}
  const run=async()=>{
    try{
      await guard()
      if(action==='rules'){
        job.change=revision(snapshot,lastNews(env))
      }else{
        log('generate')
        const answer=await lab.run({seat,snapshot,prompt:input.prompt,persistent:input.persistent,signal:job.cancel.signal,validate:guard,phase})
        phase('checking')
        await guard()
        job.change=review(snapshot,answer)
      }
      await guard()
      phase('review')
      log('ready')
    }catch(e){
      if(active()){job.issue=safe(e);job.change=null;phase('failed')}
    }
  }
  if(action==='rules')await run()
  else void run()
  return json({job:present(job)})
}
