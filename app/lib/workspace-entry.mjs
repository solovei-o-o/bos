// The same public navigation paths are used in both server editions. No seat,
// work record, thread identifier or query is ever a part of an install kit.
const root='/crm?view=space&mode=cloud&scene=orbit&desk='
export const deskAddress=root+'thread'
export const deskRoutes=Object.freeze({
  thread:deskAddress,
  overview:root+'dashboards&report=overview',
  search:root+'search',
  apps:root+'apps',
  connectors:root+'connectors',
  mcp:root+'mcp'
})
export function desktopLinks(origin){
  return Object.fromEntries(Object.entries(deskRoutes).map(([name,path])=>[name,origin+path]))
}
export function crewHome(track){
  if(track==='assistant')return deskAddress+'&topic=plan'
  return track==='finance'?'/crm?view=finance&show=ledger':'/crm?view=aio'
}
