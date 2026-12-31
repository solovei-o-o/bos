import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createRequire} from 'node:module'
const requireSite=createRequire(new URL('../../../site/package.json',import.meta.url))
const {Miniflare,convertV4MiniflareOptions}=requireSite('miniflare')
const sql=name=>readFileSync(new URL('../drizzle/'+name+'.sql',import.meta.url),'utf8').split('--> statement-breakpoint').map(x=>x.trim())
const previous=['0000_bos','0001_finance','0002_cursors'].flatMap(sql)
const update=sql('0003_one_ledger')
const retired=['bos_period','bos_receipt']
const seed=['INSERT INTO bos_period VALUES (1,1)','INSERT INTO bos_receipt VALUES (1)']
const unchanged=["INSERT INTO bos_core VALUES (1,17,'synthetic')","INSERT INTO bos_item VALUES ('id','brief','a',1,17,'sealed')"]
for(const backend of ['sqlite','D1']){
 test(backend+' · reject either nonempty scratch table before removing anything, preserve encrypted work',async t=>{
  for(const kind of [-1,0,1]){
    let exec,query
    if(backend==='sqlite'){
      const db=new DatabaseSync(':memory:')
      t.after(()=>db.close())
      exec=async s=>db.exec(s)
      query=async s=>db.prepare(s).all()
    }else{
      const mf=new Miniflare(convertV4MiniflareOptions({modules:[{type:'ESModule',path:'test.mjs',contents:'export default {}'}],
        compatibilityDate:'2026-12-18',ip:'127.0.0.1',port:0,d1Databases:['DB']}))
      t.after(()=>mf.dispose())
      const d1=await mf.getD1Database('DB')
      exec=async s=>d1.prepare(s).run()
      query=async s=>(await d1.prepare(s).all()).results
    }
    for(const s of [...previous,...unchanged])await exec(s)
    if(kind!==-1)await exec(seed[kind])
    const migrate=async()=>{for(const s of update)await exec(s)}
    if(kind===-1)await migrate()
    else {
      await assert.rejects(migrate,/CHECK/i)
      assert.equal((await query('SELECT * FROM '+retired[kind])).length,1)
    }
    const names=(await query("SELECT name FROM sqlite_master WHERE type='table'")).map(t=>t.name)
    for(const table of retired)assert.equal(names.includes(table),kind!==-1)
    assert.equal((await query("SELECT box FROM bos_item WHERE kind='brief'"))[0].box,'sealed')
    assert.equal((await query("SELECT seq FROM bos_core"))[0].seq,17)
  }
 })
}
