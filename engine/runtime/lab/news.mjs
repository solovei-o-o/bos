// Metadata only. No company identifiers, redirects, user URLs, prompts, credentials,
// external instructions, installation steps or remote code cross this boundary.
const targets=[
  ['codex','https://learn.chatgpt.com/docs/changelog/rss.xml',7_000_000],
  ['registry','https://registry.npmjs.org/@openai/codex/latest',90_000],
  ['research','https://openai.com/news/rss.xml',2_500_000],
]
const version=/^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/
const versions=(a,b)=>{const x=a.split('.'),y=b.split('.');return x[0]-y[0]||x[1]-y[1]||x[2]-y[2]}
const stable=new RegExp('^Codex CLI Release: ('+version.source.slice(1,-1)+')$')
export const newer=(a,b)=>version.test(a)&&version.test(b)&&versions(a,b)>0
export const baseGates=['seat','scope','synthetic','audit','human']
const sourceGates=[
  ['permissions',/\b(?:permissions?|safety|security|privacy|injection|sandbox|tokens?|auth|access|credentials?)\b/i],
  ['tools',/\b(?:mcp|apps?|connectors?|plugins?|tools?|computer use|skydive)\b/i],
  ['compatibility',/\b(?:app.server|agent[s]?|gpt|model[s]?|codex|api|reasoning|persistent)\b/i],
  ['mobile',/\b(?:voice|accessibility|mobile|macos|iphone|android)\b/i],
]
const all=[...baseGates,...sourceGates.map(g=>g[0])]
export const policy=(release,extra=[])=>{
  if(!version.test(release)||!Array.isArray(extra)||extra.some(g=>!all.includes(g)))throw Error('policy')
  const checks=all.filter(g=>baseGates.includes(g)||extra.includes(g))
  return {release,checks}
}
export const policyText=p=>
  '// Reference for compatibility testing. Never selects or installs a model.\nexport const baseline='+JSON.stringify(policy(p.release,p.checks))+' as const\n'
export function advance(source,result){
  const old=JSON.parse(/^export const baseline=(\{[^\n]{1,400}\}) as const$/m.exec(source)?.[1]??'null')
  if(!old||source!==policyText(old)||!result.verified||!version.test(result.release)||newer(old.release,result.release))throw Error('policy')
  return policyText({release:result.release,checks:[...old.checks,...result.checks]})
}
const allowed=(id,link)=>id==='research'?/^https:\/\/openai\.com\/(?:index|research)\/[-a-z0-9]{1,160}\/?$/i.test(link):
  /^https:\/\/(?:developers\.openai\.com\/codex|learn\.chatgpt\.com\/docs)\/changelog\/?(?:#[-\w]{1,140})?$/.test(link)
function rss(xml,id,now){
  if(!xml.startsWith('<?xml')||!xml.includes('</rss>')||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('source')
  const rows=[]
  for(const raw of xml.split('<item>',101).slice(1)){
    const item=raw.split('</item>',1)[0]
    const field=k=>(item.split('<'+k+'>',2)[1]??'').split('</'+k+'>',1)[0].trim()
      .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/,'$1').replaceAll('&amp;','&')
    const title=field('title'),url=field('link'),date=Date.parse(field('pubDate'))
    if(!allowed(id,url)||!title||title.length>200||/[<>\p{C}]/u.test(title)||!Number.isFinite(date)||date>now+86400000||date<now-180*86400000)continue
    const gates=sourceGates.filter(([,pattern])=>pattern.test(title)).map(([key])=>key)
    if(id==='research'&&!gates.length)continue
    rows.push({id,title,url,date,gates})
  }
  if(!rows.length)throw Error('format')
  return rows.sort((a,b)=>b.date-a.date)
}
async function load([id,url,max],fetcher){
  const res=await fetcher(url,{redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',
    headers:{accept:id==='registry'?'application/json':'application/xml, application/rss+xml, text/xml'},signal:AbortSignal.timeout(12000)})
  if(!res.ok||res.redirected||res.url&&res.url!==url||Number(res.headers.get('content-length')??0)>max)throw Error('source')
  const chunks=[]
  let bytes=0
  for await(const chunk of res.body){
    if((bytes+=chunk.byteLength)>max)throw Error('size')
    chunks.push(chunk)
  }
  return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))
}
export async function checkNews(fetcher=fetch,now=Date.now()){
  const data=await Promise.allSettled(targets.map(async target=>{
    const [id]=target,raw=await load(target,fetcher)
    if(id!=='registry')return rss(raw,id,now)
    const pkg=JSON.parse(raw)
    if(pkg.name!=='@openai/codex'||typeof pkg.version!=='string'||!version.test(pkg.version))throw Error('registry')
    return pkg.version
  }))
  const [changes=[],pkg,articles=[]]=data.map(a=>a.value)
  const failures=data.flatMap((a,i)=>a.status==='rejected'?[targets[i][0]]:[])
  const latest=changes.map(c=>stable.exec(c.title)?.[1]).filter(Boolean).sort((a,b)=>versions(b,a))[0]
  const verified=!!pkg&&pkg===latest
  const rows=[...changes.slice(0,3),...articles.slice(0,3)].sort((a,b)=>b.date-a.date)
  const checks=[...new Set(rows.flatMap(r=>r.gates))]
  const reference=policy(verified?pkg:'0.0.0',checks)
  return {checked:now,failures,verified,release:verified?pkg:null,checks:reference.checks,rows:rows.map(({gates,...r})=>r)}
}
const cache=new WeakMap()
export function lastNews(scope){return cache.get(scope)?.result}
export async function reviewNews(scope,manual=false,fetcher=fetch){
  const prev=cache.get(scope)
  if(prev?.running)return prev.running
  const now=Date.now()
  if(prev?.result&&now-prev.result.checked<(manual?300000:prev.result.failures.length?3600000:86400000))return prev.result
  const running=checkNews(fetcher,now)
  cache.set(scope,{running,result:prev?.result})
  try{
    const result=await running
    cache.set(scope,{result})
    return result
  }catch(e){cache.delete(scope);throw e}
}
