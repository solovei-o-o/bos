// Coherent, offline backups of both stores. Redis deliberately has no
// persistent state. Neither restore nor verification can erase a company.
import {spawn} from 'node:child_process'
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {createReadStream,createWriteStream,existsSync,mkdirSync,renameSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {homedir} from 'node:os'
import {pipeline} from 'node:stream/promises'
import {inspect} from '../../verify.mjs'
import {guard,Safe,save,read} from '../secure.mjs'
import {verifyBackup} from '../archive.mjs'
import {client,services,stage,ready,installed,pullCredential} from './control.mjs'
import {maintenance,plan,ensure,validate,credentials} from './kube.mjs'
import {load,store} from './profile.mjs'
import {pathToFileURL} from 'node:url'

process.umask(0o077)
const company='company.bos',db='postgres.bos',info='snapshot.bos'
const hashStream=async file=>{
  guard(file)
  const h=createHash('sha384')
  for await(const bytes of createReadStream(file))h.update(bytes)
  return h.digest('hex')
}
const collection=(p,salt)=>new Safe(Buffer.from(p.keys.archive,'hex'),p.options.tenant,'erp/archive/'+salt)
// Encrypted, authenticated frames with a mandatory authenticated terminator.
// The database dump never goes to an operator's temporary plaintext file.
export async function* encode(stream,key){
  let n=0
  for await(const data of stream){
    for(let i=0;i<data.length;i+=524288){
      const blob=key.wrap('block/'+n++,Buffer.concat([Buffer.from([1]),data.subarray(i,i+524288)]))
      const size=Buffer.alloc(4)
      size.writeUInt32BE(blob.length)
      yield size;yield blob
    }
  }
  ensure(n>0,'Missing PostgreSQL export')
  const last=key.wrap('block/'+n,Buffer.from([0]))
  const size=Buffer.alloc(4);size.writeUInt32BE(last.length)
  yield size;yield last
}
export async function* decode(stream,key){
  let n=0,buf=Buffer.alloc(0),end=false
  for await(const bytes of stream){
    buf=Buffer.concat([buf,bytes])
    while(buf.length>=4){
      const len=buf.readUInt32BE()
      ensure(!end&&len>0&&len<=540672,'Invalid database archive')
      if(buf.length<4+len)break
      const data=key.unwrap('block/'+n++,buf.subarray(4,4+len))
      buf=buf.subarray(4+len)
      if(data[0]===0&&data.length===1)end=true
      else {ensure(data[0]===1&&data.length>1,'Invalid frame');yield data.subarray(1)}
    }
  }
  ensure(!buf.length&&end&&n>=2,'Incomplete database archive')
}
async function exec(c,args,ref,direction,box){
  const sending=direction==='send'
  const child=spawn('kubectl',['--context',c.context,'-n',c.namespace,'exec',...sending?['-i']:[],...args],
    {cwd:homedir(),stdio:[sending?'pipe':'ignore',sending?'ignore':'pipe','ignore'],timeout:3000000})
  const done=new Promise((ok,fail)=>{
    child.once('error',fail)
    child.once('close',code=>code===0?ok():fail(Error('Snapshot command failed')))
  })
  const stream=createReadStream
  try{
    const transfer=sending?
      pipeline(box?decode(stream(ref),box):stream(ref),child.stdin):
      pipeline(box?encode(child.stdout,box):child.stdout,createWriteStream(ref,{mode:0o600,flags:'wx',flush:true}))
    await Promise.all([done,transfer])
  }catch{child.kill();throw Error('Snapshot transfer failed')}
}
async function service(p,c,dir,restore){
  const pod=maintenance(p.options)
  const secret=credentials(p.options,p.keys,undefined,true).find(x=>x.metadata.name==='bos-recovery')
  c.run(['create','-f','-'],secret)
  try{
    c.run(['create','-f','-'],pod)
    try{
      c.run(['wait','--for=condition=Ready','pod/bos-maintenance','--timeout=180s'],undefined,195000)
      await exec(c,['bos-maintenance','--','node','docker/run.mjs',restore?'cluster-restore':'cluster-snapshot'],join(dir,company),restore?'send':'receive')
    }finally{
      c.run(['delete','pod','bos-maintenance','--wait=true','--timeout=120s'],undefined,130000)
    }
  }finally{c.removeSecret('bos-recovery')}
}
async function verify(p,dir){
  guard(dir,true)
  const meta=collection(p,'index')
  let manifest
  try{manifest=JSON.parse(meta.unwrap(info,read(join(dir,info),65536)).toString())}finally{meta.close()}
  ensure(manifest.tenant===p.options.tenant&&manifest.format===1&&manifest.pin===p.options.pin&&
    manifest.origin===p.options.origin&&manifest.company===await hashStream(join(dir,company))&&
    manifest.db===await hashStream(join(dir,db)),'Snapshot, company, origin or release mismatch')
  const archive=Buffer.from(p.keys.archive,'hex')
  try{verifyBackup(join(dir,company),archive)}finally{archive.fill(0)}
  const box=collection(p,manifest.salt)
  try{
    let size=0
    for await(const bytes of decode(createReadStream(join(dir,db)),box))size+=bytes.length
    ensure(size>0,'Empty snapshot')
  }finally{box.close()}
  return manifest
}
function scale(c,workers,office){
  c.run(['scale','statefulset/bos-office','--replicas='+office])
  c.run(['scale','deployment/bos-worker','--replicas='+workers])
  if(!office)for(const component of ['office','worker']){
    c.run(['wait','--for=delete','pod','-l','app.kubernetes.io/component='+component,'--timeout=175s'],undefined,190000)
  }
}
const pg=['bos-pg-0','-c','postgres','--']
async function snapshot(c,p,dir){
  installed(c,p.options)
  ready(c)
  ensure(!existsSync(dir),'Choose a new snapshot folder')
  const parent=resolve(dir,'..')
  guard(parent,true)
  const staging=join(parent,'.pending-'+randomUUID())
  const salt=randomUUID()
  const box=collection(p,salt)
  mkdirSync(staging,{mode:0o700})
  try{
    try{
      console.info('Pausing the office and simulation workers')
      scale(c,0,0)
      await service(p,c,staging,false)
      await exec(c,[...pg,'pg_dump','--username=postgres','--dbname=bos','--data-only','--schema=bos',
        '--exclude-table-data=bos.installation','--no-owner','--no-privileges','--format=custom'],join(staging,db),'receive',box)
    }finally{
      scale(c,p.options.workers,1)
      ready(c)
    }
    const manifest={format:1,at:new Date().toISOString(),salt,tenant:p.options.tenant,pin:p.options.pin,origin:p.options.origin,
      company:await hashStream(join(staging,company)),db:await hashStream(join(staging,db))}
    const meta=collection(p,'index')
    try{save(join(staging,info),meta.wrap(info,Buffer.from(JSON.stringify(manifest))))}finally{meta.close()}
    await verify(p,staging)
    ensure(!existsSync(dir),'Target folder taken')
    renameSync(staging,dir)
  }finally{box.close();rmSync(staging,{recursive:true,force:true})}
}
async function recover(c,p,dir,output){
  const manifest=await verify(p,dir)
  const {options}=p
  ensure(!existsSync(output)&&!c.lookup('namespace/'+options.namespace,'{.metadata.name}'),'Use an unused target namespace and new profile file')
  if(options.pullSecret)ensure(pullCredential(options),'A fresh namespace needs BOS_CLUSTER_PULL_FILE before restoring')
  // Only an empty, isolated destination may receive a restore. Do not retry
  // automatically against partial volumes or re-enable external integrations.
  store(output,p,false)
  c.checkOffice(true)
  const resources=plan(options)
  services(c,p,resources)
  const claim=resources.find(x=>x.kind==='StatefulSet'&&x.metadata.name==='bos-office').spec.volumeClaimTemplates[0]
  c.run(['create','-f','-'],{...claim,apiVersion:'v1',kind:'PersistentVolumeClaim',metadata:{name:'data-bos-office-0',namespace:options.namespace}})
  await service(p,c,dir,true)
  const box=collection(p,manifest.salt)
  try{
    await exec(c,[...pg,'pg_restore','--username=postgres','--dbname=bos','--no-owner','--no-privileges',
      '--single-transaction','--exit-on-error','--data-only'],join(dir,db),'send',box)
  }finally{box.close()}
  stage(c,p,resources)
}
const help='node runtime/cluster/recovery.mjs snapshot PROFILE DIRECTORY CONTEXT | verify PROFILE DIRECTORY | restore PROFILE DIRECTORY CONTEXT NEW_NAMESPACE NEW_PROFILE'
async function main(){
  const [action,file,target,context,namespace,output,...extra]=process.argv.slice(2)
  if(!action||action==='help'){console.info(help);return}
  ensure(file&&target&&!extra.length,help)
  const dir=resolve(target)
  const p=load(file)
  inspect(p.options.pin)
  ensure(!p.bootstrap,'Install the workspace before taking a snapshot')
  if(action==='verify'){
    ensure(!context,help)
    console.info('Verified · '+(await verify(p,dir)).at)
    return
  }
  if(action==='snapshot'){
    ensure(!namespace&&!output,help)
    ensure(!existsSync(file+'.renewing'),'First resume renew with empty JSON')
    await snapshot(client(p.options,context),p,dir)
    console.info('Both stores backed up and verified. Office ready.')
    return
  }
  ensure(action==='restore'&&namespace&&output&&namespace!==p.options.namespace,help)
  p.options=validate({...p.options,namespace,providers:[]})
  p.keys.master=randomBytes(32).toString('hex')
  await recover(client(p.options,context),p,dir,output)
  console.info('Restored into a private namespace. Reconnect external tools only after verification.')
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main().catch(e=>{
  console.error(e.operator===true||e.safe===true?e.message:'Could not finish maintenance. Check original profile, key, storage, release pin and namespace state.')
  process.exitCode=1
})
