// This is a distribution surface only. It never receives company records,
// employee tokens or install profiles. A source build is unavailable here.
export const version='8.0.0'
export const download='/downloads/Workspace-bOS-'+version+'-macOS-arm64.dmg'
export const publicPaths=new Set(['/', '/index.html', '/styles.css', '/portal.js', '/explore.js', '/explore.css', '/spatial.js', '/logo.svg', '/release.js',
  ...['suite','crm','tracker','workspace','agent','trading','finance','conversation'].map(id=>'/images/'+id+'.png'),
  ...['uk','en','ru','he'].map(lang=>'/images/first-'+lang+'.png')])
const headers={
  'Content-Security-Policy':"default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY',
  'Referrer-Policy':'no-referrer',
  'Cross-Origin-Resource-Policy':'same-origin',
  'Cross-Origin-Opener-Policy':'same-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cache-Control':'no-store'
}
const status=(code,msg,extra={})=>new Response(msg,{status:code,headers:{...headers,...extra,'Content-Type':'text/plain; charset=utf-8'}})
const hex=bytes=>bytes?[...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join(''):''
const digest=code=>/^[a-f0-9]{64}$/.test(code)
async function available(env){
  const pin=env.BOS_SIGNED_MAC_SHA256
  if(env.BOS_CHANNEL!=='notarized'||!env.RELEASES||!digest(pin))return
  const key='mac/'+version+'/'+pin+'.dmg'
  const object=await env.RELEASES.head(key)
  if(!object||!Number.isSafeInteger(object.size)||object.size<=0||hex(object.checksums?.sha256)!==pin||
    object.customMetadata?.channel!=='notarized'||object.customMetadata?.version!==version)return
  return {object,pin,key}
}

export function byteRange(value,total){
  if(value===null)return null
  const m=/^bytes=(\d*)-(\d*)$/.exec(value.trim())
  if(!m||!m[1]&&!m[2])return false
  const start=m[1]?Number(m[1]):Math.max(0,total-Number(m[2]))
  const end=m[1]&&m[2]?Math.min(total-1,Number(m[2])):total-1
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=total)return false
  return {offset:start,length:end-start+1}
}
export async function deliver(req,info,read){
  const {pin,object:{size}}=info
  const h=new Headers({...headers,'Content-Type':'application/x-apple-diskimage','Accept-Ranges':'bytes',
    'Content-Disposition':'attachment; filename="'+download.split('/').pop()+'"','ETag':'"'+pin+'"',
    'Cache-Control':'private, no-cache, no-transform','X-Checksum-Sha256':pin})
  const match=req.headers.get('if-range')
  const r=req.method==='HEAD'||(match&&match!==h.get('etag'))?null:byteRange(req.headers.get('range'),size)
  if(r===false)return status(416,'Range unavailable',{'Content-Range':'bytes */'+size})
  if(r)h.set('Content-Range','bytes '+r.offset+'-'+(r.offset+r.length-1)+'/'+size)
  h.set('Content-Length',String(r?r.length:size))
  if(req.method==='HEAD')return new Response(null,{headers:h})
  const stream=await read(r)
  if(!stream)return status(503,'Package changed')
  return new Response(stream,{status:r?206:200,headers:h})
}
// Dedicated static build. No company backend or storage is bound here.
// The child lives on the same origin so only it may be framed by its parent.
export function demoFile(path){
  if(path==='/demo'||path==='/demo/')return '/demo/index.html'
  if(path==='/demo/desk/')return '/demo/desk/index.html'
  return /^\/demo\/(?:(?:assets|licenses|ym-(?:notify|auth|studio)|desk)\/)?[A-Za-z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.(?:html|js|mjs|css|txt|json|webp|png|svg)$/.test(path)?path:null
}
export async function demoAsset(req,env,file){
  const asset=await env.ASSETS.fetch(new Request(new URL(file,req.url),{method:req.method}))
  if(!asset.ok)return status(404,'Unavailable')
  const h=new Headers(headers)
  const child=file.startsWith('/demo/desk/')
  h.set('Content-Security-Policy',"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; worker-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; "+(child?"frame-src blob:; frame-ancestors 'self'":"frame-src 'self'; frame-ancestors 'none'"))
  if(child)h.set('X-Frame-Options','SAMEORIGIN')
  const type=asset.headers.get('content-type')
  if(type)h.set('Content-Type',type)
  return new Response(req.method==='HEAD'?null:asset.body,{headers:h})
}
async function route(req,env){
  const url=new URL(req.url)
  if(!['GET','HEAD'].includes(req.method))return status(405,'Read only',{Allow:'GET, HEAD'})
  const head=req.method==='HEAD',path=url.pathname
  const demo=demoFile(path)
  if(demo)return demoAsset(req,env,demo)
  if(url.search||!publicPaths.has(path)&&!['/api/release',download].includes(path))return status(404,'Unavailable')
  if(path==='/api/release'||path===download){
    const info=await available(env)
    if(path==='/api/release'){
      const out={version,channel:info?'notarized':'preview',mac:info?{href:download,sha256:info.pin,bytes:info.object.size}:null}
      return new Response(head?null:JSON.stringify(out),{headers:{...headers,'Content-Type':'application/json; charset=utf-8'}})
    }
    if(!info)return status(404,'Mac release unavailable')
    return deliver(req,info,async range=>{
      const data=await env.RELEASES.get(info.key,{onlyIf:{etagMatches:info.object.etag},...(range?{range}:{})})
      if(!data?.body||data.size!==info.object.size||hex(data.checksums?.sha256)!==info.pin)return null
      return data.body
    })
  }
  const asset=await env.ASSETS.fetch(new Request(new URL(path==='/'?'/index.html':path,url.origin),{method:req.method}))
  if(!asset.ok)return status(404,'Unavailable')
  const h=new Headers(headers)
  if(asset.headers.has('content-type'))h.set('Content-Type',asset.headers.get('content-type'))
  if(path.startsWith('/images/')||path==='/logo.svg')h.set('Cache-Control','public, max-age=3600')
  return new Response(head?null:asset.body,{headers:h})
}
export default {async fetch(req,env){
  try{return await route(req,env)}catch{return status(503,'Service unavailable')}
}}
