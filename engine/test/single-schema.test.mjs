import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {currentTables} from '../runtime/schema-compat.mjs'
import {objectResult} from '../runtime/object-result.mjs'
const retired=['lg_astra_flights','corp_vault_audit','corp_vault_entries','corporation_import_receipts']
const names=db=>db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(x=>x.name)

test('Fresh installations have one company schema, an intact audit and no retired tables',()=>{
 const db=new DatabaseSync(':memory:')
 try{
   db.exec(readFileSync(new URL('../runtime/schema.sql',import.meta.url),'utf8'))
   currentTables(db)
   currentTables(db)
   const all=names(db)
   assert.deepEqual(all.filter(k=>retired.includes(k)),[])
   for(const name of ['bos_documents','bos_instance','platinum_audit','lg_astra_companions'])assert.ok(all.includes(name))
   assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
   assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0)
 }finally{db.close()}
})

test('Empty obsolete stores retire together. Populated archives and the companion cleanup survive a repeated upgrade',()=>{
 for(const marker of [null,...retired]){
   const db=new DatabaseSync(':memory:')
   try{
     db.exec(`CREATE TABLE lg_members (workspace_id TEXT,id TEXT);
       CREATE TABLE lg_team_provider_state (workspace_id TEXT,member_id TEXT);
       CREATE TABLE lg_astra_companions (workspace_id TEXT,member_id TEXT);
       CREATE TABLE lg_astra_flights (workspace_id TEXT,member_id TEXT);
       CREATE TABLE corp_vault_audit (id INTEGER);
       CREATE TABLE corp_vault_entries (id INTEGER);
       CREATE TABLE corporation_import_receipts (id INTEGER);
       CREATE TRIGGER lg_astra_member_removed AFTER DELETE ON lg_members
       BEGIN
         DELETE FROM lg_team_provider_state WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
         DELETE FROM lg_astra_companions WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
         DELETE FROM lg_astra_flights WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
       END;`)
     if(marker)db.exec('INSERT INTO '+marker+' DEFAULT VALUES')
     for(let pass=0;pass<2;pass++){
       db.exec('BEGIN IMMEDIATE')
       currentTables(db)
       db.exec('COMMIT')
       const kept=names(db)
       for(const t of retired)assert.equal(kept.includes(t),t===marker||!!marker?.startsWith('corp_vault_')&&t.startsWith('corp_vault_'))
       if(marker)assert.equal(db.prepare('SELECT count(*) n FROM '+marker).get().n,1)
     }
     db.exec("INSERT INTO lg_members VALUES('x','seat');INSERT INTO lg_astra_companions VALUES('x','seat');DELETE FROM lg_members;")
     assert.equal(db.prepare('SELECT count(*) n FROM lg_astra_companions').get().n,0)
   }finally{db.close()}
 }
})
test('One object adapter returns the exact decrypted subview for both storage engines',async()=>{
 const view=Buffer.from('prefixreadablesuffix').subarray(6,14)
 const file=objectResult('invoice',view)
 assert.equal(await file.text(),'readable')
 assert.equal(await new Response(file.body).text(),'readable')
 assert.equal(Buffer.from(await file.arrayBuffer()).toString(),'readable')
 assert.equal(file.size,8)
})

test('Company modules do not create equivalent indexes and keep the spend inbox ordered',async()=>{
 const {productSchema}=await import('../dist/runtime/suite.mjs')
 const db=new DatabaseSync(':memory:')
 try{
  db.exec(readFileSync(new URL('../runtime/schema.sql',import.meta.url),'utf8'))
  currentTables(db)
  productSchema(db)
  const list=db.prepare('SELECT i.name,i."unique" AS uniq,i.partial,s.sql FROM pragma_index_list(?) i JOIN sqlite_schema s USING(name)')
  const keys=db.prepare('SELECT name,desc,coll,cid FROM pragma_index_xinfo(?) WHERE key ORDER BY seqno')
  for(const table of names(db)){
    const seen=new Map()
    for(const i of list.all(table)){
      const columns=keys.all(i.name)
      // A cid of -2 represents an expression. Column names alone do not identify it.
      if(columns.some(c=>c.cid===-2))continue
      const condition=i.partial?i.sql.split(/\sWHERE\s/i).at(-1):''
      const key=JSON.stringify([i.uniq,columns,condition])
      assert.ok(!seen.has(key),table+' '+i.name+' duplicates '+seen.get(key))
      seen.set(key,i.name)
    }
  }
  // The workspace-only index retains rowid order. The revision constraint cannot replace it.
  const plan=db.prepare('EXPLAIN QUERY PLAN SELECT id,revision FROM lg_buyer_spend_changes WHERE workspace_id=? AND rowid<? ORDER BY rowid DESC LIMIT ?').all('qa',100,20)
  assert.ok(!plan.some(r=>r.detail.includes('TEMP B-TREE')))
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
 }finally{db.close()}
})
