'use client'
import { useState, type ReactNode } from 'react'
import { LogOut, UserRoundPlus } from 'lucide-react'
import { api, jsonBody } from '../api'
import { useI18n } from '../i18n'
import './styles.css'

export function AddAccountLink() {
  const {t} = useI18n()
  const description = t('Добавить аккаунт в новой вкладке')
  return <a className="crm-add-account" href="/crm?staffLogin=1" target="_blank" rel="noopener noreferrer"
    aria-label={description} title={description}>
    <UserRoundPlus size={17} aria-hidden="true"/>{t('Добавить аккаунт')}
  </a>
}

export function SignOut({ children, className, single=false }: {children?: ReactNode; className?: string;single?:boolean}) {
  const {t} = useI18n()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  async function leave() {
    if (busy || !window.dispatchEvent(new Event('ym:before-logout',{cancelable:true}))) return
    setBusy(true)
    setError(false)
    try {
      const pending:Promise<unknown>[]=[]
      window.dispatchEvent(new CustomEvent('ym:logout',{detail:pending}))
      if(pending.length)await Promise.race([Promise.allSettled(pending),new Promise(resolve=>setTimeout(resolve,2000))])
      const result = document.documentElement.dataset.bosServer==='1'?{chatgptSignOut:true}:await api<{chatgptSignOut: boolean}>('/api/leadgen/auth/logout', {method:'POST', ...jsonBody({})})
      const destination = result.chatgptSignOut ? '/signout-with-chatgpt?return_to=%2F' : '/'
      try {
        for (const key of Object.keys(sessionStorage)) if (key.startsWith('crm.desk.v1.')||key.startsWith('bos.dock.2.')) sessionStorage.removeItem(key)
      } catch { /* The session has already been revoked. */ }
      if (result.chatgptSignOut && window.top && window.top !== window) window.top.location.href = new URL(destination, window.location.origin).href
      else window.location.replace(destination)
    } catch {
      window.dispatchEvent(new Event('ym:logout-cancelled'))
      setError(true)
      setBusy(false)
    }
  }
  return <>{!single&&<AddAccountLink/>}<button type="button" className={'crm-sign-out ' + (className || '')} onClick={leave} aria-label={t('Выйти')+' · Workspace bOS'} title={t('Выйти')+' · Workspace bOS'} disabled={busy}>
    {children || <LogOut size={18} aria-hidden="true"/>}
  </button>{error && <span className="crm-logout-error" role="alert">{t('Не удалось выйти. Повторите попытку.')}</span>}</>
}
