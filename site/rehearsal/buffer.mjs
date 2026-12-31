// Browser rehearsal only. Node's base64url encoding is not in buffer v6.
import {Buffer as Native} from 'buffer'
const original=Native.prototype.toString,from=Native.from
Native.prototype.toString=function(enc,...args){
  if(enc!=='base64url')return original.call(this,enc,...args)
  return original.call(this,'base64',...args).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
}
Native.from=function(input,encoding,...args){
  return from.call(Native,input,encoding==='base64url'?'base64':encoding,...args)
}
export const Buffer=Native
