// The selected records belong to this document, not to a device, person or
// shared localStorage key. Requests already in flight must keep their target
// even when history.replaceState() changes a lead URL. Changing the dataset
// loads a fresh document in the SAME window and reuses its HttpOnly session.
export type RecordSource='office'|'crm'
const supported=/^\/(?:admin|manager|buyer|operations|tech|owner)\/?$/
export function requestedRecords(url:URL){
  const source=url.searchParams.get('records')
  if(!supported.test(url.pathname)||source!=='crm'&&source!=='office')return
  return source
}
const initial=typeof window==='undefined'?undefined:requestedRecords(new URL(window.location.href))

export const documentSource=()=>initial
export function recordResource(path:string,source:RecordSource|undefined=initial){
  if(!source||!path.startsWith('/api/'))return path
  const name=path.split('?',1)[0]
  // Team, profile, assistant, calendar, chat and planning always stay in the
  // employee's home. In particular a chat message cannot change its audience.
  if(!/^\/api\/(?:admin\/)?leadgen\//.test(name)||
    /^\/api\/(?:admin\/)?leadgen\/(?:auth|session|access\/members\/[^/]+\/chatgpt|ops\/dot)(?:\/|$)/.test(name))return path
  return path+(path.includes('?')?'&':'?')+'ymRecords='+source
}
export const recordUrl=(href:string,source:RecordSource)=>{
  const url=new URL(href,location.origin)
  if(url.origin!==location.origin)throw Error('Invalid workspace address.')
  if(supported.test(url.pathname))url.searchParams.set('records',source)
  return url
}
