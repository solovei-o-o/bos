import {constants,copyFileSync,mkdirSync,existsSync,mkdtempSync,readdirSync,rmSync,statfsSync,unlinkSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {Worker} from 'node:worker_threads'
import {guard,outside,save,read} from '../secure.mjs'
import {installationId} from '../instance.mjs'
import {generateFile,keyfile} from '../credentials.mjs'
import {digest} from './channel.mjs'

const filename=/^auto-[1-9]\d{12}-[a-f0-9]{16}\.bos$/
const object=/^[0-9a-f]{96}$/
const dirs=(p)=>{mkdirSync(p,{mode:0o700,recursive:true});guard(p,true);return p}
const separate=(x,y)=>outside(x,y)&&outside(y,x)
function requireThat(v){if(!v)throw Error('Unsafe backup settings')}
function bounded(input,fallback,max){
  const n=Number(input??fallback)
  requireThat(Number.isSafeInteger(n)&&n>=1&&n<=max)
  return n
}
export function profile(dir,env){
  const id=installationId(dir),home=resolve(env.BOS_HOME)
  const state=join(home,'care',id)
  const master=resolve(env.BOS_MASTER_FILE||join(home,'keys','master'))
  const external=!!env.BOS_CARE_KEY_FILE
  const recovery=external?resolve(env.BOS_CARE_KEY_FILE):join(home,'keys','recovery-'+id)
  const vault=join(resolve(env.BOS_BACKUP_DIR||join(home,'backups')),id)
  const mirror=env.BOS_REPLICA_DIR?join(resolve(env.BOS_REPLICA_DIR),id):null
  const paths=[dir,state,master,recovery,vault,...(mirror?[mirror]:[])]
  requireThat(paths.every((p,i)=>paths.slice(i+1).every(q=>separate(p,q))))
  if(mirror)requireThat(separate(resolve(env.BOS_REPLICA_DIR),home))
  const hours=bounded(env.BOS_BACKUP_HOURS,24,168)
  const keep=bounded(env.BOS_BACKUP_KEEP,7,90)
  requireThat(keep>=2)
  dirs(state)
  // Refuse to silently make a local copy if a configured mount is missing.
  if(env.BOS_BACKUP_DIR)guard(resolve(env.BOS_BACKUP_DIR),true)
  else dirs(join(home,'backups'))
  dirs(vault)
  return {state,dir,home,vault,master,recovery,external,mirror,hours,keep}
}
export function entries(folder){
  guard(folder,true)
  const files=readdirSync(folder).filter(n=>filename.test(n)).sort().reverse()
  for(const name of files)guard(join(folder,name))
  return files
}
export function rotate(folder,keep,latest){
  const files=entries(folder)
  // Only discard older archives from our own namespace, and only after a
  // newly authenticated copy. A backwards wall clock must never prune newer data.
  if(files[0]!==latest)return
  for(const name of files.slice(keep))unlinkSync(join(folder,name))
}
export function prepareKeys(p){
  guard(p.master)
  const marker=join(p.state,'recovery.sha256')
  if(!existsSync(p.recovery)){
    requireThat(!p.external&&!existsSync(marker)&&!entries(p.vault).length)
    if(p.mirror){
      guard(resolve(p.mirror,'..'),true)
      requireThat(!existsSync(p.mirror)||!entries(p.mirror).length)
    }
    dirs(join(p.home,'keys'))
    generateFile(p.recovery)
  }
  const bytes=keyfile(p.recovery,p.dir)
  try{
    const fingerprint=digest(bytes)
    if(existsSync(marker))requireThat(read(marker,64).toString()===fingerprint)
    else save(marker,fingerprint)
  }finally{bytes.fill(0)}
}
export function available(folder){
  const stat=statfsSync(folder)
  return stat.bavail*stat.bsize
}
// Called while the office has its exclusive process lease. This critical
// section is synchronous: neither SQL nor an object replacement can run
// between checkpoint and copy. Bulk encryption and verification run elsewhere.
export function capture(instance,p){
  requireThat(instance.dir===p.dir&&instance.c.id===installationId(p.dir))
  const db=instance.env.DB.handle
  requireThat(!db.inTransaction)
  const wal=db.pragma('wal_checkpoint(TRUNCATE)')[0]
  requireThat(wal.busy===0&&wal.log===0)
  const objects=join(p.dir,'objects')
  guard(objects,true)
  const files=['workspace.db','installation','settings.bos',...readdirSync(objects).map(name=>{
    requireThat(object.test(name))
    return 'objects/'+name
  })]
  let size=0
  for(const name of files)size+=guard(join(p.dir,name)).size+4096
  requireThat(available(p.state)>size+33554432&&available(p.vault)>size*2+33554432)
  const tmp=mkdtempSync(join(p.state,'snapshot-'))
  try{
    dirs(join(tmp,'objects'))
    for(const name of files){
      const to=join(tmp,name)
      copyFileSync(join(p.dir,name),to,constants.COPYFILE_EXCL|constants.COPYFILE_FICLONE)
      guard(to)
    }
    return tmp
  }catch(e){rmSync(tmp,{recursive:true,force:true});throw e}
}
export async function makeSnapshot(instance,p){
  prepareKeys(p)
  const name='auto-'+Date.now()+'-'+randomBytes(8).toString('hex')+'.bos'
  const tmp=capture(instance,p)
  try{
    const result=await new Promise((ok,fail)=>{
      const job=new Worker(new URL('./archive-job.mjs',import.meta.url),{workerData:{tmp,name,p},env:{},execArgv:[]})
      let report
      job.once('message',value=>{report=value})
      job.once('error',fail)
      job.once('exit',code=>code===0&&report?.verified?ok(report):fail(Error('Backup failed')))
    })
    return result
  }finally{rmSync(tmp,{recursive:true,force:true})}
}
