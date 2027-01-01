// Installation only. The runtime below has no download fallback.
import {createHash} from 'node:crypto'
import {createReadStream,constants,createWriteStream} from 'node:fs'
import {access,chmod,lstat,mkdir,realpath,rename,statfs,unlink} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {get} from 'node:https'
import {setTimeout as delay} from 'node:timers/promises'
import {profile,runtime,machine} from './catalog.mjs'

const MiB=2**20
async function stat(path){
  try{
    const info=await lstat(path)
    if(!info.isFile()||info.nlink!==1)throw Error('Use a regular unlinked file')
    return info
  }catch(e){if(e.code!=='ENOENT')throw e}
}
export async function inspectFile(path,row,signal){
  const info=await stat(path)
  if(!info||info.size!==row.size)return false
  const hash=createHash('sha256')
  for await(const part of createReadStream(path,{flags:constants.O_RDONLY|constants.O_NOFOLLOW,signal,highWaterMark:4*MiB}))
    hash.update(part)
  return hash.digest('hex')===row.sha
}
async function request(url,offset,signal,remaining=6){
  const u=new URL(url)
  if(remaining===0||u.protocol!=='https:'||u.port||u.username||u.password||
    !/^(?:github\.com|huggingface\.co|(?:[a-z0-9-]+\.)+(?:hf\.co|githubusercontent\.com|huggingface\.co))$/.test(u.hostname))
    throw Error('Unsupported asset location')
  const response=await new Promise((ok,fail)=>{
    const req=get(u,{agent:false,signal,headers:{'accept-encoding':'identity','user-agent':'bOS-X/1',
      ...(offset?{range:'bytes='+offset+'-'}:{})}},ok)
    req.setTimeout(75000,()=>req.destroy(Error('Download paused')))
    req.on('error',fail)
  })
  if([301,302,303,307,308].includes(response.statusCode)){
    response.destroy()
    return request(new URL(response.headers.location,u),offset,signal,remaining-1)
  }
  return response
}
// On interruption resume from the last durable byte. Only publish a whole,
// matching file. Never replace a prior copy or follow a local link.
export async function obtain(root,row,{signal,progress=()=>{},fetchPart=request}={}){
  const file=join(root,row.file),partial=file+'.part'
  if(await stat(file)){
    if(!await inspectFile(file,row,signal))throw Error('Existing file did not verify')
    return file
  }
  for(let n=0;n<4;n++){
    signal?.throwIfAborted()
    let offset=(await stat(partial))?.size??0
    if(offset>row.size)throw Error('Unexpected partial file size')
    if(offset<row.size){
      const disk=await statfs(root,{bigint:true})
      if(disk.bavail*disk.bsize<BigInt(row.size-offset+512*MiB))throw Error('More disk space is required')
      let stream
      try{
        stream=await fetchPart(row.url,offset,signal)
        if(stream.statusCode===200)offset=0
        else if(stream.statusCode!==206||stream.headers['content-range']!=='bytes '+offset+'-'+(row.size-1)+'/'+row.size)
          throw Error('Unexpected download response')
        if(stream.headers['content-length']!==undefined&&Number(stream.headers['content-length'])!==row.size-offset)
          throw Error('Unexpected download length')
        let total=offset,notified=offset
        const write=createWriteStream(partial,{mode:0o600,flags:constants.O_WRONLY|constants.O_CREAT|constants.O_NOFOLLOW|
          (offset?constants.O_APPEND:constants.O_TRUNC)})
        await pipeline(stream,async function*(input){
          for await(const bytes of input){
            total+=bytes.length
            if(total>row.size)throw Error('Unexpected download length')
            if(total-notified>=16*MiB){notified=total;progress(total,row.size)}
            yield bytes
          }
        },write,{signal})
      }catch{
        stream?.destroy()
        signal?.throwIfAborted()
        if(n===3)throw Error('Download interrupted. Run prepare again to resume.')
        await delay(800*2**n,undefined,{signal})
        continue
      }
    }
    if(await inspectFile(partial,row,signal)){
      await chmod(partial,0o600)
      // prepareFiles serialises publishers in this private directory.
      if(await stat(file))throw Error('Asset already present')
      await rename(partial,file)
      progress(row.size,row.size)
      return file
    }
    if((await stat(partial))?.size===row.size){
      await unlink(partial)
      throw Error('Asset checksum mismatch. Temporary file removed.')
    }
  }
  throw Error('Incomplete file')
}

export async function directory(root,create=false){
  if(!root||root!==resolve(root)||root==='/')throw Error('Use an absolute, dedicated directory')
  if(create)await mkdir(root,{mode:0o700,recursive:true})
  const dir=await lstat(root)
  if(!dir.isDirectory()||dir.mode&0o077||dir.uid!==process.getuid())throw Error('Check directory permissions')
  return realpath(root)
}
export async function prepareFiles(path,model,target=machine(),options={}){
  const rows=[runtime(target),profile(model)]
  const root=await directory(path,true)
  // OS releases this lock even when a host is restarted mid-download.
  const pathLock=join(root,'.prepare.lock')
  await stat(pathLock)
  const {DatabaseSync}=await import('node:sqlite')
  const lock=new DatabaseSync(pathLock)
  try{
    try{lock.exec('BEGIN EXCLUSIVE')}catch{throw Error('Another preparation is active')}
    for(const row of rows)await obtain(root,row,{...options,progress:(got,total)=>options.progress?.(row.file,got,total)})
  }finally{lock.close()}
}
export async function verifyFiles(path,model,target=machine(),signal){
  const root=await directory(path)
  const files=[]
  for(const row of [runtime(target),profile(model)]){
    const file=join(root,row.file)
    await access(file,constants.R_OK)
    if(!await inspectFile(file,row,signal))throw Error('Check '+row.file)
    files.push(file)
  }
  return {archive:files[0],weights:files[1]}
}
