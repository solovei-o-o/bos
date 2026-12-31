import {basename,dirname,join,resolve} from 'node:path'
import {lstatSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {outside} from './secure.mjs'
import {fingerprint,inspect,verifiedFiles} from '../verify.mjs'

// Official Node.js v24.24.0 releases. Check SHASUMS256.txt before updating.
// The second digest pins the extracted executable on the offline machine.
// Store only bin/node and LICENSE. No npm, user profiles or package caches.
const nodeVersion='24.24.0'
const os={
  'darwin-arm64':['a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14','83f766c7d54f39f0f8f99bf6ae4364c1db505399c2fb270155d3d975d2789c37','Darwin-arm64'],
  'darwin-x64':['584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272','2e7ddcf69ddc3c213d7bf1e9d01cfa979e8b2d55473968f74c3f2f8d7de987b1','Darwin-x86_64'],
  'linux-arm64':['b6f6681e3560e4d61ffbcd6686e25640624276f4b6b28015647bbeee0fb9a5a8','b8f5804352b9aa4f85b08680b5f0f9d98b3fa1f8962ba6666b81bc9d4e1bc04d','Linux-aarch64'],
  'linux-x64':['dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937','33a44002e9325102d5c6b62ded489d780fa5de598991538bc3c83187718ce48f','Linux-x86_64']
}
const stop=message=>{throw Object.assign(Error(message),{show:true})}
function extract(data,root,name){
  // Extract a single known member to a pipe. Never let an archive choose
  // a path on the host. File names and archive hashes are checked first.
  const part=spawnSync('/usr/bin/tar',['-xzOf','-',root+'/'+name],
    {input:data,maxBuffer:190*1024*1024,timeout:60000,env:{PATH:'/usr/bin:/bin'}})
  if(part.status!==0||!part.stdout?.length)stop('Cannot read the official Node archive with /usr/bin/tar')
  return part.stdout
}

export function prepare(root,pin,file,folder){
  if(!pin)stop('Confirm the server release fingerprint and set BOS_RELEASE_PIN first.')
  const {status:{release},names,read}=verifiedFiles(pin,root)
  const target=Object.keys(os).find(x=>basename(file)==='node-v'+nodeVersion+'-'+x+'.tar.gz')
  if(!target)stop('Use an unmodified official Node v'+nodeVersion+' tar.gz archive for macOS or Linux, arm64 or x64.')
  const stat=lstatSync(file)
  if(!stat.isFile()||stat.size>90*1024*1024)stop('Expected the original Node archive')
  const archive=readFileSync(file)
  const [sum,nodeId,system]=os[target]
  if(fingerprint(archive)!==sum)stop('The Node archive does not match the official checksum.')
  const out=resolve(folder)
  if(/[:\x00-\x1f]/.test(out)||!outside(root,out))stop('Choose a new directory outside the signed server.')
  const name=basename(file,'.tar.gz')
  const exe=extract(archive,name,'bin/node'),license=extract(archive,name,'LICENSE')
  if(fingerprint(exe)!==nodeId)stop('Unexpected Node executable.')
  // No overwrites. An interrupted or damaged copy never receives a launcher.
  try{mkdirSync(out,{mode:0o700})}catch{stop('Choose a new folder under an existing private directory.')}
  const put=(path,data,mode=0o600)=>{
    const dest=join(out,path)
    mkdirSync(dirname(dest),{recursive:true,mode:0o700})
    writeFileSync(dest,data,{flag:'wx',mode})
  }
  for(const path of names)put(join('workspace',path),read(path))
  inspect(pin,join(out,'workspace'))
  put('runtime/node',exe,0o700)
  put('runtime/LICENSE',license)
  put('runtime/NOTICE','Node.js v'+nodeVersion+'\nhttps://nodejs.org/dist/v'+nodeVersion+'/'+basename(file)+'\nSHA-256 '+sum+'\n')
  put('START.html',read('START.html').toString('utf8').replace('data-runner="node"','data-runner="portable"'))
  put('START.md',read('instructions/portable.md').toString('utf8')
    .replaceAll('](../START.html)','](START.html)')
    .replaceAll('](local-company.md)','](workspace/instructions/local-company.md)')
    .replaceAll('](desktop.md)','](workspace/instructions/desktop.md)')
    .replaceAll('](../DEPLOY-WITH-AGENT.md)','](workspace/DEPLOY-WITH-AGENT.md)'))
  put('bos',read('runtime/offline.sh').toString('utf8')
    .replace('@platform@',system).replace('@node-id@',nodeId).replace('@release-pin@',pin),0o700)
  return {release,target,node:nodeVersion,pin,executable:nodeId}
}
