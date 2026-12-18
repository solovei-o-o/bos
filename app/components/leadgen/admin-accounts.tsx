'use client'
import {buyingLeadHelp} from '../../lib/team-roles.ts'
import {ukCopy} from '../i18n/uk.ts'

import { Copy, ExternalLink, Eye, EyeOff, Plus, RefreshCw, Search, Shield, UserRoundPen, WandSparkles, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { jsonBody } from '../api'
import { useI18n } from '../i18n'
import { errorText } from './api'
import { nearUsername } from './account-signin'
import type { Api } from './types'
import { Alert, Busy } from './ui'

export type AdminAccount = {
  id: string
  name: string
  login: string | null
  appRole: string
  projectIds: string[]
  revision: number
  status: 'active' | 'pending' | 'revoked'
  editable: boolean
  hasSavedPassword: boolean
}
export type AdminDeskOption = { id: string; name: string; active: boolean }
export type AdminAccountDirectory = { accounts: AdminAccount[]; desks: AdminDeskOption[]; canAssignAdmin: boolean; canViewPasswords: boolean }
export const adminAccountPath = '/api/admin/leadgen/access/accounts'
const roles = ['founder_assistant','devops','buying_head','project_manager','finance','manager','worker','affiliate','admin']


function useLabels() {
  const { locale, t } = useI18n()
  return {
    t,
    label: (en: string, ru: string, he: string) => ({uk:ukCopy(ru),  en, ru, he })[locale],
    role: (role: string) => {
      const names: Record<string, [string, string, string]> = {
        affiliate: ['Buyer', 'Баер', 'קניין'],
        admin: ['Admin', 'Администратор', 'מנהל מערכת'],
        manager: ['Manager', 'Менеджер', 'מנהל מכירות'],
        worker: ['Worker', 'Исполнитель', 'עובד שטח'],
        owner: ['Owner', 'Владелец', 'בעלים'],
        buying_head: ['Head of buying', 'Руководитель баинга', 'מנהל רכש'],
        sales_head: ['Head of sales', 'Руководитель продаж', 'מנהל מכירות ראשי'],
        tech: ['Technical specialist', 'Технический специалист', 'איש צוות טכני'],
        affiliate_manager: ['Affiliate manager', 'Афилейт-менеджер', 'מנהל שותפים'],
        supervisor: ['Supervisor','Супервайзер','מפקח'],
        desk_supervisor: ['Desk supervisor','Супервайзер деска','מפקח צוות'],
        shift_lead: ['Shift lead','Руководитель смены','מנהל משמרת'],
        finance: ['Finance', 'Финансы', 'כספים'],
      }
      const label:Record<string,string>={owner:'Founder',founder_assistant:"Founder's Assistant",devops:'DevOps',project_manager:'Project Manager',buying_head:'Meta Ads · Head of Buying',finance:'Finance'}
      if(label[role])return label[role]
      return locale==='uk'?ukCopy(names[role]?.[1]||role):names[role]?.[{ en: 0, ru: 1, he: 2 }[locale]] || role
    },
  }
}

type SigninCheck = Pick<AdminAccount,'revision'|'login'|'status'> & {checkedAt:string;pausedUntil:string|null}

function SigninDetails({account,apiClient,desks,onClose,onEdit}:{
  account:AdminAccount; apiClient:Api; desks:AdminDeskOption[]; onClose:()=>void; onEdit:()=>void
}) {
  const {label:l,role, t}=useLabels()
  const dialog=useRef<HTMLDialogElement>(null)
  const [refresh,setRefresh]=useState(0)
  const [copy,setCopy]=useState<'copied'|'manual'>()
  const [check,setCheck]=useState<SigninCheck>()
  const [error,setError]=useState('')
  const [stale,setStale]=useState(false)
  useLayoutEffect(()=>{
    const modal=dialog.current!
    modal.showModal()
    return ()=>modal.close()
  },[])
  useEffect(()=>{
    const request=new AbortController()
    apiClient<SigninCheck>(adminAccountPath+'/'+encodeURIComponent(account.id)+'/signin-check',{signal:request.signal})
      .then(result=>{
        if(request.signal.aborted)return
        if(result.revision!==account.revision||result.login!==account.login||result.status!==account.status)setStale(true)
        else setCheck(result)
      }).catch(err=>{if(!request.signal.aborted)setError(errorText(err))})
    return ()=>request.abort()
  },[refresh,account,apiClient])
  async function copyUsername(){
    if(!account.login)return
    try { await navigator.clipboard.writeText(account.login);setCopy('copied') }
    catch { setCopy('manual') }
  }
  const activeDesks=desks.filter(desk=>account.projectIds.includes(desk.id)&&desk.active)
  const inactive=account.projectIds.length-activeDesks.length
  const revoked=account.status==='revoked'
  const pending=account.status==='pending'
  const pause=check?.pausedUntil
  const stamp=(iso:string)=>new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'}).format(new Date(iso))
  return <dialog ref={dialog} className="admin-account-editor admin-check" aria-labelledby="admin-check-title" onCancel={e=>{e.preventDefault();onClose()}}>
    <header><h2 id="admin-check-title">{l('Sign-in check','Проверка входа','בדיקת כניסה')}</h2>
      <button type="button" className="lr-secondary admin-icon-action" onClick={onClose} aria-label={l('Close','Закрыть','סגירה')}><X size={17}/></button></header>
    <section>
      <div><strong><bdi>{account.name}</bdi></strong> · {role(account.appRole)}</div>
      {stale?<Alert error>{l('This account changed. Close this panel and refresh the directory.','Доступ изменился. Закройте окно и обновите список аккаунтов.','החשבון השתנה. יש לסגור את החלון ולרענן את רשימת החשבונות.')}</Alert>
      :error?<Alert error>{t(error)}</Alert>:!check?<Busy/>:<>
        <div className="admin-check-row">
          <div><small>{l('Staff username','Логин сотрудника','שם משתמש של עובד')}</small><bdi dir="ltr" className="admin-mono">{account.login||'—'}</bdi></div>
          {account.login&&!revoked&&<button type="button" className="lr-secondary" onClick={copyUsername}><Copy size={16} aria-hidden="true"/>{copy==='copied'?l('Copied','Скопировано','הועתק'):l('Copy username','Скопировать логин','העתקת שם משתמש')}</button>}
        </div>
        {copy==='manual'&&<p role="status">{l('Select and copy the username above.','Выделите и скопируйте логин выше.','יש לסמן ולהעתיק את שם המשתמש למעלה.')}</p>}
        <div role="status" className="admin-check-result" data-tone={revoked?'bad':pause||!account.login?'warn':'neutral'}>
          <strong>{revoked?l('Access revoked','Доступ отозван','הגישה בוטלה')
          :!account.login?l('No staff login','Логин не задан','אין שם משתמש לכניסה')
          :pause?l('This username is temporarily paused','Вход по логину временно ограничен','שם המשתמש הושהה זמנית')
          :pending?l('Waiting for first sign-in','Ожидается первый вход','ממתין לכניסה ראשונה')
          :l('No account-wide sign-in hold','Ограничений по логину нет','אין הגבלה על שם המשתמש')}</strong>
          <p>{revoked?l('Confirm access with the account owner before making any changes.','Перед изменением доступа уточните у владельца, можно ли его восстановить.','יש לאשר עם בעל החשבון לפני שינוי הגישה.')
          :!account.login?l('This account cannot use a username and password. Check its sign-in method.','Вход с паролем не настроен. Проверьте способ входа для этого аккаунта.','לא הוגדרה כניסה עם סיסמה. יש לבדוק את שיטת הכניסה.')
          :pause?<>{l('Retry after','Повторить после','ניתן לנסות שוב אחרי')} <bdi><time dateTime={pause}>{stamp(pause)}</time></bdi>.</>
          :l('Check the exact username and browser autofill. This check does not verify the password or device limits.','Сверьте логин и автозаполнение в браузере. Пароль и ограничения на устройстве здесь не проверяются.','יש לבדוק את שם המשתמש ואת המילוי האוטומטי. הסיסמה ומגבלות המכשיר לא נבדקות כאן.')}</p>
        </div>
        <div><small>{l('Active desks in profile','Активные дески в профиле','צוותים פעילים בפרופיל')}</small>
          {['owner','admin'].includes(account.appRole)?l('All desks','Все дески','כל הצוותים'):activeDesks.map(d=>d.name).join(', ')||'—'}
          {inactive>0&&<p>{l('Inactive or missing desks','Отключённые или отсутствующие дески','צוותים לא פעילים או חסרים')} · {inactive}</p>}
        </div>
        <small>{l('Checked','Проверено','נבדק')} · <bdi><time dateTime={check.checkedAt}>{stamp(check.checkedAt)}</time></bdi></small>
      </>}
      {!stale&&(error||check)&&<footer>
        <button type="button" className="lr-secondary" disabled={!error&&!check} onClick={()=>{setCheck(undefined);setCopy(undefined);setError('');setRefresh(i=>i+1)}}><RefreshCw size={16} aria-hidden="true"/>{l('Check again','Проверить снова','בדיקה נוספת')}</button>
        {check&&<button type="button" className="lr-secondary" onClick={onEdit}>{l('Edit account','Редактировать аккаунт','עריכת חשבון')}</button>}
      </footer>}
    </section>
  </dialog>
}

export function AdminAccounts({ apiClient }: { apiClient: Api }) {
  const { label: l, t, role } = useLabels()
  const [data, setData] = useState<AdminAccountDirectory | null>(null)
  const [diagnosing,setDiagnosing]=useState<AdminAccount|null>(null)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [deskFilter, setDeskFilter] = useState('')
  const [editing, setEditing] = useState<AdminAccount | 'new' | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const refresh = useCallback((signal?: AbortSignal) =>
    apiClient<AdminAccountDirectory>(adminAccountPath,{signal})
      .then(next=>{if(!signal?.aborted)setData(next)})
      .catch(cause=>{if(!signal?.aborted)setError(errorText(cause))})
      .finally(()=>{if(!signal?.aborted)setLoading(false)}),[apiClient])
  useEffect(() => {
    const c = new AbortController()
    void refresh(c.signal)
    return () => c.abort()
  }, [refresh])
  const values = search.trim().toLowerCase()
  const filtered=data?.accounts.filter(account =>
    (!roleFilter || account.appRole === roleFilter) &&
    (!deskFilter || account.projectIds.includes(deskFilter) || ['owner', 'admin'].includes(account.appRole)),
  ) ?? []
  const visible=filtered.filter(account=>!values||account.name.toLowerCase().includes(values)||account.login?.toLowerCase().includes(values))
  const suggestions=visible.length?[]:filtered.filter(account=>nearUsername(values,account.login)).slice(0,3)
  const deskNames = new Map(data?.desks.map(desk => [desk.id, desk.name]))
  const roleOptions = [...new Set([...roles, ...(data?.accounts.map(account => account.appRole) ?? [])])]
  return <section className="admin-feature" aria-label={l('Accounts', 'Аккаунты', 'חשבונות')}>
    <div className="admin-section-toolbar">
      <label className="admin-search-field">
        <Search size={17} aria-hidden="true"/>
        <input aria-label={l('Search accounts', 'Поиск аккаунтов', 'חיפוש חשבונות')} placeholder={l('Search by name or username', 'Поиск по имени или логину', 'חיפוש לפי שם או שם משתמש')} value={search} onChange={e => { setSearch(e.target.value) }}/>
      </label>
      <label className="lg-sr-only" htmlFor="admin-role-filter">{l('Role', 'Роль', 'תפקיד')}</label>
      <select id="admin-role-filter" value={roleFilter} onChange={e => { setRoleFilter(e.target.value) }}>
        <option value="">{l('All roles', 'Все роли', 'כל התפקידים')}</option>
        {roleOptions.map(item => <option key={item} value={item}>{role(item)}</option>)}
      </select>
      <label className="lg-sr-only" htmlFor="admin-desk-filter">{l('Desk', 'Деск', 'צוות')}</label>
      <select id="admin-desk-filter" value={deskFilter} onChange={e => { setDeskFilter(e.target.value) }}>
        <option value="">{l('All desks', 'Все дески', 'כל הצוותים')}</option>
        {data?.desks.map(desk => <option key={desk.id} value={desk.id}>{desk.name}</option>)}
      </select>
      <button className="lr-secondary admin-icon-action" type="button" onClick={() => { setLoading(true); setError(''); void refresh() }} disabled={loading}
        aria-label={t('Обновить данные')} title={t('Обновить данные')}><RefreshCw size={16}/></button>
      <button className="lr-primary" type="button" onClick={() => { setNotice(''); setEditing('new') }} disabled={!data}>
        <Plus size={17} aria-hidden="true"/>{l('New account', 'Новый аккаунт', 'חשבון חדש')}
      </button>
    </div>
    {error && <Alert error>{t(error)}</Alert>}
    {notice && <Alert>{notice}</Alert>}
    {!data && loading && <Busy/>}
    {data && <div className="admin-data-shell">
      <div className="admin-table-heading"><h2>{l('Account directory', 'Список аккаунтов', 'ספר חשבונות')}</h2><span>{visible.length} / {data.accounts.length}</span></div>
      {!!suggestions.length&&<div className="admin-username-suggestion">
        <span>{l('No match. Similar usernames','Совпадений нет. Похожие логины','אין התאמה. שמות משתמש דומים')}</span>
        {suggestions.map(item=><button key={item.id} className="lr-secondary" type="button" onClick={()=>{setSearch(item.login!)}}><bdi dir="ltr">{item.login}</bdi></button>)}
      </div>}
      <div className="admin-table-scroll" role="region" tabIndex={0} aria-label={l('Account directory','Список аккаунтов','ספר חשבונות')}><table className="admin-data-table admin-account-table">
        <thead><tr>
          <th scope="col">{l('Name', 'Имя', 'שם')}</th><th scope="col">{l('Username', 'Логин', 'שם משתמש')}</th>
          <th scope="col">{l('Role', 'Роль', 'תפקיד')}</th><th scope="col">{l('Desk access', 'Доступ к дескам', 'גישה לצוותים')}</th>
          <th scope="col">{l('Sign-in', 'Вход', 'כניסה')}</th><th scope="col">{l('Actions', 'Действия', 'פעולות')}</th>
        </tr></thead>
        <tbody>{visible.map(row => {
          const account=row.appRole==='owner'&&['Владелец','Owner','Власник'].includes(row.name)?{...row,name:role('owner')}:row
          return <tr key={account.id}>
            <th scope="row"><span className="admin-account-name"><span className="admin-avatar" aria-hidden="true">{account.name.slice(0, 2).toUpperCase()}</span>{account.name}</span>
              {account.editable&&<button type="button" className="admin-account-check" aria-haspopup="dialog"
                aria-label={l('Check sign-in','Проверить вход','בדיקת כניסה')+' · '+account.name}
                onClick={()=>{setNotice('');setDiagnosing(account)}}>
                {l('Check sign-in','Проверить вход','בדיקת כניסה')}</button>}
            </th>
            <td><bdi className="admin-mono">{account.login || '—'}</bdi></td>
            <td><span className="admin-pill">{role(account.appRole)}</span></td>
            <td>{account.projectIds.map(id => deskNames.get(id)).filter(Boolean).join(', ') ||
              (['owner', 'admin'].includes(account.appRole) ? l('All desks', 'Все дески', 'כל הצוותים') : '—')}</td>
            <td><span className="admin-pill" data-tone={account.status === 'active' ? 'good' : account.status === 'revoked' ? 'bad' : 'warn'}>
              {account.status === 'active' ? l('Active', 'Разрешён', 'פעיל') : account.status === 'revoked' ? l('Blocked', 'Заблокирован', 'חסום') : l('Pending', 'Ожидает входа', 'בהמתנה')}
            </span></td>
            <td><div className="admin-inline-actions">
              {account.editable ? <button type="button" className="lr-secondary admin-icon-action"
                aria-label={l('Edit '+account.name, 'Редактировать '+account.name, 'עריכת '+account.name)}
                title={l('Edit account', 'Редактировать аккаунт', 'עריכת חשבון')}
                onClick={() => { setNotice(''); setEditing(account) }}><UserRoundPen size={17}/></button>
                : <span className="admin-locked" title={l('Protected account', 'Защищённый аккаунт', 'חשבון מוגן')}><Shield size={16} aria-hidden="true"/></span>}
              {account.login && account.status !== 'revoked' && <a href="/crm?staffLogin=1" target="_blank" rel="noopener noreferrer"
                className="lr-secondary admin-icon-action" aria-label={l('Sign-in page for '+account.name, 'Страница входа для '+account.name, 'דף הכניסה של '+account.name)}
                title={l('Open sign-in page', 'Открыть страницу входа', 'פתיחת דף כניסה')}><ExternalLink size={16}/></a>}
            </div></td>
          </tr>
        })}</tbody>
      </table></div>
      {!visible.length && !suggestions.length && <p className="admin-empty">{l('No accounts match these filters.', 'По этим фильтрам аккаунтов нет.', 'לא נמצאו חשבונות התואמים למסננים.')}</p>}
    </div>}
    {data&&diagnosing&&<SigninDetails key={diagnosing.id} account={diagnosing} apiClient={apiClient} desks={data.desks}
      onClose={()=>setDiagnosing(null)} onEdit={()=>{setDiagnosing(null);setEditing(diagnosing)}}/>}
    {data && editing && <AccountEditor key={editing === 'new' ? 'new' : editing.id} apiClient={apiClient} desks={data.desks} canAssignAdmin={data.canAssignAdmin}
      account={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSave={account => {
        setData(current => current && { ...current, accounts: [
          ...current.accounts.filter(item => item.id !== account.id), account,
        ].sort((a, b) => a.appRole === 'owner' ? -1 : b.appRole === 'owner' ? 1 : a.name.localeCompare(b.name)) })
        setEditing(null)
        setNotice(l('Account saved.', 'Аккаунт сохранён.', 'החשבון נשמר.'))
      }}/>}
  </section>
}

function AccountEditor({ account, desks, apiClient, onClose, onSave, canAssignAdmin }: {
  account?: AdminAccount; desks: AdminDeskOption[]; canAssignAdmin:boolean
  apiClient: Api; onClose: () => void; onSave: (account: AdminAccount) => void
}) {
  const { label: l, t, role } = useLabels()
  const [appRole, setRole] = useState(account?.appRole ?? 'manager')
  const [projects, setProjects] = useState(account?.projectIds ?? [])
  const [showPassword, setShowPassword] = useState(false)
  const [password, setPassword] = useState('')
  const [generated, setGenerated] = useState(false)
  function generatePassword() {
    const bytes = crypto.getRandomValues(new Uint8Array(18))
    setPassword(btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_'))
    setGenerated(true)
  }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const modal=dialog.current!
    modal.showModal()
    return ()=>modal.close()
  }, [])
  const deskAccess = ['affiliate', 'manager', 'worker', 'sales_head', 'affiliate_manager', 'buying_head','supervisor','desk_supervisor','shift_lead'].includes(appRole)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const reply = await apiClient<{ account: AdminAccount }>(adminAccountPath + (account ? '/'+account.id : ''), {
        method: account ? 'PUT' : 'POST',
        ...jsonBody({ name: form.get('name'), login: String(form.get('login')||'').trim() || null, appRole,
          projectIds: deskAccess ? projects : [], blocked: form.has('blocked'), revision: account?.revision,
          ...(password ? { password } : {}) }),
      })
      onSave(reply.account)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }
  return <dialog className="admin-account-editor" ref={dialog} aria-labelledby="admin-account-editor-title" onCancel={event => {
    event.preventDefault()
    if (!busy) onClose()
  }}>
    <header><h2 id="admin-account-editor-title">{account ? l('Edit account', 'Редактировать аккаунт', 'עריכת חשבון') : l('New account', 'Новый аккаунт', 'חשבון חדש')}</h2>
      <button type="button" className="lr-secondary admin-icon-action" onClick={onClose} disabled={busy} aria-label={l('Close', 'Закрыть', 'סגירה')}><X size={19}/></button>
    </header>
    <form onSubmit={submit}>
      <div className="admin-editor-grid">
        <label>{l('Name', 'Имя', 'שם')}<input name="name" defaultValue={account?.name} required maxLength={120}/></label>
        <label>{l('Username', 'Логин', 'שם משתמש')}<input name="login" defaultValue={account?.login ?? ''} required={!account || Boolean(account.login)}
          minLength={3} maxLength={100} pattern="[A-Za-z0-9._+@\-]+" dir="ltr" autoComplete="off" autoCapitalize="none" spellCheck={false}/></label>
      </div>
      <div className="admin-editor-grid">
        <div className="admin-editor-field"><label htmlFor="admin-set-password">{account ? l('New password', 'Новый пароль', 'סיסמה חדשה') : l('Password', 'Пароль', 'סיסמה')}</label>
          <div className="admin-password-field"><input id="admin-set-password" name="password" value={password} onChange={event=>{setPassword(event.target.value);setGenerated(false)}} type={showPassword ? 'text' : 'password'}
            required={!account} minLength={12} maxLength={128} dir="ltr" autoComplete="new-password" autoCapitalize="none" spellCheck={false}/>
          <button type="button" className="admin-icon-action" aria-controls="admin-set-password" aria-label={t(showPassword ? 'Скрыть пароль' : 'Показать пароль')}
            onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
          <button type="button" className="admin-icon-action" aria-controls="admin-set-password"
            aria-label={l('Generate password','Сгенерировать пароль','יצירת סיסמה')} title={l('Generate password','Сгенерировать пароль','יצירת סיסמה')}
            disabled={busy} onClick={generatePassword}><WandSparkles size={18} aria-hidden="true"/></button></div>
          {generated && <small role="status">{l('Password generated.','Пароль сгенерирован.','נוצרה סיסמה.')}</small>}
          <small>{account ? l('Leave blank to keep the current password.', 'Пустое поле сохраняет текущий пароль.', 'השאירו ריק כדי לשמור את הסיסמה הנוכחית.')
            : l('Use at least 12 characters.', 'Минимум 12 символов.', 'לפחות 12 תווים.')}</small>
        </div>
        <label>{l('Role', 'Роль', 'תפקיד')}<select value={appRole} onChange={e => setRole(e.target.value)}>
          {[...new Set([...roles.filter(role=>canAssignAdmin||!['admin','buying_head','founder_assistant','devops'].includes(role)), ...(account ? [account.appRole] : [])])].map(item => <option value={item} key={item}>{role(item)}</option>)}
        </select></label>
      </div>
      {appRole==='buying_head'&&<p className="admin-editor-help">{t(buyingLeadHelp)}</p>}
      {deskAccess ? <fieldset><legend>{l('Desk access', 'Доступ к дескам', 'גישה לצוותים')}</legend><div className="admin-desk-options">
        {desks.map(desk => <label key={desk.id}><input type="checkbox" checked={projects.includes(desk.id)} onChange={e => {
          setProjects(current => e.target.checked ? [...current, desk.id] : current.filter(id => id !== desk.id))
        }}/>{desk.name}{!desk.active && <small>{l('Paused', 'На паузе', 'מושהה')}</small>}</label>)}
      </div></fieldset> : appRole === 'admin' && <p className="admin-editor-help">{l('Administrators have access to all desks.', 'Администраторы имеют доступ ко всем дескам.', 'למנהלי מערכת יש גישה לכל הצוותים.')}</p>}
      <label className="admin-block-option"><input name="blocked" type="checkbox" defaultChecked={account?.status === 'revoked'}/>
        <span>{l('Block sign-in', 'Заблокировать вход', 'חסימת כניסה')}</span>
      </label>
      {error && <Alert error>{t(error)}</Alert>}
      <footer><button className="lr-secondary" type="button" onClick={onClose} disabled={busy}>{l('Cancel', 'Отмена', 'ביטול')}</button>
        <button className="lr-primary" type="submit" disabled={busy}>{busy ? l('Saving…', 'Сохранение…', 'שמירה…') : l('Save account', 'Сохранить аккаунт', 'שמירת חשבון')}</button>
      </footer>
    </form>
  </dialog>
}
