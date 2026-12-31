'use client'
import {useEffect,useState,useSyncExternalStore} from 'react'
import {Fingerprint} from 'lucide-react'
import {type Language,words} from '../../lib/journey'
import {type Prompt,envelope} from './passkey'

const subscribe=()=>()=>{}
export const useKeySheet=()=>useSyncExternalStore(subscribe,()=>new URLSearchParams(location.search).has('app-key'),()=>false)
const returnTo=(value:string)=>location.replace('workspaceboslocal://key/finish#'+value)
let inflight:{ticket:string;pending:Promise<Prompt>}|undefined
function openSheet(ticket:string){
  if(inflight?.ticket===ticket)return inflight.pending
  const pending=fetch('/api/team/auth/passkey/open',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',
    redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',body:JSON.stringify({ticket})}).then(async r=>{
      if(!r.ok)throw new Error()
      const p=await r.json() as Prompt
      const rp=p.kind==='get'?p.options.rpId:p.options.rp.id
      if(rp!==location.hostname||window.top!==window)throw new Error()
      return p
    })
  inflight={ticket,pending}
  return pending
}
export function KeySheet(){
  const [params]=useState(()=>/^#(en|uk|he|ru)\.(ym1\.[\w-]{48,38000})$/.exec(location.hash))
  const lang=(params?.[1]||'en') as Language,w=words(lang)
  const [prompt,put]=useState<Prompt>(),[failed,fail]=useState(!params),[busy,set]=useState(false)
  useEffect(()=>{
    if(!params)return
    history.replaceState(null,'',location.pathname+'?app-key')
    let live=true
    void openSheet(params[2]).then(p=>{if(live)put(p)}).catch(()=>{if(live)fail(true)})
    return ()=>{live=false}
  },[params])
  async function confirm(){
    if(!prompt||busy)return
    set(true)
    try{returnTo(await envelope(prompt))}
    catch{set(false);fail(true)}
  }
  return <main className="bos-key-sheet" lang={lang} dir={lang==='he'?'rtl':'ltr'}>
    <section>
      <Fingerprint size={40}/>
      <bdi dir="ltr">{location.hostname}</bdi>
      <h1>{failed?w('Повторіть у застосунку','Повторите в приложении','Try again in the app','יש לנסות שוב ביישום'):
        !prompt?'…':prompt.kind==='get'?w('Вхід у робочий простір','Вход в рабочее пространство','Sign in to the workspace','כניסה לסביבת העבודה'):
          w('Створити ключ входу','Создать ключ входа','Create a passkey','יצירת מפתח גישה')}</h1>
      <p>{w('Підтверджуйте лише власний запит із застосунку на цьому Mac.','Подтверждайте только свой запрос из приложения на этом Mac.',
        'Only approve a request you started in the app on this Mac.','יש לאשר רק בקשה שהתחלת ביישום במחשב הזה.')}</p>
      {prompt&&!failed&&<button data-passkey="proceed" disabled={busy} onClick={()=>void confirm()}>{w('Продовжити','Продолжить','Continue','המשך')}</button>}
      <button onClick={()=>returnTo('cancel')}>{w('Скасувати','Отменить','Cancel','ביטול')}</button>
    </section>
  </main>
}
