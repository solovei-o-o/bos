// Graph v1.0 contracts: https://learn.microsoft.com/graph/api/user-list-messages
// https://learn.microsoft.com/graph/api/user-sendmail | https://learn.microsoft.com/graph/api/message-createreply
// https://learn.microsoft.com/graph/api/singlevaluelegacyextendedproperty-get
import {z} from 'zod';

export type SharedFolder='inbox'|'sentitems';
export type GraphMessage={
  id:string;subject:string;from:string;to:string[];date:string;
  body?:string;bodyTruncated?:boolean;replyTo?:string[];webLink?:string;
};
export class GraphFault extends Error {
  constructor(readonly status:number,readonly uncertain=false){
    super('Microsoft 365 mailbox request failed.');
  }
}
const origin='https://graph.microsoft.com';
const select='id,subject,from,toRecipients,receivedDateTime,sentDateTime,webLink,replyTo';
const property='String {00000000-0000-4000-8000-fd36510a9a1c} Name LeadRelaySendId';
const email=z.string().email().max(254);
const graphId=z.string().regex(/^[A-Za-z0-9_+=/-]{1,1024}$/);
const markerId=z.guid();
const pageSize=20, bodyLimit=32_000, responseLimit=2_000_000;

function input<T>(schema:z.ZodType<T>,value:unknown):T{
  const parsed=schema.safeParse(value);
  if(!parsed.success)throw new GraphFault(422);
  return parsed.data;
}
function base(mailbox:string){
  return origin+'/v1.0/users/'+encodeURIComponent(input(email,mailbox).toLowerCase());
}
function messagePath(mailbox:string,id:string){
  return base(mailbox)+'/messages/'+encodeURIComponent(input(graphId,id));
}
function listPath(mailbox:string,folder:SharedFolder){
  if(folder!=='inbox'&&folder!=='sentitems')throw new GraphFault(422);
  return base(mailbox)+'/mailFolders/'+folder+'/messages';
}
function query(path:string,options:Record<string,string>){
  return path+'?'+new URLSearchParams(options).toString();
}
type Data=Record<string,unknown>;
function object(value:unknown):Data{
  return value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Data:{};
}
function valueList(data:Data):unknown[]{
  if(!Array.isArray(data.value))throw new GraphFault(502);
  return data.value;
}
async function readResponse(response:Response):Promise<Data>{
  const reader=response.body?.getReader();
  if(!reader)throw new GraphFault(502);
  const decoder=new TextDecoder();
  let bytes=0,json='';
  try{
    while(true){
      const part=await reader.read();if(part.done)break;
      bytes+=part.value.byteLength;
      if(bytes>responseLimit){await reader.cancel();throw new GraphFault(502);}
      json+=decoder.decode(part.value,{stream:true});
    }
    return object(JSON.parse(json+decoder.decode()));
  }catch{throw new GraphFault(502);}
  finally{reader.releaseLock();}
}
// All URLs are built by this module. Redirects and provider error contents never leave this boundary.
async function request(token:string,url:string,status:number,method='GET',payload?:unknown,delivery=false):Promise<Data>{
  if(!token||/[\r\n]/.test(token))throw new GraphFault(401);
  let response:Response;
  try{
    response=await fetch(url,{method,redirect:'manual',signal:AbortSignal.timeout(12_000),
      headers:{Authorization:'Bearer '+token,Accept:'application/json',Prefer:'outlook.body-content-type="text", IdType="ImmutableId"',
        ...(payload===undefined?{}:{'Content-Type':'application/json'})},body:payload===undefined?undefined:JSON.stringify(payload)});
  }catch{throw new GraphFault(502,delivery);}
  if(response.status!==status){
    await response.body?.cancel().catch(()=>{});
    const code=response.status;
    throw new GraphFault(code>=400&&code<=599?code:502,delivery&&(code>=500||code===408||code<400));
  }
  if(status===202){await response.body?.cancel().catch(()=>{});return {};}
  return readResponse(response);
}

function address(recipient:unknown):string{
  const found=object(object(recipient).emailAddress).address;
  return typeof found==='string'&&found.length<=320&&!/[\u0000-\u001F\u007F]/.test(found)?found:'';
}
function addresses(value:unknown):string[]{
  return Array.isArray(value)?value.slice(0,500).map(address).filter(Boolean):[];
}
function webLink(value:unknown){
  if(typeof value!=='string'||value.length>4096)return undefined;
  try{
    const url=new URL(value);
    if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
      ['outlook.office.com','outlook.office365.com','outlook.live.com','outlook.cloud.microsoft'].includes(url.hostname))return url.href;
  }catch{}
  return undefined;
}
function message(raw:unknown,folder?:SharedFolder,body=false):GraphMessage{
  const data=object(raw);
  if(!graphId.safeParse(data.id).success)throw new GraphFault(502);
  const date=folder==='sentitems'?data.sentDateTime:data.receivedDateTime??data.sentDateTime;
  const item:GraphMessage={id:data.id as string,subject:typeof data.subject==='string'?data.subject.slice(0,1000):'',
    from:address(data.from),to:addresses(data.toRecipients),date:typeof date==='string'?date:'',replyTo:addresses(data.replyTo)};
  const link=webLink(data.webLink);if(link)item.webLink=link;
  if(body){
    const content=object(data.body);
    if(typeof content.content!=='string'||String(content.contentType).toLowerCase()!=='text')throw new GraphFault(502);
    item.body=content.content.slice(0,bodyLimit);if(content.content.length>bodyLimit)item.bodyTruncated=true;
  }
  return item;
}

// Preserve Graph's continuation parameter verbatim. Rebuild the resource path, select, order and
// page size on the server so a caller's cursor can never redirect a bearer or widen a query.
const continuation=z.object({mailbox:email,folder:z.enum(['inbox','sentitems']),name:z.enum(['$skip','$skiptoken']),
  value:z.string().min(1).max(2800).refine(v=>!/[\u0000-\u001F\u007F]/.test(v))}).strict();
function nextCursor(raw:unknown,mailbox:string,folder:SharedFolder){
  if(!raw)return null;
  if(typeof raw!=='string'||raw.length>8192)throw new GraphFault(502);
  let url:URL;
  try{url=new URL(raw);}catch{throw new GraphFault(502);}
  if(url.origin!==origin||url.username||url.password||url.hash||!url.pathname.toLowerCase().startsWith('/v1.0/'))throw new GraphFault(502);
  const parts=[...url.searchParams].filter(([k])=>['$skip','$skiptoken'].includes(k.toLowerCase()));
  if(parts.length!==1)throw new GraphFault(502);
  const [name,value]=parts[0];
  const result=continuation.safeParse({mailbox:mailbox.toLowerCase(),folder,name:name.toLowerCase(),value});
  if(!result.success)throw new GraphFault(502);
  const cursor=JSON.stringify(result.data);
  if(cursor.length>4096)throw new GraphFault(502);
  return cursor;
}
export async function graphRead(token:string,mailbox:string,folder:SharedFolder,cursor?:string){
  const path=listPath(mailbox,folder);
  const params:Record<string,string>={'$select':select,'$top':String(pageSize),
    '$orderby':(folder==='inbox'?'receivedDateTime':'sentDateTime')+' desc'};
  if(cursor!==undefined){
    if(typeof cursor!=='string'||cursor.length>4096)throw new GraphFault(422);
    let decoded:unknown;try{decoded=JSON.parse(cursor);}catch{throw new GraphFault(422);}
    const cont=input(continuation,decoded);
    if(cont.mailbox!==mailbox.toLowerCase()||cont.folder!==folder)throw new GraphFault(422);
    params[cont.name]=cont.value;
  }
  const data=await request(token,query(path,params),200);
  return {items:valueList(data).slice(0,pageSize).map(m=>message(m,folder)),next:nextCursor(data['@odata.nextLink'],mailbox,folder)};
}
export async function graphMessage(token:string,mailbox:string,id:string){
  const path=messagePath(mailbox,id);
  const item=message(await request(token,query(path,{'$select':select+',body'}),200),undefined,true);
  if(item.id!==id)throw new GraphFault(502);
  return item;
}
const outgoing=z.object({to:email,subject:z.string().min(1).max(500).refine(s=>!/[\u0000-\u001F\u007F]/.test(s)),
  body:z.string().trim().min(1).max(32000),replyId:graphId.optional(),marker:markerId}).strict();
type Outgoing=z.input<typeof outgoing>;
export async function graphSend(token:string,mailbox:string,raw:Outgoing):Promise<void>{
  const mail=input(outgoing,raw),root=base(mailbox);
  const fields={from:{emailAddress:{address:mailbox}},toRecipients:[{emailAddress:{address:mail.to}}],
    body:{contentType:'Text',content:mail.body},singleValueExtendedProperties:[{id:property,value:mail.marker}]};
  if(!mail.replyId){
    await request(token,root+'/sendMail',202,'POST',{message:{subject:mail.subject,...fields},saveToSentItems:true},true);
    return;
  }
  // Exchange creates the threaded draft with its In-Reply-To/References. Restrict the envelope
  // explicitly and apply a private, searchable reconciliation marker before any delivery attempt.
  const draft=await request(token,messagePath(mailbox,mail.replyId)+'/createReply',201,'POST',{});
  if(draft.isDraft!==true||!graphId.safeParse(draft.id).success)throw new GraphFault(502);
  const path=messagePath(mailbox,draft.id as string);
  await request(token,path,200,'PATCH',{...fields,subject:mail.subject,ccRecipients:[],bccRecipients:[]});
  await request(token,path+'/send',202,'POST',undefined,true);
}
export async function graphReconcile(token:string,mailbox:string,raw:string):Promise<string|null>{
  const marker=input(markerId,raw);
  const path=query(listPath(mailbox,'sentitems'),{'$select':'id,isDraft,from','$top':'2',
    '$filter':"singleValueExtendedProperties/any(p:p/id eq '"+property+"' and p/value eq '"+marker+"')",
    '$expand':"singleValueExtendedProperties($filter=id eq '"+property+"')"});
  const page=await request(token,path,200),items=valueList(page);
  const matches=items.map(object).filter(m=>m.isDraft===false&&address(m.from).toLowerCase()===mailbox.toLowerCase()&&
    Array.isArray(m.singleValueExtendedProperties)&&m.singleValueExtendedProperties.some((entry:unknown)=>{
      const p=object(entry);return p.id===property&&p.value===marker;
    }));
  if(matches.length!==1||page['@odata.nextLink']||!graphId.safeParse(matches[0].id).success)return null;
  return matches[0].id as string;
}
