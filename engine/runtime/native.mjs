// Hand over only a short-lived OAuth start ticket to the system browser.
// The caller's session, provider tokens and proof cookies stay in their
// original cookie jars. The server consumes state only in the returning app.
import {seal,unpack} from './core.mjs'
export const marker='BOSWindow/6.4'
const destinations=new Map([
  ['https://accounts.google.com/o/oauth2/v2/auth','/team-auth/google'],
  ['https://appleid.apple.com/auth/authorize','/team-auth/apple'],
  ['https://slack.com/oauth/v2/authorize','/team-auth/slack'],
  ['https://auth.openai.com/api/accounts/authorize','/team-auth/openai']
])
const allowed=new Set(destinations.values())
const mask=s=>'__Host-bos-return-'+s.slice(0,16)
const valid=s=>!!s&&/^[\w-]{43}$/.test(s)
const forbidden=()=>new Response(null,{status:403,headers:{'Cache-Control':'no-store'}})
const redirect=(target,state,ticket='')=>new Response(null,{status:303,headers:{Location:target,
  'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','Set-Cookie':mask(state)+'='+ticket+
  '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(ticket?600:0)}})
function parse(env,step,u,s,age){
  if(!s||!/^[\w-]{64,8500}$/.test(s))throw Error()
  const o=JSON.parse(unpack(env,['native-auth/1',u.origin,step],'ym1.'+s))
  if(!valid(o.state)||!Number.isSafeInteger(o.at)||Math.abs(o.at-Date.now())>age||!allowed.has(o.path))throw Error()
  return o
}
const box=(env,step,u,data)=>seal(env,['native-auth/1',u.origin,step],JSON.stringify({...data,at:Date.now()})).slice(4)
function provider(url,origin){
  const p=URL.parse(url)
  const path=p&&destinations.get(p.origin+p.pathname),state=p?.searchParams.get('state')
  if(!path||!valid(state)||p.username||p.password||p.hash||p.searchParams.getAll('state').length!==1||
    p.searchParams.getAll('redirect_uri').length!==1||p.searchParams.get('redirect_uri')!==origin+path)throw Error()
  return {state,path}
}
export async function nativeStart(req,reply,env){
  if(!reply.ok||!req.headers.get('user-agent')?.includes(marker))return reply
  try{
    const u=new URL(req.url),{url}=await reply.json()
    const {state,path}=provider(url,u.origin)
    const ticket=box(env,'start',u,{state,path,url})
    if(ticket.length>8500)throw Error()
    const headers=new Headers({'Cache-Control':'private, no-store'})
    for(const c of reply.headers.getSetCookie())headers.append('Set-Cookie',c)
    return Response.json({url:u.origin+'/app-login?ticket='+ticket},{headers})
  }catch{return forbidden()}
}
export function nativeReturn(req,env){
  try{
    const u=new URL(req.url),q=u.searchParams
    if(u.pathname==='/app-login'){
      if(q.size!==1||req.method!=='GET')return forbidden()
      const data=parse(env,'start',u,q.get('ticket'),90000)
      const {state,path}=provider(data.url,u.origin)
      if(data.path!==path||data.state!==state)return forbidden()
      return redirect(data.url,state,box(env,'return',u,{state,path}))
    }
    if(!allowed.has(u.pathname))return null
    const state=q.get('state')
    if(!valid(state)||q.getAll('state').length!==1)return forbidden()
    const all=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(c=>c.startsWith(mask(state)+'='))
    if(!all.length)return null
    if(all.length!==1)return forbidden()
    const data=parse(env,'return',u,all[0].split('=')[1],600000)
    const field=q.has('error')?'error':'code',value=q.get(field)
    if(data.path!==u.pathname||data.state!==state||!value||value.length>4096||q.getAll(field).length!==1||
        q.has('error')&&q.has('code'))return forbidden()
    return redirect('workspaceboslocal://login'+u.pathname+'?'+new URLSearchParams({state,[field]:value}),state)
  }catch{return forbidden()}
}
