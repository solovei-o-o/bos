// One ruleset drives the animated preview and the server's authoritative
// score. A profile, a color, a work level or a device never changes the track.
export const release='8.0.0'
export const edition='8.0 Infinity'
export const hulls=['orbit','nova','lynx'] as const
export const spectra=['violet','ice','mint','rose','sun'] as const
export type Companion={name:string;skin:typeof hulls[number];color:typeof spectra[number]}
export const paint:Record<Companion['color'],[string,string,string]>={
  violet:['#e9e2ff','#aa96ff','#6046f5'],ice:['#d9faff','#66e0ff','#3884f9'],
  mint:['#ddfff6','#71f8cd','#00a992'],rose:['#ffe7f4','#ffa3c9','#de478f'],sun:['#fff1c1','#ffcd6c','#ec723c'],
}
export function levelFor(xp:number){
  const level=1+Math.floor((Math.sqrt(8*xp/10+1)-1)/2)
  const goal=5*level*(level+1)
  // The bar and its caption both describe cumulative XP / next threshold.
  return {level,xp,goal,left:goal-xp,percent:Math.min(99,Math.round(xp/goal*100))}
}
export const branch=(stamp:string)=>parseInt(stamp.slice(0,8),16)>>>0
export function companionFor(stamp:string):Companion{
  const id=branch(stamp)
  const names=['Astra','Nori','Miko','Cosmo','Pixel','Lumi','Pulsar','Alto','Lyra','Uno','Pico','Zora','Nova','Kumo','Vega','Pip']
  return {name:names[id%names.length],skin:hulls[(id>>>4)%hulls.length],color:spectra[(id>>>6)%spectra.length]}
}
export function ranked<T>(rows:T[],compare:(a:T,b:T)=>number){
  const ordered=[...rows].sort(compare)
  let rank=0
  return ordered.map((entry,index)=>{
    if(index===0||compare(entry,ordered[index-1]))rank=index+1
    return {...entry,rank}
  })
}
