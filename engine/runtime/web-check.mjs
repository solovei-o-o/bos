import {isIP} from 'node:net'
import {request} from 'node:https'
import {readFileSync} from 'node:fs'
import {check} from './configuration.mjs'
import {assetDigest,assetName} from './asset-index.mjs'
import {hybridGroup} from './transport.mjs'

// This check is for the installed office only. No account, captured cookies,
// redirects, employee records or credentials. Verify the served JS, not just
// the presence of a 200 response on a reverse proxy.
export async function checkWeb(u,cert,endpoint,deskAddress){
  const local=['localhost','127.0.0.1'].includes(u.hostname)
  const {entry,index}=JSON.parse(readFileSync(new URL('./web.json',import.meta.url),'utf8'))
  check(entry?.startsWith('/assets/bos-main-')&&assetName(entry.slice(1))&&index?.[entry.slice(1)]?.id,'Check the web release')
  const id=index[entry.slice(1)].id
  async function get(path,limit=16384){
    const reason='Check internal DNS, service, TLS trust and the configured certificate'
    try{
      return await new Promise((ok,fail)=>{
        const req=request({
          protocol:'https:',hostname:local?'127.0.0.1':u.hostname,port:Number(u.port||443),
          path,method:'GET',agent:false,rejectUnauthorized:true,
          minVersion:'TLSv1.3',ecdhCurve:hybridGroup,signal:AbortSignal.timeout(6000),
          headers:{Host:u.host,'Accept-Encoding':'identity'},maxHeaderSize:32768,
          ...(!isIP(u.hostname)?{servername:u.hostname}:{}),
          ...(local?{ca:cert.toString()}:{}),
          ...(endpoint.mode==='lan'?{family:4}:{})
        },res=>{
          const socket=res.socket
          if(!socket.authorized||socket.getPeerCertificate().fingerprint256!==cert.fingerprint256||
             (endpoint.mode==='lan'&&socket.remoteAddress!==endpoint.host)){
            res.destroy();fail();return
          }
          const chunks=[]
          let size=0
          res.on('error',fail)
          res.on('data',chunk=>{
            size+=chunk.length
            if(size>limit){res.destroy();fail();return}
            chunks.push(chunk)
          })
          res.once('end',()=>ok({status:res.statusCode,location:res.headers.location,body:Buffer.concat(chunks)}))
        })
        req.once('error',fail)
        req.end()
      })
    }catch{check(false,reason)}
  }
  const health=await get('/_health',2048)
  let info
  try{info=JSON.parse(health.body)}catch{}
  check(health.status===200&&info?.ready===true&&info.workspace==='bOS','The web service is not ready')
  const landing=await get('/work')
  check(landing.status===302&&landing.location===deskAddress,'Check the web office entry path')
  const page=await get(deskAddress,131072)
  check(page.status===200&&page.body.includes('data-bos-local="1"')&&
    page.body.includes('src="'+entry+'" integrity="sha384-'+id+'"'),'The served document does not match the installed web office')
  const bundle=await get(entry,4194304)
  check(bundle.status===200&&assetDigest(bundle.body)===id,'The web application differs from this release')
  const company=await get('/api/bos/company',16384)
  check(company.status===401,'The company endpoint must require sign-in')
  return {origin:u.origin,listener:endpoint.mode,ready:true,work:landing.status,app:page.status,codeMatches:true,anonymousCompany:company.status}
}
