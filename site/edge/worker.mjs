// Static distribution only. No routes for users, business records or agent
// callbacks. Do not attach another Worker's data bindings to this deployment.
import {demoAsset,demoFile} from '../src/worker.mjs'
const headers={
  'Content-Security-Policy':"default-src 'none'; base-uri 'none'; object-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'none'",
  'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
  'Cross-Origin-Resource-Policy':'same-origin','Cross-Origin-Opener-Policy':'same-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cache-Control':'no-store'
}
const error=(status,extra={})=>new Response(null,{status,headers:{...headers,...extra}})
const known={
  html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',
  svg:'image/svg+xml',webp:'image/webp',png:'image/png',woff2:'font/woff2',txt:'text/plain; charset=utf-8',
  xml:'application/xml; charset=utf-8',json:'application/json; charset=utf-8'
}
export function distribution({origin,files,version,build}){
  const list=new Set(files)
  const redirect=target=>new Response(null,{status:308,headers:{...headers,Location:target}})
  return {async fetch(req,env){
    try{
      const url=new URL(req.url),path=url.pathname
      const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname)
      if(!local&&url.host!==new URL(origin).host)return error(404)
      if(!['GET','HEAD'].includes(req.method))return error(405,{Allow:'GET, HEAD'})
      if(!local&&url.protocol!=='https:')return redirect(origin+path+url.search)
      if(!/^\/[a-zA-Z0-9_.@/+~-]*$/.test(path)||path.includes('//')||path.includes('/.'))return error(404)
      if(path==='/api/release'){
        // A preview must never look like a notarized in-app update.
        return new Response(req.method==='HEAD'?null:JSON.stringify({version,build,channel:'preview',available:false,notarized:false}),{
          headers:{...headers,'Content-Type':known.json}})
      }
      const file=path==='/favicon.ico'?'/logo.svg':path.endsWith('/')?path+'index.html':path
      if(!list.has(file)){
        if(list.has(file+'/index.html'))return redirect(url.origin+path+'/'+url.search)
        return error(404)
      }
      if(file.startsWith('/demo/')){
        if(!demoFile(file))return error(404)
        return await demoAsset(req,env,file)
      }
      const response=await env.ASSETS.fetch(new Request(new URL(file,url.origin),{method:req.method}))
      if(response.status!==200)return error(response.status===404?404:503)
      const h=new Headers(headers),suffix=file.split('.').pop()
      const download=file.startsWith('/download/')
      const name=file.split('/').pop()
      if(download){
        h.set('Content-Security-Policy',"default-src 'none'; sandbox; frame-ancestors 'none'")
        h.set('Content-Type',suffix==='json'?known.json:suffix==='gz'?'application/gzip':/^(?:txt|md|sha256)$/.test(suffix)||!name.includes('.')?known.txt:'application/octet-stream')
        if(suffix!=='json'&&suffix!=='txt')h.set('Content-Disposition','attachment; filename="'+name+'"')
        h.set('Cache-Control','public, max-age=0, must-revalidate, no-transform')
      }else{
        if(!Object.hasOwn(known,suffix))return error(404)
        h.set('Content-Type',known[suffix])
        if(['woff2','png','webp','svg'].includes(suffix))h.set('Cache-Control','public, max-age=1800')
      }
      for(const name of ['Content-Length','Content-Encoding','ETag','Last-Modified']){
        if(response.headers.has(name))h.set(name,response.headers.get(name))
      }
      return new Response(req.method==='HEAD'?null:response.body,{headers:h})
    }catch{return error(503)}
  }}
}
