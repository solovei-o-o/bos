// Do not expose bytes outside a subview of an allocated file buffer.
export function objectResult(key,bytes){
  return {key,size:bytes.byteLength,body:new Response(bytes).body,
    text:async()=>bytes.toString('utf8'),
    arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}
}
