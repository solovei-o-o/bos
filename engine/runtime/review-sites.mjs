// Public information pages selected by the installer. A case cannot supply an
// arbitrary network destination. No HTTP requests are made by the server.
export function publicPages(value){
  if(value===undefined)return []
  if(typeof value!=='string'||value.length>4096)return null
  const pages=value.split(',').map(s=>s.trim())
  if(!pages.length||pages.length>24||new Set(pages).size!==pages.length)return null
  for(const s of pages){
    if(s.length>310||!/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?:\/[\w./~-]*)?$/.test(s))return null
    const u=URL.parse(s)
    if(!u||u.href!==(s.includes('/',8)?s:s+'/')||u.hostname.length>250||u.pathname.includes('//')||
       /\.(?:localhost|local|internal|home|invalid|test|arpa|onion|lan)$/.test(u.hostname))return null
  }
  return [...new Set(pages.map(s=>new URL(s).href))]
}
