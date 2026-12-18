import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {distribution} from './worker.mjs'
test('Public Worker drops provider state, isolates the demo and never serves an office route or a native update',async()=>{
  const origin='https://office.example'
  const files=['/index.html','/guide/index.html','/demo/index.html','/demo/desk/index.html','/download/test.bundle','/download/test.mjs']
  const app=distribution({origin,files,version:'6.5.0',build:6503})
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
