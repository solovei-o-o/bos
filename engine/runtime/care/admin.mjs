import {execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync,rmSync,renameSync,unlinkSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {checkChannel,installed,newer,fetchBounded,digest,layout,root} from './channel.mjs'
import {inspect} from '../../verify.mjs'

const fail=message=>{throw Object.assign(Error(message),{show:true})}
export async function stage(entry,to,env,download=fetchBounded){
  if(!entry.sameSchema||!newer(entry.version))fail('Choose a newer release with the same database layout. Read the migration guide for other versions.')
  const dir=resolve(to)
  const {outside}=await import('../secure.mjs')
  const locations=[root,env.BOS_HOME,env.BOS_MASTER_FILE,env.BOS_DATA_DIR,env.BOS_BACKUP_DIR,env.BOS_CARE_KEY_FILE,env.BOS_REPLICA_DIR].filter(Boolean)
  if(existsSync(dir)||locations.some(x=>!outside(x,dir)||!outside(dir,x)))fail('Choose a new folder separate from the company, program and backups.')
  const bytes=await download('bin/'+entry.sha256+'.tar.gz',entry.bytes,120000)
  if(bytes.length!==entry.bytes||digest(bytes)!==entry.sha256)fail('The release archive differs from the signed channel.')
  mkdirSync(dir,{mode:0o700})
  try{
    // Do not execute anything in the downloaded package before verification.
    const tmp=join(dir,'download.tar.gz')
    writeFileSync(tmp,bytes,{flag:'wx',mode:0o600})
    const name='Workspace-bOS-'+entry.version
    const names=execFileSync('/usr/bin/tar',['-tzf',tmp],{maxBuffer:4*1024*1024,encoding:'utf8'}).trimEnd().split('\n')
    if(!names.length||names.some(n=>!n.startsWith(name+'/')||n.split('/').includes('..')))fail('Invalid distribution paths.')
    execFileSync('/usr/bin/tar',['-xzf',tmp,'-C',dir,'--no-same-owner'],{stdio:'ignore'})
    unlinkSync(tmp)
    const folder=join(dir,name)
    const report=inspect(entry.releasePin,folder)
    if(report.release!==entry.version||layout(folder)!==layout(root))fail('Unexpected server or database version.')
    renameSync(folder,join(dir,'server'))
    writeFileSync(join(dir,'pin'),entry.releasePin+'\n',{flag:'wx',mode:0o600})
    return {version:report.release,verified:report.verifiedPin,files:report.files,staged:true}
  }catch(error){rmSync(dir,{recursive:true,force:true});throw error}
}

export async function administrator(command,args,env){
  const out=object=>console.log(JSON.stringify(object))
  const dir=env.BOS_DATA_DIR
  if(command==='update'){
    // Never open the tenant database when staging as the system operator.
    const candidate=await checkChannel(installed)
    if(args[0]==='check')return out({installed,...candidate})
    if(!candidate.available)fail('This release is current.')
    return out(await stage(candidate,args[1],env))
  }
  const {verifyLatest,maintain,localReport}=await import('./service.mjs')
  if(args[0]==='status')return out(localReport(dir,env))
  if(args[0]==='verify')return out(verifyLatest(dir,env))
  const {lock}=await import('../lock.mjs')
  const {open}=await import('../instance.mjs')
  const {keyfile}=await import('../credentials.mjs')
  const unlock=lock(dir)
  let instance,master,care
  try{
    master=keyfile(env.BOS_MASTER_FILE,dir)
    instance=open(dir,master)
    master.fill(0)
    care=maintain(instance,env,{schedule:false})
    if(!await care.trigger('backup'))fail('Could not verify the pre-update backup. The office was not switched.')
    const report=care.view()
    if(report.active.some(x=>['storage','replica','key','retention'].includes(x)))fail('Inspect backup settings before the switch.')
    out({verified:report.verified,count:report.count,replica:report.mirrored})
  }finally{await care?.close();master?.fill(0);instance?.close();unlock()}
}
