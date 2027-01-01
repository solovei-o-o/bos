import {createServer} from 'node:http'
import {fileURLToPath} from 'node:url'
import {realpathSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {serveRequests} from '../../runtime/http-lifecycle.mjs'
import {pages} from '../../edge/build.mjs'
import {credentials,fixture} from '../../edge/test/harness.mjs'
import {once} from 'node:events'
import {compile} from '../../../tools/managed.mjs'
import {host,fake} from './harness.mjs'
// Tests run over isolated loopback ports, without the Sites auth layer. There
// is no impersonation route, development origin or client-selected identity.
export async function preview({seed=false,assign=false,enter=false,port=0,central=false,dot=false,outboundService}={}){
 const dir=mkdtempSync(join(tmpdir(),'bos-office-'))
 const urls={},servers=[]
 let box,closing
 async function close(){
  try{
   await Promise.all(servers.map(stop=>stop()))
   box?.config.DB.sql.close()
  }finally{
   try{await box?.close()}
   finally{rmSync(dir,{recursive:true,force:true})}
  }
 }
 const dispose=()=>closing??=close()
 try{
  await pages(dir,dot)
  const inbox=central?{
    serviceBindings:{AIO_DESTINATION_0:{name:'hub',entrypoint:'DestinationStatus'}},
    services:[{name:'hub',compatibilityDate:'2026-12-18',modules:[{type:'ESModule',path:'mock.mjs',contents:`
      import {WorkerEntrypoint} from 'cloudflare:workers'
      export class DestinationStatus extends WorkerEntrypoint {
        read(){return {company:'Studio',label:'Studio',mode:'central',destinationId:'002',language:'auto',campaign:null,totals:{received:0,lastReceived:null}}}
      }
      export default {fetch(){return new Response(null,{status:404})}}` }]}]
  }:{}
  box=await fixture({outboundService,bindings:dot?{...credentials(),BOS_DOT_OFFICE:'fixture'}:credentials(),assets:join(dir,'files'),client:(await compile()).assets,...inbox})
  if(central||dot)await box.pin()
  const handler=box.worker
  if(seed||assign||enter)await box.act('owner','enroll')
  if(seed||assign){
   const buyer=await box.join('buyer'),finance=await box.join('finance')
   await box.join('assistant')
   if(seed){
     await box.act('owner','task',{title:'Звірити витрати кампаній',assignee:finance.id,priority:'focus'})
     await box.act('owner','task',{title:'Перевірити мітки кампанії',assignee:buyer.id,priority:'urgent'})
     await box.act('buyer','message',{text:'Додала звіт до кампанії. Перевіримо разом?'})
     await box.act('buyer','cost',{title:'Тестові креативи',amount:'265',currency:'USD',due:'2026-12-21',category:'media'})
   }
  }
  for(const who of ['owner','buyer','finance','assistant','visitor','']){
   const user=who||'unsigned'
   const {server:srv,stop}=serveRequests(createServer(),async(req,res)=>{
    try{
      if(req.headers.host!==new URL(urls[user]).host||!req.url.startsWith('/')||req.url.startsWith('//')){res.writeHead(400);return res.end()}
      const parts=[]
      for await (const b of req)parts.push(b)
      const headers=new Headers(req.headers)
      for(const k of [...headers.keys()])if(k.startsWith('oai-')||k.startsWith('x-forwarded-')||k==='host')headers.delete(k)
      for(const [k,v] of Object.entries(fake(who)))headers.set(k,v)
      if(headers.get('origin')===urls[user])headers.set('origin',host)
      if(headers.has('cookie'))headers.set('cookie',headers.get('cookie').replace('test-join=','__Host-bos-join='))
      const result=await handler.fetch(new Request(host+req.url,{method:req.method,headers,body:parts.length?Buffer.concat(parts):null}),box.config)
      const h=Object.fromEntries(result.headers)
      if(h['set-cookie'])h['set-cookie']=h['set-cookie'].replace('__Host-bos-join=','test-join=').replace('; Secure;',';')
      res.writeHead(result.status,h);res.end(Buffer.from(await result.arrayBuffer()))
    }catch{res.writeHead(500);res.end()}
   })
   srv.listen(port?port+servers.length:0,'127.0.0.1')
   await once(srv,'listening')
   servers.push(stop)
   urls[user]='http://127.0.0.1:'+srv.address().port
  }
  return {...box,urls,dispose}
 }catch(error){
  await dispose()
  throw error
 }
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===realpathSync(process.argv[1])){
 const flags=new Set(process.argv.slice(2))
 const {urls,dispose}=await preview({port:Number(process.env.PREVIEW_PORT||0),seed:flags.has('--seed'),assign:flags.has('--staff'),enter:flags.has('--owner')})
 console.log(urls)
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,dispose)
}
