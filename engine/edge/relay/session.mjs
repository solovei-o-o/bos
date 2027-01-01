import {Buffer} from 'node:buffer'
const requireTLS=ok=>{if(!ok)throw Error('Secure provider connection unavailable')}
// Restricted WASI adapter. No filesystem, process environment, stdio or host
// networking. Each request gets fresh rustls state and Web Crypto entropy.
export function session(wasm,affiliate=false){
  let instance
  const memory=()=>instance.exports.memory.buffer
  const fail=()=>{throw Error('TLS runtime')}
  instance=new WebAssembly.Instance(wasm,{wasi_snapshot_preview1:{
    random_get(ptr,n){
      crypto.getRandomValues(new Uint8Array(memory(),ptr,n))
      return 0
    },
    clock_time_get(id,precision,ptr){
      if(id!==0)return 28
      new DataView(memory()).setBigUint64(ptr,BigInt(Date.now())*1000000n,true)
      return 0
    },
    environ_sizes_get(a,b){
      const d=new DataView(memory())
      d.setUint32(a,0,true);d.setUint32(b,0,true)
      return 0
    },
    environ_get:()=>0,fd_write:fail,proc_exit:fail
  }})
  const e=instance.exports
  e._initialize?.()
  const begin=affiliate?e.affiliate_begin:e.begin
  requireTLS(typeof begin==='function'&&begin(Math.floor(Date.now()/1000))===0)
  const area=e.area()
  const output=n=>{
    requireTLS(n>=0&&n<=32768)
    return n?Buffer.from(new Uint8Array(memory(),area,n)):null
  }
  const input=(b,f)=>{
    requireTLS(b.length>0&&b.length<=32768)
    new Uint8Array(memory(),area,b.length).set(b)
    requireTLS(f(b.length)===0)
  }
  return {
    outgoing:()=>output(e.outgoing()),
    receive:b=>input(b,e.receive),
    verified:()=>e.verified()===1,
    send:b=>input(b,e.send),
    incoming:()=>output(e.incoming())
  }
}
