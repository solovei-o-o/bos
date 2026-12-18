import test from 'node:test'
import assert from 'node:assert/strict'
import {page} from './demo-page.mjs'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs'
import {rooms,id} from './rooms.mjs'
import {doctor} from '../dist/runtime/archive.mjs'
import {verifyReceipt} from '../instructions/check-receipt.mjs'

test('In-room attachments are bounded, inert, exclusive and version-bound',async t=>{
 const {a,owner,configure,start}=await rooms(t)
 await configure()
 const c=await start(),other=await start('Test Cal'),room=c.room
 const payload={pages:[page()],title:'Specs · DEMO',share:true}
 for(const invalid of [page(200000),Buffer.from('<html>TEST</html>').toString('base64'),page()+'AA==']){
   await c('upload',{...payload,pages:[invalid]},422)
 }
 await c('upload',{...payload,share:false},422)
 const f=await c('upload',payload)
 const page1=await owner('page',{room,id:f.id,page:1})
 assert.equal(page1.hash,f.hash)
 const raw=Buffer.from(page1.page,'base64')
 assert.equal(raw.includes('EXIF TEST SECRET'),false)
 await other('page',{id:f.id,page:1},404)
 await owner('draft',{room:other.room,revision:0,file:f.id,title:'TEST',body:'TEST private outline'},404)
 const form={room,revision:0,title:'TEST project',body:'TEST draft. Complete in 1 week.',file:f.id}
 const d=await owner('draft',form)
 await owner('draft',form,409)
 assert.doesNotMatch(JSON.stringify(await c('state')),/TEST draft/)
 const x=await owner('draft',{...form,revision:1,body:'Updated details'})
 const issue={room,revision:2,replace:null,confirm:true}
 await owner('issue',{...issue,preview:d.preview},409)
 const first=await owner('issue',{...issue,preview:x.preview})
 const z=await owner('draft',{...form,body:'Final approved specification · TEST'})
 await owner('issue',{...issue,revision:1,preview:z.preview},409)
 const doc=await owner('issue',{...issue,revision:1,preview:z.preview,replace:first.id})
 const agree={...doc,strokes:[[[14,15],[10,90]]],name:'Ada Test',consent:true,confirm:true,attachmentHash:f.hash}
 await c('sign',{...agree,...first},409)
 await owner('sign',{room,...agree},403)
 await other('sign',agree,404)
 await c('sign',{...agree,attachmentHash:null},422)
 await c('sign',{...agree,hash:'0'.repeat(64)},409)
 await c('sign',{...agree,consent:false},422)
 const requestId=id()
 await c('sign',{...agree,requestId})
 assert.equal((await c('sign',{...agree,requestId})).replayed,true)
 await c('sign',agree,409)
 const proof=await c('document',{id:doc.id})
 const seal=(await owner('state',{room})).seal
 assert.equal(proof.status,'signed')
 assert.equal(proof.content.attachment.hash,f.hash)
 assert.ok(verifyReceipt(proof,seal,[raw]))
 assert.ok(!verifyReceipt(proof,seal,[Buffer.from('TEST')]))
 assert.ok(!verifyReceipt(proof,'0'.repeat(64)))
 const damaged=structuredClone(proof)
 damaged.receipt.signature+=' '
 assert.equal(verifyReceipt(damaged,seal),false)
 assert.equal(verifyReceipt({...proof,revision:0},seal),false)
 const fake=structuredClone(proof)
 fake.content.body='Changed'
 assert.ok(!verifyReceipt(fake,seal))
 proof.receipt.payload.signedBy='Someone else'
 assert.ok(!verifyReceipt(proof,seal))
 assert.equal(readFileSync(a.dir+'/workspace.db').includes('Final approved specification'),false)
 await a.stop();await a.start()
 assert.ok(verifyReceipt(await c('document',{id:doc.id}),seal,[raw]))
})
test('Return for changes is a separate customer action. Editing a later draft does not edit history',async t=>{
 const {owner,configure,start}=await rooms(t)
 await configure()
 const c=await start(),room=c.room
 const draft=await owner('draft',{room,title:'TEST document',body:'First version',revision:0})
 const ref=await owner('issue',{room,replace:null,confirm:true,...draft})
 await c('returnDocument',{...ref,text:'Add visit time.'})
 const next=await owner('draft',{room,title:'TEST 2',body:'Second version',revision:0})
 await owner('issue',{room,replace:null,confirm:true,...next})
 const saved=await c('document',{id:ref.id})
 assert.equal(saved.status,'returned')
 assert.equal(saved.content.body,'First version')
})

test('Doctor checks issued records, acknowledgements, the signing pair and every stored page',async t=>{
 const {a,owner,configure,start}=await rooms(t)
 await configure()
 const c=await start(),room=c.room
 const f=await c('upload',{pages:[page(),page()],title:'Two sheets · TEST',share:true})
 const draft=await owner('draft',{room,revision:0,title:'Terms · TEST',body:'Please review both pages',file:f.id})
 const issue=await owner('issue',{room,revision:1,replace:null,confirm:true,preview:draft.preview})
 const agreement={...issue,strokes:[],name:'Ada Test',consent:true,confirm:true,attachmentHash:f.hash}
 const db=a.db,inspect=()=>doctor(a.current,true)
 const first=db.prepare('SELECT content FROM bos_pages WHERE page=1 AND file=?').get(f.id).content
 const changePage=bytes=>db.prepare('UPDATE bos_pages SET content=? WHERE page=1 AND file=?').run(bytes,f.id)
 const broken=Buffer.from(first)
 broken[Math.floor(first.length/2)]^=1
 changePage(broken)
 assert.equal(db.pragma('integrity_check',{simple:true}),'ok')
 assert.throws(inspect,/document integrity/i)
 await c('sign',agreement,409)
 changePage(first)
 await c('sign',agreement)
 const report=inspect()
 assert.equal(report.verifiedFiles,1)
 assert.equal(report.verifiedPages,2)
 assert.equal(report.verifiedDocuments,1)
 assert.equal(report.verifiedReceipts,1)
 const proof=await c('document',{id:issue.id})
 const pin=(await owner('state',{room})).seal
 assert.equal(verifyReceipt(proof,pin,[first,first]),true)
 const root=mkdtempSync(a.dir+'-receipt-')
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const file=root+'/receipt.json',pageFile=root+'/page.png'
 writeFileSync(file,JSON.stringify({content:proof.content,receipt:proof.receipt},null,2))
 writeFileSync(pageFile,first)
 const cli=fileURLToPath(new URL('../dist/instructions/check-receipt.mjs',import.meta.url))
 const run=(...pages)=>spawnSync(process.execPath,[cli,file,pin,...pages],{encoding:'utf8',env:{},timeout:8000})
 const ok=run(pageFile,pageFile)
 assert.equal(ok.status,0)
 assert.match(ok.stdout,/All attached pages verified/)
 assert.doesNotMatch(ok.stdout+ok.stderr,/Ada Test|TEST/)
 assert.equal(run(pageFile).status,1)
 assert.match(run().stdout,/No attachment bytes/)
 assert.equal(run(root).status,1)
 const both=Buffer.concat([first,first])
 assert.equal(verifyReceipt(proof,pin,[both.subarray(0,15),both.subarray(15)]),false)
 const fault=(sql,...args)=>{
   db.exec('SAVEPOINT test_receipt')
   try{
     db.prepare(sql).run(...args)
     assert.throws(inspect,/document integrity/i)
   }finally{db.exec('ROLLBACK TO test_receipt;RELEASE test_receipt')}
 }
 fault("UPDATE bos_seal SET signing_key='TEST invalid'")
 fault("UPDATE bos_documents_issued SET status='pending'")
 fault('UPDATE bos_documents_issued SET revision=3')
 fault('UPDATE bos_documents_issued SET receipt=NULL')
 fault("UPDATE bos_documents_issued SET receipt=json_set(receipt,'$.payload.signedBy','TEST other person')")
 fault('DELETE FROM bos_pages WHERE file=? AND page=2',f.id)
 fault("UPDATE bos_files SET title='A different file'")
 assert.equal(inspect().verifiedReceipts,1)
})
