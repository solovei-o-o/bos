import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {tmpdir} from 'node:os'
import {mkdtempSync,readdirSync,rmSync,readFileSync} from 'node:fs'
import {Store,Safe} from '../dist/runtime/secure.mjs'

test('Private documents are authenticated for this company, generation, key and filename',async t=>{
  const key=randomBytes(32),salt=randomBytes(20).toString('hex')
  const dir=mkdtempSync(tmpdir()+'/bos-file-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const docs=new Store(dir,key,salt)
  const data='TEST internal bank receipt',name='../../sensitive/subject'
  await docs.put(name,data)
  const file=readdirSync(dir)[0],bytes=readFileSync(dir+'/'+file)
  assert.equal(file.length,96)
  assert.ok(!bytes.includes(data))
  assert.equal(await (await docs.get(name)).text(),data)
  const safe=new Safe(key,salt,'file')
  assert.equal(safe.unwrap(file,bytes).toString(),data)
  assert.throws(()=>safe.unwrap('elsewhere',bytes))
  assert.throws(()=>new Safe(key,salt+'x','file').unwrap(file,bytes))
  const tamper=Buffer.from(bytes)
  for(const i of [2,10,53,1141,tamper.length-1]){
    tamper[i]^=1;assert.throws(()=>safe.unwrap(file,tamper));tamper[i]^=1
  }
  const random=randomBytes(5*1024*1024)
  await docs.put(name,random)
  assert.ok(!readFileSync(dir+'/'+file).includes(random.subarray(-32)))
  assert.deepEqual(Buffer.from(await (await docs.get(name)).arrayBuffer()),random)
  await docs.delete(name)
  assert.equal(await docs.get(name),null)
  docs.close()
})
