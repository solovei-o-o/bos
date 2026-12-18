import {existsSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {resolve,dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {guard,save,read,outside} from './secure.mjs'
import {check,installationId} from './instance.mjs'

export function keyfile(file,dir){
  const name=resolve(file)
  check(!dir||outside(dir,name),'Keep key files outside the data directory')
  const bytes=read(name,32)
  if(bytes.length!==32){bytes.fill(0);check(false,'Expected a 32-byte raw key')}
  return bytes
}
export function generateFile(file){
  check(file,'Set the destination key file')
  guard(dirname(resolve(file)),true)
  const bytes=randomBytes(32)
  try{save(resolve(file),bytes)}finally{bytes.fill(0)}
}
function keyring(mode,id,input){
  check(process.platform==='darwin','Use a file in your company secret store on this system')
  const result=spawnSync(fileURLToPath(new URL('../mac/Keyring',import.meta.url)),[mode,id],
    {input,timeout:120000,maxBuffer:512})
  check(result.status===0&&(mode!=='read'||result.stdout.length===32),'Unlock the login Keychain and authorise bOS')
  return result.stdout
}
export function key(dir){
  const file=process.env.BOS_MASTER_FILE
  if(file)return keyfile(file,dir)
  const local=join(dir,'desktop-key'),id=existsSync(local)?read(local,40).toString('ascii'):installationId(dir)
  check(/^[a-f0-9-]{36}$/.test(id),'Invalid key identifier')
  return keyring('read',id)
}
// Publish to the login Keychain only after a new installation or a complete
// restore has passed every integrity check. Never reuse an old entry.
export function prepareKey(dir,id){
  if(process.env.BOS_MASTER_FILE)return {master:key(dir),register(){}}
  const master=randomBytes(32)
  return {master,register(){keyring('new',id,master)}}
}
export function second(dir){
  check(process.env.BOS_RECOVERY_FILE,'Set BOS_RECOVERY_FILE to a separate recovery key file')
  return keyfile(process.env.BOS_RECOVERY_FILE,dir)
}
