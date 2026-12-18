import test from 'node:test'
import assert from 'node:assert/strict'
import {connect} from '../runtime/sql.mjs'
import {mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('The encrypted company pager, WAL and temp files never include plaintext. Wrong key or damage fails closed',async t=>{
  const temp=mkdtempSync(join(tmpdir(),'bos-check-')),p=temp+'/test',k=randomBytes(32)
  t.after(()=>rmSync(temp,{recursive:true,force:true}))
  let d=connect(p,k,true)
  const marker='TEST_PRIVATE_'+randomBytes(16).toString('hex')
  await d.exec('CREATE TABLE test(value TEXT UNIQUE)')
  const add=d.prepare('INSERT INTO test VALUES (?1) RETURNING length(value) v').bind(marker)
  const result=await d.batch([add,d.prepare('SELECT changes() AS v')])
  assert.equal(result[0].results[0].v,marker.length)
  assert.equal(result[0].meta.changes,1)
  assert.equal(result[1].results[0].v,1)
  assert.equal(await d.prepare("SELECT ?1||?2||?1 record, '?' c").bind('x','y').first('record'),'xyx')
  assert.equal(await d.prepare('SELECT ?1+?+?1 n').bind(4,5).first('n'),13)
  await assert.rejects(()=>d.batch([d.prepare('INSERT INTO test VALUES(?)').bind('partial'),add]))
  for(const f of readdirSync(temp))assert.ok(!readFileSync(temp+'/'+f).includes(marker))
  d.close()
  const bytes=readFileSync(p)
  assert.ok(!bytes.includes(marker)&&!bytes.includes('SQLite format'))
  assert.throws(()=>connect(p,randomBytes(32)))
  d=connect(p,k)
  assert.equal(await d.prepare('SELECT count(*) n FROM test').first('n'),1)
  assert.equal(await d.prepare('SELECT value FROM test').first('value'),marker)
  d.close()
  bytes[2079]^=1
  writeFileSync(p,bytes)
  assert.throws(()=>connect(p,k))
})
