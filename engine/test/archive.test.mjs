import test from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {mkdtempSync,rmSync,readFileSync,existsSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {init,open,status} from '../dist/runtime/instance.mjs'
import * as snapshot from '../dist/runtime/archive.mjs'
import {backup,restore,rotate} from '../dist/runtime/archive.mjs'
import {lock} from '../dist/runtime/lock.mjs'
process.umask(0o077)
test('An authenticated offline snapshot restores all files, refuses a live writer and invalidates old sessions',async t=>{
  const base=mkdtempSync(join(tmpdir(),'bos-restore-'))
  t.after(()=>rmSync(base,{recursive:true,force:true}))
  const dir=join(base,'state'),dest=join(base,'recovered'),file=join(base,'archive.bos')
  const root=randomBytes(32),r=randomBytes(32),newMaster=randomBytes(32)
  const input={company:'TEST backup 3012',email:'backup-test@example.test',password:randomBytes(24).toString('hex')}
  await init(dir,root,{...input,connectors:{TEAM_REOWN_PROJECT_ID:'01234567'.repeat(4)}})
  const i=open(dir,root)
  i.env.DB.handle.prepare("INSERT INTO lg_password_sessions VALUES('TEST SESSION','leadgen-sites-v1','owner','TEST',0)").run()
  const cert=i.c.tls.cert
  i.settings.selection({format:'bos.pack/1',modules:[],apps:['plan'],connectors:['bookstack']})()
  i.settings.binding('bookstack',{server:'TEST',accessKey:randomBytes(24).toString('hex')})()
  i.env.DB.handle.prepare("INSERT INTO bos_link_checks VALUES('bookstack','TEST','2026','{}')").run()
  i.env.DB.handle.exec(`
    INSERT INTO ym_frontier_grants (id,seat,bound,created,expires) VALUES('TEST','OWNER','PRIVATE',1,9999999999999);
    INSERT INTO ym_native_inbox VALUES ('demo','bot','current',1,1,'BOT-SECRET'),('demo','line:room','ref',1,1,'HISTORY');
    INSERT INTO lg_intake_keys(workspace_id,source_id,key_hash,key_suffix,created_at,updated_at)
        SELECT workspace_id,id,'HASH','XXXX','2026','2026' FROM lg_sources LIMIT 1;
    INSERT INTO lg_phone_providers(workspace_id,id,name,domain,kind) VALUES('workspace','test','TEST','example.test','sip');
    INSERT INTO lg_team_google VALUES('workspace','owner','TEST','TEST','2026');
    INSERT INTO lg_astra_connections VALUES('workspace','owner','TEST','TEST','TEST',0);
    INSERT INTO lg_astra_turns (workspace_id,seat,id,member_id,device,engine,state,prompt,context,requested_at)
      VALUES('workspace','owner','id','owner','TEST','codex','running','TEST','TEST',0);
    INSERT INTO lg_team_wallets (id,workspace_id,address,name,created_at,member_id,since)
      VALUES('id','workspace','TEST','TEST','2026','owner',0);
  `)
  assert.equal(i.env.DB.handle.prepare('SELECT count(*) n FROM lg_intake_keys').get().n,1)
  const content=randomBytes(3*1024*1024+15)
  await i.env.BUCKET.put('private/test.doc',content)
  i.close()
  const done=lock(dir)
  assert.throws(()=>backup(dir,root,file,r))
  done()
  assert.throws(()=>backup(dir,root,file,root))
  assert.deepEqual(backup(dir,root,file,r).verifiedObjects,1)
  const b=readFileSync(file)
  assert.deepEqual(snapshot.verifyBackup(file,r),{archiveVerified:true,verifiedObjects:1})
  assert.throws(()=>snapshot.verifyBackup(file,root))
  assert.throws(()=>snapshot.verifyBackup(file,Buffer.alloc(0)))
  assert.throws(()=>backup(dir,root,file,r))
  assert.ok(readFileSync(file).equals(b))
  for(const hidden of [input.company,input.email,input.password,root,content.subarray(0,20),r])
    assert.equal(b.includes(hidden),false)
  assert.throws(()=>restore(dest,newMaster,file,randomBytes(32)))
  assert.equal(existsSync(dest),false)
  const damaged=join(base,'invalid.bos')
  for(const invalid of [b.subarray(0,-20),Buffer.concat([b,Buffer.of(0)]),Buffer.from(b)]){
    if(invalid.length===b.length)invalid[b.length-6000]^=1
    writeFileSync(damaged,invalid,{mode:0o600})
    assert.throws(()=>snapshot.verifyBackup(damaged,r))
    assert.throws(()=>restore(dest,newMaster,damaged,r))
    assert.equal(existsSync(dest),false)
  }
  const result=restore(dest,newMaster,file,r)
  assert.equal(result.verifiedObjects,1)
  assert.throws(()=>restore(dest,newMaster,file,r))
  assert.throws(()=>open(dest,root))
  const saved=open(dest,newMaster)
  assert.equal(saved.env.DB.handle.prepare('SELECT count(*) n FROM lg_password_sessions').get().n,0)
  assert.deepEqual(saved.c.connectors,{})
  assert.equal(saved.c.serviceBindings,undefined)
  assert.deepEqual(saved.inventory.state().connectors,['bookstack'])
  assert.ok(saved.inventory.allows('plan')&&!saved.inventory.allows('teams'))
  assert.equal(saved.env.DB.handle.prepare('SELECT count(*) n FROM bos_link_checks').get().n,0)
  assert.notEqual(saved.c.tls.cert,cert)
  for(const tbl of ['lg_astra_connections','lg_team_google','lg_intake_keys'])assert.equal(saved.env.DB.handle.prepare('SELECT count(*) n FROM '+tbl).get().n,0)
  const db=saved.env.DB.handle
  assert.equal(db.prepare("SELECT count(*) n FROM ym_frontier_grants WHERE closed IS NULL OR bound!=''").get().n,0)
  assert.equal(db.prepare('SELECT enabled FROM lg_phone_providers').get().enabled,0)
  assert.deepEqual(db.prepare('SELECT box FROM ym_native_inbox').all(),[{box:'HISTORY'}])
  assert.equal(saved.env.DB.handle.prepare('SELECT active FROM lg_team_wallets').get().active,0)
  assert.equal(saved.env.DB.handle.prepare('SELECT state FROM lg_astra_turns').get().state,'cancelled')
  assert.deepEqual(Buffer.from(await (await saved.env.BUCKET.get('private/test.doc')).arrayBuffer()),content)
  saved.close()
  const fresh=randomBytes(32)
  rotate(dest,newMaster,fresh)
  assert.throws(()=>status(dest,newMaster))
  assert.equal(openCheck(dest,fresh),input.email)
})
function openCheck(dir,key){
  const i=open(dir,key)
  try{return i.c.email}finally{i.close()}
}
