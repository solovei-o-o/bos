import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,mkdirSync,existsSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {once} from 'node:events'
import {pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {request} from 'node:https'
import {createInterface} from 'node:readline'
import {status,configure} from '../dist/runtime/instance.mjs'
import {generateFile} from '../dist/runtime/credentials.mjs'
process.umask(0o077)
test('Embedded instance sets up once, signs in securely, closes on EOF, reopens and exports offline', {timeout:60000},async t=>{
  const base=resolve(import.meta.dirname,'../dist')
  const dir=mkdtempSync(join(tmpdir(),'bos-window-')),data=join(dir,'workspace'),keyFile=join(dir,'root')
  const config={op:'init',company:'TEST bOS Company',email:'bos-test@desktop.example',password:randomBytes(29).toString('hex')}
  generateFile(keyFile)
  const key=readFileSync(keyFile)
  const env={PATH:'/usr/bin:/bin:/usr/local/bin',HOME:dir,BOS_DATA_DIR:data,BOS_MASTER_FILE:keyFile}
  const temp=join(dir,'backup.bos')
  const servers=new Set()
  t.after(()=>{
    for(const proc of servers)if(proc.exitCode===null)proc.kill('SIGTERM')
    rmSync(dir,{recursive:true,force:true})
  })
  // Keep the pinned address of a live local workspace completely out of QA.
  // Use the same code on a reserved test port, with imports from this build.
  mkdirSync(join(dir,'fixture','runtime'),{recursive:true})
  const entry=join(dir,'fixture','runtime','desktop.mjs')
  const runtime=pathToFileURL(join(base,'runtime')+'/').href
  const isolate=text=>text.replaceAll('8864','18866').replaceAll('30000 + (process.getuid() % 10000)','18868')
  writeFileSync(entry,isolate(readFileSync(join(base,'runtime/desktop.mjs'),'utf8')).replaceAll("from './","from '"+runtime))
  const run=async (input,helper=entry,vars=env)=>{
    const p=spawn(process.execPath,[helper],{env:vars,cwd:dir})
    servers.add(p)
    const exit=once(p,'exit')
    const stream=createInterface({input:p.stdout})[Symbol.asyncIterator]()
    const read=async()=>{
      const v=(await stream.next()).value||'{}'
      assert.ok(!v.includes(config.email)&&!v.includes(config.password))
      return JSON.parse(v)
    }
    const write=item=>p.stdin.write(JSON.stringify(item)+'\n')
    write(input)
    const ready=await read()
    assert.ok(ready.ready,ready.error)
    return {ready,write,end:()=>p.stdin.end(),read,exit}
  }
  config.profile=randomBytes(12).toString('hex')
  env.BOS_LOOPBACK_HYBRID='required'
  const a=await run(config)
  delete env.BOS_LOOPBACK_HYBRID
  const c=status(data,key)
  const read=(path,cookie,pin,ecdhCurve)=>new Promise((ok,fail)=>{
    const req=request(c.origin+path,{family:4,ca:c.tls.cert,ecdhCurve,agent:false,headers:{cookie}},res=>{
      assert.equal(res.socket.getPeerCertificate().fingerprint256,pin)
      res.resume()
      res.on('end',()=>ok(res.statusCode))
    })
    req.on('error',fail);req.end()
  })
  // Actual pinned loopback HTTPS, without granting the helper a browser cookie.
  const adapter=join(dir,'test-company.mjs')
  assert.equal(spawnSync(process.execPath,[join(base,'..','company-connector.mjs'),adapter]).status,0)
  writeFileSync(adapter,isolate(readFileSync(adapter,'utf8')))
  const {companyTransport,destination}=await import(adapter)
  assert.equal(c.origin,'https://localhost:18868')
  assert.equal(destination('https://localhost:18866',a.ready.pin),'https://localhost:18866')
  assert.throws(()=>destination('https://localhost:18869',a.ready.pin))
  // Two synthetic users of the same Mac can work concurrently. Their
  // certificates, data keys, origins and session cookies must stay disjoint.
  const secondKey=join(dir,'root-b')
  generateFile(secondKey)
  const secondEntry=join(dir,'fixture','runtime','other.mjs')
  writeFileSync(secondEntry,readFileSync(entry,'utf8').replaceAll('18868','18869'))
  const second=await run({...config,profile:randomBytes(12).toString('hex')},secondEntry,
    {...env,BOS_DATA_DIR:join(dir,'company-b'),BOS_MASTER_FILE:secondKey})
  assert.equal(second.ready.origin,'https://localhost:18869')
  assert.notEqual(second.ready.pin,a.ready.pin)
  assert.ok(second.ready.cookie&&second.ready.cookie!==a.ready.cookie)
  assert.notEqual(await read('/api/team/desk',second.ready.cookie.split(';')[0],a.ready.pin),200)
  assert.equal(await read('/api/team/desk',a.ready.cookie.split(';')[0],a.ready.pin),200)
  second.end()
  assert.equal((await second.exit)[0],0)
  const call=(pin)=>companyTransport(c.origin,pin)(c.origin+'/api/team/frontier-tool?account=crm',{
    method:'POST',headers:{'content-type':'application/json',origin:c.origin},body:'{}'})
  assert.equal((await call(a.ready.pin)).status,403)
  await assert.rejects(call(new Array(32).fill('AA').join(':')))
  assert.equal(a.ready.origin,c.origin)
  assert.ok(a.ready.cookie?.includes('HttpOnly'))
  assert.equal(await read('/api/team/desk',a.ready.cookie.split(';')[0],a.ready.pin),200)
  assert.equal(c.strictHybrid,false)
  await assert.rejects(read('/_health','',a.ready.pin,'X25519'))
  assert.equal(await read('/_health','',a.ready.pin,'X25519MLKEM768'),200)
  assert.equal(a.ready.hybridRequired,true)
  a.end()
  assert.equal((await a.exit)[0],0)
  await assert.rejects(read('/_health','',a.ready.pin))
  const device=readFileSync(join(data,'device-profile'))
  for(const value of [config.profile,config.email,config.password])assert.equal(device.includes(value),false)
  // Moving the profile to an older Mac preserves the previous setting.
  const previous=await run({op:'start'})
  assert.equal(previous.ready.hybridRequired,false)
  assert.equal(await read('/_health','',previous.ready.pin,'X25519'),200)
  previous.end()
  assert.equal((await previous.exit)[0],0)
  configure(data,key,{strictHybrid:true})
  const same=await run({op:'start',profile:config.profile,email:config.email})
  assert.equal(same.ready.hybridRequired,true)
  assert.ok(same.ready.cookie&&same.ready.cookie!==a.ready.cookie)
  assert.equal((await call(same.ready.pin)).status,403)
  // Exercise the actual stdio process. The approval is a synthetic human
  // session on this test server, never a credential supplied to the agent.
  const session=spawn(process.execPath,[adapter,'codex',c.origin,same.ready.pin],{cwd:dir,env:{PATH:'/usr/bin:/bin',HOME:dir}})
  servers.add(session)
  const ended=once(session,'exit')
  const lines=createInterface({input:session.stdout})[Symbol.asyncIterator]()
  let index=0
  const rpc=async(method,params)=>{
    session.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++index,method,params})+'\n')
    const result=JSON.parse((await lines.next()).value)
    assert.equal(result.id,index)
    return result.result
  }
  await rpc('initialize',{protocolVersion:'2025-11-25'})
  const tool=async name=>JSON.parse((await rpc('tools/call',{name,arguments:{}})).content[0].text)
  const {code}=await tool('bos_pair')
  assert.match(code,/^BOS2\.codex\./)
  assert.equal((await tool('bos_my_day')).error,'pair_first')
  const allow=JSON.stringify({action:'allow',code,areas:['work'],minutes:5,allowReview:false})
  const approved=await new Promise((ok,fail)=>{
    const req=request(c.origin+'/api/team/frontier',{family:4,ca:c.tls.cert,agent:false,method:'POST',
      minVersion:'TLSv1.3',ecdhCurve:'X25519MLKEM768',headers:{cookie:same.ready.cookie.split(';')[0],origin:c.origin,
        'Content-Type':'application/json','Content-Length':Buffer.byteLength(allow)}},res=>{
      res.resume()
      res.on('end',()=>ok(res.statusCode))
    })
    req.on('error',fail);req.end(allow)
  })
  assert.equal(approved,200)
  assert.equal((await tool('bos_my_day')).area,'work')
  assert.equal((await tool('bos_sales_summary')).error,'access_denied')
  session.stdin.end()
  assert.equal((await ended)[0],0)
  same.end();assert.equal((await same.exit)[0],0)
  const moved=await run({op:'start',profile:randomBytes(12).toString('hex'),email:config.email})
  assert.ok(!moved.ready.cookie)
  moved.end();assert.equal((await moved.exit)[0],0)
  const b=await run({op:'start'})
  assert.ok(!b.ready.cookie)
  assert.equal(b.ready.pin,a.ready.pin)
  const passphrase=randomBytes(24).toString('hex')
  b.write({op:'backup',path:temp,passphrase})
  assert.equal((await b.read()).backup,true)
  assert.equal((await b.exit)[0],0)
  assert.ok(existsSync(temp))
  const audit=spawnSync(process.execPath,[join(base,'runtime/cli.mjs'),'verify-backup-phrase',temp],{
    env:{HOME:dir,PATH:'/usr/bin:/bin'},input:JSON.stringify({passphrase}),cwd:dir,timeout:16000})
  assert.equal(audit.status,0)
  assert.equal(JSON.parse(audit.stdout).archiveVerified,true)
  assert.ok(!audit.stdout.includes(passphrase)&&!audit.stderr.includes(passphrase))
  const restore=spawnSync(process.execPath,[join(base,'runtime/cli.mjs'),'restore-phrase',temp],{
    env:{...env,BOS_DATA_DIR:join(dir,'restored')},input:JSON.stringify({passphrase}),cwd:dir,timeout:16000})
  assert.equal(restore.status,0)
  assert.equal(status(join(dir,'restored'),key).email,c.email)
  env.BOS_DATA_DIR=join(dir,'recovered')
  const newer=await run({op:'restore',path:temp,passphrase})
  assert.equal(status(env.BOS_DATA_DIR,key).email,c.email)
  assert.ok(!newer.ready.cookie)
  assert.equal(existsSync(join(env.BOS_DATA_DIR,'device-profile')),false)
  assert.notEqual(newer.ready.pin,b.ready.pin)
  newer.end()
  assert.equal((await newer.exit)[0],0)
})
