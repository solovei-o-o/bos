import {assistantAccess} from '../runtime/work/events.mjs'
import {Buffer} from 'node:buffer'
import {randomBytes,createDecipheriv,createCipheriv} from 'node:crypto'
import {containsCredential,resolveSiteActor} from '../runtime/core.mjs'
import {catalogue} from '../runtime/lab/files.mjs'
import {review,safeText,hash} from '../runtime/lab/changes.mjs'
import {logOperation} from '../runtime/suite.mjs'
import {rate,requireThat,permit} from '../runtime/rooms/base.mjs'
import installed from 'bos:files'

const files=Object.fromEntries(Object.entries(catalogue).filter(([id])=>Object.hasOwn(installed,id)))
const release=hash(JSON.stringify(installed))
// Finance may propose changes to the four ledger views only. In particular
// the catalogue key "finance" is server code and must never be exposed here.
const views=Object.fromEntries(Object.entries(files).filter(([id,path])=>
  ['liquidity','payments','reports','core'].includes(id)&&path.startsWith('app/components/team/ledger/')))
const assistantViews=Object.fromEntries(Object.entries(files).filter(([id])=>
  ['chat','agent','layout','space','playback'].includes(id)||Object.hasOwn(views,id)))
const revision=set=>hash(JSON.stringify(Object.keys(set).map(id=>[id,installed[id]])))
const viewsRelease=revision(views),assistantRelease=revision(assistantViews)
// Stage a separate, encrypted snapshot. Never accept a path from a model,
// execute proposed code, install a package or give the Worker a Git token.
export async function development(req,{env,context}){
  const actor=await resolveSiteActor(req,env)
  const owner=actor.appRole==='owner'&&context.p.role==='owner'
  const assistant=assistantAccess(env,actor)
  permit(owner||assistant||(actor.appRole==='finance'&&context.p.role==='finance'))
  await actor.validate(env.DB)
  const db=env.DB.handle,seat=context.p.id
  const allowed=owner?files:assistant?assistantViews:views
  if(req.method==='GET')return Response.json({files:allowed,release:owner?release:assistant?assistantRelease:viewsRelease,server:true})
  permit(req.method==='POST')
  rate({db,person:seat},'dev.review',60)
  const b=await req.json()
  requireThat(b&&typeof b.file==='string')
  permit(Object.hasOwn(allowed,b.file))
  const {file}=b,path=allowed[file],text=installed[file]
  requireThat(safeText(text)&&!containsCredential(text),422,'privacy')
  const base=hash(path+'\n'+text),snapshot={id:file,path,text,receipt:base}
  const key=Buffer.from(context.key('draft/'+seat+'/'+file),'hex')
  const old=db.prepare('SELECT stamp,box FROM bos_edge_draft WHERE seat=? AND file=?').get(seat,file)
  if(b.action==='source'){
    let draft=null
    if(old){
      const saved=Buffer.from(old.box,'base64')
      const decrypt=createDecipheriv('aes-256-gcm',key,saved.subarray(0,12))
      decrypt.setAuthTag(saved.subarray(-16))
      decrypt.setAAD(Buffer.from(old.stamp))
      const value=JSON.parse(Buffer.concat([decrypt.update(saved.subarray(12,-16)),decrypt.final()]).toString())
      draft={...value,stamp:old.stamp,outdated:value.base!==base}
    }
    return Response.json({file,path,text,base,draft})
  }
  requireThat(b.base===base&&(old?.stamp??'')===b.previous,409,'stale')
  if(b.action==='discard'){
    requireThat(!!old&&b.confirm===true)
    db.transaction(()=>{
      db.prepare('DELETE FROM bos_edge_draft WHERE seat=? AND file=?').run(seat,file)
      logOperation(db,actor,'bos.development.discard.'+file)
    })()
    return Response.json({ok:true})
  }
  requireThat(['review','stage'].includes(b.action))
  let change
  try{change=review(snapshot,b.proposal)}catch(e){
    return Response.json({code:['privacy','syntax','ambiguous'].includes(e.message)?e.message:'proposal'},{status:422})
  }
  if(b.action==='review')return Response.json({preview:change.preview,receipt:change.receipt})
  requireThat(b.confirm===true&&b.receipt===change.receipt,409,'stale')
  const data={base,created:Date.now(),path,text:change.text,preview:change.preview}
  const iv=randomBytes(12),enc=createCipheriv('aes-256-gcm',key,iv)
  const stamp=hash(iv)
  enc.setAAD(Buffer.from(stamp))
  const box=Buffer.concat([iv,enc.update(Buffer.from(JSON.stringify(data))),enc.final(),enc.getAuthTag()]).toString('base64')
  db.transaction(()=>{
    db.prepare('INSERT OR REPLACE INTO bos_edge_draft VALUES(?,?,?,?)').run(seat,file,stamp,box)
    logOperation(db,actor,'bos.development.stage.'+file)
  })()
  return Response.json({draft:{...data,stamp,outdated:false}})
}
