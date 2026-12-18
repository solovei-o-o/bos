import {requireRoom} from './room-access.ts'
import {signalChat} from './chat-events.ts'
import {createHash} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {z} from 'zod'
import {maxFileBytes,types} from '../../lib/messenger.ts'
import {type StoredFile} from '../chat-key.ts'
import {sendMessage} from '../core-comms.ts'
import {privateHeaders} from '../identity.ts'
import {fail,input,invalid,json,parse,sha,unavailable,type Team,type TeamEnv} from './access.ts'
import {chatSQL,destination,revision} from './messenger-feed.ts'
import {mentionSchema} from './mentions.ts'
import {sendRoom} from './messages.ts'

const extensions:Record<typeof types[number],RegExp>={
  'image/jpeg':/\.jpe?g$/iu,'image/png':/\.png$/iu,'image/webp':/\.webp$/iu,
  'application/pdf':/\.pdf$/iu,'text/plain':/\.txt$/iu,'text/csv':/\.csv$/iu,
  'audio/webm':/\.webm$/iu,'audio/mp4':/\.(m4a|mp4)$/iu,'audio/ogg':/\.(ogg|oga)$/iu,
}
const upload=z.object({
  to:destination,id:z.uuid(),mentions:mentionSchema,body:z.string().trim().max(8000).refine(v=>!/\p{Cc}/u.test(v.replace(/[\n\r\t]/g,''))),
  reply:z.guid().nullable(),version:revision,
  type:z.enum(types),name:z.string().normalize('NFC').trim().min(1).max(140)
    .refine(v=>!v.startsWith('.')&&!/[\\/<>:"|?*\p{Cc}\p{Cf}]/u.test(v)),
  data:z.string().min(4).max(Math.ceil(maxFileBytes/3)*4),
}).strict()
export function checked(p:Pick<z.infer<typeof upload>,'name'|'data'|'type'>){
  if(!extensions[p.type].test(p.name)||p.data.length%4||/[^a-zA-Z0-9+/=]/u.test(p.data))throw invalid()
  const b=Buffer.from(p.data,'base64')
  if(!b.length||b.length>maxFileBytes||b.toString('base64')!==p.data)throw invalid()
  const match=(tag:string,offset=0)=>b.subarray(offset,offset+tag.length).toString('latin1')===tag
  const good=()=>{
    switch(p.type){
      case 'image/jpeg':return match('\xff\xd8\xff')&&match('\xff\xd9',b.length-2)
      case 'image/png':return match('\x89PNG\r\n\x1a\n')&&match('IHDR',12)&&match('IEND',b.length-8)
      case 'image/webp':return match('RIFF')&&match('WEBP',8)&&match('VP8',12)
      case 'audio/ogg':return match('OggS')&&b.subarray(0,100).includes('OpusHead')
      case 'audio/webm':return match('\x1a\x45\xdf\xa3')&&b.subarray(0,100).includes('webm')
      case 'audio/mp4':return match('ftyp',4)
      case 'application/pdf':return match('%PDF-')&&b.subarray(-1024).includes('%%EOF')
      case 'text/plain':case 'text/csv':
        try{return !/\p{Cc}/u.test(new TextDecoder('utf-8',{fatal:true}).decode(b).replace(/[\n\r\t]/g,''))}
        catch{return false}
    }
  }
  if(!good())throw invalid()
  return b
}
const download=z.object({kind:z.enum(['room','dm']),id:z.guid()}).strict()
const folder=(t:Team)=>'team-chat/'+sha(t.workspace)+'/'

// Authorization comes from a current, visible message. Neither the client
// nor an HTML link can name or reuse a storage key.
export async function chatFile(req:Request,t:Team,env:TeamEnv){
  const bucket=env.BUCKET
  if(!bucket)throw fail(503,'chat_file','Сховище тимчасово недоступне.')
  if(req.method==='GET'){
    const q=parse(download,Object.fromEntries(new URL(req.url).searchParams))
    const check=()=>chatSQL(t)(' SELECT attachment FROM lines WHERE kind=? AND id=?',[q.kind,q.id]).first<string>('attachment')
    const raw=await check()
    if(!raw)throw unavailable()
    const file=JSON.parse(raw) as StoredFile
    if(!file.key.startsWith(folder(t)))throw unavailable()
    const object=await bucket.get(file.key)
    if(!object||object.size!==file.size||raw!==await check())throw unavailable()
    await t.validate()
    return new Response(object.body,{headers:{...privateHeaders,
      'Content-Type':file.type,'Content-Length':String(file.size),
      'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.name).replace(/['()*]/gu,c=>'%'+c.charCodeAt(0).toString(16)),
      'Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"}})
  }
  const p=await input(req,upload)
  if(p.mentions?.length&&!('room' in p.to))throw invalid()
  if('room' in p.to&&p.body.length>4000)throw invalid()
  if('room' in p.to)requireRoom(t,p.to.room,true)
  const accessible=await chatSQL(t,p.to)(' SELECT 1 FROM allowed WHERE ? IS NULL OR EXISTS(SELECT 1 FROM lines WHERE id=?)',[p.reply,p.reply]).first()
  if(!accessible)throw unavailable()
  const bytes=checked(p)
  const key=folder(t)+crypto.randomUUID()
  const file:StoredFile={name:p.name,type:p.type,size:bytes.length,hash:createHash('sha256').update(bytes).digest('hex'),key}
  await t.validate()
  await bucket.put(key,bytes,{httpMetadata:{contentType:'application/octet-stream'}})
  let retain=false
  try{
    const result='room' in p.to?
      await sendRoom(t,p.to.room,{id:p.id,mentions:p.mentions,reply:p.reply,body:p.body,draftVersion:p.version},file):
      await sendMessage(t.db,t.actor,{action:'send',kind:'chat',recipientId:p.to.peer,recipientRevision:p.to.revision,
        requestId:p.id,body:p.body,reply:p.reply??undefined,draftVersion:p.version},file)
    retain=!result.replayed
    await t.validate()
    if(retain)await signalChat(env.ASTRA_CHAT,t.actor,p.to)
    return json(result)
  }finally{
    // If the database commit was acknowledged late, keep the one object
    // referenced by that message. Every replay uses a separate random key.
    if(!retain){
      const table='room' in p.to?'lg_team_messages':'lg_core_comms_messages'
      const guard='room' in p.to?'id=?':'request_id=?'
      const linked=await t.db.prepare(`SELECT 1 FROM ${table} WHERE workspace_id=? AND ${guard} AND attachment=?`)
        .bind(t.workspace,p.id,JSON.stringify(file)).first().catch(()=>true)
      if(!linked)await bucket.delete(key)
    }
  }
}
