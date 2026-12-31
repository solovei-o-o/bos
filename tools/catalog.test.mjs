import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {issue,audit} from './catalog.mjs'
test('Separate catalog trust anchor, selected download, full inventory, tamper and path checks',t=>{
  const dir=mkdtempSync(join(tmpdir(),'bos-catalog-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=name=>join(dir,name)
  const put=(name,s)=>writeFileSync(path(name),s)
  mkdirSync(path('guide'))
  put('guide/README.md','Hello')
  put('bOS.bundle','sample')
  const {pin,files}=issue(dir)
  assert.equal(files,2)
  assert.throws(()=>issue(dir))
  assert.throws(()=>audit(dir,'0'.repeat(64)))
  assert.throws(()=>audit(dir))
  assert.throws(()=>audit(dir,pin,'../guide'))
  assert.throws(()=>audit(dir,pin,'catalog.json'))
  assert.equal(audit(dir,pin,'guide/README.md').files,1)
  const proof=readFileSync(path('catalog.json'),'utf8')
  put('catalog.json',proof.replace('bOS.bundle','bos.bundle'))
  assert.throws(()=>audit(dir,pin))
  put('catalog.json',proof)
  put('extra','extra')
  assert.throws(()=>audit(dir,pin))
  rmSync(path('extra'))
  put('bOS.bundle','danger')
  assert.throws(()=>audit(dir,pin,'bOS.bundle'))
  assert.throws(()=>audit(dir,pin))
  put('bOS.bundle','sample')
  assert.equal(audit(dir,pin).files,2)
  rmSync(path('bOS.bundle'))
  symlinkSync(path('guide/README.md'),path('bOS.bundle'))
  assert.throws(()=>audit(dir,pin))
})
