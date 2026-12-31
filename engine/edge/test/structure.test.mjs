import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './harness.mjs'
test('Only the owner can inspect the live Finance schema, never ledger contents or arbitrary SQLite metadata',async t=>{
  const f=await fixture()
  t.after(f.close)
  await f.all()
  const path='/api/bos/finance/schema'
  for(const tail of ['', '.json','.js']){
    for(const who of ['finance','buyer','visitor','']){
      assert.equal((await f.call(who,path+tail)).status,who?403:401)
    }
  }
  const value='Test amount '+crypto.randomUUID()
  await f.act('owner','cost',{title:value,category:'media',amount:'300',currency:'USD',due:new Date().toISOString().slice(0,10),op:crypto.randomUUID()})
  const {groups}=await f.request('owner',path+'.json')
  const tables=groups.flatMap(g=>g.tables),cols=tables.flatMap(t=>t.columns)
  assert.equal(tables.length,30)
  assert.equal(cols.length,392)
  assert.equal(cols.flatMap(c=>c.references).length,17)
  assert.equal(tables[0].name,'bos_fin_events')
  assert.ok(tables[0].columns.some(c=>c.name==='amount'))
  const res=await f.call('owner',path+'?table=lg_members&lang=he')
  const text=await res.text()
  assert.equal(res.status,200)
  assert.match(res.headers.get('content-type'),/^text\/html/)
  assert.equal(res.headers.get('cache-control'),'private, no-store')
  assert.match(text,/lang="he" dir="rtl"/)
  assert.ok(!text.includes(value)&&!text.includes('id="lg_members"'))
  assert.ok(!JSON.stringify(groups).includes(value))
  assert.equal((await f.call('owner',path,{action:'edit'})).status,403)
})
