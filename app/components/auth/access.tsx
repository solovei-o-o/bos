'use client'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { KeyRound, MessageCircle, Search } from 'lucide-react'
import { api, jsonBody } from '../api'
import { useI18n } from '../i18n'
import { errorText } from '../leadgen/api'
import { Alert, Busy, Field } from '../leadgen/ui'
import type { AppRole, Session } from '../leadgen/types'
import './styles.css'

type AccountRole = AppRole | 'desk_supervisor' | 'founder_assistant' | 'devops' | 'project_manager'
type Account = {
  id: string; name: string; email: string; appRole: AccountRole; status: string; revision: number
  login: string | null; passwordEnabled: boolean; chatgptEmail: string | null
}
const roles: Record<AccountRole,string> = {
  owner:'Founder',founder_assistant:"Founder's Assistant",devops:'DevOps',project_manager:'Project Manager',admin:'Администратор',tech:'Тех',manager:'Менеджер',buying_head:'Meta Ads · Head of Buying',
  desk_supervisor:'Супервайзер деска',shift_lead:'Руководитель смены',supervisor:'Супервизор',sales_head:'Руководитель продаж',worker:'Выездной сотрудник',affiliate_manager:'Афилейт-менеджер',affiliate:'Афилейт',finance:'Финансовый менеджер',
}
const errors: Record<string,string> = {
  password_login_taken:'Этот логин уже занят.',
  password_fields_invalid:'Проверьте формат логина и длину пароля.',
  password_member_revoked:'Доступ отозван. Восстановите аккаунт перед настройкой входа.',
  password_member_changed:'Доступ сотрудника изменился. Обновите список и снова откройте редактирование.',
  password_management_forbidden:'Это действие недоступно для вашей роли.',
  signin_settings_denied:'Это действие недоступно для вашей роли.',
  site_member_exists:'Эта почта ChatGPT уже привязана к аккаунту.',
}
type Action = (method:'PUT'|'DELETE', kind:'password'|'chatgpt', body:object, success:string) => Promise<boolean>

export function SignInAccess({session}: {session:Session}) {
  const {t} = useI18n()
  const [members, setMembers] = useState<Account[]|null>(null)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(()=>typeof window==='undefined'?'':new URLSearchParams(window.location.search).get('member')||'')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const load = useCallback((signal?:AbortSignal) =>
    api<{members:Account[]}>('/api/leadgen/access/signins',{signal}).then(data=>{
      if (!signal?.aborted) setMembers(data.members)
    }).catch(cause=>{
      if (signal?.aborted) return
      setError(errorText(cause))
      if ([401,403].includes((cause as {status?: number}).status || 0)) setMembers(null)
    }), [])
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])
  const member = members?.find(item => item.id === selected)
  const needle = search.trim().toLowerCase()
  const matches = members?.filter(m => [m.email,m.name,m.login,m.chatgptEmail].some(value => value?.toLowerCase().includes(needle))) || []
  const act: Action = async (method, kind, body, success) => {
    if (!member || busy) return false
    setBusy(true); setError(''); setNotice('')
    try {
      await api('/api/leadgen/access/members/' + encodeURIComponent(member.id) + '/' + kind, {method, ...jsonBody(body)})
      setNotice(success)
      await load()
      return true
    } catch (cause) {
      const {code,status} = cause as {code?:string;status?:number}
      if (status === 401 || status === 403 || status === 409) await load()
      setError(errors[code || ''] || errorText(cause))
      return false
    } finally { setBusy(false) }
  }
  const select = (id:string) => {setSelected(id); setError(''); setNotice('')}
  return <div className="lr-workspace lg-workspace crm-access"><main>

    <h1>{t('Способы входа')}</h1><p>{t('Выберите сотрудника, чтобы настроить его вход в CRM.')}</p>
    {session.appRole==='owner' && <a className="crm-auth-link" href="/owner?tab=members">{t('Команда и доступы')}</a>}
    {error && <Alert error>{t(error)} <button type="button" className="crm-auth-link" onClick={()=>{setError('');void load()}}>{t('Повторить')}</button></Alert>}
    {notice && <Alert>{t(notice)}</Alert>}
    {!members && !error && <Busy/>}
    {members && <section className="crm-access-selector">
      <Field label={t('Найти по имени, почте или логину')}><div className="crm-auth-search"><Search size={17} aria-hidden="true"/><input type="search" autoComplete="off" value={search} maxLength={200} disabled={busy} onChange={e=>{setSearch(e.target.value);select('')}}/></div></Field>
      <Field label={t('Сотрудник')}><select value={selected} disabled={busy || !matches.length} onChange={e=>select(e.target.value)}>
        <option value="">{t(matches.length ? 'Выбрать сотрудника' : 'Нет подходящих аккаунтов.')}</option>
        {matches.map(m=><option key={m.id} value={m.id}>{m.appRole==='owner'&&m.name==='Владелец'?t('Владелец'):m.name} · {m.email} · {t(roles[m.appRole])}</option>)}
      </select></Field>
    </section>}
    {member && <article aria-label={member.name}>
      <header className="crm-account-title"><h2>{member.appRole==='owner'&&member.name==='Владелец'?t('Владелец'):member.name}</h2><span>{t(roles[member.appRole])} · <bdi>{member.email}</bdi></span></header>
      {member.status==='revoked' ? <p>{t('Доступ отозван. Восстановите аккаунт перед настройкой входа.')}</p> :
        <div className="crm-access-methods" key={member.id}>
          <PasswordForm member={member} busy={busy} act={act}/>
          <ChatgptForm key={member.chatgptEmail} member={member} busy={busy} act={act}/>
        </div>}
    </article>}
  </main></div>
}

function PasswordForm({member,busy,act}:{member:Account;busy:boolean;act:Action}) {
  const {t} = useI18n()
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form=e.currentTarget, data=new FormData(form)
    if (await act('PUT','password',{login:data.get('login'),password:data.get('password')},'Пароль сохранён.')) form.reset()
  }
  return <section className="crm-method">
    <h3><KeyRound size={20} aria-hidden="true"/>{t('Вход по паролю')}</h3>
    <p>{member.passwordEnabled ? t('После смены пароля сотруднику потребуется войти заново.') : t('Пароль ещё не задан')}</p>
    <form key={member.login} onSubmit={save}>
      <Field label={t('Логин')} hint={t('От 3 до 100 символов: латинские буквы, цифры, точка, дефис, подчёркивание, + или @.')}><input type="text" name="login" defaultValue={member.login || ''} required minLength={3} maxLength={100} pattern={'[A-Za-z0-9._+@\\-]{3,100}'} disabled={busy} dir="ltr" autoCapitalize="none" spellCheck={false} autoComplete="off"/></Field>
      <Field label={t('Новый пароль')} hint={t('От 12 до 128 символов. Передайте пароль сотруднику по защищённому каналу.')}><input type="password" name="password" dir="ltr" autoComplete="new-password" required minLength={12} maxLength={128} disabled={busy}/></Field>
      <div className="crm-method-actions"><button className="lr-primary" disabled={busy}>{t(member.passwordEnabled ? 'Заменить пароль' : 'Задать пароль')}</button>
      {member.passwordEnabled && <button type="button" className="crm-auth-link" disabled={busy} onClick={()=>{if(window.confirm(t('Отключить вход по паролю для {0}?',member.name))) void act('DELETE','password',{},'Вход по паролю отключён.')}}>{t('Отключить пароль')}</button>}</div>
    </form>
  </section>
}

function ChatgptForm({member,busy,act}:{member:Account;busy:boolean;act:Action}) {
  const {t} = useI18n()
  const [email,setEmail] = useState(member.chatgptEmail || '')
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    await act('PUT','chatgpt',{chatgptEmail:email.trim(),revision:member.revision},'Почта ChatGPT сохранена.')
  }
  return <section className="crm-method">
    <h3><MessageCircle size={20} aria-hidden="true"/>ChatGPT</h3>
    {member.appRole==='owner' ? <><p>{t('Почта ChatGPT владельца закреплена за рабочим пространством.')}</p><bdi>{member.chatgptEmail || member.email}</bdi></> : <>
      <p>{t('Назначьте точную почту аккаунта ChatGPT сотрудника.')}</p>
      <form onSubmit={save}>
        <Field label={t('Почта ChatGPT')} hint={!member.chatgptEmail ? t('Почта не назначена') : undefined}><input type="email" name="chatgptEmail" value={email} onChange={e=>setEmail(e.target.value)} dir="ltr" autoCapitalize="none" autoComplete="off" spellCheck={false} required maxLength={254} disabled={busy}/></Field>
        <div className="crm-method-actions"><button className="lr-primary" disabled={busy || !email.trim() || email.trim().toLowerCase()===member.chatgptEmail?.toLowerCase()}>{t('Сохранить почту')}</button>
        {member.chatgptEmail && <button type="button" className="crm-auth-link" disabled={busy} onClick={()=>{if(window.confirm(t('Отключить вход через ChatGPT для {0}?',member.name))) void act('PUT','chatgpt',{chatgptEmail:null,revision:member.revision},'Вход через ChatGPT отключён.')}}>{t('Отключить ChatGPT')}</button>}</div>
      </form>
    </>}
  </section>
}
