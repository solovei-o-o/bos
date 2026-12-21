import {release} from './astra.ts'

// Compare only the release reported by the authenticated server serving
// this document. Never follow a supplied URL or a third-party update feed.
const semver=/^(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})$/
export function newer(value:unknown,base=release):value is string{
  if(typeof value!=='string'||!semver.test(value)||!semver.test(base))return false
  const p=value.split('.').map(Number),q=base.split('.').map(Number)
  return p[0]>q[0]||p[0]===q[0]&&(p[1]>q[1]||p[1]===q[1]&&p[2]>q[2])
}
let next=''
const observers=new Set<()=>void>()
export const releaseWindow={
  get:()=>next,
  listen(fn:()=>void){observers.add(fn);return ()=>{observers.delete(fn)}},
  observe(r:Response){
    if(!r.ok||!r.headers)return
    const candidate=r.headers.get('x-bos-release')
    if(!candidate||!semver.test(candidate))return
    const value=newer(candidate)?candidate:''
    if(value===next)return
    next=value
    for(const fn of observers)fn()
  }
}
