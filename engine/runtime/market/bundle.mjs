// This path is for initial provisioning. Existing offices use the owner
// interface with a second identity check and the encrypted change ledger.
import {closeSync,constants as flag,fstatSync,openSync,readSync} from 'node:fs'
import {resolveSelection,combinePackages,selection} from '../core.mjs'
const invalid=()=>{throw Object.assign(Error('Select 1–128 valid .bos.json files from bOS. No changes were made.'),{show:true})}
const decoder=new TextDecoder('utf-8',{fatal:true})
export function packageList(paths){
  try{
    if(!Array.isArray(paths)||!paths.length||paths.length>128)invalid()
    let item=resolveSelection(selection())
    for(const path of paths){
      if(typeof path!=='string'||!path.toLowerCase().endsWith('.bos.json'))invalid()
      const fd=openSync(path,flag.O_RDONLY|flag.O_NOFOLLOW|flag.O_NONBLOCK)
      try{
        const stat=fstatSync(fd)
        if(!stat.isFile()||stat.size>8192||stat.size<2)invalid()
        const text=Buffer.alloc(stat.size+1)
        if(readSync(fd,text,0,text.length,0)!==stat.size)invalid()
        item=combinePackages(item,resolveSelection(JSON.parse(decoder.decode(text.subarray(0,stat.size)))))
      }finally{closeSync(fd)}
    }
    return selection([],item.apps,item.connectors)
  }catch{invalid()}
}
