import {createHash} from 'node:crypto'
import {inflateSync,deflateSync,crc32} from 'node:zlib'
import {requireThat,available,isId,rate,uid,time,digest,emit,stamp,single} from './base.mjs'

const pngHead=Buffer.from('89504e470d0a1a0a','hex')
const maxFileBytes=4*1024*1024
function chunk(kind,data){
  const n=data.length,out=Buffer.alloc(12+n)
  out.writeUInt32BE(n)
  out.write(kind,4,4,'ascii')
  data.copy(out,8)
  out.writeUInt32BE(crc32(out.subarray(4,n+8)),n+8)
  return out
}
// The browser renders PDF/image input locally. The server only accepts
// bounded, non-interlaced RGB(A) pixels and rebuilds each PNG from those
// scanlines. No uploaded filename, embedded action, EXIF or PDF crosses over.
export function pixels(input){
  const valid=x=>requireThat(x,422,'bad_page')
  valid(typeof input==='string'&&input.length>=64&&input.length<6*1024*1024&&/^[a-zA-Z0-9+/]+=*$/.test(input))
  const bytes=Buffer.from(input,'base64')
  valid(bytes.length<=maxFileBytes&&bytes.toString('base64')===input&&bytes.subarray(0,8).equals(pngHead))
  let off=8,header,end=false,count=0,width=0,height=0,stride=0
  const parts=[]
  while(off<bytes.length){
    valid(++count<=2048&&off+12<=bytes.length)
    const n=bytes.readUInt32BE(off),type=bytes.toString('latin1',off+4,off+8),start=off+8
    const data=bytes.subarray(start,start+n)
    valid(n<=maxFileBytes&&start+n+4<=bytes.length&&
      crc32(bytes.subarray(off+4,start+n))===bytes.readUInt32BE(start+n))
    off=start+n+4
    if(!header){
      valid(type==='IHDR'&&n===13)
      header=data
      width=data.readUInt32BE(0);height=data.readUInt32BE(4)
      valid(width>=8&&height>=8&&Math.max(width,height)<=2000&&width*height<=2000000&&
        data[8]===8&&(data[9]===2||data[9]===6)&&data[10]+data[11]+data[12]===0)
      stride=1+width*(data[9]===2?3:4)
    }else if(type==='IDAT')parts.push(data)
    else if(type==='IEND'){
      valid(n===0&&off===bytes.length)
      end=true
    }else valid(/^[a-z][a-zA-Z]{3}$/.test(type))
  }
  valid(end&&parts.length)
  const n=stride*height
  let raw
  try{raw=inflateSync(Buffer.concat(parts),{maxOutputLength:n})}catch{valid(false)}
  valid(raw.length===n)
  for(let row=0;row<height;row++)valid(raw[row*stride]<=4)
  const page=Buffer.concat([pngHead,chunk('IHDR',header),chunk('IDAT',deflateSync(raw,{level:2})),chunk('IEND',Buffer.alloc(0))])
  return {page,count:width*height}
}
export function addPages(ctx,b){
  rate(ctx,'upload',8)
  const {db,room,side,person}=ctx
  requireThat(single(b.title,115)&&b.share===true&&Array.isArray(b.pages)&&b.pages.length>=1&&b.pages.length<=12)
  const used=db.prepare('SELECT coalesce(sum(bytes),0) n,count(*) total FROM bos_files WHERE room=?').get(room.id)
  const pages=[],sum=createHash('sha256')
  let n=0,area=0
  for(const input of b.pages){
    const {page,count}=pixels(input)
    area+=count;n+=page.length
    requireThat(n<6*1024*1024&&used.n+n<64*1024*1024&&used.total<96&&area<=14000000,413,'document_limit')
    sum.update(page)
    pages.push(page)
  }
  const hash=sum.digest('hex'),id=uid(),save=db.prepare('INSERT INTO bos_pages VALUES(?,?,?)')
  db.prepare('INSERT INTO bos_files VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(id,room.id,person,side,ctx.label,time(),b.title,n,hash,pages.length)
  pages.forEach((page,i)=>save.run(id,i+1,page))
  emit(ctx,'file',{id,title:b.title,pages:pages.length,hash})
  stamp(db,ctx.staff,'file.share')
  return {id,hash}
}
export function viewPage(ctx,b){
  requireThat(isId(b.id)&&Number.isSafeInteger(b.page)&&b.page>=1&&b.page<=12)
  const row=available(ctx.db.prepare(`SELECT p.content FROM bos_pages p JOIN bos_files f ON f.id=p.file
    WHERE f.room=? AND f.id=? AND p.page=?`).get(ctx.room.id,b.id,b.page))
  return {page:row.content.toString('base64'),hash:digest(row.content)}
}
