import {openSync,closeSync,fsyncSync,linkSync,readSync,writeSync,unlinkSync,readdirSync,mkdirSync,rmSync,existsSync} from 'node:fs'
import {randomBytes,timingSafeEqual,scryptSync} from 'node:crypto'
import {join,dirname} from 'node:path'
import {Safe,guard,save,outside,openPrivate} from './secure.mjs'
import {check,status,open,write,site,local,certificate} from './instance.mjs'
import {lock} from './lock.mjs'
import {auditDocuments} from './rooms/integrity.mjs'
const magic=Buffer.from('BOSAR001'),words=Buffer.from('BOSAR002')
const header=key=>typeof key==='string'?words:magic
function archiveBox(recovery,salt){
  if(typeof recovery!=='string')return new Safe(recovery,salt.toString('hex'),'archive')
  const bytes=Buffer.from(recovery.normalize('NFC'),'utf8')
  let key
  try{
    key=scryptSync(bytes,salt,32,{N:131072,r:8,p:2,maxmem:256*1024*1024})
    return new Safe(key,salt.toString('hex'),'archive/phrase')
  }finally{key?.fill(0);bytes.fill(0)}
}
export function phrase(value){
  check(typeof value==='string'&&[...value.trim()].length>=20&&value.length<=256&&!/[\u0000-\u001f\u007f]/.test(value),'Use a separate passphrase, 20–256 characters')
  return value
}
function validRecovery(root,recovery){
  if(typeof recovery==='string')phrase(recovery)
  else noMatch(root,recovery)
}
const chunk=1024*1024
const name=/^[a-f0-9]{96}$/
const bytes=s=>Buffer.from(JSON.stringify(s))
function bin(n){const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function pack(fd,data){
  for(let i=0;i<data.length;){
    const n=writeSync(fd,data,i,data.length-i)
    check(n>0,'Write failed')
    i+=n
  }
}
function take(fd,length){
  check(Number.isSafeInteger(length)&&length>0&&length<=chunk+16384,'Archive structure invalid')
  const b=Buffer.allocUnsafe(length)
  for(let n=0;n<length;){
    const read=readSync(fd,b,n,b.length-n)
    check(read>0,'Incomplete archive')
    n+=read
  }
  return b
}
const newFile=path=>openSync(path,'wx',0o600)
function noMatch(root,recovery){
  check(root.length===32&&recovery.length===32&&!timingSafeEqual(root,recovery),'Use a separate 32-byte recovery key')
}
export function doctor(instance,files=false){
  const db=instance.env.DB.handle
  check(db.pragma('integrity_check',{simple:true})==='ok'&&!db.pragma('foreign_key_check').length,'Database integrity check failed')
  const objects=join(instance.dir,'objects')
  let count=0
  if(files){
    for(const file of readdirSync(objects)){
      check(name.test(file),'Unexpected object')
      instance.env.BUCKET.verify(file)
      count++
    }
  }
  return {integrity:true,verifiedObjects:files?count:undefined,schema:instance.c.schema,...(files?auditDocuments(db):{})}
}
// Run with the single-writer lease held, after flushing encrypted WAL pages.
// Each frame is independently sealed for this archive, sequence and purpose.
// The authenticated end frame is required, even at a clean record boundary.
export function backup(dir,root,file,recovery){
  validRecovery(root,recovery)
  guard(dirname(file),true)
  check(outside(dir,file),'Keep backups outside the data directory')
  const unlock=lock(dir)
  const pending=join(dirname(file),'.bos-'+randomBytes(16).toString('hex')+'.partial')
  let instance,fd,box,created=false
  try{
    instance=open(dir,root)
    const summary=doctor(instance,true)
    const result=instance.env.DB.handle.pragma('wal_checkpoint(TRUNCATE)')[0]
    check(result.busy===0&&result.log===0,'Close active database users first')
    const objects=readdirSync(join(dir,'objects')).sort()
    instance.close()
    instance=null
    check(!existsSync(file),'Will not overwrite existing file')
    fd=newFile(pending)
    created=true
    const salt=randomBytes(32)
    box=archiveBox(recovery,salt)
    pack(fd,header(recovery));pack(fd,salt)
    let seq=0
    function add(type,b){
      check(b.length<=chunk,'Archive field too large')
      const value=box.wrap((seq++)+'/'+type,b)
      pack(fd,bin(value.length));pack(fd,value)
    }
    // The TLS key and credentials for external services stay in the source
    // installation or its dedicated secret store. Never resurrect a live
    // connection, even when data is restored on the same host.
    const settings=bytes({...status(dir,root),tls:null,connectors:{},serviceBindings:undefined})
    try{add('settings',settings)}finally{settings.fill(0)}
    for(const item of ['workspace.db',...objects.map(n=>'objects/'+n)]){
      const {fd:src,size}=openPrivate(join(dir,item))
      try{
        check(Number.isSafeInteger(size)&&size>0)
        add('record',bytes({item,size}))
        for(let remaining=size;remaining>0;remaining-=chunk)add('part',take(src,Math.min(remaining,chunk)))
      }finally{closeSync(src)}
    }
    add('record',bytes({count:objects.length+1}))
    fsyncSync(fd)
    try{closeSync(fd)}finally{fd=undefined}
    box.close()
    // Verify the actual file with a newly derived recovery key. Publish by
    // exclusive link only after reading the authenticated end of the archive.
    const report=verifyBackup(pending,recovery)
    check(report.verifiedObjects===summary.verifiedObjects,'Backup file count mismatch')
    linkSync(pending,file)
    unlinkSync(pending)
    created=false
    if(process.platform!=='win32'){
      const parent=openSync(dirname(file),'r')
      try{fsyncSync(parent)}finally{closeSync(parent)}
    }
    return {...summary,...report}
  }finally{
    try{
      box?.close()
      if(fd!==undefined)closeSync(fd)
      if(created)unlinkSync(pending)
      instance?.close()
    }finally{unlock()}
  }
}

// One bounded reader for a verification pass and a real recovery. Without
// a destination it cannot write a file, create an account or start a server.
function readArchive(file,recovery,destination){
  if(typeof recovery==='string')phrase(recovery)
  else check(Buffer.isBuffer(recovery)&&recovery.length===32,'Expected a 32-byte recovery key')
  const {fd}=openPrivate(file)
  let box
  try{
    check(take(fd,8).equals(header(recovery)),'Unsupported archive')
    const salt=take(fd,32)
    box=archiveBox(recovery,salt)
    let seq=0
    function extract(type){
      const packet=take(fd,take(fd,4).readUInt32BE())
      return box.unwrap((seq++)+'/'+type,packet)
    }
    const parse=type=>{
      const value=extract(type)
      try{return JSON.parse(value.toString('utf8'))}finally{value.fill(0)}
    }
    const c=parse('settings')
    check(c?.format===1&&typeof c.id==='string'&&c.id.length===36&&
      typeof c.files==='string'&&typeof c.db==='string'&&c.tls===null&&
      c.serviceBindings===undefined&&c.connectors&&Object.keys(c.connectors).length===0,'Invalid archive settings')
    destination?.settings(c)
    let total=0,previous=''
    while(true){
      const r=parse('record')
      if(r.count){
        check(total>0&&r.count===total&&!readSync(fd,Buffer.alloc(1)),'Invalid archive footer')
        break
      }
      check(total===0?r.item==='workspace.db':/^objects\/[0-9a-f]{96}$/.test(r.item),'Unexpected archive path')
      check(Number.isSafeInteger(r.size)&&r.size>0&&(total===0||r.size<=10*chunk),'Invalid file length')
      // Objects are serialized in canonical name order. Reject duplicates
      // without accumulating an unbounded set of file names in memory.
      if(total>0){check(typeof r.item==='string'&&r.item>previous,'Invalid object order');previous=r.item}
      const out=destination?.create(r.item)
      try{
        for(let remaining=r.size;remaining>0;remaining-=chunk){
          const b=extract('part')
          try{
            check(b.length===Math.min(remaining,chunk),'Invalid archive chunk')
            if(out!==undefined)pack(out,b)
          }finally{b.fill(0)}
        }
        if(out!==undefined)fsyncSync(out)
      }finally{if(out!==undefined)closeSync(out)}
      total++
    }
    return {archiveVerified:true,verifiedObjects:total-1}
  }finally{box?.close();closeSync(fd)}
}
export function verifyBackup(file,recovery){
  return readArchive(file,recovery)
}
export function restore(dir,root,file,recovery){
  validRecovery(root,recovery)
  check(!existsSync(dir),'Restore only into a new directory')
  guard(dirname(dir),true)
  let created=false,done=false,instance
  try{
    const archive=readArchive(file,recovery,{
      settings(c){
        mkdirSync(dir,{mode:0o700})
        created=true
        save(join(dir,'installation'),c.id)
        // Rewrap under the destination master key. Neither the old nor the new
        // master key is part of the archive.
        c.connectors={}
        delete c.serviceBindings
        c.tls=local(site(c.origin))?certificate():null
        write(dir,root,c,false)
        mkdirSync(join(dir,'objects'),{mode:0o700})
      },
      create:item=>newFile(join(dir,item))
    })
    instance=open(dir,root)
    const db=instance.env.DB.handle
    // Do not revive devices or replay messages that might already have
    // reached their recipients after the snapshot was taken.
    db.transaction(()=>{
      db.prepare("UPDATE bos_practice_orders SET status='restored',updated=? WHERE status='open'").run(new Date().toISOString())
      const purge=['bos_access_challenges','bos_access_proofs','bos_ai_sampling','bos_ai_watches',
        'bos_link_checks','bos_crew_invites','bos_invitations','bos_guest_sessions','bos_paper_quotes','lg_password_sessions','lg_team_sessions','lg_astra_windows','lg_team_login_state',
        'lg_team_alert_devices','lg_mobile_dot_grants','lg_mobile_dot_pairing','lg_astra_connections','lg_astra_devices',
        'lg_intake_keys','lg_sales_telegram','lg_doorway_measurement_receipts','lg_staff_password_copies',
        'lg_team_google','lg_team_provider_state','lg_core_shared_mail_connections','lg_garage_campaign_credentials',
        'lg_bos_slack_grants','lg_bos_slack_writes','lg_bos_mirrors','lg_team_calendars','lg_team_grants','lg_team_icloud','lg_core_shared_mail_oauth',
        'platinum_tickets','bos_challenges','lg_bos_passkey_challenges','lg_bos_key_challenges','lg_bos_login_keys']
      for(const table of purge)if(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table))db.exec('DELETE FROM '+table)
      // Never restore trust in a previously approved workstation or revive
      // external model grants. Retain the device rules and their tombstones:
      // deleting the device could make an unrecognized browser less restricted.
      const now=new Date().toISOString()
      const retired=db.prepare("UPDATE bos_access_devices SET state='revoked' WHERE state!='revoked'").run()
      if(retired.changes)db.prepare(`INSERT INTO bos_access_audit(workspace,member,action,target,ref,at,summary)
        SELECT DISTINCT workspace,'@system','restore','all','*',?,? FROM bos_access_devices`)
        .run(now,JSON.stringify({count:retired.changes}))
      db.prepare(`UPDATE bos_ai_providers SET enabled=0,credential='',revision=revision+1,updated=?`).run(now)
      db.prepare(`UPDATE bos_ai_assignments SET state='cancelled',revision=revision+1,updated=?,job=NULL
        WHERE state IN ('waiting','running','review')`).run(now)
      db.exec("UPDATE lg_chat_outbox SET state='failed',lease=NULL,lease_until=NULL WHERE state IN ('queued','sending')")
      db.prepare("UPDATE lg_astra_turns SET state='cancelled',finished_at=? WHERE state IN ('waiting','running')").run(Date.now())
      db.prepare("UPDATE lg_dot_requests SET status='cancelled',claimed_by=NULL,claim_token_hash=NULL,lease_expires_at=NULL,updated_at=?,revision=revision+1 WHERE status IN ('queued','claimed')").run(new Date().toISOString())
      db.exec('UPDATE lg_team_wallets SET active=0,lease=NULL,lease_until=0')
      // Do not let retired pairing codes be used again after a restore. Keep
      // the activity ledger and non-secret history for internal audit.
      db.prepare("UPDATE ym_frontier_grants SET bound='',closed=COALESCE(closed,?)").run(Date.now())
      db.exec("DELETE FROM ym_native_inbox WHERE kind IN ('bot','pending','candidate','invite','identity','seat','group') OR kind LIKE 'view:%'")
      db.exec("UPDATE lg_garage_chat_threads SET token_hash=lower(hex(randomblob(32)))")
      db.exec('UPDATE lg_phone_providers SET enabled=0,revision=revision+1 WHERE enabled=1')
      db.exec('UPDATE lg_phone_lines SET enabled=0,revision=revision+1 WHERE enabled=1')
      db.exec("UPDATE lg_event_destinations SET active=0,secret_ciphertext='',revision=revision+1")
      db.exec("UPDATE lg_event_queue SET state='cancelled',lease_token=NULL,lease_expires_at=NULL WHERE state IN ('queued','retry','sending')")
    }).immediate()
    const summary=doctor(instance,true)
    check(archive.verifiedObjects===summary.verifiedObjects,'Restored file count mismatch')
    done=true
    return summary
  }finally{
    instance?.close()
    if(created&&!done)rmSync(dir,{recursive:true,force:true})
  }
}
export function rotate(dir,oldKey,newKey){
  const unlock=lock(dir)
  try{
    noMatch(oldKey,newKey)
    const c=status(dir,oldKey)
    const instance=open(dir,oldKey)
    try{doctor(instance,true)}finally{instance.close()}
    write(dir,newKey,c)
    check(status(dir,newKey).id===c.id)
  }finally{unlock()}
}
