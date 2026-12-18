import {init,open} from '../dist/runtime/instance.mjs'
import {listen} from '../dist/runtime/http.mjs'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createServer} from 'node:net'
import {request} from 'node:https'
process.umask(0o077)
export async function tenant(t,changes={},hostname='127.0.0.1',previous){
  const server=createServer()
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  const port=server.address().port,origin='https://'+hostname+':'+port
  await new Promise(ok=>server.close(ok))
  const dir=mkdtempSync(join(tmpdir(),'bos-int-')),root=randomBytes(32)
  const input={email:'test-owner@example.test',company:'TEST Company',password:randomBytes(24).toString('hex'),origin,...changes}
  let ins,run,ca
  const start=async(runtime)=>{
    ins=(runtime?.open??open)(dir,root)
    ca=ins.c.tls.cert
    run=await (runtime?.listen??listen)(ins,{disableJobs:true})
  }
  const stop=async()=>{
    await run?.stop()
    ins?.close()
    run=ins=undefined
  }
  t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true})})
  await (previous?.init??init)(dir,root,input)
  await start(previous)
  const query=(path,options={})=>new Promise((ok,fail)=>{
    const body=options.body?JSON.stringify(options.body):null
    const req=request(origin+path,{ca,signal:options.signal,agent:false,servername:'localhost',method:options.method??(body?'POST':'GET'),ecdhCurve:options.group,
      headers:{...(body?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),...(!options.server?{origin}:{})}:{}),...options.headers}},
      res=>{
        const chunks=[]
        res.on('data',c=>chunks.push(c))
        res.on('end',()=>{
          const raw=Buffer.concat(chunks)
          let data=null
          if(res.headers['content-type']?.startsWith('application/json'))data=JSON.parse(raw)
          ok({status:res.statusCode,h:res.headers,cookie:res.headers['set-cookie']?.[0]?.split(';')[0],data,raw})
        })
      })
    req.on('error',fail)
    req.end(body)
  })
  return {origin,dir,root,input,start,stop,query,get db(){return ins.env.DB.handle},get current(){return ins}}
}
