import test from 'node:test'
import assert from 'node:assert/strict'
import {tenant} from './tenant.mjs'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'

test('portable company session is explicit, work-only, revocable and isolated from all other installations',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'bos-mcp-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'company.mjs')
  execFileSync(process.execPath,[join(import.meta.dirname,'../company-connector.mjs'),file])
  const {connector,destination}=await import(pathToFileURL(file))
  for(const bad of ['https://localhost:8864','http://work.test','https://me@work.test','https://work.test/x','https://work.test:44','https://192.168.0.7'])
    assert.throws(()=>destination(bad,'public'))
  assert.equal(destination('https://portal.example','public'),'https://portal.example')
  const a=await tenant(t),b=await tenant(t)
  const login=await a.query('/api/leadgen/auth/login',{body:{login:a.input.email,password:a.input.password}})
  assert.equal(login.status,200)
  const browser=async body=>{
    const response=await a.query('/api/team/frontier',{headers:{cookie:login.cookie},body})
    assert.equal(response.status,200,response.data?.code)
    return response.data
  }
  const info=await browser()
  assert.equal(info.ready,true,info.blocked)
  assert.deepEqual(info.areas,['work','sales','traffic'])
  let dest=a
  const agent=await connector('codex',async(url,init)=>{
    const u=new URL(url)
    assert.equal(u.origin,'https://company.example')
    assert.equal(u.search,'?account=crm')
    const reply=await dest.query(u.pathname+u.search,{body:JSON.parse(init.body)})
    return Response.json(reply.data,{status:reply.status})
  })
  const rpc=(method,params={})=>agent({jsonrpc:'2.0',method,params,id:1})
  const call=async (name,args={})=>JSON.parse((await rpc('tools/call',{name,arguments:args})).result.content[0].text)
  await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'TEST',version:'1'}})
  const tools=(await rpc('tools/list')).result.tools
  assert.deepEqual(tools.map(t=>t.name).sort(),[
    'bos_my_day','bos_pair','bos_private_brief','bos_request_review','bos_return_draft','bos_review_status',
    'bos_sales_summary','bos_traffic_summary',
  ])
  assert.equal(tools.find(t=>t.name==='bos_return_draft').annotations.readOnlyHint,false)
  assert.equal(tools.find(t=>t.name==='bos_private_brief').annotations.readOnlyHint,true)
  const {code}=await call('bos_pair')
  assert.equal((await call('bos_my_day')).error,'pair_first')
  await browser({action:'allow',code,areas:['work'],minutes:5,allowReview:true})
  const result=await call('bos_my_day')
  assert.equal(result.area,'work',result.error)
  assert.ok(result.counts)
  for(const name of ['bos_sales_summary','bos_traffic_summary'])
    assert.equal((await call(name)).error,'access_denied')
  assert.equal((await call('bos_request_review',{area:'work',choice:'sources'})).error,'access_denied')
  const receipt=await call('bos_request_review',{area:'work',choice:'tasks'})
  assert.ok(receipt.id)
  const state=await browser()
  assert.ok(state.events.some(e=>e.id===receipt.id))
  await browser({action:'review',id:receipt.id,decision:'opened'})
  assert.equal((await call('bos_review_status',{id:receipt.id,area:'work'})).decision,'opened')
  dest=b
  assert.ok((await call('bos_my_day')).error)
  dest=a
  await browser({action:'close',id:state.grants[0].id})
  assert.equal((await call('bos_my_day')).error,'access_denied')
})
