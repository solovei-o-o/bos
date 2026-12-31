import {createHash} from 'node:crypto'
import {openSync,closeSync,readSync} from 'node:fs'

// Release archives can be much larger than a server bundle. Bound memory
// even when validating a Mac archive, a source kit and a Git bundle in turn.
export function fileSha256(path){
  const hash=createHash('sha256')
  const buffer=Buffer.allocUnsafe(128*1024)
  const fd=openSync(path,'r')
  try{
    for(;;){
      const n=readSync(fd,buffer)
      if(!n)return hash.digest('hex')
      hash.update(buffer.subarray(0,n))
    }
  }finally{closeSync(fd)}
}

// Hash the exact bytes embedded in a self-contained HTML page. Both the
// installer and the guided tour allow only these inline scripts and styles.
export const inlineCspHash=content=>"'sha256-"+createHash('sha256').update(content).digest('base64')+"'"
