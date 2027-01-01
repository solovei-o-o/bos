// Maintenance Pod. Both traffic directions carry encrypted archives. A
// restore can create a company directory only on an empty destination.
import {createReadStream,createWriteStream,existsSync,mkdtempSync,readFileSync,renameSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {backup,restore} from '../archive.mjs'

process.umask(0o077)
const master=readFileSync('/run/backup/master')
const archive=readFileSync('/run/backup/archive')
const volume='/srv/bos/company'
const area=mkdtempSync('/srv/bos/.snapshot-')
const file=join(area,'encrypted')
try{
  if(process.argv[2]==='cluster-snapshot'){
    backup(volume,master,file,archive)
    await pipeline(createReadStream(file),process.stdout)
  }else if(process.argv[2]==='cluster-restore'){
    if(existsSync(volume))throw Error('Volume already populated')
    await pipeline(process.stdin,createWriteStream(file,{flags:'wx',mode:0o600}))
    const target=join(area,'restored')
    restore(target,master,file,archive)
    renameSync(target,volume)
  }else throw Error('Unsupported operation')
}finally{
  master.fill(0);archive.fill(0);rmSync(area,{recursive:true,force:true})
}
