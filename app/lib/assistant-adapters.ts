// Fixed routes only. These reuse existing authorization, revision checks and
// action receipts. There is no caller-defined handler or destination URL.
export const assistantPath='/api/team/assistant'
const routes = [
  ['assigned','/api/core/symbiotic/mine'],
  ['monitor','/api/core/symbiotic'],
  ['handoffs','/api/core/handoffs'],
  ['decision','/api/core/owner-decision'],
  ['setup','/api/leadgen/dot'],
  ['configure','/api/leadgen/dot/settings'],
  ['delegated','/api/leadgen/dot/requests'],
  ['withdraw','/api/leadgen/dot/requests/cancel'],
  ['teamTasks','/api/leadgen/ops/dot'],
] as const
const followup=/^dot-followup-[0-9a-f]{32}$/
const source='/api/core/symbiotic/source/'
export function assistantUrl(path:string){
  const offset=path.indexOf('?')
  const pathname=offset<0?path:path.slice(0,offset)
  if(pathname.startsWith(source)){
    const id=pathname.slice(source.length)
    if(followup.test(id))return assistantPath+'?operation=source&ref='+id
  }
  const adapter=routes.find(([,name])=>name===pathname)
  if(!adapter)return path
  const query=new URLSearchParams(offset<0?'':path.slice(offset+1))
  query.set('operation',adapter[0])
  return assistantPath+'?'+query.toString()
}

export function assistantAdapter(url:URL){
  if(url.pathname!==assistantPath||url.searchParams.getAll('operation').length!==1)return
  const action=url.searchParams.get('operation')
  const id=url.searchParams.get('ref')??''
  const path=action==='source'&&followup.test(id)?source+id:routes.find(([name])=>name===action)?.[1]
  if(!path)return
  const destination=new URL(url)
  destination.pathname=path
  destination.searchParams.delete('operation')
  if(action==='source')destination.searchParams.delete('ref')
  return destination
}
