import {byteRange} from '../src/worker.mjs'

// Link from one immutable URL. Keep one upstream body open at a time, even
// on a slow client. A failed transfer must not look like a shorter archive.
async function send(stream,parts,start,length,get){
  const writer=stream.writable.getWriter()
  let reader
  try{
    let skip=start,left=length
    for(const entry of parts){
      if(!left)break
      if(skip>=entry.bytes){skip-=entry.bytes;continue}
      const source=await get(entry.path)
      if(!source?.body||source.status!==200)throw Error('Missing archive part')
      reader=source.body.getReader()
      const wanted=Math.min(left,entry.bytes-skip)
      let count=0
      while(count<wanted){
        const {value,done}=await reader.read()
        if(done)throw Error('Incomplete archive part')
        const first=Math.min(value.byteLength,skip)
        const n=Math.min(value.byteLength-first,wanted-count)
        skip-=first
        if(n){
          await writer.write(value.subarray(first,first+n))
          count+=n
        }
      }
      await reader.cancel()
      reader=null
      left-=count
    }
    if(left)throw Error('Incomplete download')
    await writer.close()
  }catch{
    await reader?.cancel().catch(()=>{})
    await writer.abort(Error('Download interrupted')).catch(()=>{})
  }
}
export function archive(req,item,get,safe){
  const {bytes,sha,file,parts}=item
  const head=req.method==='HEAD',match=req.headers.get('if-range')
  const h=new Headers({...safe,'Content-Type':'application/gzip','Accept-Ranges':'bytes','ETag':'"'+sha+'"',
    'X-Checksum-Sha256':sha,'Cache-Control':'private, no-store, no-transform',
    'Content-Disposition':'attachment; filename="'+file+'"'})
  const range=head||match&&match!==h.get('etag')?null:byteRange(req.headers.get('range'),bytes)
  if(range===false)return new Response(null,{status:416,headers:{...safe,'Content-Range':'bytes */'+bytes}})
  const {offset,length}=range||{offset:0,length:bytes}
  if(range)h.set('Content-Range','bytes '+offset+'-'+(offset+length-1)+'/'+bytes)
  h.set('Content-Length',String(length))
  let body=null
  if(!head){
    const stream=typeof FixedLengthStream==='function'?new FixedLengthStream(length):new TransformStream()
    body=stream.readable
    void send(stream,parts,offset,length,get)
  }
  return new Response(body,{status:range?206:200,headers:h})
}
