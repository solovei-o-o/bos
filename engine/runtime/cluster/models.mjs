// Optional model traffic on Kubernetes. A different internal port for each
// provider fixes the destination before a byte of the request is received.
// The office initiates TLS to the vendor through the service. No app, employee
// or model can configure a network address, path, origin override or proxy.
import {agentCatalog as kit} from '../core.mjs'
import {BlockList,isIPv4,createServer,connect} from 'node:net'
import {lookup} from 'node:dns/promises'
import {request} from 'node:https'
import {Readable} from 'node:stream'
import {checkServerIdentity} from 'node:tls'
const ports=Object.freeze({openrouter:10443,openai:11443,anthropic:12443})
export const internal=Object.freeze([
  '0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12',
  '192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16','198.18.0.0/15',
  '198.51.100.0/24','203.0.113.0/24','224.0.0.0/4','240.0.0.0/4'
])
const deny=new BlockList()
for(const range of internal){
  const [addr,len]=range.split('/')
  deny.addSubnet(addr,Number(len))
}
export const publicIp=addr=>isIPv4(addr)&&!deny.check(addr)
export const allowed=list=>Array.isArray(list)&&list.length<=kit.hosted.length&&new Set(list).size===list.length&&list.every(p=>kit.hosted.includes(p))
export function endpoints(list){
  if(!allowed(list))throw Error('Incorrect provider configuration')
  return kit.hosted.filter(p=>list.includes(p)).map(kind=>({kind,host:kit.domain[kind],port:ports[kind]}))
}
export const enabled=env=>endpoints(env.BOS_CLUSTER_MODELS?env.BOS_CLUSTER_MODELS.split(','):[])
const api={
  'openrouter':{GET:['/api/v1/key','/api/v1/models','/api/v1/endpoints/zdr'],POST:['/api/v1/chat/completions']},
  'openai':{GET:['/v1/models'],POST:['/v1/responses']},
  'anthropic':{GET:['/v1/models?limit=100'],POST:['/v1/messages']}
}
export function transport(routes,send=request){
  return async(url,opt)=>{
    const dest=new URL(url)
    const route=routes.find(r=>dest.origin==='https://'+r.host)
    if(!route||dest.username||dest.password||dest.hash||!['GET','POST'].includes(opt.method)||
       !api[route.kind][opt.method].includes(dest.pathname+dest.search))throw Error('Unknown provider route')
    opt.signal.throwIfAborted()
    return new Promise((resolve,reject)=>{
      const req=send({hostname:'bos-models',port:route.port,agent:false,method:opt.method,
        headers:{...opt.headers,Host:route.host,'Accept-Encoding':'identity'},path:dest.pathname+dest.search,
        servername:route.host,checkServerIdentity:(_,cert)=>checkServerIdentity(route.host,cert),
        rejectUnauthorized:true,minVersion:'TLSv1.2',signal:opt.signal},res=>{
        // Deliberately do not follow redirects, forward cookies or relay vendor
        // headers. The shared provider adapter caps the response while reading.
        const headers={}
        for(const k of ['content-length','content-type'])if(res.headers[k])headers[k]=res.headers[k]
        const status=res.statusCode??502
        if(status<200||status>599){res.destroy();reject(Error('Invalid status'));return}
        if(status===204||status===205||status===304){res.destroy();resolve(new Response(null,{status,headers}));return}
        resolve(new Response(Readable.toWeb(res),{status,headers}))
      })
      req.once('error',reject)
      req.end(opt.body)
    })
  }
}
export function relay(route,resolve=lookup,dial=connect){
  const server=createServer({pauseOnConnect:true},client=>{
    let remote
    const end=()=>{client.destroy();remote?.destroy()}
    client.setTimeout(100000,end)
    client.on('close',end).on('error',end)
    async function pipe(){
      const addresses=await resolve(route.host+'.',{family:4,all:true})
      if(client.destroyed)return
      const addr=addresses.find(a=>publicIp(a.address))
      if(!addr)return end()
      // Connect only to the same numeric address that was checked.
      remote=dial({host:addr.address,family:4,port:443})
      remote.setTimeout(10000,end)
      remote.on('close',end).on('error',end).once('connect',()=>{
        remote.setTimeout(100000,end)
        remote.pipe(client).pipe(remote)
      })
    }
    void pipe().catch(end)
  })
  server.maxConnections=48
  return server
}
