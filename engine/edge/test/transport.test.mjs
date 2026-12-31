import test from 'node:test'
import assert from 'node:assert/strict'
import {response,framing} from '../relay/http.mjs'
import {provider} from '../flexcard-provider.mjs'

const http=raw=>Buffer.from('HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n'+raw)
test('Only complete, bounded JSON can leave the authenticated transport',async()=>{
  for(const payload of [
    'Content-Length: 2\r\n\r\n{}',
    'Transfer-Encoding: chunked\r\n\r\n1\r\n{\r\n1\r\n}\r\n0\r\n\r\n'
  ]){
    const bytes=http('Set-Cookie: secret=private\r\n'+payload)
    const blocks=[],reader=framing()
    let got
    for(const b of bytes){
      assert.equal(got,undefined)
      blocks.push(Buffer.from([b]))
      got=reader(blocks,blocks.length)
    }
    assert.equal(got.headers.has('Set-Cookie'),false)
    assert.deepEqual(await got.json(),{})
  }
  for(const bad of [
    'Content-Length: 3\r\n\r\n{}',
    'Content-Length: 2\r\n\r\n{}x',
    'Content-Length: 2\r\nContent-Length: 2\r\n\r\n{}',
    'Content-Length: 2\r\nTransfer-Encoding: chunked\r\n\r\n{}',
    'Transfer-Encoding: chunked\r\n\r\n2\r\n{}\r\n',
    'Transfer-Encoding: chunked\r\n\r\n0\r\n\r\nHTTP/1.1 200',
    'Content-Encoding: gzip\r\nContent-Length: 2\r\n\r\n{}',
    'Connection: close\r\n\r\n{}',
    'Content-Length: 99999999999\r\n\r\n'
  ])assert.throws(()=>response(http(bad)))
  const failed=response(Buffer.from('HTTP/1.1 403 Forbidden\r\nX-Provider-Details: private\r\n\r\nprivate'))
  assert.equal(failed.status,403)
  assert.equal(await failed.text(),'')
  assert.equal(failed.headers.has('x-provider-details'),false)
})
test('Missing relay code or ambiguous routes cannot downgrade to shared-IP fetch',async()=>{
  const env={BOS_FLEXCARD_OFFICE:'office',BOS_PUBLIC_URL:'https://test.invalid',BOS_FLEXCARD_KEY:'q'.repeat(30),BOS_FLEXCARD_EGRESS:'{}'}
  const route=provider(env,'office',env.BOS_PUBLIC_URL)
  assert.equal(route.route,'relay')
  assert.deepEqual(await route.list('cards'),{ok:false,error:'network'})
  assert.equal(provider({...env,FLEXCARD_EGRESS:{}},'office',env.BOS_PUBLIC_URL),undefined)
})
