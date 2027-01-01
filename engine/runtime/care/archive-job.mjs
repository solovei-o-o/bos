import {workerData,parentPort} from 'node:worker_threads'
import {constants,copyFileSync,mkdirSync,unlinkSync,linkSync,openSync,fsyncSync,closeSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {backup,verifyBackup} from '../archive.mjs'
import {keyfile} from '../credentials.mjs'
import {guard} from '../secure.mjs'
import {rotate} from './snapshots.mjs'

function sync(path){
  const fd=openSync(path,'r')
  try{fsyncSync(fd)}finally{closeSync(fd)}
}
function replicate(source,p,name,recovery){
  guard(dirname(p.mirror),true)
  mkdirSync(p.mirror,{recursive:true,mode:0o700})
  guard(p.mirror,true)
  const pending=join(p.mirror,'.'+name+'.partial')
  copyFileSync(source,pending,constants.COPYFILE_EXCL)
  try{
    sync(pending)
    if(!verifyBackup(pending,recovery).archiveVerified)throw Error()
    linkSync(pending,join(p.mirror,name))
  }finally{unlinkSync(pending)}
  if(process.platform!=='win32')sync(p.mirror)
  rotate(p.mirror,p.keep,name)
}
const {tmp,name,p}=workerData
const root=keyfile(p.master,p.dir),recovery=keyfile(p.recovery,p.dir)
try{
  const path=join(p.vault,name)
  const report=backup(tmp,root,path,recovery)
  if(!report.archiveVerified||!report.integrity)throw Error()
  let mirrored=false,pruned=true
  if(p.mirror){
    try{replicate(path,p,name,recovery);mirrored=true}catch{/* Preserve the local copy. */}
  }
  try{rotate(p.vault,p.keep,name)}catch{pruned=false}
  parentPort.postMessage({verified:true,mirrored,pruned,objects:report.verifiedObjects})
}finally{root.fill(0);recovery.fill(0)}
