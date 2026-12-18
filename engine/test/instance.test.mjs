import test from 'node:test'
import assert from 'node:assert/strict'
import {init,open,configure,status} from '../dist/runtime/instance.mjs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdtempSync,rmSync,readdirSync,readFileSync,statSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
process.umask(0o077)
test('Installation creates only owner, empty company, independent credentials and no plaintext data',async t=>{
  const root=randomBytes(32),path=mkdtempSync(join(tmpdir(),'bos.test-'))
  t.after(()=>rmSync(path,{recursive:true}))
  const input={preset:'empty',company:'TEST synthetic 408112',email:'test.owner@example.test',password:randomBytes(24).toString('hex')}
  const id=await init(path,root,input)
  assert.throws(()=>open(path,randomBytes(32)))
  const ins=open(path,root)
  const db=ins.env.DB.handle
  assert.equal(ins.c.id,id)
  assert.equal(db.prepare('SELECT count(*) n FROM lg_members').get().n,0)
  assert.equal(db.prepare('SELECT count(*) n FROM lg_password_credentials').get().n,1)
  assert.equal(db.prepare('SELECT count(*) n FROM lg_core_nodes').get().n,1)
  for(const row of db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name LIKE 'lg_%'").all()){
    if(!['lg_members','lg_password_credentials','lg_core_nodes','lg_owner_chatgpt_identity'].includes(row.name))
      assert.equal(db.prepare('SELECT count(*) n FROM '+row.name).get().n,0,row.name)
  }
  assert.equal(db.pragma('integrity_check',{simple:true}),'ok')
  await ins.env.BUCKET.put('file.name','company document synthetic 234')
  await assert.rejects(init(path,root,input))
  ins.close()
  assert.throws(()=>configure(path,root,{connectors:{DB:'fake'}}))
  assert.throws(()=>configure(path,root,{connectors:{TEAM_GOOGLE_CLIENT_ID:'fake'}}))
  const testKey=randomBytes(24).toString('hex')
  configure(path,root,{strictHybrid:true,connectors:{TEAM_TRONGRID_KEY:testKey}})
  const c=status(path,root)
  assert.equal(c.strictHybrid,true)
  assert.equal(c.connectors.TEAM_TRONGRID_KEY,testKey)
  for(const file of readdirSync(path,{recursive:true})){
    const name=join(path,file)
    if(statSync(name).isDirectory())continue
    const b=readFileSync(name)
    for(const secret of [...Object.values(input),testKey,c.files,c.db,'company document synthetic 234','PRIVATE KEY',c.service.ASTRA_DATA_KEY])
      assert.equal(b.includes(secret),false,file)
  }
  const second=open(path,root)
  assert.equal(await (await second.env.BUCKET.get('file.name')).text(),'company document synthetic 234')
  second.close()
})
