import {randomBytes,createCipheriv,createDecipheriv,createHmac,hkdfSync} from 'node:crypto'
import {openSync,writeFileSync,readSync,realpathSync,fsyncSync,fstatSync,closeSync,renameSync,lstatSync,mkdirSync,unlinkSync,constants} from 'node:fs'
import {join,dirname,resolve,relative,basename,sep,isAbsolute} from 'node:path'
import {publicFor,encapsulate,decapsulate} from './core.mjs'
const label='Workspace bOS/v1/'
const prefix=Buffer.from('BOS1XW01')
const header=prefix.length+1120+12
const max=10*1024*1024

function privateStat(s,directory=false){
  if(s.isSymbolicLink()||directory&&!s.isDirectory()||!directory&&(!s.isFile()||s.nlink!==1)||
    process.platform!=='win32'&&(s.mode&0o077)!==0)throw Error('Private path required')
  return s
}
export function guard(file,directory=false){
  return privateStat(lstatSync(file),directory)
}
// Installation targets may not yet exist. Resolve existing parents before
// comparing paths so an alias cannot place a secret or backup in the data.
function physical(path){
  const parts=[]
  for(let p=resolve(path);;p=dirname(p)){
    try{return resolve(realpathSync.native(p),...parts)}
    catch(e){
      if(e.code!=='ENOENT'||p===dirname(p))throw e
      parts.unshift(basename(p))
    }
  }
}
export function outside(dir,file){
  const away=rel=>isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep)
  return away(relative(resolve(dir),resolve(file)))&&away(relative(physical(dir),physical(file)))
}
export function openPrivate(file){
  const expected=guard(file)
  const fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  try{
    const actual=privateStat(fstatSync(fd))
    if(actual.dev!==expected.dev||actual.ino!==expected.ino||actual.size!==expected.size)throw Error('Private file changed')
    return {fd,size:actual.size}
  }catch(e){closeSync(fd);throw e}
}
export function read(file,limit=max){
  if(!Number.isSafeInteger(limit)||limit<1||limit>max)throw Error('Invalid private file limit')
  const {fd,size}=openPrivate(file)
  let bytes
  try{
    if(!Number.isSafeInteger(size)||size<1||size>limit)throw Error('Invalid private file')
    bytes=Buffer.alloc(size)
    for(let used=0;used<size;){
      const n=readSync(fd,bytes,used,size-used)
      if(!n)throw Error('Private file truncated')
      used+=n
    }
    if(privateStat(fstatSync(fd)).size!==size)throw Error('Private file changed')
    return bytes
  }catch(e){bytes?.fill(0);throw e}finally{closeSync(fd)}
}
export function save(file,bytes,replace=false){
  const base=dirname(file)
  guard(base,true)
  const next=replace?file+'.'+randomBytes(16).toString('hex'):file
  // Never unlink an existing destination when exclusive creation fails.
  const fd=openSync(next,'wx',0o600)
  try{
    try{writeFileSync(fd,bytes);fsyncSync(fd)}finally{closeSync(fd)}
    if(replace)renameSync(next,file)
  }catch(e){
    try{unlinkSync(next)}catch{}
    throw e
  }
  if(process.platform!=='win32'){
    const dir=openSync(base,'r')
    try{fsyncSync(dir)}finally{closeSync(dir)}
  }
}
export function derive(key,salt,purpose){
  if(!Buffer.isBuffer(key)||key.length!==32||!purpose||!salt)throw Error('Missing master key')
  return Buffer.from(hkdfSync('sha384',key,salt,label+purpose,32))
}
function failure(){return new Error('Cannot authenticate the sealed record')}
// The server can decrypt records for authorised sessions. This is storage
// encryption, not end-to-end encryption against the operator of the server.
export function sealTo(recipient,context,value){
  const bytes=Buffer.isBuffer(value)?value:Buffer.from(value)
  if(!context||!bytes.length||bytes.length>max-header-16)throw failure()
  const {enc,key}=encapsulate(recipient,context)
  try{
    const iv=randomBytes(12),metadata=Buffer.concat([prefix,Buffer.from(enc,'base64url'),iv])
    const cipher=createCipheriv('aes-256-gcm',key,iv)
    cipher.setAAD(Buffer.concat([metadata,Buffer.from(context)]))
    return Buffer.concat([metadata,cipher.update(bytes),cipher.final(),cipher.getAuthTag()])
  }finally{key.fill(0);if(bytes!==value)bytes.fill(0)}
}
export function openFrom(seed,context,bytes){
  if(bytes.length<=header+16||bytes.length>max||!bytes.subarray(0,prefix.length).equals(prefix))throw failure()
  const enc=bytes.subarray(prefix.length,header-12).toString('base64url')
  const key=decapsulate(seed,enc,context)
  let plain
  try{
    const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(header-12,header))
    cipher.setAAD(Buffer.concat([bytes.subarray(0,header),Buffer.from(context)]))
    cipher.setAuthTag(bytes.subarray(-16))
    plain=cipher.update(bytes.subarray(header,-16))
    const tail=cipher.final()
    if(!tail.length)return plain
    const result=Buffer.concat([plain,tail])
    tail.fill(0);plain.fill(0)
    return result
  }catch{plain?.fill(0);throw failure()}finally{key.fill(0)}
}
export class Safe{
  #seed
  constructor(root,salt,scope){
    this.#seed=derive(root,salt,scope)
    try{this.recipient=publicFor(this.#seed)}
    catch(e){this.close();throw e}
    this.origin=label+scope+'/'+salt+'/'
  }
  #active(){
    if(!this.#seed)throw Error('Closed key')
    return this.#seed
  }
  wrap(name,bytes){this.#active();return sealTo(this.recipient,this.origin+name,bytes)}
  unwrap(name,bytes){return openFrom(this.#active(),this.origin+name,bytes)}
  close(){this.#seed?.fill(0);this.#seed=undefined}
}
export class Store{
  #map
  #box
  constructor(dir,secret,salt){
    this.dir=dir
    mkdirSync(dir,{recursive:true,mode:0o700})
    guard(dir,true)
    this.#map=derive(secret,salt,'file-index')
    this.#box=new Safe(secret,salt,'file')
  }
  #id(name){
    if(!this.#map)throw Error('Closed store')
    if(typeof name!=='string'||!name||name.length>1024)throw failure()
    return createHmac('sha384',this.#map).update(name).digest('hex')
  }
  async put(name,body){
    const bytes=typeof body==='string'?Buffer.from(body):Buffer.from(await new Response(body).arrayBuffer())
    try{
      const id=this.#id(name)
      save(join(this.dir,id),this.#box.wrap(id,bytes),true)
      return {key:name,size:bytes.length}
    }finally{bytes.fill(0)}
  }
  async get(name){
    const id=this.#id(name)
    try{
      const bytes=this.#box.unwrap(id,read(join(this.dir,id)))
      return {key:name,size:bytes.byteLength,body:new Response(bytes).body,text:async()=>bytes.toString('utf8'),
        arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}
    }catch(e){if(e.code==='ENOENT')return null;throw e}
  }
  verify(id){
    if(!/^[a-f0-9]{96}$/.test(id))throw failure()
    const bytes=this.#box.unwrap(id,read(join(this.dir,id)))
    bytes.fill(0)
  }
  async delete(names){
    for(const name of typeof names==='string'?[names]:names){
      const nameOnDisk=join(this.dir,this.#id(name))
      try{unlinkSync(nameOnDisk)}catch(e){if(e.code!=='ENOENT')throw e}
    }
  }
  close(){this.#map?.fill(0);this.#map=undefined;this.#box.close()}
}
