import {Buffer} from 'node:buffer'
const requireHTTP=ok=>{if(!ok)throw Error('Incomplete provider response')}
const limit=1024*1024
// Respect Content-Length / chunked framing even if a provider or intermediary
// keeps its TCP socket alive after delivering the last record.
export function framing(){
  let size,chunked=false,scanned=0
  return (parts,n)=>{
    if(size===undefined&&!chunked){
      const raw=Buffer.concat(parts,n),end=raw.indexOf('\r\n\r\n')
      if(end<0){requireHTTP(n<16384);return}
      requireHTTP(end<=16384)
      const headers=raw.toString('latin1',0,end)
      const length=/\r\ncontent-length:\s*(\d+)\s*\r?$/im.exec(headers)?.[1]
      chunked=/\r\ntransfer-encoding:\s*chunked\s*\r?$/im.test(headers)
      if(!chunked&&length!==undefined){
        requireHTTP(Number(length)<=limit)
        size=end+4+Number(length)
      }else if(!chunked)return response(raw)
    }
    if(size!==undefined&&n>=size)return response(Buffer.concat(parts,n))
    if(chunked&&parts.at(-1)?.at(-1)===10&&n>scanned){
      scanned=n
      const end=Buffer.concat(parts.slice(-5)).subarray(-5)
      if(end.equals(Buffer.from('0\r\n\r\n'))){
        try{return response(Buffer.concat(parts,n))}catch{/* incomplete chunk or trailer */}
      }
    }
  }
}
// Strictly parse a single, bounded response to a fixed provider. Nothing on the
// wire can select the next request, set a cookie or change the destination.
function chunks(data){
  const decoded=[]
  let pos=0,total=0
  for(let i=0;i<2048;i++){
    const end=data.indexOf('\r\n',pos)
    requireHTTP(end>pos&&end<=pos+8)
    const hex=data.toString('latin1',pos,end)
    requireHTTP(/^[0-9a-f]{1,8}$/i.test(hex))
    const n=parseInt(hex,16)
    pos=end+2
    requireHTTP((total+=n)<=limit&&data[pos+n]===13&&data[pos+n+1]===10)
    if(!n){
      requireHTTP(pos+2===data.length)
      return Buffer.concat(decoded,total)
    }
    decoded.push(data.subarray(pos,pos+n))
    pos+=n+2
  }
  throw Error('Too many chunks')
}
export function response(bytes){
  const divider=bytes.indexOf('\r\n\r\n')
  requireHTTP(divider>=12&&divider<=16384)
  const [status,...rows]=bytes.toString('latin1',0,divider).split('\r\n')
  const code=Number(/^HTTP\/1\.[01] ([2-5]\d\d)(?: [^\r\n]*)?$/.exec(status)?.[1])
  requireHTTP(code>=200&&code<600)
  if(code!==200&&code!==201)return new Response(null,{status:code})
  const headers=new Headers()
  for(const row of rows){
    const i=row.indexOf(':')
    requireHTTP(i>0&&/^[a-zA-Z0-9_-]+$/.test(row.slice(0,i)))
    const key=row.slice(0,i).toLowerCase()
    if(!['content-length','transfer-encoding','content-encoding','content-type'].includes(key))continue
    requireHTTP(!headers.has(key))
    headers.set(key,row.slice(i+1).trim())
  }
  const len=headers.get('content-length'),enc=headers.get('transfer-encoding')
  const kind=headers.get('content-type')
  requireHTTP(!headers.has('content-encoding')&&/^application\/json(?:$|;)/i.test(kind||''))
  const data=bytes.subarray(divider+4)
  if(!enc)requireHTTP(/^(0|[1-9]\d{0,6})$/.test(len||'')&&Number(len)===data.length&&data.length<=limit)
  else requireHTTP(enc.toLowerCase()==='chunked'&&!len)
  return new Response(enc?chunks(data):data,{status:code,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})
}
