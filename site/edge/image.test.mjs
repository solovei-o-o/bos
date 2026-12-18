import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {distribution} from './worker.mjs'
const origin='https://studio.example',version='7.7.7',build=7777
const mac={file:'Workspace-bOS-7.7.7-7777-macOS-arm64.dmg',build,sha256:'7'.repeat(64),bytes:11,
  parts:[6,3,2].map((bytes,i)=>({bytes,file:'bos-7777-'+i+'.bin'}))}
const files=mac.parts.map(part=>'/download/'+part.file),url=origin+'/download/'+mac.file
const config={origin,files,version,build,mac}
const worker=distribution(config)
const pieces=['abcdef','ghi','jk']
function harness(partial){
  const seen=[]
  const env={ASSETS:{async fetch(req){
    const u=new URL(req.url),id=files.indexOf(u.pathname)
    assert(id>=0)
    assert.equal(u.origin,origin)
    assert.equal(u.search,'')
    assert.deepEqual([...req.headers.keys()].filter(x=>x!=='range'),[])
    seen.push(id)
    const range=req.headers.get('range')
    if(partial&&range){
      const [a,b]=range.slice(6).split('-').map(Number)
      return new Response(pieces[id].slice(a,b+1),{status:206,headers:{'Content-Range':'bytes '+a+'-'+b+'/'+pieces[id].length}})
    }
    return new Response(pieces[id])
  }}}
  const get=(range,headers={},method='GET')=>worker.fetch(new Request(url+'?discard',{method,headers:{
    cookie:'discard',authorization:'discard',...range===undefined?{}:{range},...headers}}),env)
  return {seen,get}
}
for(const partial of [true,false])test('Direct Mac download and resume with static Range support '+partial,async()=>{
  const {get,seen}=harness(partial)
  const head=await get(undefined,{},'HEAD')
  assert.equal(head.status,200);assert.equal(head.body,null)
  assert.equal(head.headers.get('content-length'),'11')
  assert.equal(head.headers.get('accept-ranges'),'bytes')
  assert.equal(head.headers.get('content-disposition'),'attachment; filename="'+mac.file+'"')
  const tag=head.headers.get('etag')
  assert.equal((await get(undefined,{'if-none-match':tag})).status,304)
  for(const q of ['bytes=11-','bytes=-0','bytes=9-2','bytes=0-1,4-5','items=0-5','bytes=-','bytes=9007199254740992-']){
    const bad=await get(q)
    assert.equal(bad.status,416)
    assert.equal(bad.headers.get('content-range'),'bytes */11')
  }
  assert.deepEqual(seen,[])
  const full=await get()
  assert.equal(full.status,200)
  assert.equal(await full.text(),'abcdefghijk')
  assert.deepEqual(seen,[0,1,2])
  for(const [q,expect,ids,cr] of [['4-8','efghi',[0,1],'4-8'],['6-9','ghij',[1,2],'6-9'],['8-','ijk',[1,2],'8-10'],['-4','hijk',[1,2],'7-10'],['-22','abcdefghijk',[0,1,2],'0-10'],['0-0','a',[0],'0-0'],['10-15','k',[2],'10-10']]){
    seen.length=0
    const r=await get('bytes='+q,{'if-range':tag})
    assert.equal(r.status,206)
    assert.equal(r.headers.get('content-range'),'bytes '+cr+'/11')
    assert.equal(await r.text(),expect)
    assert.deepEqual(seen,ids)
  }
  const mismatch=await get('bytes=0-0',{'if-range':'"other"'})
  assert.equal(mismatch.status,200);assert.equal(await mismatch.text(),'abcdefghijk')
})
test('A broken build cannot send an arbitrary path or partial response as a valid installer',async()=>{
  for(const invalid of [{bytes:3},{parts:[{bytes:11,file:'../stolen'}]},{sha256:''},{file:'a.dmg'}]){
    assert.throws(()=>distribution({...config,mac:{...mac,...invalid}}))
  }
  for(const response of [new Response('x'),new Response(null,{status:404}),new Response('abcdef',{status:206})]){
    const r=await worker.fetch(new Request(url),{ASSETS:{fetch:async()=>response}})
    await assert.rejects(r.arrayBuffer())
  }
})
