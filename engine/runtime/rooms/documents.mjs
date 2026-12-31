import {readDocument} from './integrity.mjs'
import {generateKeyPairSync,sign} from 'node:crypto'
import {uid,time,isId,single,paragraph,requireThat,current,permit,available,digest,emit,rate,stamp} from './base.mjs'
import {publicSettings} from './reception.mjs'

const findAttachment=(ctx,id)=>id===null?null:available(isId(id)&&ctx.db.prepare(
  'SELECT id,title,hash,pages FROM bos_files WHERE room=? AND id=?').get(ctx.room.id,id))
const draft=ctx=>ctx.db.prepare(
  'SELECT title,body,revision,file,updated FROM bos_doc_drafts WHERE room=? AND owner=?').get(ctx.room.id,ctx.person)
const pending=ctx=>ctx.db.prepare("SELECT id FROM bos_documents_issued WHERE room=? AND status='pending'").get(ctx.room.id)?.id??null
const frozen=(ctx,d)=>({company:publicSettings(ctx,true).company,customer:ctx.room.name,
  title:d.title,body:d.body,attachment:findAttachment(ctx,d.file),issuer:ctx.label})
const preview=(ctx,d)=>digest(JSON.stringify(frozen(ctx,d)))
const format='bos.acknowledgement.v1'
function getSeal(db){
  const found=db.prepare('SELECT verify_key,signing_key FROM bos_seal WHERE singleton=1').get()
  if(found)return found
  const keys=generateKeyPairSync('ml-dsa-65',{
    privateKeyEncoding:{format:'pem',type:'pkcs8'},publicKeyEncoding:{format:'pem',type:'spki'}})
  db.prepare('INSERT INTO bos_seal VALUES(1,?,?)').run(keys.publicKey,keys.privateKey)
  return {verify_key:keys.publicKey,signing_key:keys.privateKey}
}
const isStroke=path=>Array.isArray(path)&&path.length>=2&&path.length<=640&&
  path.every(p=>Array.isArray(p)&&p.length===2&&p.every(val=>Number.isInteger(val)&&val>=0&&val<=1000))
export function receipts(ctx){
  const {db,room,staff}=ctx
  const d=staff?draft(ctx):null
  const key=db.prepare('SELECT verify_key FROM bos_seal WHERE singleton=1').get()
  const files=db.prepare(`SELECT id,side,label,created,title,bytes,hash,pages FROM bos_files WHERE room=? ORDER BY created DESC`).all(room.id)
  const documents=db.prepare(`SELECT id,revision,issued,hash,status,
    json_extract(content,'$.title') title,json_extract(receipt,'$.payload.at') signedAt
    FROM bos_documents_issued WHERE room=? ORDER BY revision DESC LIMIT 100`).all(room.id)
  return {files,documents,draft:d?{...d,preview:preview(ctx,d)}:undefined,seal:key?digest(key.verify_key):undefined}
}
export function openDocument(ctx,b){
  requireThat(isId(b.id))
  const row=available(ctx.db.prepare(`SELECT id,revision,issued,content,hash,status,receipt
    FROM bos_documents_issued WHERE room=? AND id=?`).get(ctx.room.id,b.id))
  const checked=readDocument(ctx.db,{...row,room:ctx.room.id})
  current(checked)
  return {...row,...checked}
}
export function documentAction(ctx,b){
  const {db,room,staff,person}=ctx
  rate(ctx,'document',24)
  switch(b.action){
    case 'draft':{
      permit(staff)
      requireThat(single(b.title,142)&&paragraph(b.body,24000)&&b.body.length>=8)
      const file=findAttachment(ctx,b.file??null)
      current(b.revision===(draft(ctx)?.revision??0))
      db.prepare(`INSERT INTO bos_doc_drafts VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(room,owner) DO UPDATE SET revision=excluded.revision,title=excluded.title,body=excluded.body,
          file=excluded.file,updated=excluded.updated`)
        .run(room.id,person,b.revision+1,b.title,b.body,file?.id??null,time())
      return {revision:b.revision+1,preview:preview(ctx,draft(ctx))}
    }
    case 'issue':{
      permit(staff)
      const d=available(draft(ctx))
      requireThat(b.confirm===true)
      current(d.revision===b.revision&&preview(ctx,d)===b.preview&&pending(ctx)===b.replace)
      const at=time(),id=uid(),rev=db.prepare('SELECT coalesce(max(revision),0)+1 rev FROM bos_documents_issued WHERE room=?').get(room.id).rev
      if(b.replace){
        current(db.prepare("UPDATE bos_documents_issued SET status='superseded' WHERE room=? AND id=? AND status='pending' AND receipt IS NULL")
          .run(room.id,b.replace).changes===1)
        emit(ctx,'superseded',{id:b.replace})
      }
      const content=JSON.stringify({...frozen(ctx,d),document:id,revision:rev,issued:at}),hash=digest(content)
      db.prepare("INSERT INTO bos_documents_issued VALUES(?,?,?,?,?,?,?,'pending',NULL)").run(id,room.id,rev,person,at,content,hash)
      db.prepare('DELETE FROM bos_doc_drafts WHERE room=? AND owner=?').run(room.id,person)
      getSeal(db)
      emit(ctx,'issued',{id,title:d.title,revision:rev,hash})
      stamp(db,staff,'document.issue')
      return {id,hash,revision:rev}
    }
    case 'returnDocument':
    case 'sign':{
      permit(ctx.side==='client'&&!staff)
      const doc=openDocument(ctx,b)
      current(doc.status==='pending'&&doc.hash===b.hash&&doc.revision===b.revision)
      if(b.action==='returnDocument'){
        requireThat(paragraph(b.text,660))
        db.prepare("UPDATE bos_documents_issued SET status='returned' WHERE room=? AND id=?").run(room.id,b.id)
        emit(ctx,'returned',{id:b.id,title:doc.content.title,text:b.text})
        return {id:b.id}
      }
      requireThat(single(b.name,112,2)&&b.consent===true&&b.confirm===true&&
        (doc.content.attachment?.hash??null)===(b.attachmentHash??null))
      const strokes=b.strokes??[]
      requireThat(Array.isArray(strokes)&&strokes.length<=36&&strokes.every(isStroke)&&strokes.flat().length<=1800)
      const payload={format,document:doc.id,revision:doc.revision,hash:doc.hash,attachmentHash:b.attachmentHash??null,
        signedBy:b.name,strokes,at:time(),consent:'read-and-accept-v1',channel:'customer-session'}
      // bOS authenticates the record of the customer's confirmation. The
      // installation key is never presented as the customer's signing key.
      const {signing_key,verify_key}=getSeal(db)
      const signature=sign(null,Buffer.from(JSON.stringify(payload)),signing_key).toString('base64')
      const receipt={algorithm:'ML-DSA-65',payload,signature,publicKey:verify_key}
      current(db.prepare(`UPDATE bos_documents_issued SET status='signed',receipt=?
        WHERE room=? AND id=? AND status='pending' AND receipt IS NULL`).run(JSON.stringify(receipt),room.id,b.id).changes===1)
      emit(ctx,'signed',{id:b.id,title:doc.content.title,revision:doc.revision,hash:doc.hash})
      return {id:b.id}
    }
    default:requireThat(false)
  }
}
