import { z } from 'zod';
import {Parser} from 'htmlparser2';
import { audit,body,conflict,domain,fail,forbidden,input,invalid,isCompanyEmail,line,now,parse,sha,type Team,type TeamEnv } from './access.ts';
import { grant } from './google.ts';

const email=z.email().max(254).toLowerCase();
const adminInput=z.discriminatedUnion('action',[
  z.object({action:z.literal('create'),id:z.uuid(),email,given:line(60),family:line(60),password:z.string().min(14).max(100)}).strict(),
  z.object({action:z.literal('suspend'),id:z.uuid(),email,suspended:z.boolean()}).strict(),
  z.object({action:z.literal('alias'),id:z.uuid(),email,alias:email,remove:z.boolean()}).strict(),
]);
const directoryUser=z.object({primaryEmail:email,name:z.object({fullName:z.string().optional()}).optional(),
  isAdmin:z.boolean().optional(),isDelegatedAdmin:z.boolean().optional(),suspended:z.boolean().optional(),aliases:z.array(email).optional()});
const select='primaryEmail,name(fullName),isAdmin,isDelegatedAdmin,suspended,aliases';
const pageToken=z.string().max(1024).optional();

// Fail closed if the provider response is lost. A repeat click must never send
// the same email or external invitation twice. Store no message body or secret.
export async function once(t:Team,id:string,kind:string,payload:unknown,operation:()=>Promise<void>){
  const {db,key,workspace,fence}=t,digest=sha(JSON.stringify(payload));
  const [receipt]=await db.batch([
    db.prepare(`INSERT INTO lg_team_delivery(id,workspace_id,member_id,kind,digest,status,created_at)
      SELECT ?,?,?,?,?,'attempt',? WHERE ${fence.sql} ON CONFLICT DO NOTHING`)
      .bind(id,workspace,key,kind,digest,now(),...fence.values),
    audit(t,kind+'.attempt',id),
  ]);
  if(!receipt.meta.changes){
    const status=await db.prepare('SELECT status FROM lg_team_delivery WHERE id=? AND workspace_id=? AND member_id=? AND kind=? AND digest=?')
      .bind(id,workspace,key,kind,digest).first<string>('status');
    if(status==='sent')return {ok:true,replayed:true};
    if(status)throw fail(409,'delivery','Запит уже був переданий. Перевірте результат у підключеному сервісі перед повтором.');
    throw conflict();
  }
  await operation();
  await db.batch([
    db.prepare("UPDATE lg_team_delivery SET status='sent' WHERE id=? AND workspace_id=? AND member_id=?").bind(id,workspace,key),
    audit(t,kind+'.confirmed',id),
  ]);
  return {ok:true,replayed:false};
}

export async function directory(req:Request,t:Team,env:TeamEnv){
  if(!t.full)throw forbidden();
  const google=await grant(t,env,'directory');
  if(req.method==='GET'){
    const query=parse(z.object({pageToken}).strict(),Object.fromEntries(new URL(req.url).searchParams));
    const params=new URLSearchParams({domain:domain(env),maxResults:'100',orderBy:'email',projection:'full',
      fields:'nextPageToken,users('+select+')',...(query.pageToken?{pageToken:query.pageToken}:{})});
    const list=parse(z.object({users:z.array(directoryUser).default([]),nextPageToken:pageToken}),await google.call('/users?'+params));
    return {next:list.nextPageToken,users:list.users.filter(u=>isCompanyEmail(u.primaryEmail,env)).map(u=>({
      email:u.primaryEmail,name:u.name?.fullName||u.primaryEmail,aliases:u.aliases??[],suspended:!!u.suspended,
      protected:u.primaryEmail===google.email||!!u.isAdmin||!!u.isDelegatedAdmin,
    }))};
  }
  const p=await input(req,adminInput);
  if(!isCompanyEmail(p.email,env)||p.email===google.email||p.action==='alias'&&(!isCompanyEmail(p.alias,env)||p.alias===p.email))throw invalid();
  const path='/users/'+encodeURIComponent(p.email);
  if(p.action!=='create'){
    const target=parse(directoryUser,await google.call(path+'?projection=full&fields='+select));
    if(target.primaryEmail!==p.email||target.isAdmin||target.isDelegatedAdmin)throw forbidden();
    if(p.action==='alias'&&p.remove&&!target.aliases?.includes(p.alias))throw invalid();
  }
  return once(t,p.id,'directory.'+p.action,p.action==='create'?[p.email,p.given,p.family]:p,async()=>{
    if(p.action==='create'){
      await google.call('/users','POST',{primaryEmail:p.email,name:{givenName:p.given,familyName:p.family},
        password:p.password,changePasswordAtNextLogin:true});
    }else if(p.action==='suspend'){
      await google.call(path,'PATCH',{suspended:p.suspended});
    }else if(p.remove){
      await google.call(path+'/aliases/'+encodeURIComponent(p.alias),'DELETE');
    }else await google.call(path+'/aliases','POST',{alias:p.alias});
  });
}

const messageId=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const mailInput=z.object({id:z.uuid(),from:email,to:email,subject:line(180),body:body(25000)}).strict();
export function rawMail(p:z.infer<typeof mailInput>){
  // RFC 2047 limits encoded words to 75 characters. Do not split UTF-8 codepoints.
  const words=p.subject.match(/.{1,12}/gu)!.map(s=>'=?UTF-8?B?'+Buffer.from(s).toString('base64')+'?=');
  const content=Buffer.from(p.body.replace(/\r?\n/g,'\r\n')).toString('base64').match(/.{1,76}/g)!.join('\r\n');
  return Buffer.from(['From: '+p.from,'To: '+p.to,'Subject: '+words.join('\r\n '),
    'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',content].join('\r\n')).toString('base64url');
}
const part=z.object({mimeType:z.string().optional(),body:z.object({data:z.string().optional()}).optional(),
  filename:z.string().optional(),parts:z.array(z.unknown()).optional()});
// Decode message parts without creating a DOM, following links or fetching remote
// images. All content returned by this method is rendered as a React text node.
function textOnly(html:string){
  const skip=new Set(['head','style','script','template','noscript','svg','iframe','object']);
  const block=new Set(['p','br','div','li','tr','section','article','h1','h2','h3','h4','h5','h6']);
  let depth=0,text='';
  const append=(value:string)=>{if(text.length<=51000)text+=value;};
  const line=()=>{if(!text.endsWith('\n'))append('\n');};
  const parser=new Parser({
    onopentag(name){
      if(skip.has(name))depth++;
      if(!depth&&block.has(name))line();
    },
    onclosetag(name){
      if(skip.has(name)&&depth)depth--;
      if(!depth&&block.has(name))line();
      if(!depth&&name==='td')append(' ');
    },
    ontext(value){if(!depth)append(value.replace(/\s+/g,' '));},
  },{decodeEntities:true});
  parser.end(html.slice(0,1_000_000));
  return text.split('\n').map(s=>s.trim()).filter(Boolean).join('\n');
}
function bodyPart(value:unknown,mime:string,depth=0):string{
  if(!value||depth>8)return '';
  const p=parse(part,value);
  if(p.filename)return '';
  if(p.mimeType===mime&&p.body?.data)return Buffer.from(p.body.data,'base64url').toString('utf8').trim();
  for(const child of p.parts??[]){
    const content=bodyPart(child,mime,depth+1);
    if(content)return content;
  }
  return '';
}
export function mailText(value:unknown){
  const content=bodyPart(value,'text/plain')||textOnly(bodyPart(value,'text/html'));
  return content.length>50000?content.slice(0,50000)+'\n… [Повний текст у Gmail]':content;
}
const mailMessage=z.object({id:messageId,labelIds:z.array(z.string()).default([]),snippet:z.string().optional(),
  internalDate:z.string().optional(),payload:z.object({headers:z.array(z.object({name:z.string(),value:z.string()})).default([])}).passthrough()});
function message(data:unknown,full=false){
  const m=parse(mailMessage,data);
  const header=(name:string)=>m.payload.headers.find(h=>h.name.toLowerCase()===name)?.value??'';
  return {id:m.id,from:header('from'),to:header('to'),subject:header('subject')||'Без теми',
    date:Number(m.internalDate)||null,unread:m.labelIds.includes('UNREAD'),snippet:m.snippet??'',body:full?mailText(m.payload):''};
}
export async function mail(req:Request,t:Team,env:TeamEnv){
  const gmail=await grant(t,env,'mail');
  async function senders(){
    const settings=parse(z.object({sendAs:z.array(z.object({sendAsEmail:email,verificationStatus:z.string().optional()}))}),
      await gmail.call('/settings/sendAs'));
    return [...new Set([gmail.email,...settings.sendAs.filter(s=>s.verificationStatus==='accepted'&&isCompanyEmail(s.sendAsEmail,env)).map(s=>s.sendAsEmail)])];
  }
  if(req.method!=='GET'){
    const p=await input(req,mailInput);
    if(!(await senders()).includes(p.from))throw forbidden();
    return once(t,p.id,'mail.send',p,async()=>{
      parse(z.object({id:messageId}),await gmail.call('/messages/send','POST',{raw:rawMail(p)}));
    });
  }
  const q=parse(z.object({id:messageId.optional(),folder:z.enum(['INBOX','SENT']).default('INBOX'),pageToken}).strict(),
    Object.fromEntries(new URL(req.url).searchParams));
  if(q.id)return message(await gmail.call('/messages/'+q.id+'?format=full&fields=id,labelIds,snippet,internalDate,payload'),true);
  const params=new URLSearchParams({maxResults:'10',labelIds:q.folder,...(q.pageToken?{pageToken:q.pageToken}:{})});
  const [list,from]=await Promise.all([gmail.call('/messages?'+params),senders()]);
  const data=parse(z.object({messages:z.array(z.object({id:messageId})).max(10).default([]),nextPageToken:pageToken}),list);
  const rows=await Promise.all(data.messages.map(async m=>message(await gmail.call('/messages/'+m.id+
    '?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject'))));
  return {rows,from,next:data.nextPageToken};
}
