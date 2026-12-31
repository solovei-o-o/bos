import {connect} from 'cloudflare:sockets'
import {createHmac,timingSafeEqual} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {response,framing} from './http.mjs'
import {session} from './session.mjs'

const valid=ok=>{if(!ok)throw Error('Egress unavailable')}
export async function read(reader,n){
  const bytes=[]
  let length=0
  while(length<n){
    const c=await reader.read()
    valid(!c.done)
    bytes.push(c.value)
    length+=c.value.length
  }
  valid(length===n)
  return Buffer.concat(bytes)
}
async function authenticate(reader,writer,key){
  const proof=await read(reader,64)
  const tag=who=>createHmac('sha256',Buffer.from(key,'hex')).update(who+'/').update(proof.subarray(0,32)).digest()
  valid(timingSafeEqual(proof.subarray(32),tag('server')))
  await writer.write(tag('worker'))
  valid((await read(reader,1))[0]===1)
}
// A destination is fixed at build time by its TLS module. Never accept a
// host, port, path or transport mode from the incoming request.
export async function transfer(wasm,{ip,key},requestBytes,signal,affiliate=false){
  valid(typeof ip==='string'&&typeof key==='string'&&/^(?:[1-9]\d{0,2}\.)\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip)&&/^[a-f0-9]{64}$/.test(key))
  signal.throwIfAborted()
  const socket=connect({hostname:ip,port:affiliate?8444:8443})
  socket.closed.catch(()=>{})
  const reader=socket.readable.getReader(),writer=socket.writable.getWriter()
  const abort=()=>{socket.close().catch(()=>{})}
  signal.addEventListener('abort',abort,{once:true})
  const chunks=[],framed=framing()
  let bytes=0,wire=0,sent=false
  try{
    await socket.opened
    await authenticate(reader,writer,key)
    const tls=session(wasm,affiliate)
    async function flush(){
      let b
      while((b=tls.outgoing()))await writer.write(b)
    }
    await flush()
    for(;;){
      const c=await reader.read()
      signal.throwIfAborted()
      if(c.done)break
      valid((wire+=c.value.byteLength)<=1400000)
      for(let pos=0;pos<c.value.length;pos+=16384){
        tls.receive(c.value.subarray(pos,pos+16384))
        if(!sent&&tls.verified()){
          // Only rustls after certificate and Finished verification may see
          // this header. The relay passes ciphertext and cannot redirect us.
          const request=requestBytes()
          try{tls.send(request)}finally{request.fill(0)}
          sent=true
        }
        await flush()
        if(sent){
          let b
          while((b=tls.incoming())){
            valid((bytes+=b.length)<=1120000)
            chunks.push(b)
            const done=framed(chunks,bytes)
            if(done)return done
          }
        }
      }
    }
    valid(sent)
    return response(Buffer.concat(chunks,bytes))
  }finally{
    signal.removeEventListener('abort',abort)
    reader.releaseLock()
    writer.releaseLock()
    abort()
  }
}
