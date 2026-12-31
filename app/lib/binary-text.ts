// One byte codec for the browser and both server adapters. Keep padded
// Base64 and unpadded URL-safe values distinct. Callers validate their own
// envelopes, sizes and authentication data before use.
export function base64(value:Uint8Array|ArrayBuffer){
  const bytes=value instanceof Uint8Array?value:new Uint8Array(value)
  let text=''
  for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(text)
}
export const fromBase64=(text:string)=>Uint8Array.from(atob(text),byte=>byte.charCodeAt(0))
export const base64url=(value:Uint8Array|ArrayBuffer)=>base64(value).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
export const fromBase64url=(text:string)=>fromBase64(text.replace(/-/g,'+').replace(/_/g,'/'))
