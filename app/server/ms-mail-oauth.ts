import type {ResolvedSiteActor} from './accounts.ts';
import {RequestDenied} from './identity.ts';

export type SharedMailEnvironment={
 LEADGEN_MS_MAIL_TENANT_ID?:string;LEADGEN_MS_MAIL_CLIENT_ID?:string;LEADGEN_MS_MAIL_CLIENT_SECRET?:string;
 LEADGEN_MAIL_TOKEN_KEY?:string;LEADGEN_CUSTOM_ORIGIN?:string;LEADGEN_SITE_ORIGIN?:string;
};
type Actor=ResolvedSiteActor;
export const callbackPath='/api/core/shared-mail/oauth/callback';
export const folderUrl='/core?tab=mail&folder=shared';
const scopes=['https://graph.microsoft.com/User.Read','https://graph.microsoft.com/Mail.ReadWrite.Shared','https://graph.microsoft.com/Mail.Send.Shared','offline_access'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=(bytes:Uint8Array)=>btoa(Array.from(bytes,c=>String.fromCharCode(c)).join('')).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const bytes=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const random=(n:number)=>b64(crypto.getRandomValues(new Uint8Array(n)));
const hash=async(s:string)=>b64(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))));
const bad=(status:number,code:string)=>new RequestDenied(status,code,'Shared mail connection could not be verified.');
type DBCfg={binding:string;mailbox:string;delegate:string;tenant:string;clientId:string;tokenCipher:string;connectedAt:string};
type Token={access:string;refresh:string;expires:number};
function origin(env:SharedMailEnvironment){
 try{
  const u=new URL(env.LEADGEN_CUSTOM_ORIGIN||env.LEADGEN_SITE_ORIGIN||'');
  if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||
     (u.protocol!=='https:'&&!(u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname))))return null;
  return u.origin;
 }catch{return null;}
}
function keyBytes(env:SharedMailEnvironment){try{const b=bytes(env.LEADGEN_MAIL_TOKEN_KEY||'');return b.length===32?b:null;}catch{return null;}}
export function oauthSetup(env:SharedMailEnvironment){
 const base=origin(env),redirectUri=base?base+callbackPath:null;
 const missing=[...(!uuid.test(env.LEADGEN_MS_MAIL_TENANT_ID||'')?['tenant']:[]),...(!uuid.test(env.LEADGEN_MS_MAIL_CLIENT_ID||'')?['client']:[]),
  ...(!env.LEADGEN_MS_MAIL_CLIENT_SECRET?['secret']:[]),...(!keyBytes(env)?['key']:[]),...(!base?['origin']:[])];
 return {ready:missing.length===0,missing,redirectUri};
}
function settings(env:SharedMailEnvironment){
 const s=oauthSetup(env);if(!s.ready)throw bad(503,'shared_mail_setup_required');
 return {tenant:env.LEADGEN_MS_MAIL_TENANT_ID!.toLowerCase(),client:env.LEADGEN_MS_MAIL_CLIENT_ID!.toLowerCase(),
  secret:env.LEADGEN_MS_MAIL_CLIENT_SECRET!,key:keyBytes(env)!,redirect:s.redirectUri!};
}
async function crypt(env:SharedMailEnvironment,aad:string,value:string,decrypt=false){
 const b=keyBytes(env);if(!b)throw bad(503,'shared_mail_setup_required');
 const key=await crypto.subtle.importKey('raw',b,{name:'AES-GCM'},false,['encrypt','decrypt']);
 if(decrypt){
  try{const [iv,cipher]=value.split('.');return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv),additionalData:enc.encode(aad)},key,bytes(cipher)));}
  catch{throw bad(409,'shared_mail_reconnect');}
 }
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(aad)},key,enc.encode(value));
 return b64(iv)+'.'+b64(new Uint8Array(cipher));
}
export async function getBinding(db:D1Database,ws:string){
 return db.prepare('SELECT binding,mailbox,delegate,tenant,client_id AS clientId,token_cipher AS tokenCipher,connected_at AS connectedAt FROM lg_core_shared_mail_connections WHERE workspace_id=?').bind(ws).first<DBCfg>();
}
export async function sameBinding(db:D1Database,ws:string,id:string){
 if(!await db.prepare('SELECT 1 AS ok FROM lg_core_shared_mail_connections WHERE workspace_id=? AND binding=?').bind(ws,id).first())throw bad(409,'shared_mail_changed');
}
function owner(a:Actor){if(a.appRole!=='owner')throw bad(403,'shared_mail_owner_required');}
export async function startOauth(db:D1Database,a:Actor,env:SharedMailEnvironment,mailbox:string){
 owner(a);await a.validate(db);const cfg=settings(env),prior=await getBinding(db,a.workspaceId);
 if(prior&&(prior.mailbox!==mailbox||prior.tenant!==cfg.tenant))throw bad(409,'shared_mail_disconnect_first');
 const state=random(32),verifier=random(48),stateHash=await hash(state),challenge=await hash(verifier);
 const encrypted=await crypt(env,'oauth:'+a.workspaceId+':'+stateHash,verifier);
 const now=Date.now();await db.batch([
   db.prepare('DELETE FROM lg_core_shared_mail_oauth WHERE expires_at<? OR (workspace_id=? AND actor_id=?)').bind(now,a.workspaceId,a.userId),
   db.prepare('INSERT INTO lg_core_shared_mail_oauth(state_hash,workspace_id,actor_id,mailbox,expected_binding,verifier_cipher,redirect_uri,expires_at) VALUES(?,?,?,?,?,?,?,?)')
     .bind(stateHash,a.workspaceId,a.userId,mailbox,prior?.binding??null,encrypted,cfg.redirect,now+10*60*1000),
 ]);
 const query=new URLSearchParams({client_id:cfg.client,response_type:'code',redirect_uri:cfg.redirect,response_mode:'query',scope:scopes.join(' '),state,
  code_challenge_method:'S256',code_challenge:challenge,prompt:'select_account'});
 return {authorizeUrl:'https://login.microsoftonline.com/'+cfg.tenant+'/oauth2/v2.0/authorize?'+query};
}
async function tokenRequest(env:SharedMailEnvironment,input:Record<string,string>,previous?:string){
 const cfg=settings(env);
 let response:Response;try{response=await fetch('https://login.microsoftonline.com/'+cfg.tenant+'/oauth2/v2.0/token',{method:'POST',redirect:'manual',
  headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:cfg.client,client_secret:cfg.secret,...input}),
  signal:AbortSignal.timeout(12000)});}catch{throw bad(503,'shared_mail_provider_unavailable');}
 if(!response.ok){
  if(response.status>=500||response.status===429||response.status>=300&&response.status<400)throw bad(503,'shared_mail_provider_unavailable');
  const cause=await response.json().catch(()=>null) as {error?:string}|null;
  if(cause?.error==='invalid_client'||cause?.error==='unauthorized_client')throw bad(503,'shared_mail_setup_required');
  throw bad(409,'shared_mail_reconnect');
 }
 let data:Record<string,unknown>;
 try{data=await response.json() as Record<string,unknown>;}catch{throw bad(503,'shared_mail_provider_unavailable');}
 const access=data.access_token,refresh=data.refresh_token||previous,ttl=Number(data.expires_in);
 if(typeof access!=='string'||!access||typeof refresh!=='string'||!refresh||!Number.isFinite(ttl)||ttl<30)throw bad(409,'shared_mail_reconnect');
 const granted=typeof data.scope==='string'?data.scope.toLowerCase().split(/\s+/).map(x=>x.split('/').at(-1)):[];
 if(!(previous&&data.scope===undefined)&&!['user.read','mail.readwrite.shared','mail.send.shared'].every(s=>granted.includes(s)))throw bad(403,'shared_mail_permissions');
 return {access,refresh,expires:Date.now()+ttl*1000};
}
async function probe(token:string,path:string){
 let r:Response;try{r=await fetch('https://graph.microsoft.com/v1.0/'+path,{headers:{Authorization:'Bearer '+token},redirect:'manual',signal:AbortSignal.timeout(12000)});}
 catch{throw bad(503,'shared_mail_provider_unavailable');}
 if(r.status===401)throw bad(409,'shared_mail_reconnect');
 if(!r.ok)throw bad(r.status===403||r.status===404?403:503,r.status===403||r.status===404?'shared_mail_permissions':'shared_mail_provider_unavailable');
 try{return await r.json() as Record<string,unknown>;}catch{throw bad(503,'shared_mail_provider_unavailable');}
}
export async function finishOauth(db:D1Database,a:Actor,env:SharedMailEnvironment,url:URL){
 owner(a);await a.validate(db);const cfg=settings(env),state=url.searchParams.get('state')||'';
 if(!/^[A-Za-z0-9_-]{43}$/.test(state))throw bad(409,'shared_mail_oauth_state');
 const stateHash=await hash(state);
 const row=await db.prepare('DELETE FROM lg_core_shared_mail_oauth WHERE state_hash=? AND workspace_id=? AND actor_id=? AND expires_at>? RETURNING mailbox,expected_binding AS previous,verifier_cipher AS cipher,redirect_uri AS redirect')
  .bind(stateHash,a.workspaceId,a.userId,Date.now()).first<{mailbox:string;previous:string|null;cipher:string;redirect:string}>();
 if(!row||row.redirect!==cfg.redirect)throw bad(409,'shared_mail_oauth_state');
 const code=url.searchParams.get('code');if(url.searchParams.has('error')||!code||code.length>12000)throw bad(409,'shared_mail_oauth_declined');
 const verifier=await crypt(env,'oauth:'+a.workspaceId+':'+stateHash,row.cipher,true);
 const token=await tokenRequest(env,{grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri:row.redirect});
 const who=await probe(token.access,'me?$select=mail,userPrincipalName');
 const delegates=[who.mail,who.userPrincipalName].filter((s):s is string=>typeof s==='string'&&s.includes('@')).map(s=>s.trim().toLowerCase());
 if(!delegates.length||delegates.includes(row.mailbox))throw bad(409,'shared_mail_requires_delegate');
 const folder=await probe(token.access,'users/'+encodeURIComponent(row.mailbox)+'/mailFolders/inbox?$select=id');if(!folder.id)throw bad(403,'shared_mail_permissions');
 await a.validate(db);
 const binding=row.previous??crypto.randomUUID(),now=new Date().toISOString(),cipher=await crypt(env,'mail:'+a.workspaceId+':'+binding,JSON.stringify(token));
 let result:D1Result;
 if(row.previous){
  result=await db.prepare('UPDATE lg_core_shared_mail_connections SET token_cipher=?,delegate=?,tenant=?,client_id=?,binding=?,connected_at=?,connected_by=? WHERE workspace_id=? AND binding=? AND mailbox=?')
   .bind(cipher,delegates[0],cfg.tenant,cfg.client,binding,now,a.userId,a.workspaceId,row.previous,row.mailbox).run();
 }else{
  result=await db.prepare('INSERT INTO lg_core_shared_mail_connections(workspace_id,binding,mailbox,delegate,tenant,client_id,token_cipher,connected_at,connected_by) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING')
   .bind(a.workspaceId,binding,row.mailbox,delegates[0],cfg.tenant,cfg.client,cipher,now,a.userId).run();
 }
 if(result.meta.changes!==1)throw bad(409,'shared_mail_changed');
}
export async function disconnectSharedMail(db:D1Database,a:Actor,binding:string){
 owner(a);await a.validate(db);
 const [,removed]=await db.batch([
  db.prepare('DELETE FROM lg_core_shared_mail_oauth WHERE workspace_id=? AND EXISTS(SELECT 1 FROM lg_core_shared_mail_connections WHERE workspace_id=? AND binding=?)').bind(a.workspaceId,a.workspaceId,binding),
  db.prepare('DELETE FROM lg_core_shared_mail_connections WHERE workspace_id=? AND binding=?').bind(a.workspaceId,binding),
 ]);
 if(removed.meta.changes!==1)throw bad(409,'shared_mail_changed');return {disconnected:true};
}
export async function accessFor(db:D1Database,ws:string,env:SharedMailEnvironment,c:DBCfg){
 const conf=settings(env);if(c.tenant!==conf.tenant||c.clientId!==conf.client)throw bad(409,'shared_mail_reconnect');
 const aad='mail:'+ws+':'+c.binding;
 const t=JSON.parse(await crypt(env,aad,c.tokenCipher,true)) as Token;
 if(t.expires>Date.now()+90000)return t.access;
 const fresh=await tokenRequest(env,{grant_type:'refresh_token',refresh_token:t.refresh,scope:scopes.join(' ')},t.refresh);
 const cipher=await crypt(env,aad,JSON.stringify(fresh));
 const write=await db.prepare('UPDATE lg_core_shared_mail_connections SET token_cipher=? WHERE workspace_id=? AND binding=? AND token_cipher=?').bind(cipher,ws,c.binding,c.tokenCipher).run();
 if(!write.meta.changes){
  const latest=await getBinding(db,ws);if(!latest||latest.binding!==c.binding)throw bad(409,'shared_mail_changed');
  const current=JSON.parse(await crypt(env,aad,latest.tokenCipher,true)) as Token;
  if(current.expires>Date.now()+30000)return current.access;
 }
 return fresh.access;
}
