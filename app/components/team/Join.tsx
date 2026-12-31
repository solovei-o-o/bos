import {useState,useEffect,type FormEvent} from 'react'
import {ArrowRight,Box,ShieldCheck} from 'lucide-react'
import {languages,words} from '../../lib/journey'
import {Activation,type Claim} from './Activation'
import './join.css'

type Info={company:string;track:string;expires:number;openai:boolean}
const submit=async<T,>(data:object,signal?:AbortSignal):Promise<T>=>{
  const res=await fetch('/api/bos/crew-join',{method:'POST',headers:{'content-type':'application/json'},credentials:'omit',
    signal,cache:'no-store',referrerPolicy:'no-referrer',body:JSON.stringify(data)})
  if(!res.ok)throw Error('Join unavailable')
  return res.json()
}
const valid=(value:string)=>/^[A-Za-z0-9_-]{43}$/.test(value)
export default function Join({token}:{token:string}){
  const [current,go]=useState({token,turn:0})
  const [next,receive]=useState('')
  useEffect(()=>{
    // /crm?join#<replacement> can be a same-document navigation. Never leave
    // either fragment in the address, even while a prior approval is pending.
    function renew(){
      if(!location.hash)return
      const value=location.hash.slice(1)
      history.replaceState(null,'','/crm?join')
      if(valid(value)&&value!==current.token)receive(value)
    }
    renew()
    window.addEventListener('hashchange',renew)
    return ()=>window.removeEventListener('hashchange',renew)
  },[current])
  const advance=()=>{go({token:next,turn:current.turn+1});receive('')}
  return <Invitation key={current.turn} token={current.token} next={next?advance:undefined}/>
}

function Invitation({token,next}:{token:string;next?:()=>void}){
  const [lang,pick]=useState(()=>languages.find(l=>navigator.language.startsWith(l))??'en')
  const [info,show]=useState<Info>(),[busy,lock]=useState(false),[error,fail]=useState(false),[pending,wait]=useState<Claim>()
  const t=words(lang)
  const [retired,retire]=useState(false)
  useEffect(()=>{if(!busy&&(!pending||retired))next?.()},[busy,pending,retired,next])
  useEffect(()=>{
    const c=new AbortController()
    if(!valid(token))fail(true)
    else void submit<Info>({action:'info',token},c.signal).then(show).catch(()=>{if(!c.signal.aborted)fail(true)})
    return ()=>c.abort()
  },[token])
  const claim=async(e?:FormEvent<HTMLFormElement>)=>{
    e?.preventDefault()
    if(busy||pending||!info)return
    const data=e?new FormData(e.currentTarget):null
    lock(true);fail(false)
    try{
      if(data){
        const login=String(data.get('login')).toLowerCase().trim()
        wait(await submit<Claim>({action:'claim',token,login,password:data.get('password')}))
      }else{
        const res=await submit<{url:string}>({action:'openai',token})
        const u=new URL(res.url)
        if(u.origin!=='https://auth.openai.com'||u.pathname!=='/api/accounts/authorize')throw Error()
        location.replace(u.href)
      }
    }catch{fail(true)}
    finally{lock(false)}
  }
  const eye=t('Запрошення','Приглашение','Invitation','הזמנה')
  return <main className="bos-join" dir={lang==='he'?'rtl':'ltr'} lang={lang}>
    <article>
      <header><b><Box aria-hidden size={24}/>bOS</b><span>{eye}</span>
        <select value={lang} onChange={e=>pick(languages.find(l=>l===e.target.value)??'en')} aria-label="Language">
          {languages.map(l=><option key={l} value={l}>{l.toUpperCase()}</option>)}</select>
      </header>
      {info?<><h1 dir="auto">{info.company}</h1>
        <p className="bj-role">{info.track==='assistant'?t('Асистент','Ассистент','Assistant','סיוע')+' · Project Manager':info.track==='finance'?'bOS Finance':t('Баєр','Байер','Buyer','מדיה')+' · '+info.track.toUpperCase()+' · Tracker · AIO · AdsPower'}</p>
        <p className="bj-info"><ShieldCheck size={22}/>{t('bOS фіксує робочі дії для власника. Вміст приватних чатів у плейбек не потрапляє.',
          'bOS фиксирует рабочие действия для владельца. Содержание личных чатов в повтор не попадает.',
          'The owner can replay work events in bOS. Private chat content stays out of playback.',
          'לבעלי החברה יש גישה לתיעוד פעולות עבודה. תוכן הצ׳אטים הפרטיים אינו נכלל בשחזור.')}</p>
        {pending?<Activation lang={lang} track={info.track} claim={pending} read={submit} retire={retire}/>:<>
          {info.openai&&<><button disabled={busy} onClick={()=>void claim()} data-join="openai">
            {t('Увійти через ChatGPT','Войти через ChatGPT','Sign in with ChatGPT','כניסה עם ChatGPT')}<ArrowRight size={18}/></button>
            <p>{t('Використайте підтверджену адресу із запрошення.','Используйте подтверждённую почту из приглашения.','Use the verified email address on your invitation.','השתמשו בכתובת המאומתת שאליה נשלחה ההזמנה.')}</p></>}
          <details open={!info.openai} data-optional={info.openai||undefined}>
            <summary>{t('Створити особистий пароль bOS','Создать личный пароль bOS','Create a private bOS password','יצירת סיסמה אישית ל־bOS')}</summary>
            <form onSubmit={e=>void claim(e)}>
              <label>{t('Email із запрошення','Email из приглашения','Invited email','כתובת ההזמנה')}<input required name="login" type="email" dir="ltr" maxLength={100} autoComplete="username"/></label>
              <label>{t('Новий пароль · 16+ символів','Новый пароль · от 16 символов','New password · 16+ characters','סיסמה חדשה · לפחות 16 תווים')}<input required name="password" type="password" minLength={16} maxLength={128} autoComplete="new-password"/></label>
              <button data-join="claim" disabled={busy}>{t('Отримати код підтвердження','Получить код подтверждения','Get approval code','קבלת קוד אימות')}<ArrowRight size={18}/></button>
            </form>
          </details>
        </>}
        {!pending&&<small>{t('Дійсне до','Действует до','Expires','תוקף עד')} {new Date(info.expires).toLocaleString(lang)}</small>}
      </>:!error&&<p role="status">…</p>}
      {next&&pending&&!retired&&<details data-optional>
        <summary>{t('Відкрити нове запрошення','Открыть новое приглашение','Open the new invitation','פתיחת ההזמנה החדשה')}</summary>
        <p>{t('Поточний код зникне.','Текущий код исчезнет.','This will clear the current code.','הקוד הנוכחי יימחק.')}</p>
        <button type="button" onClick={next} data-join="replace">{t('Перейти','Перейти','Continue','המשך')}</button>
      </details>}
      {error&&<p role="alert">{t('Перевірте адресу й термін дії. Для нового запрошення зверніться до власника.',
        'Проверьте адрес и срок действия. Новое приглашение может выдать владелец.',
        'Check your email and the expiry. Ask the owner for a new invitation if needed.',
        'בדקו את הכתובת והתוקף. לבקשת הזמנה חדשה פנו לבעלים.')}</p>}
    </article>
  </main>
}
