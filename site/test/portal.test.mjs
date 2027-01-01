import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {sceneBytes} from '../prepare.mjs'
import {preview} from '../dev.mjs'
import worker,{publicPaths,version,download} from '../src/worker.mjs'

test('The local portal build uses the same patched runtime floor as the office',()=>{
  const files=['package.json','package-lock.json'].map(path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url))))
  const office=JSON.parse(readFileSync(new URL('../../engine/package.json',import.meta.url)))
  // The R2 channel still publishes the independently notarized Mac release.
  assert.equal(version,'8.0.0')
  assert.equal(download,'/downloads/Workspace-bOS-'+version+'-macOS-arm64.dmg')
  assert.equal(files[1].version,office.version)
  for(const pkg of [files[0],files[1].packages['']]){
    assert.equal(pkg.engines.node,'^24.24.0 || >=26.15.1')
    assert.equal(pkg.version,office.version)
    assert.equal(pkg.engines.node,office.engines.node)
  }
})

test('On-demand public scene contains the same standalone renderer but no office entry points',async()=>{
  const data=Buffer.from(await sceneBytes())
  const view=data.toString('utf8')
  assert.match(view,/three\.js authors/)
  assert.doesNotMatch(view,/\/api\/(?:bos|team|leadgen)|__Host-bos|\/client\?|\/crm\?view=|sourceMappingURL/)
  const page=readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
  assert.ok(!page.includes('spatial.js'),'The renderer waits until a user opens the preview')
})

test('Distribution serves only approved static assets without any company, local installation or CRM endpoints',async t=>{
  const app=await preview({port:0})
  t.after(app.close)
  for(const asset of publicPaths){
    const r=await fetch(app.base+asset)
    assert.equal(r.status,200,asset)
    assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/)
    assert.equal(r.headers.get('set-cookie'),null)
    assert.ok((await r.arrayBuffer()).byteLength>0)
  }
  for(const p of ['/src/worker.mjs','/.env','/.git/config','/local-release.json','/api/team/desk','/api/bos/core','/api/release?token=fake',download]){
    const r=await fetch(app.base+p)
    assert.equal(r.status,404,p)
  }
  assert.equal((await fetch(app.base,{method:'POST'})).status,405)
  assert.equal((await fetch(app.base,{headers:{origin:'https://example.org'}})).status,403)
  assert.deepEqual(await (await fetch(app.base+'/api/release')).json(),{channel:'preview',version,mac:null})
})

test('Remote channel requires explicitly pinned notarized object metadata and a matching R2 SHA-256',async()=>{
  const dmg=Buffer.from('TESTONLY0123456789')
  const sum=createHash('sha256').update(dmg).digest()
  const pin=sum.toString('hex')
  const item={size:dmg.length,etag:'v1',customMetadata:{version,channel:'notarized'},checksums:{sha256:sum}}
  const env={BOS_CHANNEL:'notarized',BOS_SIGNED_MAC_SHA256:pin,RELEASES:{
    async head(k){assert.equal(k,'mac/'+version+'/'+pin+'.dmg');return item},
    async get(k,{range,onlyIf}){
      assert.equal(onlyIf.etagMatches,'v1')
      return {...item,body:range?dmg.subarray(range.offset,range.offset+range.length):dmg}
    }
  }}
  const fetch=(path,patch={},options={})=>worker.fetch(new Request('https://bos.test'+path,options),{...env,...patch})
  assert.deepEqual(await (await fetch('/api/release')).json(),{version,channel:'notarized',mac:{bytes:dmg.length,sha256:pin,href:download}})
  for(const patch of [{BOS_CHANNEL:'local'},{BOS_SIGNED_MAC_SHA256:''},{RELEASES:null},{RELEASES:{head:async()=>({...item,checksums:{}})}}]){
    assert.equal((await fetch(download,patch)).status,404)
    assert.equal((await (await fetch('/api/release',patch)).json()).mac,null)
  }
  assert.equal((await fetch(download,{RELEASES:{...env.RELEASES,get:async()=>null}})).status,503)
  assert.equal((await fetch(download,{RELEASES:{...env.RELEASES,get:async()=>({...item,checksums:{sha256:new Uint8Array(32)},body:dmg})}})).status,503)
  const head=await fetch(download,{},{method:'HEAD'})
  assert.equal(head.status,200)
  assert.equal(+head.headers.get('content-length'),dmg.length)
  assert.equal((await head.text()).length,0)
  assert.equal(await (await fetch(download)).text(),dmg.toString())
  for(const [range,expect] of [['0-3','TEST'],['-3','789'],['8-','0123456789'],['14-1000','6789'],['1-0',null],['500-502',null],['0-1,6-8',null],['-0',null]]){
    const r=await fetch(download,{},{headers:{range:'bytes='+range}})
    assert.equal(r.status,expect===null?416:206,range)
    if(expect!==null)assert.equal(await r.text(),expect)
  }
})
