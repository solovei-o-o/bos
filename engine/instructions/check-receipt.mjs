// Verify bOS acknowledgement records offline. Obtain the tenant's expected
// public key SHA-256 separately. Never trust a key just because a file embeds it.
import {createHash,createPublicKey,verify} from 'node:crypto'
import {openSync,constants,closeSync,readSync,fstatSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const hash=v=>createHash('sha256').update(v).digest('hex')
// bOS stores canonical, metadata-free PNG pages (one IDAT chunk). Check each
// boundary as well as the approved combined digest, with bounded memory.
const png=Buffer.from('89504e470d0a1a0a0000000d49484452','hex')
const end=Buffer.from('0000000049454e44ae426082','hex')
export function verifyPages(pages,expected){
  const hash=createHash('sha256')
  let n=0,bytes=0
  for(const page of pages){
    if(++n>12||!Buffer.isBuffer(page)||page.length<=57||!page.subarray(0,png.length).equals(png)||
      page.readUInt32BE(33)!==page.length-57||page.readUInt32BE(37)!==0x49444154||
      !page.subarray(-12).equals(end))return false
    bytes+=page.length
    if(bytes>=6*1024*1024)return false
    hash.update(page)
  }
  return n>0&&n===expected.pages&&(expected.bytes===undefined||bytes===expected.bytes)&&hash.digest('hex')===expected.hash
}
export function verifyReceipt(data,pin,pages=[]){
  try{
    const {content,receipt}=data,{payload,publicKey,signature,algorithm}=receipt
    if(typeof pin!=='string'||!/^[\da-f]{64}$/.test(pin)||hash(publicKey)!==pin||algorithm!=='ML-DSA-65')return false
    if(typeof publicKey!=='string'||publicKey.length>4096||typeof signature!=='string'||signature.length!==4412)return false
    const key=createPublicKey(publicKey),sig=Buffer.from(signature,'base64')
    if(sig.length!==3309||sig.toString('base64')!==signature||key.export({format:'pem',type:'spki'})!==publicKey)return false
    if(!Array.isArray(pages)||payload.channel!=='customer-session'||!Number.isSafeInteger(content.revision)||content.revision<1)return false
    for(const [outer,inner] of Object.entries({revision:content.revision,id:content.document,issued:content.issued,hash:payload.hash,status:'signed'}))
      if(Object.hasOwn(data,outer)&&data[outer]!==inner)return false
    if(key.asymmetricKeyType!=='ml-dsa-65'||payload.format!=='bos.acknowledgement.v1'||payload.consent!=='read-and-accept-v1'||
      payload.document!==content.document||payload.revision!==content.revision||hash(JSON.stringify(content))!==payload.hash||
      (content.attachment?.hash??null)!==payload.attachmentHash)return false
    if(pages.length&&!verifyPages(pages,content.attachment))return false
    return verify(null,Buffer.from(JSON.stringify(payload)),key,sig)
  }catch{return false}
}
function read(path,max){
  const fd=openSync(path,constants.O_RDONLY|constants.O_NONBLOCK|constants.O_NOFOLLOW)
  try{
    const info=fstatSync(fd)
    if(!info.isFile()||info.size<=0||info.size>max)throw Error()
    const b=Buffer.alloc(info.size)
    for(let n=0;n<b.length;){
      const size=readSync(fd,b,n,b.length-n)
      if(!size)throw Error()
      n+=size
    }
    if(fstatSync(fd).size!==b.length)throw Error()
    return b
  }finally{closeSync(fd)}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{
    const [file,pin,...args]=process.argv.slice(2)
    if(!file||!pin||args.length>12)throw Error()
    const data=JSON.parse(read(file,400000).toString('utf8'))
    let left=6*1024*1024
    if(!verifyReceipt(data,pin,args.map(path=>{
      const page=read(path,left)
      left-=page.length
      return page
    })))throw Error()
    console.log('bOS receipt and exact document verified.')
    if(data.content.attachment)console.log(args.length?'All attached pages verified.':'Attachment hash signed. No attachment bytes supplied for verification.')
  }catch{
    console.error('Could not verify. Use node check-receipt.mjs FILE.json TRUSTED_KEY_SHA256 [PAGE1.png PAGE2.png ...]')
    process.exitCode=1
  }
}
