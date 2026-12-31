// Verify only the named resource on a fixed provider API. Never visit a
// URL from a form, follow redirects or transfer an upstream response to UI.
import {createHmac,randomUUID} from 'node:crypto'

const fields={
  github:['BOS_GIT_REPOSITORY','BOS_GIT_TOKEN'],
  cloudflare:['BOS_CF_ACCOUNT','BOS_CF_ZONE','BOS_CF_WORKER','BOS_CF_D1','BOS_CF_TOKEN'],
  dynadot:['BOS_DYNADOT_DOMAIN','BOS_DYNADOT_KEY','BOS_DYNADOT_SECRET'],
}
export const infraKeys=Object.values(fields).flat()
export const canCheck=id=>Object.hasOwn(fields,id)
const secret=v=>/^[\x21-\x7e]{16,512}$/.test(v??'')
const tag=v=>/^[a-f0-9]{32}$/.test(v??'')
const domain=v=>typeof v==='string'&&v.length<254&&/^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z][a-z\d-]{1,62}$/i.test(v)
function valid(id,c){
  switch(id){
    case 'github':return secret(c.BOS_GIT_TOKEN)&&/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_][a-z0-9_.-]{0,99}$/i.test(c.BOS_GIT_REPOSITORY??'')
    case 'cloudflare':return secret(c.BOS_CF_TOKEN)&&tag(c.BOS_CF_ACCOUNT)&&!!(c.BOS_CF_ZONE||c.BOS_CF_WORKER||c.BOS_CF_D1)
      &&(!c.BOS_CF_ZONE||tag(c.BOS_CF_ZONE))
      &&(!c.BOS_CF_WORKER||/^[a-z0-9][a-z0-9_-]{0,62}$/.test(c.BOS_CF_WORKER))
      &&(!c.BOS_CF_D1||/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(c.BOS_CF_D1))
    case 'dynadot':return domain(c.BOS_DYNADOT_DOMAIN)&&secret(c.BOS_DYNADOT_KEY)&&secret(c.BOS_DYNADOT_SECRET)
    default:return false
  }
}
export function validateInfra(c,check){
  for(const [id,keys] of Object.entries(fields))if(keys.some(k=>c[k]))check(valid(id,c),'Check infrastructure fields')
}
export function probeTag(env,id){
  return createHmac('sha256',Buffer.from(env.ASTRA_DATA_KEY,'hex'))
    .update(JSON.stringify(['bos/connection-check/1',id,fields[id].map(k=>env[k])])).digest('hex')
}
const abort=()=>{throw Error('unverified')}
async function get(fetcher,url,bearer,headers,signal){
  const res=await fetcher(url,{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal,
    headers:{authorization:'Bearer '+bearer,accept:'application/json','user-agent':'Workspace-bOS',...headers}})
  if(res.status!==200||res.redirected||res.url&&res.url!==url||!res.body||!/^application\/(?:[\w.-]+\+)?json\b/i.test(res.headers.get('content-type')||'')){
    await res.body?.cancel();abort()
  }
  const chunks=[]
  let total=0
  for await(const chunk of res.body){
    total+=chunk.length
    if(total>256*1024)abort()
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
export async function checkInfra(id,settings,fetcher=fetch){
  const c={...settings}
  if(!valid(id,c))return null
  const signal=AbortSignal.timeout(8000)
  const read=(url,key,headers={})=>get(fetcher,url,key,headers,signal)
  try{
    if(id==='github'){
      const name=c.BOS_GIT_REPOSITORY
      const result=await read('https://api.github.com/repos/'+name,c.BOS_GIT_TOKEN,
        {accept:'application/vnd.github+json','x-github-api-version':'2026-03-10'})
      if(result.full_name?.toLowerCase()!==name.toLowerCase()||!Number.isSafeInteger(result.id))abort()
      return ['GitHub']
    }
    if(id==='dynadot'){
      const name=c.BOS_DYNADOT_DOMAIN.toLowerCase(),key=c.BOS_DYNADOT_KEY
      const path='/restful/v2/domains/'+name,rid=randomUUID()
      const sig=createHmac('sha256',c.BOS_DYNADOT_SECRET).update([key,path,rid,''].join('\n')).digest('base64')
      const result=await read('https://api.dynadot.com'+path,key,{'content-type':'application/json','x-request-id':rid,'x-signature':sig})
      const row=result.data?.domain_info??result.data?.domain??result.data
      const dns=typeof row==='string'?row:(row?.domain_name??row?.name??row?.domain)
      if(!['0','200'].includes(String(result.code))||dns?.toLowerCase()!==name)abort()
      return ['Dynadot']
    }
    const cf=async(path,match)=>{
      const r=await read('https://api.cloudflare.com/client/v4/'+path,c.BOS_CF_TOKEN)
      if(r.success!==true||r.errors?.length||!r.result||!match(r.result))abort()
    }
    const base='accounts/'+c.BOS_CF_ACCOUNT,checks=[]
    if(c.BOS_CF_ZONE){
      await cf('zones/'+c.BOS_CF_ZONE,z=>z.id===c.BOS_CF_ZONE&&z.account?.id===c.BOS_CF_ACCOUNT)
      checks.push('DNS')
    }
    if(c.BOS_CF_WORKER){
      await cf(base+'/workers/workers/'+c.BOS_CF_WORKER,w=>w.id===c.BOS_CF_WORKER||w.name===c.BOS_CF_WORKER)
      checks.push('Worker')
    }
    if(c.BOS_CF_D1){
      await cf(base+'/d1/database/'+c.BOS_CF_D1,d=>d.uuid===c.BOS_CF_D1)
      checks.push('D1')
    }
    return checks
  }catch{return null}
}
