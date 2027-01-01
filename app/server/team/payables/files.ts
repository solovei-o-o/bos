import {sha256Hex} from '../../sha256.ts'
import {z} from 'zod'
import {maxFileBytes} from '../../../lib/messenger.ts'
import {formats,kinds,type Support} from '../../../lib/payables.ts'
import {privateHeaders} from '../../identity.ts'
import {checked} from '../messenger-file.ts'
import {audit,conflict,fail,forbidden,input,json,now,parse,unavailable,type Team,type TeamEnv} from '../access.ts'
import {seal,unseal} from '../sealed.ts'
import {sign,decrypt,encrypt} from './private.ts'

const key={request:z.uuid(),id:z.uuid()}
const add=z.object({...key,type:z.enum(formats),kind:z.enum(kinds),data:z.string().min(4).max(Math.ceil(maxFileBytes/3)*4),
  name:z.string().normalize('NFC').trim().min(1).max(134).refine(v=>!v.startsWith('.')&&!/[\\/<>:"|?*\p{Cc}\p{Cf}]/u.test(v))}).strict()
const lookup=z.object(key).strict()
type FileRow={author:string;id:string;kind:Support['kind'];stamp:string;location:string;digest:string;metadata:string;created_at:string}
const folder=(t:Team)=>'ap/v1/'+sign(t,'bucket',t.workspace)+'/'
const scope=(t:Team,req:string,id:string,stamp:string)=>['finance/file',t.workspace,req,id,stamp]
const source=(t:Team,id:string)=>t.db.prepare(`SELECT 1 FROM lg_team_requests r WHERE r.workspace_id=? AND r.id=?
  AND r.state='approved' AND (?=1 OR r.member_id=?) AND ${t.fence.sql}`).bind(t.workspace,id,+t.finance,t.key,...t.fence.values)
function describe(t:Team,id:string,r:FileRow){
  return decrypt<Support>(t,'document',[id,r.id,r.stamp,r.kind,r.digest,r.location],r.metadata)
}
export async function documents(t:Team,id:string){
  const {results}=await t.db.prepare('SELECT * FROM lg_ap_proof WHERE workspace_id=? AND request_id=? ORDER BY created_at,id')
    .bind(t.workspace,id).all<FileRow>()
  return results.filter(r=>!t.assistantFinance||r.author===t.actor.userId).map(r=>describe(t,id,r))
}
export async function hasDocument(t:Team,request:string,id:string,kind:Support['kind']){
  const info=await t.db.prepare('SELECT kind FROM lg_ap_proof WHERE workspace_id=? AND request_id=? AND id=?')
    .bind(t.workspace,request,id).first<string>('kind')
  return info===kind
}
export async function file(req:Request,t:Team,env:TeamEnv){
  if(t.actor.mobileGrant)throw forbidden()
  const {workspace,db,fence}=t,bucket=env.BUCKET
  if(!bucket)throw fail(503,'ap_store','Сховище тимчасово недоступне.')
  const params=new URL(req.url).searchParams
  if(req.method==='GET'){
    const {id,request}=parse(lookup,Object.fromEntries(params))
    if(!await source(t,request).first())throw unavailable()
    const row=await db.prepare('SELECT * FROM lg_ap_proof WHERE workspace_id=? AND request_id=? AND id=?')
      .bind(workspace,request,id).first<FileRow>()
    if(!row||t.assistantFinance&&row.author!==t.actor.userId||!row.location.startsWith(folder(t)))throw unavailable()
    if(!t.finance&&row.kind==='payment')throw forbidden()
    const f=describe(t,request,row)
    const object=await bucket.get(row.location)
    if(!object||object.size>8*1024*1024)throw unavailable()
    const bytes=unseal(env,scope(t,request,id,row.stamp),await object.text())
    if(bytes.length!==f.size||sha256Hex(bytes)!==f.checksum)throw unavailable()
    await t.validate()
    if(!await source(t,request).first())throw unavailable()
    return new Response(new Uint8Array(bytes),{headers:{...privateHeaders,
      'Content-Type':f.type,'Content-Length':String(bytes.length),'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(f.name).replace(/['()*]/gu,c=>'%'+c.charCodeAt(0).toString(16)),
      'Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; sandbox",'X-Content-Type-Options':'nosniff'}})
  }
  const p=await input(req,add)
  if(!await source(t,p.request).first())throw unavailable()
  if(p.kind==='payment'&&!t.finance)throw forbidden()
  const bytes=checked(p)
  const hash=sha256Hex(bytes),digest=sign(t,'file-hash',hash)
  const id=p.id,stamp=crypto.randomUUID(),at=now(),location=folder(t)+stamp
  const f:Support={id,type:p.type,name:p.name,size:bytes.length,kind:p.kind,by:t.name,checksum:hash,uploaded:at}
  const metadata=encrypt(t,'document',[p.request,id,stamp,p.kind,digest,location],f)
  const body=seal(env,scope(t,p.request,id,stamp),bytes)
  await bucket.put(location,body,{httpMetadata:{contentType:'application/octet-stream'}})
  try{
    const [ok]=await db.batch([
      db.prepare(`INSERT INTO lg_ap_proof(workspace_id,request_id,id,kind,location,digest,stamp,metadata,author,created_at)
        SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${fence.sql} AND EXISTS(SELECT 1 FROM lg_team_requests r WHERE r.workspace_id=? AND r.id=?
        AND r.state='approved' AND (?=1 OR r.member_id=?) AND r.matched_at IS NULL AND r.transfer IS NULL)
        AND (?=1 OR NOT EXISTS(SELECT 1 FROM lg_ap_cases c WHERE c.workspace_id=? AND c.request_id=? AND c.stage<>'hold'))
        AND (SELECT COUNT(*) FROM lg_ap_proof WHERE workspace_id=? AND request_id=?)<30 ON CONFLICT DO NOTHING`)
        .bind(workspace,p.request,id,p.kind,location,digest,stamp,metadata,t.actor.userId,at,...fence.values,workspace,p.request,+t.finance,t.key,+t.finance,workspace,p.request,workspace,p.request),
      audit(t,'ap.document',p.request,{id,kind:p.kind})])
    if(!ok.meta.changes){
      const previous=await db.prepare('SELECT * FROM lg_ap_proof WHERE workspace_id=? AND request_id=? AND digest=?')
        .bind(workspace,p.request,digest).first<FileRow>()
      if(!previous||t.assistantFinance&&previous.author!==t.actor.userId||previous.kind!==p.kind)throw conflict()
      await bucket.delete(location)
      await t.validate()
      return json(describe(t,p.request,previous))
    }
    await t.validate()
    return json(f)
  }catch(error){
    const linked=await db.prepare('SELECT 1 FROM lg_ap_proof WHERE workspace_id=? AND request_id=? AND location=?')
      .bind(workspace,p.request,location).first().catch(()=>true)
    if(!linked)await bucket.delete(location)
    throw error
  }
}
