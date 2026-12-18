import {z} from 'zod';
import {dayOffset} from '../../lib/team.ts';
import {appleEvents,createAppleEvent,discover,type AppleLogin,type Collection} from './caldav.ts';
import {audit,conflict,fail,input,invalid,line,now,parse,sha,type Team,type TeamEnv} from './access.ts';
import {sealValue,unsealValue} from './secrets.ts';
import {once} from './workspace.ts';

type Connection=AppleLogin & {options:Collection[];selected:string|null};
const version=z.uuid();
const actions=z.discriminatedUnion('action',[
  z.object({action:z.literal('connect'),replace:version.optional(),email:z.email().toLowerCase().max(254),
    password:z.string().trim().regex(/^[a-z]{4}(?:-[a-z]{4}){3}$/i)}).strict(),
  z.object({action:z.literal('choose'),version,id:z.string().regex(/^[\da-f]{64}$/)}).strict(),
  z.object({action:z.literal('disconnect'),version}).strict(),
  z.object({action:z.literal('create'),version,id:z.uuid(),starts:z.iso.datetime({precision:3}),
    ends:z.iso.datetime({precision:3}),title:line(180),link:z.url({protocol:/^https$/}).max(1024).nullable()}).strict(),
]);
export const appleConfigured=(env:TeamEnv)=>/^[a-f0-9]{64}$/i.test(env.TEAM_ICLOUD_KEY??'');
const reconnect=()=>fail(409,'icloud_login','Під’єднайте iCloud ще раз.');
const bindingFor=({workspace,key,actor}:Team)=>Buffer.from(JSON.stringify(['icloud',workspace,key,actor.userId,actor.membershipRevision??0]));
function decrypt(env:TeamEnv,aad:Buffer,sealed:string){
  try{return unsealValue(env.TEAM_ICLOUD_KEY!,aad,sealed) as Connection;}
  catch{throw reconnect();}
}
export async function icloud(req:Request,t:Team,env:TeamEnv){
  if(!appleConfigured(env))throw fail(503,'icloud_setup','Підключення iCloud ще не налаштоване.');
  const {workspace,key,db,fence}=t;
  const aad=bindingFor(t);
  const binding=sha(aad.toString());
  const stored=await db.prepare('SELECT version,sealed FROM lg_team_icloud WHERE workspace_id=? AND member_id=? AND binding=?')
    .bind(workspace,key,binding).first<{version:string;sealed:string}>();
  const load=()=>{
    if(!stored)throw reconnect();
    return decrypt(env,aad,stored.sealed);
  };
  const save=async(connection:Connection,version:string|null,action:string)=>{
    const sealed=sealValue(env.TEAM_ICLOUD_KEY!,aad,connection);
    const [changed]=await db.batch([
      db.prepare(`INSERT INTO lg_team_icloud(workspace_id,member_id,binding,version,sealed,updated_at)
        SELECT ?,?,?,?,?,? WHERE ${fence.sql} AND
        (SELECT version FROM lg_team_icloud WHERE workspace_id=? AND member_id=? AND binding=?) IS ?
        ON CONFLICT(workspace_id,member_id) DO UPDATE SET binding=excluded.binding,version=excluded.version,
          sealed=excluded.sealed,updated_at=excluded.updated_at`)
        .bind(workspace,key,binding,crypto.randomUUID(),sealed,now(),...fence.values,workspace,key,binding,version),
      audit(t,'icloud.'+action,key),
    ]);
    if(!changed.meta.changes)throw conflict();
  };
  // A reserved owner address is a private hint, never evidence of authentication.
  const ownerEmail=t.owner?env.BOS_ICLOUD_OWNER_EMAIL?.trim().toLowerCase():undefined;
  if(req.method==='GET'){
    if(!stored)return {connected:false as const,...ownerEmail?{ownerEmail}:{}};
    let connection:Connection;
    try{connection=load();}catch{return {connected:false as const,expired:stored.version,...ownerEmail?{ownerEmail}:{}};}
    return {connected:true as const,email:connection.email,version:stored.version,selected:connection.selected,
      options:connection.options.map(({id,name,canCreate})=>({id,name,canCreate}))};
  }
  const p=await input(req,actions);
  if(p.action==='connect'){
    if(stored?.version!==p.replace)throw conflict();
    const {email,password}=p;
    if(ownerEmail&&email!==ownerEmail)throw invalid();
    const options=await discover({email,password});
    await save({email,password,options,selected:null},p.replace??null,p.action);
    return {ok:true};
  }
  if(p.version!==stored?.version)throw conflict();
  if(p.action==='disconnect'){
    const [removed]=await db.batch([
      db.prepare(`DELETE FROM lg_team_icloud WHERE workspace_id=? AND member_id=? AND version=? AND ${fence.sql}`)
        .bind(workspace,key,p.version,...fence.values),audit(t,'icloud.disconnect',key),
    ]);
    if(!removed.meta.changes)throw conflict();
    return {ok:true};
  }
  const c=load();
  if(p.action==='choose'){
    if(!c.options.some(x=>x.id===p.id))throw invalid();
    await save({...c,selected:p.id},p.version,p.action);
    return {ok:true};
  }
  if(p.starts>=p.ends||Date.parse(p.ends)-Date.parse(p.starts)>86400000)throw invalid();
  const calendar=c.options.find(x=>x.id===c.selected);
  if(!calendar?.canCreate)throw invalid();
  return once(t,p.id,'icloud.create',p,async()=>{
    await t.validate();
    if(!await db.prepare('SELECT 1 FROM lg_team_icloud WHERE workspace_id=? AND member_id=? AND version=?')
      .bind(workspace,key,p.version).first())throw conflict();
    await createAppleEvent(c,calendar,p);
  });
}

export async function icloudEvents(req:Request,t:Team,env:TeamEnv){
  if(req.method!=='GET'||!appleConfigured(env))throw reconnect();
  const {workspace,key,db}=t;
  const {from,to,version:id}=parse(z.object({from:z.iso.date(),to:z.iso.date(),version}).strict(),
    Object.fromEntries(new URL(req.url).searchParams));
  if(from>to||Date.parse(to)-Date.parse(from)>31*86400000)throw invalid();
  const aad=bindingFor(t);
  const read=()=>db.prepare('SELECT sealed FROM lg_team_icloud WHERE workspace_id=? AND member_id=? AND binding=? AND version=?')
    .bind(workspace,key,sha(aad.toString()),id).first<string>('sealed');
  const stored=await read();
  if(!stored)throw reconnect();
  const c=decrypt(env,aad,stored);
  const calendar=c.options.find(x=>x.id===c.selected);
  if(!calendar)throw reconnect();
  const result=await appleEvents(c,calendar,from+'T00:00:00.000Z',dayOffset(to,1)+'T00:00:00.000Z');
  if(!(await read()))throw reconnect();
  return result;
}
