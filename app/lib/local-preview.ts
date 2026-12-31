// Presentation only. Authorization and outbound traffic checks stay on the server.
export function isLocalPreview(){
  if(typeof window==='undefined')return false
  const host=window.location.hostname
  return host.endsWith('.test')||['localhost','127.0.0.1','[::1]'].includes(host)
}
