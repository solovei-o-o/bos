// The same cap applies even if the peer omitted Content-Length or sent
// compressed chunks. Always release the reader, including on cancellation.
type Failure=()=>Error
export async function boundedBytes(body:ReadableStream<Uint8Array>,limit:number,overflow:Failure){
  const reader=body.getReader()
  let bytes=new Uint8Array(0),size=0
  try{
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      const next=size+value.byteLength
      if(next>limit){
        await reader.cancel().catch(()=>undefined)
        throw overflow()
      }
      // Never retain a potentially large backing buffer for a tiny chunk.
      if(next>bytes.length){
        const grown=new Uint8Array(Math.min(limit,Math.max(1024,next,bytes.length*2)))
        grown.set(bytes)
        bytes=grown
      }
      bytes.set(value,size)
      size=next
    }
  }finally{reader.releaseLock()}
  return bytes.subarray(0,size)
}

export async function boundedJson(response:Response,limit:number,invalid:Failure):Promise<unknown>{
  if(!response.body)throw invalid()
  const data=await boundedBytes(response.body,limit,invalid)
  return JSON.parse(new TextDecoder().decode(data))
}
