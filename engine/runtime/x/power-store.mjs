// Private company VPS only. No raw key in service.json, environment, GPU
// container, logs, browser storage, release tree, or portable backups.
import {join} from 'node:path'
import {existsSync,unlinkSync} from 'node:fs'
import {Safe,save,read,guard} from '../secure.mjs'
import {validToken} from './vast.mjs'
import {hex} from './wire.mjs'

export const validIdle=value=>[0,2,5,10,15,30].includes(value)
const id=n=>Number.isSafeInteger(n)&&n>0
const reject=()=>{throw Error('GPU settings unavailable')}

export function powerStore(path,office,record){
  const gpu=record?.gpu
  if(!office||!hex(office.files)||!office.id||record?.id!==office.id||record.compute!=='vast'||
    gpu?.receipt!=='accepted'||!id(gpu.id)||!/^bos-x-[0-9a-f]{20}$/.test(gpu.label)||
    (gpu.machine!==undefined&&!id(gpu.machine)))reject()
  const file=join(path,'vast.bos')
  // Persist one permission for this installation, contract, machine, and model.
  // c.files is the per-office seed, stable across master key rotations.
  const scope=['gpu-v1',office.origin,record.model,gpu.id,gpu.label,gpu.machine??'legacy'].join('/')
  function protect(action){
    const secret=Buffer.from(office.files,'hex')
    let box
    try{
      box=new Safe(secret,office.id,'gpu-control')
      return action(box)
    }finally{secret.fill(0);box?.close()}
  }
  function checked(row){
    if(!row||!validToken(row.key)||!row.minutes||!validIdle(row.minutes)||!id(row.machine)||
      gpu.machine!==undefined&&gpu.machine!==row.machine)reject()
    return {minutes:row.minutes,key:row.key,machine:row.machine}
  }
  return {
    contract:{id:gpu.id,label:gpu.label,machine:gpu.machine},
    load(){
      if(!existsSync(file))return null
      return protect(box=>{
        const bytes=box.unwrap(scope,read(file,4096))
        try{return checked(JSON.parse(bytes.toString('utf8')))}finally{bytes.fill(0)}
      })
    },
    save(row){
      const value=checked(row)
      protect(box=>save(file,box.wrap(scope,JSON.stringify(value)),true))
      return value
    },
    remove(){
      if(existsSync(file)){guard(file);unlinkSync(file)}
    }
  }
}
