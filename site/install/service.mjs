import {workspaceVersion} from '../../app/lib/workspace-version.mjs'
import {fetchMarket} from './market.mjs'
import {archive} from './downloads.mjs'
import {bounded,client,customer,catalogue,order,lookup,issuer,prefix,problem,validSHA,nameFor} from './logic.mjs'
import {publicIPv4} from '../../engine/runtime/x/address.mjs'
const safe={
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self' https:; form-action 'none'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Opener-Policy':'same-origin',
  'Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cache-Control':'private, no-store','CDN-Cache-Control':'no-store'
}
const result=(data,status=200)=>Response.json(data,{status,headers:safe})
const known=new Set(['price','capacity','key','busy','format','slow','rejected','provider','confirm','ssh','ambiguous'])
const fields={
  options:['token'],order:['token','quote','challenge','accept','ssh','secret'],state:['token','challenge'],recheck:['token','challenge']
}
export function application({release,version,files,kits={},ledger,staticFile,call=fetch,site=issuer,market=model=>fetchMarket(call,model)}){
  if(!validSHA(release))throw Error('Missing installer digest')
  return async request=>{
    try{
      const url=new URL(request.url),path=url.pathname
      if(url.origin!==site||url.search||url.hash||url.username||url.password)return result({},404)
      if(path===prefix.slice(0,-1)&&['GET','HEAD'].includes(request.method))return new Response(null,
        {status:308,headers:{...safe,location:site+prefix}})
      if(!path.startsWith(prefix))
        return result({},404)
      const route=path.slice(prefix.length)
      if(route.startsWith('api/')){
        const action=route.slice(4)
        if(!Object.hasOwn(fields,action))return result({},404)
        if(request.method!=='POST')return result({},405)
        const h=request.headers
        if(h.get('origin')!==site||!['same-origin',null].includes(h.get('sec-fetch-site'))||
          h.get('x-bos-setup')!=='1'||h.get('content-type')!=='application/json'||
          h.has('authorization')||h.has('content-encoding')||Number(h.get('content-length'))>8192)return result({},403)
        const data=await bounded(request.body,8192)
        if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(k=>!fields[action].includes(k)))
          return result({error:'format'},400)
        const get=client(data.token,call)
        if(action==='state'||action==='recheck'){
          if(!validSHA(data.challenge))problem('format')
          const name=nameFor(data.challenge)
          const match=await lookup(get,name)
          if(match)return result(match)
          const account=await customer(get)
          const saved=await ledger(account,data.challenge,action==='state'?'check':'retire')
          if(saved==='same')return result({name,status:'unknown'})
          if(action==='state')return result({name,status:'unsubmitted'})
          if(saved!=='closed')problem('busy',409)
          return result({...await catalogue(get,release,account),release})
        }
        const account=await customer(get)
        if(action==='options')return result({...await catalogue(get,release,account),release})
        return result(await order(get,ledger,account,release,data))
      }
      if(!['GET','HEAD'].includes(request.method))return result({},405)
      const head=request.method==='HEAD'
      const price=/^market(?:-(4b|9b))?\.json$/.exec(route)
      if(price){
        if(head)return new Response(null,{headers:{...safe,'Content-Type':'application/json'}})
        const data=await market(price[1]||'35b')
        return data?result({...data,now:Date.now()}):result({error:'provider'},503)
      }
      if(route==='ip'){
        const ip=request.headers.get('cf-connecting-ip')
        if(!publicIPv4(ip))return result({},404)
        return new Response(head?null:ip,{headers:{...safe,'Content-Type':'text/plain; charset=utf-8'}})
      }
      if(route==='version.json')return new Response(head?null:JSON.stringify({version:version??workspaceVersion,release}),
        {headers:{...safe,'Content-Type':'application/json'}})
      const download=/^kit\/([a-f0-9]{64})\.tar\.gz$/.exec(route)?.[1]
      if(download&&Object.hasOwn(kits,download))return archive(request,kits[download],staticFile,safe)
      const file=route||'index.html'
      if(file.endsWith('.part')||!Object.hasOwn(files,file))return result({},404)
      const received=await staticFile(file)
      if(received.status!==200)return result({},503)
      const {type,immutable}=files[file]
      const headers=new Headers({...safe,'Content-Type':type})
      if(immutable){
        headers.set('Cache-Control','public, max-age=31536000, immutable')
        headers.delete('CDN-Cache-Control')
      }
      return new Response(head?null:received.body,{headers})
    }catch(e){
      if(known.has(e?.error))return result({error:e.error},e.status)
      return result({error:'provider'},503)
    }
  }
}
