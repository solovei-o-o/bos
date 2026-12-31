import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {createHash} from 'node:crypto'
import {mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {check,dependencies,root} from './locked-deps.mjs'

const pin=createHash('sha512').update('synthetic package').digest()
const record={resolved:'https://registry.npmjs.org/@example/hello/-/hello-1.0.tgz',integrity:'sha512-'+pin.toString('base64')}
const lock=(patch={},name='node_modules/@example/hello')=>({lockfileVersion:3,packages:{'':{},[name]:{...record,...patch}}})

test('Only public npm tarballs named by pinned SHA-512 from the two exact lockfiles',()=>{
  assert.deepEqual([...dependencies(lock())],[[pin.toString('hex'),record.resolved]])
  for(const name of ['app','engine']) {
    const data=JSON.parse(readFileSync(join(root,name,'package-lock.json'),'utf8'))
    assert(dependencies(data).size>0)
  }
  for(const change of [
    {link:true},{integrity:'sha512-unusable'},{resolved:'file:../workspace'},
    {resolved:'https://registry.npmjs.org.example.org/a/-/a.tgz'},
    {resolved:record.resolved+'?token=sample'},{resolved:record.resolved.replace('/hello/','/../')},
    {resolved:record.resolved.replace('https://','https://user@')},
    {resolved:record.resolved.replace('https:','http:')}
  ])assert.throws(()=>dependencies(lock(change)))
  assert.throws(()=>dependencies(lock({},'node_modules/..')))
  assert.throws(()=>dependencies(lock({},'/tmp/other')))
})

test('The offline developer kit covers desktop and server, includes no other optional platforms and rejects partial kits',t=>{
  for (const os of ['linux','darwin']) for (const cpu of ['arm64','x64']) assert.equal(dependencies(lock({optional:true,os:[os],cpu:[cpu]})).size,1)
  assert.equal(dependencies(lock({optional:true,os:['win32']})).size,0)
  assert.equal(dependencies(lock({optional:true,cpu:['ia32']})).size,0)
  const dir=mkdtempSync(join(tmpdir(),'bos-sample-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  writeFileSync(join(dir,'index.json'),'{}')
  assert.throws(()=>check(dir),/missing kit/)
  symlinkSync(dir,join(dir,'mirror'))
  assert.throws(()=>check(join(dir,'mirror')),/plain directory/)
})
