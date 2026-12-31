import {z} from 'zod'
import {fail,type TeamEnv} from '../access.ts'
import {providerJson,providerOptions} from '../provider.ts'

type Method='oauth.v2.access'|'auth.test'|'auth.revoke'|'users.info'|'users.conversations'|'conversations.info'|
  'conversations.history'|'conversations.replies'|'chat.postMessage'|'chat.update'|'chat.delete'|'reactions.add'|'reactions.remove'
type Args=Record<string,string|boolean|number>
export const denied=()=>fail(403,'slack_access','Slack не підтвердив доступ до цієї розмови.')
export const relink=()=>fail(409,'slack_reconnect','Підключи робочий Slack ще раз.')
export const remote=()=>fail(502,'slack_response','Slack не підтвердив результат. Онови розмову перед наступною дією.')
export const later=(seconds:number)=>fail(429,'slack_retry','Slack · '+seconds+' s')
export const remoteId=z.string().regex(/^[UW][A-Z0-9]{4,30}$/)
export const groupId=z.string().regex(/^[CGD][A-Z0-9]{4,30}$/)
export const teamId=z.string().regex(/^T[A-Z0-9]{4,30}$/)
export const ts=z.string().regex(/^\d{9,13}\.\d{6}$/)
export const required=['channels:read','channels:history','groups:read','groups:history','im:read','im:history',
  'mpim:read','mpim:history','users:read','users:read.email','chat:write','reactions:read','reactions:write']
const badToken=new Set(['account_inactive','not_authed','invalid_auth','token_revoked','token_expired','missing_scope','invalid_refresh_token','invalid_grant'])
const noRoom=new Set(['channel_not_found','not_in_channel','team_access_not_granted','restricted_action','is_archived','cant_delete_message','cant_update_message','no_permission','thread_not_found'])
const active=new Map<string,number>()
const envelope=z.object({ok:z.boolean(),error:z.string().optional()}).passthrough()
export async function api<T>(method:Method,access:string|TeamEnv,args:Args,schema:z.ZodType<T>,team:string):Promise<T>{
  const gate=team+'/'+method
  const wait=(active.get(gate)??0)-Date.now()
  if(wait>0)throw later(Math.ceil(wait/1000))
  active.delete(gate)
  const oauth=typeof access!=='string'
  if(oauth!==(method==='oauth.v2.access'))throw remote()
  const auth=oauth?'Basic '+Buffer.from(access.BOS_SLACK_CLIENT_ID+':'+access.BOS_SLACK_CLIENT_SECRET).toString('base64'):'Bearer '+access
  const read=method.startsWith('users.')||method.startsWith('conversations.')
  const form=oauth||method.startsWith('auth.')
  const params=new URLSearchParams(Object.entries(args).map(([key,value])=>[key,String(value)]))
  const url='https://slack.com/api/'+method+(read?'?'+params:'')
  const req={...providerOptions,method:read?'GET':'POST',signal:AbortSignal.timeout(9500),
    headers:{Authorization:auth,...read?{}:{'Content-Type':form?'application/x-www-form-urlencoded':'application/json; charset=utf-8'}},
    ...read?{}:{body:form?params:JSON.stringify(args)}}
  const response=await fetch(url,req).catch(()=>null)
  if(!response)throw remote()
  if(response.status===429){
    const n=Math.min(3600,Math.max(1,Math.ceil(Number(response.headers.get('retry-after'))||60)))
    active.set(gate,Date.now()+n*1000)
    throw later(n)
  }
  if(!response.ok)throw remote()
  const decoded=envelope.safeParse(await providerJson(response,1_900_000))
  if(!decoded.success)throw remote()
  const {ok,error}=decoded.data
  if(!ok){
    const reason=error??''
    if(badToken.has(reason))throw relink()
    if(noRoom.has(reason))throw denied()
    if(reason==='ratelimited'){active.set(gate,Date.now()+60000);throw later(60)}
    if(!((reason==='already_reacted'&&method==='reactions.add')||
       (reason==='no_reaction'&&method==='reactions.remove')))throw remote()
  }
  const result=schema.safeParse(decoded.data)
  if(!result.success)throw remote()
  return result.data
}
export const person=z.object({id:remoteId,deleted:z.boolean().optional(),name:z.string().optional(),real_name:z.string().optional(),
  is_bot:z.boolean().optional(),team_id:teamId.optional(),is_stranger:z.boolean().optional(),
  profile:z.object({display_name:z.string().optional(),real_name:z.string().optional(),email:z.string().optional()}).optional()})
export const nameFor=(p:z.output<typeof person>)=>(p.profile?.display_name||p.profile?.real_name||p.real_name||p.name||p.id).slice(0,96)
export const profile=(access:string,user:string,team:string)=>api('users.info',access,{user},z.object({user:person}),team).then(r=>r.user)
