// Only public entry points. Profile operations use the separate Mac service.
export const adsWebsite='https://www.adspower.com/'
export const adsPortal='https://app.adspower.com/login'
export const adsProfiles='https://app.adspower.com/browserList'

// Validate locally, without following a redirect, resolving a relative URL
// against the company, or decoding the opaque provider credentials.
export function cloudDisplay(raw:string){
  if(!raw||raw.length>8192||!/^https:\/\/cloud\.adspower\.com\/dashboard\/[a-zA-Z0-9_-]{1,128}\/?\?/.test(raw)||/[\s#\\]/.test(raw))return
  try{
    const url=new URL(raw)
    const keys=['cloudBrowserId','sessionId','viewerToken','lang','title']
    if(url.origin!=='https://cloud.adspower.com'||[...url.searchParams.keys()].some(k=>!keys.includes(k)||url.searchParams.getAll(k).length!==1))return
    if(keys.slice(0,3).every(k=>url.searchParams.get(k)))return url.href
  }catch{}
}
