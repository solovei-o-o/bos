import {network} from './network.mjs'
import {serve} from './jobs.mjs'
import {writeFileSync,rmSync} from 'node:fs'

process.umask(0o077)
let quitting=false
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{quitting=true})
const path='/tmp/bos-runner-ready'
let net
try{
  rmSync(path,{force:true})
  net=network(true)
  await serve(net,()=>quitting,()=>{
    writeFileSync(path,'1',{flag:'wx'})
    console.info('Studio worker ready')
  })
}catch{
  console.error('Studio worker unavailable')
  process.exitCode=1
}finally{
  rmSync(path,{force:true})
  await net?.close()
}
