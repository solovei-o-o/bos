import {releaseWindow} from './release-window.ts'
import {localSeat} from './server-seat.ts'
import {requestTab,tabHeader} from './tab-session.ts'

// The Node host uses a different cookie per tab. Keep the selector in a
// same-origin header. Web adapters never accept a host from a URL parameter.
export async function deskFetch(path:string,init:RequestInit){
  const res=await read(path,init)
  if(res.url&&new URL(res.url).origin===location.origin)releaseWindow.observe(res)
  return res
}
async function read(path:string,init:RequestInit){
  if(!localSeat)return fetch(path,init)
  if(!/^\/api\/[a-z][a-z0-9/-]*(?:\?[^#]*)?$/.test(path)||path.includes('//'))throw Error('desk path')
  const url=/^\/api\/(?:me|act|tool|signal|history)$/.test(path)?path.replace('/api/','/api/bos/desk/'):path
  const headers=new Headers(init.headers)
  const tab=await requestTab()
  if(tab)headers.set(tabHeader,tab)
  return fetch(url,{...init,credentials:'same-origin',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',headers})
}
