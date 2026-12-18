export const territoryPath='/api/leadgen/admin/adu-territories'
export const maxZips=10_000
export const maxZipBytes=128*1024

export type Territory={memberId:string;name:string;zips:string[];available:boolean}
export type AreaEdit={revision:number;at:string;author:string|null;partnerId:string;added:number;removed:number;restoredFrom:number|null}
export type Coverage={revision:number;partners:Territory[];history:AreaEdit[];active:boolean}

export function zipList(text:string){
  const tokens=text.trim().split(/[\s,;]+/u).filter(Boolean)
  const valid=new Set<string>()
  const invalid=new Set<string>()
  let duplicates=0
  for(const [i,token] of tokens.entries()){
    const code=token.replace(/^"([^"]*)"$/,'$1')
    if(!i&&/^(zip|zipcode|zip_code)$/i.test(code))continue
    if(!/^\d{5}$/.test(code)){invalid.add(token);continue}
    if(valid.has(code))duplicates++
    else valid.add(code)
  }
  return {zips:[...valid].sort(),invalid:[...invalid],duplicates}
}

export function zipDiff(areas:Pick<Territory,'memberId'|'zips'>[],memberId:string,zips:string[]){
  const old=new Set(areas.find(a=>a.memberId===memberId)?.zips??[])
  const next=new Set(zips)
  const others=new Set(areas.filter(a=>a.memberId!==memberId).flatMap(a=>a.zips))
  const added=[...next].filter(z=>!old.has(z)).sort()
  const removed=[...old].filter(z=>!next.has(z)).sort()
  const conflicts=[...next].filter(z=>others.has(z)).sort()
  return {added,removed,conflicts}
}
