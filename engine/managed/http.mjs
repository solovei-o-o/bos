import {version,record,check,vault,who,readJson,one,Problem} from './secure.mjs'
import {account,allow,load,query,ticket,token,roles,view,verify} from './store.mjs'
import {connector,active} from './office.mjs'
import {mcp,invoke} from './agent.mjs'
import {advance,positions} from './attention.mjs'
import {mutate} from './operations.mjs'
const cookieName='__Host-bos-join'
const expire=cookieName+'=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax'
const headers={
  'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY',
  'X-Robots-Tag':'noindex, nofollow, noarchive','Permissions-Policy':'camera=(), geolocation=(), microphone=(), payment=()',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; media-src 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-src https://app.aio.tech; frame-ancestors 'none'; form-action 'self'"
}
const response=(body,type,extra={},status=200)=>new Response(body,{status,headers:{...headers,'Content-Type':type+'; charset=utf-8',...extra}})
const json=(x,extra,status)=>response(JSON.stringify(x),'application/json',extra,status)
function same(req,origin){
  check(req.headers.get('Origin')===origin&&['same-origin',''].includes(req.headers.get('Sec-Fetch-Site')||'')&&req.headers.get('X-bOS')==='7','origin',403)
}
function guard(req,env,url){
  check(url.protocol==='https:'&&[env.BOS_PUBLIC_URL,env.BOS_SITES_URL].includes(url.origin),'host',421)
}
async function savedCode(req,key){
  const boxed=(req.headers.get('Cookie')||'').split(/;\s*/).find(c=>c.startsWith(cookieName+'='))?.slice(cookieName.length+1)
  if(!boxed||boxed.length>512)return ''
  try{const data=await key.open(['invitation'],boxed);return data.until>Date.now()?data.code:''}catch{return ''}
}
const escaped=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
import {isOfficePath,toOffice} from '../edge/bridge.mjs'
export function serve(assets,service){
  return {async fetch(req,env,execution){
    const defer=execution?.waitUntil?.bind(execution)
    try{
      const url=new URL(req.url),path=url.pathname,method=req.method
      if(method==='POST'&&path==='/mcp'){
        // Only platform-forwarded MCP requests carry a verified Site identity.
        const body=await readJson(req,32768)
        let base={}
        if(body?.method==='tools/call'){
          if(req.headers.has('Origin'))guard(req,env,new URL(req.headers.get('Origin')))
          const key=await vault(env)
          base={db:env.DB,key,office:connector(env,service),identity:await who(req,env,key),defer}
        }
        const result=await mcp(body,base)
        return result===null?new Response(null,{status:202,headers}):json(result)
      }
      guard(req,env,url)
      const suite=active(env)
      if(isOfficePath(path)){
        check(suite,'service',503)
        const key=await vault(env),db=env.DB
        const identity=await who(req,env,key)
        check(identity,'signin',401)
        const s=await load(db,key),p=account(s,identity)
        allow(p)
        return await toOffice(req,env,{s,p,key},service)
      }
      if(method==='GET'||method==='HEAD'){
        const asset=Object.hasOwn(assets.files,path)&&assets.files[path]
        if(asset){
          const [content,type]=asset
          return response(method==='GET'?content:null,type,{'Cache-Control':'public,max-age=31536000,immutable'})
        }
        if(['/','/join','/team','/dot','/tasks','/finance','/space','/chat','/settings'].includes(path)){
          const overlay=suite&&['/dot','/team'].includes(path)&&url.searchParams.get('overlay')==='1'
          const framing=overlay?{'X-Frame-Options':'SAMEORIGIN','Content-Security-Policy':headers['Content-Security-Policy'].replace("frame-ancestors 'none'","frame-ancestors 'self'")}:{}
          return response(method==='GET'?assets.index.replaceAll('__BOS_COMPANY__',()=>escaped(env.BOS_COMPANY)):null,'text/html',framing)
        }
        if(path==='/robots.txt')return response('User-agent: *\nDisallow: /\n','text/plain')
      }
      if(!path.startsWith('/api/'))throw new Problem('missing',404)
      check(method==='POST','method',405)
      same(req,url.origin)
      const d=await readJson(req)
      check(record(d))
      const key=await vault(env)
      const db=env.DB
      const identity=await who(req,env,key)
      const base={identity,key,db,office:connector(env,service),defer}
      const now=Date.now()
      if(path==='/api/stage'){
        check(typeof d.code==='string'&&/^[A-Za-z0-9_-]{43}$/.test(d.code),'expired',410)
        const ticket=await key.seal(['invitation'],{code:d.code,until:now+900000})
        return json({ok:true},{'Set-Cookie':cookieName+'='+ticket+'; Path=/; Max-Age=900; HttpOnly; Secure; SameSite=Lax'})
      }
      if(path==='/api/discard')return json({ok:true},{'Set-Cookie':expire})
      if(path==='/api/me'&&!identity)return json({status:'signin',version})
      check(identity,'signin',401)
      if(path==='/api/act'){
        if(d.action==='join')d.code=await savedCode(req,key)
        const result=await mutate(base,d)
        return json(result,d.action==='join'?{'Set-Cookie':expire}:{})
      }
      const s=await load(db,key),p=account(s,identity)
      const ctx={...base,s,p}
      if(path==='/api/me'&&!p){
        const role=await ticket(s,key,await savedCode(req,key),now)
        return json({version,name:identity.name,status:!s.seq&&identity.founder?'enroll':role?'join':'locked',role})
      }
      allow(p)
      if(path==='/api/signal'){
        const [q]=(await query(ctx,'brief',{limit:1})).list
        // Event state only. The thread contents never enter the spatial UI.
        const recent=q?.author===p.id&&now-(q.answered??q.at)<30*60000
        return json({phase:recent&&q.status==='open'?'queued':recent&&q.status==='answered'&&!q.applied?'answered':'ready'})
      }
      if(path==='/api/me'){
        const read=await positions(ctx)
        if(d.seq===s.seq&&d.user===p.id)return json({status:'same',seq:s.seq,version,read})
        const state=await view(ctx)
        state.read=read
        state.suite=suite
        return json({status:'ready',version,...state})
      }
      if(path==='/api/read')return json(await advance(ctx,d))
      if(path==='/api/link'){
        allow(p,'owner')
        const role=one(d.role,roles),inv=s.invites[role]
        check(inv&&inv.until>now,'expired',410)
        return json({link:env.BOS_PUBLIC_URL+'/#join='+await token(key,role,inv),until:inv.until})
      }
      if(path==='/api/integrity')return json(await verify(ctx))
      if(path==='/api/history'){
        const kind=one(d.kind,['brief','event','archive'])
        check(Number.isSafeInteger(d.before)&&d.before>0)
        const states=kind==='brief'&&d.states===true
        const part=await query(ctx,kind==='archive'?'chat':kind,{before:d.before,...(kind==='brief'&&d.waiting===true?{active:true}:{}),
          ...(states?{limit:96}:{})})
        // The private scene's queue index needs status and time only.
        // Ordinary paging still reads the original row on demand.
        if(states)part.list=part.list.map(({id,seq,status,at,answered,proposal,applied})=>
          ({id,seq,status,at,answered,proposal:!!proposal,...(applied?{applied:{at:applied.at}}:{})}))
        return json(part)
      }
      if(path==='/api/tool')return json(await invoke(ctx,d.name,d.input,'webmcp'))
      throw new Problem('missing',404)
    }catch(error){
      if(error instanceof Problem)return json({error:error.message},undefined,error.status)
      return json({error:'service'},undefined,503)
    }
  }}
}
