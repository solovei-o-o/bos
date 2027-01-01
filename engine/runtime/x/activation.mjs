// HTTPS first run only. The setup route goes away once the owner exists.
// Only the public challenge is readable across origins from b10s.click.
import {createServer} from 'node:https'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {transport} from '../transport.mjs'
import {endpoint} from '../listener.mjs'
import {lock} from '../lock.mjs'
import {local,site} from '../instance.mjs'
import {serveRequests} from '../http-lifecycle.mjs'
import {layout,provision} from './provision.mjs'

const common={
  'cache-control':'private, no-store','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'x-frame-options':'DENY','referrer-policy':'no-referrer','x-content-type-options':'nosniff',
  'permissions-policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
}
const issues=new Set(['link','format','taken','expired','identity','busy','price','capacity','key','provider','declined','office'])
const staticRoot=join(import.meta.dirname,'setup')
const assets=()=>JSON.parse(readFileSync(join(import.meta.dirname,'setup-assets.json'),'utf8'))
function send(res,code,content,headers={}){
  res.writeHead(code,{...common,'content-type':'application/json; charset=utf-8',...headers})
  res.end(Buffer.isBuffer(content)?content:JSON.stringify(content))
}
const reserved=['host','origin','content-type','content-length','content-encoding','sec-fetch-site','x-bos-setup']
const bad=()=>{throw Object.assign(Error('Invalid request'),{issue:'format'})}
async function body(req,origin){
  const h=req.headers
  if(h.origin!==origin||!['same-origin',undefined].includes(h['sec-fetch-site'])||h['x-bos-setup']!=='1'||
     h['content-type']!=='application/json'||h.authorization||h['content-encoding']||Number(h['content-length'])>8192)bad()
  let used=0
  const chunks=[]
  for await(const part of req){
    if((used+=part.length)>8192)bad()
    chunks.push(part)
  }
  let data
  try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))}catch{bad()}
  if(!data||typeof data!=='object'||Array.isArray(data))bad()
  return data
}

export function endpointHandler(origin,controller,onReady){
  const host=new URL(origin).host
  const files=assets()
  return async(req,res)=>{
    try{
      if(req.headers.host!==host||reserved.some(k=>req.headersDistinct[k]?.length>1))return send(res,421,{})
      if(req.method==='GET'||req.method==='HEAD'){
        if(req.url==='/.well-known/bos-setup'){
          const state=controller.publicStatus()
          return send(res,state?200:410,state??{},{'access-control-allow-origin':'https://b10s.click'})
        }
        const file=req.url==='/'?'index.html':req.url.slice(1)
        if(!req.url.startsWith('/')||!Object.hasOwn(files,file))return send(res,404,{})
        const bytes=readFileSync(join(staticRoot,file))
        return send(res,200,bytes,{'content-type':files[file].type,'content-length':bytes.length})
      }
      if(req.method!=='POST'||req.url!=='/setup')return send(res,404,{})
      const reply=await controller.handle(await body(req,origin))
      send(res,200,reply)
    }catch(error){
      const issue=issues.has(error?.issue)?error.issue:'office'
      if(!res.headersSent)send(res,issue==='link'?403:issue==='busy'?409:400,{error:issue},{connection:'close'})
    }finally{
      if(controller.result)onReady()
    }
  }
}

async function setup(paths,env,signal){
  const origin=site(paths.origin)
  const {port,host}=endpoint(origin,{port:env.BOS_PORT,bind:env.BOS_BIND})
  const controller=await provision(paths)
  if(controller.existing)return controller.existing
  let live,refresh
  try{
    let ready
    const complete=new Promise(resolve=>{ready=resolve})
    const server=createServer({...transport({tls:paths.tls,strictHybrid:!local(origin)}),
      headersTimeout:8000,requestTimeout:12000,maxHeaderSize:16000,keepAliveTimeout:2500,handshakeTimeout:8000})
    refresh=()=>{
      try{
        const {tls}=layout(env)
        server.setSecureContext(transport({tls,strictHybrid:!local(origin)}))
        paths.tls=tls
      }catch{console.error('Check the renewed certificate files.')}
    }
    process.on('SIGHUP',refresh)
    server.maxConnections=96
    live=serveRequests(server,endpointHandler(paths.origin,controller,ready))
    signal.throwIfAborted()
    await new Promise((ok,fail)=>{
      server.once('error',fail)
      server.listen({host,port},()=>{server.off('error',fail);ok()})
    })
    server.once('error',ready)
    signal.addEventListener('abort',ready,{once:true})
    signal.throwIfAborted()
    console.log('bOS X activation ready')
    await complete
    // Let the browser consume its final receipt before handing port 443 back.
    await new Promise(ok=>setTimeout(ok,800))
    signal.throwIfAborted()
    if(!controller.result)throw Error('Activation interrupted')
    return controller.result
  }finally{if(refresh)process.off('SIGHUP',refresh)
    await live?.stop();await controller.stop()}
}

export async function activate(env){
  const paths=layout(env)
  const unlock=lock(paths.home)
  const ac=new AbortController(),close=()=>ac.abort()
  process.once('SIGINT',close)
  process.once('SIGTERM',close)
  try{
    const setting=await setup(paths,env,ac.signal)
    env.BOS_X_MODEL=setting.model
    env.BOS_X_COMPUTE=setting.compute
  }finally{
    process.off('SIGINT',close)
    process.off('SIGTERM',close)
    unlock()
  }
}
