import type {Page} from './team-navigation.ts'

export function panelDestination(pages:Page[],rooms:readonly {id:string}[],path:string,guide=false){
  const page=pages.find(candidate=>candidate.href===path)
  if(page||guide)return page
  const chat=pages.find(candidate=>candidate.id==='chat')
  if(!chat)return
  const room=/^\/crm\?view=chat&room=([a-z]+)(?:&at=[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})?$/u.exec(path)?.[1]
  const direct=/^\/crm\?view=chat&mode=personal&thread=[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(path)
  // A thread id is only a hint. The messenger always checks both memberships.
  if(direct||room&&rooms.some(r=>r.id===room))return {...chat,href:path}
}

type Launch={slot:string;path:string;language:string;section?:string|null}
const literal=(s:string)=>JSON.stringify(s).replaceAll('<','\\u003c')

// The view receives a selector, never the native or web session secret.
// The data store belongs to this embedded application only.
export function panelDocument({slot,path,language,section}:Launch,nonce:string){
  if(!/^[a-f0-9]{32}$/.test(slot)||!/^[a-f0-9]{32}$/.test(nonce)||
      !/^\/[a-z]+(?:\?[a-zA-Z0-9_=&-]+)?$/.test(path)||!['uk','en','he','ru'].includes(language))
    throw Error('Invalid panel destination')
  return `<!doctype html><html><meta charset="utf-8"><title>Workspace bOS</title>
<style nonce="${nonce}">html{background:#0c0d16;color-scheme:dark}</style><script nonce="${nonce}">
sessionStorage.setItem("astra.panel.files","1");
${path.startsWith('/crm?view=chat')?'sessionStorage.setItem("astra.panel.chat","1");':''}
sessionStorage.setItem("crm.password.tab",${literal(slot)});
localStorage.setItem("leadgen.locale.v1",${literal(language)});
${section?'sessionStorage.setItem("astra.panel.help",'+literal(section)+');':''}
location.replace(${literal(path)});
</script></html>`
}
