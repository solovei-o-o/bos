// Optional end-to-end compatibility test. Requires the installed Codex CLI.
// No real users, tokens, browser sign-in, model calls, shared credentials or office.
// Only the test fixture translates the ephemeral localhost origin. It never
// accepts an address, redirect or authentication state from the real account.
import {workspaceVersion} from '../app/lib/workspace-version.mjs'
import {createServer} from 'node:http'
import {mkdtempSync,writeFileSync,mkdirSync,rmSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {openChannel} from '../plugins/app-server.mjs'
import {spawn} from 'node:child_process'
import {strict as assert} from 'node:assert'
import {fixture,edgeHost,credentials} from '../engine/edge/test/harness.mjs'
import {connect} from '../engine/edge/test/dot-client.mjs'
import {workspaceKit} from '../engine/edge/workspace-plugin.mjs'
const api='/api/bos/dot-live'
const home=mkdtempSync(join(tmpdir(),'bos-synthetic-mcp-')),env={PATH:process.env.PATH,HOME:home,CODEX_HOME:home,XDG_CONFIG_HOME:home}
const base={...env,NO_PROXY:'127.0.0.1,localhost'}
const fixtures=[]
const servers=[]
async function studio(label,publicOrigin){
 const f=await fixture({bindings:{...credentials(),BOS_DOT_OFFICE:'fixture'}})
 fixtures.push(f)
 const server=createServer(async (req,res)=>{
  try{
    const path=req.url.split('?')[0]
    const headers=Object.fromEntries(['authorization','content-type','accept','mcp-protocol-version'].flatMap(k=>req.headers[k]?[[k,req.headers[k]]]:[]))
    let body=''
    for await (const part of req)body+=part
    if(path==='/oauth/token'){
      const form=new URLSearchParams(body)
      if(form.has('resource')){
        assert.equal(form.get('resource'),origin+'/mcp');form.set('resource',edgeHost+'/mcp')
      }
      body=form.toString()
    }
    const response=await f.mf.dispatchFetch(edgeHost+req.url,{redirect:'manual',headers,method:req.method,
      ...(req.method==='POST'?{body}:{})})
    for(const name of ['content-type','www-authenticate','cache-control']){
      const value=response.headers.get(name)
      if(value)res.setHeader(name,value.replaceAll(edgeHost,origin))
    }
    res.statusCode=response.status
    const raw=await response.text()
    res.end(raw.replaceAll(edgeHost,origin))
  }catch(err){
    console.log('Server exception',err.name,err.code)
    res.statusCode=500;res.end()
  }
 })
 servers.push(server)
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
 const origin='http://127.0.0.1:'+server.address().port
 const reply=async line=>{
  const u=new URL(line)
  assert.equal(u.origin,origin)
  assert.equal(u.pathname,'/authorize')
  assert.equal(u.searchParams.get('resource'),origin+'/mcp')
  u.searchParams.set('resource',edgeHost+'/mcp')
  const url=edgeHost+u.pathname+u.search
  const login=await f.mf.dispatchFetch(url,{redirect:'manual'})
  assert.equal(login.status,303)
  const ref=new URL(login.headers.get('location')).searchParams.get('connectDot')
  const cookie=login.headers.get('set-cookie').split(';')[0]
  assert.ok(ref&&cookie)
  const details=await f.request('owner',api,{op:'inspect',ref})
  assert.equal(details.host,'127.0.0.1')
  assert.equal(details.name,'Codex')
  assert.equal(details.assist,undefined)
  const {next}=await f.request('owner',api,{op:'allow',ref,local:true})
  const done=await f.mf.dispatchFetch(next,{headers:{Cookie:cookie},redirect:'manual'})
  assert.equal(done.status,303)
  const target=new URL(done.headers.get('location'))
  assert.equal(target.searchParams.get('iss'),edgeHost)
  assert.equal(target.pathname,'/callback')
  assert.equal(target.hostname,'127.0.0.1')
  target.searchParams.set('iss',origin)
  return target.href
 }
 await f.pin();await f.all()
 const gpt=await connect(f,'owner',undefined,false,true)
 assert.equal((await gpt('ping')).status,200)
 const tenant=workspaceKit(label,publicOrigin,edgeHost)
 const {market,name}=JSON.parse(tenant['workspace/launch.json'])
 const root=join(home,name)
 for(const [k,v] of Object.entries(tenant)){
   const path=join(root,k)
   mkdirSync(dirname(path),{recursive:true})
   writeFileSync(path,k.endsWith('mcp.json')?v.replaceAll(edgeHost,origin):v)
 }
 await run(['plugin','marketplace','add',root,'--json'])
 await run(['plugin','add',name+'@'+market,'--json'])
 return {name,gpt,reply,origin,request:op=>f.request('owner',api,{op})}
}
const run=(args,auth)=>new Promise((resolve,reject)=>{
  const child=spawn('codex',args,{env:base,cwd:home,timeout:24000})
  let output='',once=false,errs=''
  child.stdout.on('data',data=>{output+=String(data);check()})
  child.stderr.on('data',data=>{errs+=String(data);check()})
  function check(){
    if(once||!auth)return
    const u=(output+'\n'+errs).match(/http:\/\/127\.0\.0\.1:[0-9]+\/authorize\?\S+/)
    if(u){
     once=true
     void auth.reply(u[0]).then(result=>child.stdin.end(result+'\n')).catch(e=>{child.stdin.end();reject(e)})
    }
  }
  child.once('error',reject)
  child.once('close',code=>{
    if(code!==0){
      reject(Error('Command failure '+code))
    }else resolve(output)
  })
})
try{
 writeFileSync(join(home,'config.toml'),'mcp_oauth_credentials_store="file"\n')
 const first=await studio('First office','https://office.example.test')
 const other=await studio('Second office','https://project.example.test')
 const tenants=[first,other]
 assert.notEqual(first.name,other.name)
 const names=tenants.map(t=>t.name).sort()
 const list=async()=>JSON.parse(await run(['mcp','list','--json']))
 assert.deepEqual((await list()).map(v=>v.name).sort(),names)
 const online=new Set()
 for(const tenant of tenants){
   await tenant.request('codex-open')
   await run(['mcp','login',tenant.name,'--oauth-client-registration','dcr','--no-browser','--scopes','focus:read'],tenant)
   online.add(tenant.name)
   const rows=await list()
   for(const t of tenants){
     assert.equal((await t.request('codex-status')).connected,online.has(t.name))
     const office=rows.find(v=>v.name===t.name)
     assert.equal(['oauth','o_auth'].includes(office?.auth_status),online.has(t.name))
     assert.equal((await t.gpt('ping')).status,200)
     assert.equal((await t.request('connection')).assist,true)
   }
 }
 const channel=openChannel('codex',home,{env:base,clientInfo:{name:'bos_verify',title:'bOS native test',version:workspaceVersion}})
 try{
   await channel.ready()
   const result=await channel.call('mcpServerStatus/list',{limit:100})
   for(const t of tenants){
     const office=result.data.find(row=>row.name===t.name)
     assert.ok(['oAuth','oauth'].includes(office?.authStatus))
     console.log('Read-only tools loaded',Object.keys(office?.tools??{}).length)
     assert.deepEqual(Object.keys(office?.tools??{}).sort(),['bos_cloud_focus','bos_dot_follow','bos_workspace_activity'])
   }
 }finally{await channel.close()}
 for(const tenant of tenants){
   await tenant.request('codex-close')
   online.delete(tenant.name)
   for(const t of tenants){
     assert.equal((await t.request('codex-status')).connected,online.has(t.name))
     assert.equal((await t.gpt('ping')).status,200)
   }
 }
 console.log('PASS Two separate offices and 3 read-only tools each. Local devices removed independently. Both ChatGPT links unchanged.')
}finally{
 for(const server of servers){server.closeAllConnections();server.close()}
 await Promise.all(fixtures.map(f=>f.close()))
 rmSync(home,{force:true,recursive:true})
}
