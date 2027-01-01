import {readFileSync,writeFileSync,mkdtempSync,renameSync,existsSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {init,status} from '../instance.mjs'
import {randomUUID} from 'node:crypto'

process.umask(0o077)
const env=process.env
const read=name=>readFileSync('/run/bos/'+name)
const dir=env.BOS_DATA_DIR
const master=read('web/master')
if(master.length!==32||dir!=='/srv/bos/company')throw Error('Incorrect installation')
if(process.argv[2]==='cluster-init'){
  // Bootstrap in a sibling directory, publish only a completely initialized
  // database. Never reinitialize an existing or incomplete installation.
  try{
    if(existsSync(dir)){
      const c=status(dir,master)
      if(c.origin!==env.BOS_ORIGIN)throw Error('Incorrect installation origin')
    }else{
      const input=JSON.parse(read('first/input').toString('utf8'))
      const staging=dir+'.new-'+randomUUID()
      const tls={cert:read('web/site.crt').toString(),key:read('web/site.key').toString()}
      try{
        await init(staging,master,{...input,origin:env.BOS_ORIGIN,tls,strictHybrid:true,preset:'empty'})
        renameSync(staging,dir)
      }finally{rmSync(staging,{recursive:true,force:true})}
    }
    console.info('Workspace volume ready')
  }catch{
    console.error('Volume initialization failed. Check the original keys, account configuration and storage.')
    process.exitCode=1
  }finally{master.fill(0)}
}else{
  const path=mkdtempSync('/tmp/bos-')
  process.on('exit',()=>rmSync(path,{recursive:true,force:true}))
  // Kubernetes projected keys are symlinks. The workspace CLI requires
  // private, single-link regular files. Materialize only in Pod memory.
  function copy(file,value){
    const dest=join(path,file)
    try{writeFileSync(dest,value,{mode:0o600,flag:'wx'})}finally{value.fill(0)}
    return dest
  }
  env.BOS_MASTER_FILE=copy('master',master)
  env.BOS_TLS_KEY_FILE=copy('site',read('web/site.key'))
  process.argv[2]='start'
  await import('../cli.mjs')
}
