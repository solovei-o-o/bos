// One HTTPS GET to a named public service or a host pinned by an operator.
// Callers provide no request URL, method, headers or query. No cookies or redirects.
import {lookup} from 'node:dns/promises'
import {request} from 'node:https'
import {privateV4} from '../listener.mjs'
import {publicIPv4} from '../x/address.mjs'
const fail=()=>{throw Error('Service unavailable')}
export const dnsName=s=>typeof s==='string'&&s.length<=253&&
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(s)&&
  !/\.(?:internal|local|localhost|home|lan|arpa|invalid|onion)$/.test(s)

export function publicGet(resolve=lookup,send=request,pin){
  return async (url,{method,signal,headers})=>{
    const u=new URL(url)
    if(u.protocol!=='https:'||method!=='GET'||u.username||u.password||u.port||u.hash||!dnsName(u.hostname))fail()
    signal.throwIfAborted()
    let address
    if(pin){
      if(u.hostname!==pin.host||!privateV4(pin.ipv4))fail()
      address=pin.ipv4
    }else{
      const rows=await resolve(u.hostname,{family:4,all:true,verbatim:true})
      signal.throwIfAborted()
      if(!rows.length||rows.some(item=>item.family!==4||!publicIPv4(item.address)))fail()
      address=rows[0].address
    }
    return await new Promise((ok,no)=>{
      const reject=()=>no(Error('Service unavailable'))
      const req=send({hostname:address,port:443,servername:u.hostname,method:'GET',path:u.pathname+u.search,
        signal,agent:false,timeout:6500,headers:{...headers,host:u.hostname},rejectUnauthorized:true,minVersion:'TLSv1.2',
        maxHeaderSize:16384},res=>{
        res.once('error',reject)
        if(res.statusCode!==200||!/^application\/(?:[\w.-]+\+)?json\b/i.test(res.headers['content-type']||'')||
          Number(res.headers['content-length']||0)>limit||res.headers['content-encoding']&&!/^identity$/i.test(res.headers['content-encoding'])){
          res.destroy()
          return reject()
        }
        let size=0
        const parts=[]
        res.on('data',part=>{
          if((size+=part.length)>limit){res.destroy();reject()}
          else parts.push(part)
        })
        res.once('aborted',reject)
        res.once('end',()=>{
          if(res.complete===false||size>limit)return reject()
          ok(new Response(Buffer.concat(parts),{headers:{'content-type':'application/json'}}))
        })
      })
      req.once('timeout',()=>{req.destroy();reject()})
      req.once('error',reject)
      req.end()
    })
  }
}
const limit=512*1024
export async function fetchRecord(target,fetcher=publicGet()){
  const {url,headers}=target
  const signal=AbortSignal.timeout(8500)
  const options={method:'GET',headers:{accept:'application/json','user-agent':'Workspace-bOS',...headers},
    credentials:'omit',cache:'no-store',redirect:'error',signal}
  let abort
  try{
    const reply=await Promise.race([fetcher(url,options),new Promise((_,no)=>{
      abort=()=>no(Error('Service timeout'))
      signal.addEventListener('abort',abort,{once:true})
    })])
    if(reply.status!==200||reply.redirected||reply.url&&reply.url!==url||!reply.body||
      !/^application\/(?:[\w.-]+\+)?json\b/i.test(reply.headers.get('content-type')||'')){
      await reply.body?.cancel()
      fail()
    }
    const chunks=[]
    let size=0
    for await(const part of reply.body){
      if((size+=part.length)>limit)fail()
      chunks.push(part)
    }
    const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))
    if(!data||typeof data!=='object'||Array.isArray(data)||data.error||data.errors?.length)fail()
    return data
  }finally{if(abort)signal.removeEventListener('abort',abort)}
}
