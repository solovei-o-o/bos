import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve,join,dirname} from 'node:path'
import {createReadStream,lstatSync,readFileSync,realpathSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createServer} from 'node:http'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {sceneBytes} from './prepare.mjs'
import worker,{download,version,deliver,publicPaths,demoFile} from './src/worker.mjs'

const defaults=fileURLToPath(new URL('./public/',import.meta.url))
const types={json:'application/json',webp:'image/webp',txt:'text/plain',mjs:'text/javascript',png:'image/png',svg:'image/svg+xml',js:'text/javascript; charset=utf-8',html:'text/html; charset=utf-8',css:'text/css; charset=utf-8'}
const hash=async path=>{
  const h=createHash('sha256')
  for await(const part of createReadStream(path))h.update(part)
  return h.digest('hex')
}
export async function preview({folder=defaults,port=4587,local=false}={}){
  folder=realpathSync(folder)
  let model
  const assets={async fetch(req){
    const p=new URL(req.url).pathname
    if(!publicPaths.has(p)&&demoFile(p)!==p)return new Response(null,{status:404})
    if(p==='/spatial.js'&&folder===defaults.replace(/\/$/,'')){
      model??=sceneBytes()
      return new Response(req.method==='HEAD'?null:await model,{headers:{'content-type':types.js}})
    }
    const file=join(folder,p)
    if(realpathSync(file)!==file||!lstatSync(file).isFile())throw Error('Unexpected asset path')
    return new Response(req.method==='HEAD'?null:readFileSync(file),{headers:{'content-type':types[p.split('.').pop()]}})
  }}
  const dmg=join(folder,download)
  let release
  if(local){
    const stats=lstatSync(dmg)
    if(!stats.isFile()||realpathSync(dmg)!==dmg||stats.size<1)throw Error('Mac disk image expected')
    const pin=await hash(dmg)
    const manifest=JSON.parse(readFileSync(join(folder,'local-release.json'),'utf8'))
    if(manifest?.version!==version||manifest?.channel!=='local'||manifest.mac.href!==download.slice(1)||manifest.mac.sha256!==pin||manifest.mac.bytes!==stats.size)throw Error('Local manifest mismatch')
    release={info:{pin,object:{size:stats.size}},manifest,stats}
  }
  const fail=(res,n)=>{res.writeHead(n,{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end()}
  const service=createServer(async(req,res)=>{
    try{
      const host='127.0.0.1:'+service.address().port
      if(req.headers.host!==host||!req.url.startsWith('/')||req.url.startsWith('//')||
          req.headers['sec-fetch-site']==='cross-site'||req.headers.origin&&req.headers.origin!=='http://'+host)return fail(res,403)
      if(!['GET','HEAD'].includes(req.method))return fail(res,405)
      const request=new Request('http://'+host+req.url,{headers:req.headers,method:req.method})
      let reply
      if(release&&req.url===download){
        const now=lstatSync(dmg)
        if(now.ino!==release.stats.ino||now.size!==release.stats.size||now.mtimeMs!==release.stats.mtimeMs)return fail(res,409)
        reply=await deliver(request,release.info,r=>Readable.toWeb(createReadStream(dmg,r?{start:r.offset,end:r.offset+r.length-1}:{})))
      }else if(release&&req.url==='/api/release'){
        reply=new Response(req.method==='HEAD'?null:JSON.stringify(release.manifest),{headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})
      }else reply=await worker.fetch(request,{ASSETS:assets})
      res.writeHead(reply.status,Object.fromEntries(reply.headers))
      if(reply.body&&req.method!=='HEAD')await pipeline(Readable.fromWeb(reply.body),res)
      else res.end()
    }catch{if(res.headersSent)res.destroy();else fail(res,500)}
  })
  await new Promise((ok,bad)=>service.once('error',bad).listen(port,'127.0.0.1',ok))
  return {base:'http://127.0.0.1:'+service.address().port,close:()=>new Promise(ok=>{service.close(ok);service.closeAllConnections()})}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const path=process.argv[2]
  const site=await preview(path?{folder:resolve(path),local:true}:{})
  console.log('bOS local · '+site.base)
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>site.close())
}
