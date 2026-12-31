'use client'
import {officeStyles} from './office-styles'
import {hasWebAuthn,signInWithKey} from './passkey'
import {Fingerprint} from 'lucide-react'
import {words} from '../../lib/journey'
import {Wordmark} from '../wordmark'
import {Pilot} from '../team/pilot'
import {registerLanguages} from '../i18n/uk.ts'
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, Eye, EyeOff, MessageSquareText, CalendarDays, Check } from 'lucide-react'
import { signIn as providerLogin, useLoad } from '../requests'
import { newPasswordTab } from '../../lib/tab-session'
import { api, jsonBody } from '../api'
import { LanguageSwitcher, useI18n } from '../i18n'
import { Alert, Busy, Field } from '../form-controls'
import {DisplayProvider} from '../display/provider'
import {AppearanceMenu} from '../display/appearance-settings'
import './sign-in.css'

type LoginProps = {
  denied: boolean; unavailable: boolean; onRetry: () => void; onSuccess: () => void
}

function SignInFrame({children, pending = false}: {children: ReactNode; pending?: boolean}) {
  return <div className="platform-sign-in">
    <header className="sign-in-topbar">
      <div className="sign-in-brand"><Wordmark/></div>
      {!pending && <div className="sign-in-tools"><LanguageSwitcher/><AppearanceMenu platform/></div>}
    </header>
    {children}
  </div>
}

export function SignInPending({label}: {label: string}) {
  return <SignInFrame pending><main className="sign-in-stage"><Busy label={label}/></main></SignInFrame>
}

export function OfficeRetry({onRetry}:{onRetry:()=>void}){
  const {t,locale}=useI18n()
  return <SignInFrame pending><main className="sign-in-stage">
    <div className="sign-in-content">
      <p role="alert">{words(locale)('Вхід підтверджено. Не вдалося завантажити робочий простір.',
        'Вход подтверждён. Не удалось загрузить рабочее пространство.',
        'Signed in. The workspace could not load.',
        'הכניסה אומתה. לא ניתן לטעון את סביבת העבודה.')}</p>
      <button type="button" className="sign-in-submit sign-in-retry" onClick={onRetry}>{t('Повторить')}</button>
    </div>
  </main></SignInFrame>
}

export function Login(props: LoginProps) {
  return <DisplayProvider><LoginForm {...props}/></DisplayProvider>
}

function LoginForm({unavailable, onRetry, onSuccess}: LoginProps) {
  const { t, locale } = useI18n()
  const text=registerLanguages({
    en:{error:'Unable to open sign-in. Check your connection.',denied:'Sign-in was not confirmed. Check the email linked to your team profile.'},
    he:{error:'לא ניתן לפתוח את מסך הכניסה. בדקו את החיבור.',denied:'הכניסה לא אושרה. בדקו את כתובת הדוא״ל המשויכת לפרופיל הצוות.'},
    ru:{error:'Не удалось открыть вход. Проверьте подключение.',denied:'Вход не подтверждён. Проверьте почту, привязанную к вашему профилю.'},
  })[locale]
  const l=words(locale)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const passwordId = useId()
  const providers=useLoad<{google:boolean;chatgpt:boolean;passkey?:boolean;apple?:boolean;openai?:boolean;replica?:'crm'|'office'}>('/api/team/auth/options',0,true)
  const denied=typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('signin')==='denied'
  async function unlock(){
    if(busy)return
    setBusy(true)
    setError('')
    try{await signInWithKey(locale);onSuccess()}
    catch{setError(l('Ключ входу не підтверджено. Увійдіть іншим способом або повторіть спробу.',
      'Ключ не подтверждён. Используйте другой способ или повторите попытку.',
      'Passkey was not confirmed. Try again or use another method.','מפתח הגישה לא אושר. אפשר לנסות שוב או לבחור שיטת כניסה אחרת.'))}
    finally{setBusy(false)}
  }
  const passkey=providers.data?.passkey&&hasWebAuthn()
  // A single user gesture may try the two current issuers. Only a
  // fresh denial in this tab consumes the second attempt. No subject,
  // email, access token or durable login hint is saved in the browser.
  useEffect(()=>{
    if(!denied||!providers.data?.replica||!providers.data.chatgpt)return
    try{
      const start=Number(sessionStorage.getItem('ym.signin.attempt')??'0')
      sessionStorage.removeItem('ym.signin.attempt')
      if(!start||Date.now()<start||Date.now()-start>=600000)return
    }catch{return}
    queueMicrotask(()=>{
      setBusy(true)
      void providerLogin('chatgpt','login','office').catch(()=>{setBusy(false);setError(text.error)})
    })
  },[denied,providers.data?.replica,providers.data?.chatgpt,text.error])
  async function connect(provider:'google'|'chatgpt'|'openai'|'apple'){
    setBusy(true)
    let issuer:'crm'|'office'|undefined
    if(provider==='chatgpt'&&providers.data?.replica){
      issuer='crm'
      try{sessionStorage.setItem('ym.signin.attempt',String(Date.now()))}
      catch{if(denied)issuer='office'}
    }
    try{await providerLogin(provider,'login',issuer)}
    catch{
      try{sessionStorage.removeItem('ym.signin.attempt')}catch{}
      setError(text.error);setBusy(false)
    }
  }
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const input = new FormData(form)
    setBusy(true)
    setError('')
    try {
      newPasswordTab()
      void officeStyles(false).catch(()=>{})
      await api('/api/leadgen/auth/login', {method:'POST', ...jsonBody({login: String(input.get('login')).trim(), password: input.get('password')})})
      form.reset()
      setShowPassword(false)
      onSuccess()
    } catch (cause) {
      const {status} = cause as {status?: number}
      setError(status === 429 ? 'Слишком много попыток. Попробуйте войти позже.' : status && [400,401,403,422].includes(status) ? 'Проверьте логин и пароль.' : 'Действие не выполнено. Повторите попытку.')
    } finally {
      setBusy(false)
    }
  }
  return <SignInFrame>
    <main className="sign-in-stage" aria-labelledby="crm-login-title">
      <div className="sign-in-card">
        <div className="sign-in-art" aria-hidden="true">
          <div className="astra-orbit">
            <span className="astra-arc"/><span className="astra-arc"/>
            <span><MessageSquareText/></span><span><CalendarDays/></span><span><Check/></span>
            <Pilot alive level={2} pilot={{name:'Astra',skin:'orbit',color:'violet'}} joy={busy} sad={!!error}/>
          </div>
        </div>
        <div className="sign-in-content">
          <h1 id="crm-login-title">{t('Вход для команды')}</h1>
          <p>{l('Один вхід для заявок, завдань і чату з командою.','Один вход для заявок, задач и командного чата.',
            'One sign-in for leads, tasks and team chat.','כניסה אחת ללידים, משימות וצ׳אט צוותי.')}</p>
          {unavailable && <Alert error>{t('Не удалось проверить доступ.')} <button type="button" className="sign-in-retry" onClick={onRetry}>{t('Повторить')}</button></Alert>}
          {denied&&!busy&&<Alert error>{text.denied}</Alert>}
          {(providers.data&&(passkey||providers.data.google||providers.data.chatgpt||providers.data.apple||providers.data.openai))&&<>
            <div className="ym-logins">
              {passkey&&<button data-passkey="login" type="button" disabled={busy} onClick={()=>void unlock()}>
                <Fingerprint size={18} aria-hidden/>{l('Ключ входу','Ключ входа','Passkey','מפתח גישה')}
              </button>}
              {providers.data.apple&&<button type="button" data-apple={locale} disabled={busy}
                aria-label={l('Вхід з Apple','Вход с Apple','Sign in with Apple','כניסה עם Apple')} onClick={()=>void connect('apple')}/>}
              {providers.data.openai&&<button type="button" data-oai-siwc-button="" disabled={busy} onClick={()=>void connect('openai')}>
                <MessageSquareText size={17} aria-hidden/>{l('Увійти через ChatGPT','Войти через ChatGPT','Continue with ChatGPT','כניסה עם ChatGPT')}
              </button>}
              {providers.data.google&&<button type="button" disabled={busy} onClick={()=>void connect('google')}><span aria-hidden="true">G</span>Google</button>}
              {providers.data.chatgpt&&<button type="button" disabled={busy} onClick={()=>void connect('chatgpt')}>
                <MessageSquareText size={17} aria-hidden/>{passkey||providers.data.google?'ChatGPT':l('Увійти через ChatGPT','Войти через ChatGPT','Continue with ChatGPT','כניסה עם ChatGPT')}
              </button>}
            </div>
            <div className="sign-in-divider">{l('або','или','or','או')}</div>
          </>}
          {providers.error&&<p className="ym-login-note" role="alert">{text.error} <button className="sign-in-retry" onClick={providers.retry}>{t('Повторить')}</button></p>}
          <form onSubmit={signIn}>
            <Field label={t('Логин')}><input type="text" name="login" dir="ltr" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={100}/></Field>
            <div className="lg-field"><label htmlFor={passwordId}>{t('Пароль')}</label>
              <div className="sign-in-password"><input id={passwordId} type={showPassword?'text':'password'} name="password" dir="ltr" autoCapitalize="none" spellCheck={false} autoComplete="current-password" required maxLength={128}/>
                <button type="button" aria-controls={passwordId} aria-label={t(showPassword?'Скрыть пароль':'Показать пароль')} title={t(showPassword?'Скрыть пароль':'Показать пароль')} onClick={()=>setShowPassword(value=>!value)}>
                  {showPassword?<EyeOff size={18} aria-hidden="true"/>:<Eye size={18} aria-hidden="true"/>}
                </button>
              </div>
            </div>
            {error && <Alert error>{t(error)}</Alert>}
            <button className="sign-in-submit" type="submit" disabled={busy}>{t(busy ? 'Входим…' : 'Войти')}<ArrowRight size={17} aria-hidden="true"/></button>
          </form>
        </div>
      </div>
    </main>
  </SignInFrame>
}
