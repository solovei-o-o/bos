import {createSubmission} from '../lib/submission.ts'

export const company=document.querySelector('meta[name=application-name]').content
const officeSeat=document.documentElement?.dataset?.bosSeat==='office'
export const rolePath={dot:officeSeat?'/crm?view=dot':'/dot',tasks:'/tasks',chat:'/chat',costs:'/finance',space:'/space',team:officeSeat?'/crm?view=workspace-team':'/team',settings:'/settings'}
export const seatRoute=()=>officeSeat?(new URLSearchParams(location.search).get('view')==='workspace-team'?'team':'dot'):
  Object.keys(rolePath).find(k=>rolePath[k]===location.pathname)
export const language=()=>{const l=(navigator.language||'uk').split('-')[0];return ['uk','ru','he','en'].includes(l)?l:'uk'}
export function lang(l){
  document.documentElement.lang=l
  document.documentElement.dir=l==='he'?'rtl':'ltr'
}
export function local(l){
  return (uk,en,ru,he)=>l==='uk'?uk:l==='ru'?ru:l==='he'?he:en
}
export async function api(path,data,signal){
  const timeout=AbortSignal.timeout(18000)
  const res=await fetch('/api/'+path,{method:'POST',headers:{'X-bOS':'7','Content-Type':'application/json'},
    credentials:'same-origin',redirect:'error',cache:'no-store',body:JSON.stringify(data||{}),
    signal:signal?AbortSignal.any([signal,timeout]):timeout})
  if((res.status===401||res.status===403&&!res.headers.get('Content-Type')?.includes('application/json'))&&document.querySelector('.desk')){
    document.getElementById('root')?.replaceChildren()
    if(window===window.top)location.replace('/')
    else window.parent.postMessage({type:'bos:close'},location.origin)
    throw Error('signin')
  }
  if(!res.headers.get('Content-Type')?.includes('application/json'))throw Error('service')
  const body=await res.json()
  if(!res.ok)throw Error(body.error||'service')
  return body
}
export const me=(data,signal)=>api('me',data,signal)
export const managedSubmission=()=>createSubmission((action,fields)=>api('act',{action,...fields}),'op')
