import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {distribution} from './worker.mjs'
test('Public Worker drops provider state, isolates the demo and never serves an office route or a native update',async()=>{
  const origin='https://office.example'
  const files=['/index.html','/guide/index.html','/demo/index.html','/demo/desk/index.html','/download/test.bundle','/download/test.mjs']
  const app=distribution({origin,files,version:'8.0.0',build:8000})
  let reads=0
  const env={ASSETS:{async fetch(req){
    const u=new URL(req.url)
    reads++
    assert.equal(req.headers.has('cookie'),false)
    assert.equal(req.headers.has('authorization'),false)
    assert.equal(u.search,'')
    return new Response('synthetic',{headers:{'Content-Type':'text/html','Set-Cookie':'undesired','X-Example':'no'}})
  }}}
  const get=(url,method='GET')=>app.fetch(new Request(new URL(url,origin),{method,headers:{cookie:'test',authorization:'test'}}),env)
  for(const url of ['/api/bos/finance','/crm','/download/key','/demo/.env','/download/.x','/guide%2f','https://other.example/'])assert.equal((await get(url)).status,404)
  assert.equal((await get('/','POST')).status,405)
  assert.equal((await get('/guide?lang=uk')).headers.get('location'),origin+'/guide/?lang=uk')
  assert.equal((await (await get('/api/release')).json()).available,false)
  assert.equal(reads,0)
  for(const f of files){
    const r=await get(f+'?q=discard')
    assert.equal(r.status,200)
    assert.equal(r.headers.has('Set-Cookie'),false)
    assert.equal(r.headers.has('X-Example'),false)
    assert.equal(r.headers.get('X-Content-Type-Options'),'nosniff')
    if(f.startsWith('/download'))assert.match(r.headers.get('Content-Disposition'),/^attachment/)
    if(f.startsWith('/demo'))assert.match(r.headers.get('Content-Security-Policy'),/connect-src 'none'/)
    assert.equal(r.headers.get('X-Frame-Options'),f.startsWith('/demo/desk')?'SAMEORIGIN':'DENY')
    assert.equal((await get(f,'HEAD')).body,null)
  }
  assert.equal(reads,files.length*2)
})

test('www is opt-in. Canonical links keep install and demo parameters and never use an untrusted redirect target',async()=>{
  const origin='https://office.example'
  const common={origin,files:['/install/index.html','/demo/index.html'],version:'8.0.0',build:8000}
  const env={ASSETS:{fetch:()=>assert.fail('No request for a redirect or invalid host')}}
  const get=(u,method='GET',www=true)=>distribution({...common,www}).fetch(new Request(u,{method}),env)
  for(const protocol of ['http','https'])for(const method of ['GET','HEAD']){
    const r=await get(protocol+'://www.office.example/install?lang=he&next=https%3A%2F%2Fother.example',method)
    assert.equal(r.status,308)
    assert.equal(r.headers.get('location'),origin+'/install/?lang=he&next=https%3A%2F%2Fother.example')
    assert.equal(r.headers.get('set-cookie'),null)
    assert.equal(r.body,null)
  }
  assert.equal((await get('http://office.example/demo?lang=uk')).headers.get('location'),origin+'/demo/?lang=uk')
  assert.equal((await get('https://www.office.example/install','GET',false)).status,404)
  assert.equal((await get('https://www.office.example/install','POST')).status,405)
  for(const host of ['www.office.example.evil.example','www.office.example:444','www.www.office.example']){
    assert.equal((await get('https://'+host+'/')).status,404)
  }
  for(const path of ['//bad.example','/%2f%2fevil','/.hidden']){
    assert.equal((await get('https://www.office.example'+path)).status,404)
  }
})

test('Only versioned public demo code is reusable. No caching of navigation, updates or unrecognised parameters',async()=>{
  const origin='https://office.example',digest='a'.repeat(64),asset='/demo/workspace.js',style='/demo/app.css'
  const chunk='/demo/assets/workspace-DZrA8Fc-.js'
  const files=[asset,style,chunk,'/demo/index.html','/demo/desk/index.html','/demo/index.js','/demo/assets/worker.js']
  const env={ASSETS:{fetch:async req=>{
    assert.equal(new URL(req.url).search,'')
    return new Response('public')
  }}}
  const versions={[asset]:digest,[style]:digest,'/demo/index.js':digest}
  const app=distribution({origin,files,version:'8.0.0',build:8000,versions})
  const get=async(path,backend=env)=>(await app.fetch(new Request(origin+path),backend)).headers.get('Cache-Control')
  const v='?v='+digest
  for(const name of [asset+v,style+v,chunk])assert.equal(await get(name),'public, max-age=86400, immutable')
  for(const name of ['/demo/','/demo/desk/','/api/release',asset,style,style+'?v=wrong',asset+v+'&x=1',chunk+'?x=1',
    '/demo/index.js'+v,'/demo/assets/worker.js','/demo/index.html'+v])assert.equal(await get(name),'no-store',name)
  assert.equal(await get(asset+v,{ASSETS:{fetch:async()=>new Response(null,{status:404})}}),'no-store')
})
