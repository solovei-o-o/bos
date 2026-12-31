import {Vector3,type OrthographicCamera} from 'three'
import type {World} from './layout'

type Box={x:number;y:number;width:number;height:number}
type XY=[number,number]
const round=Math.round
const put=(el:Element,key:string,value:string)=>{
  if(el.getAttribute(key)!==value)el.setAttribute(key,value)
}
// Project only when records, labels, or the camera change. This shares the
// WebGL frustum and the pin layer, even while the world is being rotated.
export function projectLinks(host:HTMLElement,world:World){
  const v=new Vector3()
  return (camera:OrthographicCamera,w:number,h:number,pins:(Box&{el:HTMLElement})[])=>{
    const layer=host.querySelector<HTMLElement>('.cw-network')
    if(!layer||host.hasAttribute('data-inside'))return
    const scale=w/(camera.right-camera.left)
    const project=(x:number,y:number,z:number):XY=>{
      v.set(x,y,z).project(camera)
      return [round((v.x+1)*w/2),round((1-v.y)*h/2)]
    }
    const used:Box[]=pins.filter(pin=>pin.el.style.visibility==='visible')
    const compact=w<1060||h<580
    layer.dataset.density=compact?'compact':'full'
    for(const g of layer.querySelectorAll<SVGGElement>('g[data-wire]')){
      const key=g.dataset.wire!,a=Number(g.dataset.from),b=Number(g.dataset.to)
      const el=layer.querySelector<HTMLElement>('[data-bundle="'+key+'"]')!
      const [x,,z]=world.spots[a].center,[u,,r]=world.spots[b].center
      const loop=a===b
      const radius=Math.max(1,Math.hypot(u-x,r-z))
      const dx=(u-x)/radius,dz=(r-z)/radius
      const A:XY=loop?project(x-2.33,.75,z-1.153):project(x+dx*(a?2.16:1.88),.51,z+dz*(a?2.16:1.88))
      const B:XY=loop?project(x-2.33,.36,z+1.153):project(u-dx*(b?2.16:1.88),.51,r-dz*(b?2.16:1.88))
      let C=project((x+u)/2,.91,(z+r)/2)
      if(loop)C=project(x-(key==='parent'?6:4.85),key==='parent'?3.88:.22,z+(key==='parent'?-1.35:2.536))
      if(key==='submitted')C=project((x+u)/2+5.36,.62,(z+r)/2+5.28)
      const lanes=g.querySelectorAll('path')
      const d=Math.max(1,Math.hypot(B[0]-A[0],B[1]-A[1]))
      lanes.forEach((lane,i)=>{
        const offset=(i-(lanes.length-1)/2)*(compact?9:15)
        const cx=round(C[0]+(A[1]-B[1])/d*offset),cy=round(C[1]+(B[0]-A[0])/d*offset)
        put(lane,'d','M'+A.join(' ')+' Q'+cx+' '+cy+' '+B.join(' '))
      })
      g.querySelectorAll('circle').forEach((el,i)=>{
        const p=i?B:A
        put(el,'cx',String(p[0]));put(el,'cy',String(p[1]))
      })
      // Use the nearest available point on the very same curve. For
      // crowded views fall back to a compact count instead of overlapping.
      const mid:XY=[(A[0]+2*C[0]+B[0])*.25,(A[1]+2*C[1]+B[1])*.25]
      if(mid[0]<-24||mid[0]>w+24||mid[1]<-24||mid[1]>h+24||scale<1){
        el.style.visibility='hidden'
        continue
      }
      const height=28
      let width=compact?64:177
      let px=mid[0],py=mid[1],ok=false
      for(const size of compact?[64,39]:[width,64,39]){
        width=size
        for(const [sx,sy] of [[0,0],[0,1],[0,-1],[1,0],[-1,0],[0,-2],[0,2],[1,1],[-1,1],[1,-1],[-1,-1]]){
          const xx=Math.max(width/2+2,Math.min(w-width/2-2,mid[0]+sx*(width/2+6)))
          const yy=Math.max(15,Math.min(h-15,mid[1]+sy*31))
          if(used.every(o=>Math.abs(o.x-xx)>(o.width+width)/2+3||Math.abs(o.y-yy)>(o.height+height)/2+3)){
            px=xx;py=yy;ok=true;break
          }
        }
        if(ok)break
      }
      used.push({x:px,y:py,width,height})
      el.dataset.size=width<=39?'tiny':width<=64?'small':'full'
      el.style.visibility='visible'
      el.style.transform='translate3d('+round(px)+'px,'+round(py)+'px,0) translate(-50%,-50%)'
    }
  }
}
