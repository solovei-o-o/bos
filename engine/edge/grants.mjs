// OAuth state for optional service grants. The primary sign-in remains with
// Sites. Keep native sessions and the platform's authentication cookies out
// of worker requests and never forward an arbitrary upstream redirect.
export const startGrant='/api/team/auth/start'
export const callback=path=>['/team-auth/google','/team-auth/slack'].includes(path)
const suffix='; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='
const name=state=>'__Host-bos-consent-'+state.slice(0,16)
const fail=()=>new Response(null,{status:403,headers:{'Cache-Control':'private, no-store'}})
const attrs={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}
export function validGrant(body){
  try{
    const d=JSON.parse(new TextDecoder().decode(body))
    if(d.provider==='slack')return d.purpose==='messages'
    return d.provider==='google'&&['mail','calendar','mirror','directory','docs'].includes(d.purpose)
  }catch{return false}
}
export async function beginGrant(response,ctx,u){
  try{
    const data=await response.json(),target=new URL(data.url)
    const pair=response.headers.get('X-bOS-Consent')||''
    const path=target.origin==='https://accounts.google.com'&&target.pathname==='/o/oauth2/v2/auth'?'/team-auth/google':
      target.origin==='https://slack.com'&&target.pathname==='/oauth/v2/authorize'?'/team-auth/slack':''
    const state=target.searchParams.get('state')||''
    if(!path||target.username||target.password||target.searchParams.get('redirect_uri')!==u.origin+path||
      !/^[\w-]{43}$/.test(state)||!/^__Host-yud-[\w-]{16}=[\w-]{43}$/.test(pair)||!pair.startsWith('__Host-yud-'+state.slice(0,16)+'='))return fail()
    const box=await ctx.key.seal(['consent',ctx.p.id,u.origin,path,state],{until:Date.now()+600000,pair})
    return Response.json({url:target.href},{headers:{...attrs,'Set-Cookie':name(state)+'='+box+suffix+600}})
  }catch{return fail()}
}
export async function browserProof(req,ctx,u){
  const state=u.searchParams.get('state')||''
  if(!/^[\w-]{43}$/.test(state)||u.searchParams.getAll('state').length!==1||
    u.searchParams.getAll('code').length>1||u.searchParams.has('error')&&u.searchParams.has('code'))return
  const key=name(state)+'='
  const matches=(req.headers.get('Cookie')||'').split(/;\s*/).filter(c=>c.startsWith(key))
  if(matches.length!==1||matches[0].length>680)return
  try{
    const value=await ctx.key.open(['consent',ctx.p.id,u.origin,u.pathname,state],matches[0].slice(key.length))
    if(value.until>Date.now()&&/^__Host-yud-[\w-]{16}=[\w-]{43}$/.test(value.pair))return value.pair
  }catch{}
}
export function finishGrant(r,u){
  let path='/crm?view=profile&connect=denied'
  if(r?.status===303){
    const loc=r.headers.get('Location')
    if(/^\/crm\?view=(?:mail|directory|docs|calendar|chat)(?:&(?:mirror=setup|mode=slack))?(?:&(?:connect|slack)=denied)?$/.test(loc||''))path=loc
  }
  const state=u.searchParams.get('state')||''
  const headers=new Headers({...attrs,Location:path})
  if(/^[\w-]{43}$/.test(state))headers.set('Set-Cookie',name(state)+'='+suffix+'0')
  return new Response(null,{status:303,headers})
}
