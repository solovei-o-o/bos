import {audit,conflict,fail,type Team} from '../access.ts'
import {decrypt,encrypt,sign} from './private.ts'

export type Trail={target:string;revision:number;intent:string;token:string;stamp:string;digest:string;previous:string;
  content:string;action:string;actor:string;created_at:string}
export type Snapshot={at:string;revision:number;person:string;reason:string;action:string;digest:string;previous:string;entry?:unknown;snapshot:unknown}
type Receipt={token:string;intent:string;stamp:string;revision:number;action:string;at:string;target:string}
export function token(t:Team,p:{nonce:string}){
  return {token:sign(t,'once',[t.key,t.actor.userId,p.nonce]),intent:sign(t,'intent',p)}
}
export async function replay(t:Team,p:ReturnType<typeof token>){
  const prev=await t.db.prepare('SELECT intent FROM lg_ap_trail WHERE workspace_id=? AND token=?')
    .bind(t.workspace,p.token).first<string>('intent')
  if(prev&&p.intent!==prev)throw conflict()
  return !!prev
}
export async function atomic(t:Team,statements:D1PreparedStatement[],proof:ReturnType<typeof token>){
  try{
    const [result]=await t.db.batch(statements)
    if(result.meta.changes)return {ok:true}
  }catch(e){
    if(!/UNIQUE/i.test(String(e)))throw e
    if(await replay(t,proof))return {ok:true}
    if(/lg_ap_cases\.invoice_key/i.test(String(e)))throw fail(409,'duplicate_invoice','Рахунок з таким номером для цього постачальника вже є.')
    if(/lg_ap_cases\.bank_key/i.test(String(e)))throw fail(409,'duplicate_payment','Цей платіж уже використано.')
  }
  if(!await replay(t,proof))throw conflict()
  return {ok:true}
}
export async function writeAudit(t:Team,r:Receipt,values:{snapshot:unknown;reason:string;entry?:unknown}){
  const {db,workspace}=t
  const {target,revision,at,action,stamp,token,intent}=r
  const previous=revision===1?'start':await db.prepare('SELECT digest FROM lg_ap_trail WHERE workspace_id=? AND target=? AND revision=?')
    .bind(workspace,target,revision-1).first<string>('digest')
  if(!previous)throw conflict()
  const data=encrypt(t,'trail',[target,String(revision),stamp],{...values,person:t.name})
  const mac=sign(t,'chain',[previous,target,revision,stamp,token,intent,at,action,t.actor.userId,data])
  // Must immediately follow the compare-and-swap of the request / period.
  return [db.prepare(`INSERT INTO lg_ap_trail(workspace_id,target,revision,action,intent,token,stamp,previous,digest,content,actor,created_at)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE changes()=1`)
    .bind(workspace,target,revision,action,intent,token,stamp,previous,mac,data,t.actor.userId,at),
    audit(t,'ap.'+action,target,{revision,receipt:mac})]
}
export const broken=()=>fail(409,'evidence','Не вдалося підтвердити цілісність журналу.')
export function verifyRecord(t:Team,r:Trail):Snapshot{
  const {target,revision,digest,previous,stamp,intent,token,actor,action,created_at:at,content}=r
  if(sign(t,'chain',[previous,target,revision,stamp,token,intent,at,action,actor,content])!==digest)throw broken()
  const {reason,person,entry,snapshot}=decrypt<{reason:string;person:string;entry?:unknown;snapshot:unknown}>(t,'trail',[target,String(revision),stamp],content)
  return {at,person,action,reason,digest,previous,revision,entry,snapshot}
}
export async function history(t:Team,target:string,revision:number){
  const {results}=await t.db.prepare('SELECT * FROM lg_ap_trail WHERE workspace_id=? AND target=? ORDER BY revision')
    .bind(t.workspace,target).all<Trail>()
  if(results.length!==revision)throw broken()
  let prior='start'
  const trail:Snapshot[]=[]
  for(const r of results){
    if(r.revision!==trail.length+1||r.previous!==prior)throw broken()
    trail.push(verifyRecord(t,r))
    prior=r.digest
  }
  return trail.reverse()
}
