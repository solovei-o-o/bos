// A DMG spans static assets. Stream one part at a time with native backpressure.
// The list is generated and hashed at build time, never supplied by a visitor.
export function verifiedImage(mac,files){
  if(!mac)return null
  const {file,build,parts,sha256,bytes}=mac
  if(!/^Workspace-bOS-\d+\.\d+\.\d+-\d+-macOS-arm64\.dmg$/.test(file)||
    !Number.isSafeInteger(build)||!file.endsWith('-'+build+'-macOS-arm64.dmg')||
    !Number.isSafeInteger(bytes)||bytes<1||!/^[a-f0-9]{64}$/.test(sha256)||
    !Array.isArray(parts)||!parts.length||parts.length>32)throw Error('Bad installer')
  let cursor=0
  const segments=parts.map((part,i)=>{
    const path='/download/'+part.file
    if(part.file!=='bos-'+build+'-'+i+'.bin'||!files.has(path)||
      !Number.isSafeInteger(part.bytes)||part.bytes<=0||part.bytes>25*1024*1024)throw Error('Bad part')
    const offset=cursor
    cursor+=part.bytes
    return {path,offset,length:part.bytes}
  })
  if(cursor!==bytes)throw Error('Incomplete installer')
  return {file,path:'/download/'+file,bytes,segments,etag:'"'+sha256+'"'}
}
function slice(value,size){
  if(value===null)return [0,size-1]
  const match=/^bytes=(\d*)-(\d*)$/.exec(value)
  if(!match||(!match[1]&&!match[2]))return null
  let first=Number(match[1]),last=Number(match[2])
  if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last))return null
  if(!match[1])return last>0?[Math.max(0,size-last),size-1]:null
  last=match[2]?Math.min(last,size-1):size-1
  return first<=last?[first,last]:null
}
async function copy(r,w,skip,bytes){
  if(!r.body)throw Error('Missing part')
  const reader=r.body.getReader()
  try{
    while(bytes>0){
      const {done,value}=await reader.read()
      if(done)throw Error('Short part')
      if(skip>=value.byteLength){skip-=value.byteLength;continue}
      const chunk=value.subarray(skip,skip+bytes)
      skip=0
      bytes-=chunk.byteLength
      await w.write(chunk)
    }
  }finally{await reader.cancel().catch(()=>{})}
}
async function transmit(env,origin,image,writer,first,last){
  try{
    for(const {path,offset,length} of image.segments){
      const a=Math.max(0,first-offset),b=Math.min(last-offset,length-1)
      if(a>b)continue
      const headers=new Headers()
      if(a||b+1!==length)headers.set('Range','bytes='+a+'-'+b)
      const res=await env.ASSETS.fetch(new Request(origin+path,{headers}))
      if(res.status!==200&&res.status!==206)throw Error('Unavailable part')
      if(res.status===206&&res.headers.get('content-range')!=='bytes '+a+'-'+b+'/'+length)throw Error('Bad segment')
      if(res.status===200&&res.headers.has('content-length')&&Number(res.headers.get('content-length'))!==length)throw Error('Wrong size')
      await copy(res,writer,res.status===200?a:0,b-a+1)
    }
    await writer.close()
  }catch(err){await writer.abort(err).catch(()=>{})}
}
export function installer(req,env,image,baseHeaders){
  const h=new Headers(baseHeaders)
  h.set('Accept-Ranges','bytes')
  h.set('Content-Security-Policy',"default-src 'none'; sandbox; frame-ancestors 'none'")
  h.set('Cache-Control','public, max-age=0, must-revalidate, no-transform')
  h.set('ETag',image.etag)
  if(req.headers.get('if-none-match')===image.etag)return new Response(null,{status:304,headers:h})
  const range=req.method==='GET'&&(!req.headers.has('if-range')||req.headers.get('if-range')===image.etag)?req.headers.get('range'):null
  const bounds=slice(range,image.bytes)
  if(!bounds){
    h.set('Content-Range','bytes */'+image.bytes)
    return new Response(null,{status:416,headers:h})
  }
  const [first,last]=bounds,count=last-first+1
  h.set('Content-Type','application/x-apple-diskimage')
  h.set('Content-Disposition','attachment; filename="'+image.file+'"')
  h.set('Content-Length',String(count))
  if(range!==null)h.set('Content-Range','bytes '+first+'-'+last+'/'+image.bytes)
  if(req.method==='HEAD')return new Response(null,{headers:h})
  // Workerd sets the actual content length. TransformStream is for Node tests.
  const {readable,writable}=typeof FixedLengthStream==='function'?new FixedLengthStream(count):new TransformStream()
  void transmit(env,new URL(req.url).origin,image,writable.getWriter(),first,last)
  return new Response(readable,{status:range===null?200:206,headers:h})
}
