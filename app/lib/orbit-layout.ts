// All coordinates are visual viewport coordinates in CSS pixels. Keeping
// a relative position lets a dock survive rotation and changes in zoom.
export type Point={x:number;y:number}
export type Rect={left:number;top:number;right:number;bottom:number}
export type Size={w:number;h:number}
export const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(v,hi))
export const extent=(r:Rect)=>({w:r.right-r.left,h:r.bottom-r.top})
export const within=({x,y}:Point,{left,top,right,bottom}:Rect,{w,h}:Size)=>({
  x:Math.round(clamp(x,left,right-w)),y:Math.round(clamp(y,top,bottom-h)),
})
export function place(p:Point,r:Rect,s:Size){
  const x=r.left+p.x*(r.right-r.left-s.w),y=r.top+p.y*(r.bottom-r.top-s.h)
  return within({x,y},r,s)
}
export function fraction(p:Point,r:Rect,s:Size){
  return {x:clamp((p.x-r.left)/Math.max(1,r.right-r.left-s.w),0,1),
    y:clamp((p.y-r.top)/Math.max(1,r.bottom-r.top-s.h),0,1)}
}
// Keep the control and its focus ring uncovered. Prefer an outer margin
// when there is room, then the nearest usable side of a phone screen.
export function beside(r:Rect,target:Rect,size:Size,rtl:boolean){
  const {left,top,right,bottom}=target
  const x=(left+right-size.w)/2,y=(top+bottom-size.h)/2,gap=16
  const east={x:right+gap,y},west={x:left-size.w-gap,y}
  const options=[...rtl?[west,east]:[east,west],{x,y:bottom+gap},{x,y:top-size.h-gap}]
  const points=options.map(p=>within(p,r,size))
  const overlap=({x,y}:Point)=>Math.max(0,Math.min(right+gap,x+size.w)-Math.max(left-gap,x))*
    Math.max(0,Math.min(bottom+gap,y+size.h)-Math.max(top-gap,y))
  const score=(p:Point,i:number)=>overlap(p)*1000+Math.hypot(p.x-options[i].x,p.y-options[i].y)
  const index=points.reduce((best,p,i)=>score(p,i)<score(points[best],best)?i:best,0)
  return points[index]
}
