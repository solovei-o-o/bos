import test from 'node:test'
import assert from 'node:assert/strict'
import {endpoint,privateV4} from '../dist/runtime/listener.mjs'

test('A direct LAN service selects only an explicit private address and the company TLS port',()=>{
  const domain=new URL('https://office.example.org')
  const local=new URL('https://localhost:8864')
  assert.deepEqual(endpoint(domain),{host:'127.0.0.1',mode:'loopback',port:443})
  assert.deepEqual(endpoint(local),{host:'127.0.0.1',mode:'loopback',port:8864})
  for(const bind of ['10.0.0.1','10.255.255.254','172.16.0.1','172.31.255.254','192.168.1.1']){
    assert.ok(privateV4(bind))
    assert.deepEqual(endpoint(domain,{bind,port:'443'}),{host:bind,port:443,mode:'lan'})
    assert.throws(()=>endpoint(domain,{bind,port:'9443'}))
    assert.throws(()=>endpoint(local,{bind}))
  }
  for(const bind of ['10.3.2','10.0.0.1:443','012.1.1.1','10.1.1.1 ','10.22.1.256','0xC0.168.0.1',
    '0','::1','::ffff:10.0.0.1','localhost','10.0.0.1.example.org','127.0.0.2','169.254.1.1','100.64.1.1',
    '172.15.255.255','172.32.0.1','192.169.1.1','203.0.113.1',123,'']){
    assert.equal(privateV4(bind),false)
    assert.throws(()=>endpoint(domain,{bind}))
  }
  for(const port of ['-1','1e3','',65536,Infinity,false,'0x01'])assert.throws(()=>endpoint(domain,{port}))
  assert.throws(()=>endpoint(local,{bind:'0.0.0.0'}))
  assert.equal(endpoint(domain,{bind:'0.0.0.0',port:8443}).mode,'all')
})
