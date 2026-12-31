'use client'
import {AccessKeys} from './access-keys'
import {useI18n} from '../i18n'
import {words} from '../../lib/journey'
import {useEffect,useRef,useState} from 'react'
import {BadgeCheck,ChevronRight,KeyRound,Link2,LockKeyhole,Unlink2} from 'lucide-react'
import type {AccountInfo} from '../../server/team/external-accounts'
import {ui} from '../i18n/interface'
import {canNavigate,Modal,send,signIn,State,team,useAction,useLoad} from './tools'

type Account=AccountInfo['providers'][number]
const service=(p:Account['provider'])=>p==='google'?'Google':'ChatGPT'
function accountNote(p:Account,canVerify:boolean){
  if(p.active)return ui('Цей сеанс')
  if(p.protected)return ui('Захищений вхід власника')
  if(!p.email)return ui('Адміністратор має вказати адресу входу.')
  if(!canVerify)return ui('Відкрийте робочий домен, щоб керувати входом.')
  if(!p.configured&&!p.linked)return ui('Потрібне налаштування сервісу')
  return ''
}
const grants:Record<string,string>={docs:'Google Docs',mirror:'Google · Workspace',mail:'Пошта',calendar:'Календар',directory:'Каталог Google'}
const endpoint=team+'identity'
export function LinkedAccounts({supervisor=false}:{supervisor?:boolean}){
  const w=words(useI18n().locale)
  const accounts=useLoad<AccountInfo>(endpoint,20000)
  const action=useAction(),[confirm,setConfirm]=useState<Account>()
  const data=accounts.data
  const ready=!!data
  const top=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if(!ready||supervisor)return
    const q=new URL(location.href).searchParams
    if(q.get('pane')!=='links'&&!q.has('connect')&&!q.has('linked')&&!q.has('removed'))return
    const panel=top.current?.closest<HTMLElement>('.ax-connections')
    panel?.focus({preventScroll:true})
    panel?.scrollIntoView({block:'nearest'})
  },[ready,supervisor])
  const params=new URL(location.href).searchParams
  const linked=data?.providers.find(p=>p.provider===params.get('linked')&&p.linked)
  const removed=data?.providers.find(p=>p.provider===params.get('removed')&&!p.linked)
  function unlink(p:Account){
    void action.run(async()=>{
      await send(endpoint,{action:'unlink',provider:p.provider,version:p.version})
      // Refresh session capabilities too, e.g. Dot or Google tools.
      window.location.replace((supervisor?'/supervisor?account=1':'/crm?view=profile')+'&removed='+p.provider)
    })
  }
  if(document.documentElement.dataset.bosServer==='1')return <div className="ax-links" ref={top}>
    <div className="ax-service" data-linked="true"><div className="ax-service-top"><BadgeCheck size={18}/>ChatGPT · Sites</div>
      <p>{w('Вхід через ChatGPT. Права визначає власник у розділі «Команда».','Вход через ChatGPT. Права назначает владелец в разделе «Команда».','Signed in with ChatGPT. Your owner manages permissions in Team.','הכניסה מתבצעת דרך ChatGPT. הבעלים מגדיר הרשאות בצוות.')}</p>
    </div>
    <a className="ym-link" href="/crm?view=docs">Google Docs</a>
    <a className="ym-link" href="/crm?view=calendar">Google Calendar · iCloud</a>
    <a className="ym-link" href="/crm?view=mail">Gmail</a>
  </div>
  return <div className="ax-links" ref={top}>
    <p>{w('Один профіль для всіх способів входу. Права на пошту, календар і каталог Google надаються окремо.',
      'Один профиль для всех способов входа. Права на почту, календарь и каталог Google выдаются отдельно.',
      'All sign-in methods share your profile. Grant access to Google mail, calendar and directory separately.',
      'כל שיטות הכניסה משתמשות באותו פרופיל. הרשאות לדואר, ליומן ולמדריך הארגון של Google ניתנות בנפרד.')}</p>
    {params.get('connect')==='denied'&&<p className="ym-warning" role="alert">{ui('Акаунт не підтверджено. Виберіть адресу свого профілю та повторіть спробу.')}</p>}
    {(linked||removed)&&<p className="ym-success" role="status">{service((linked??removed)!.provider)} · {ui(linked?'Акаунт під’єднано':'Акаунт від’єднано')}</p>}
    <State query={accounts}/>
    {!confirm&&action.feedback}
    {data?.providers.map(p=>{
      const pending=p.provider==='google'&&!p.linked?data.googleRequest:undefined
      const title=service(p.provider),note=pending?null:accountNote(p,data.canVerify)
      return <div className="ax-service" key={p.provider} data-provider={p.provider} data-linked={p.linked}>
        <div className="ax-service-top"><span className="ax-letter" aria-hidden="true">{p.provider==='google'?'G':<KeyRound size={20}/>}</span>
          <div><bdi>{title}</bdi>{p.email&&<small><bdi>{p.email}</bdi></small>}</div>
        </div>
        <div className="ax-link-state">{p.linked?<><BadgeCheck size={15}/>{ui('Під’єднано')}</>:<><Link2 size={15}/>{ui('Не під’єднано')}</>}</div>
        {p.grants.length>0&&<small>{p.grants.map(name=>ui(grants[name]??name)).join(' · ')}</small>}
        {pending?.id&&<div className="ym-stack">
          <bdi>{pending.email}</bdi>
          <small role="status">{w('Google підтвердив адресу. Очікуємо на погодження власника до','Google подтвердил адрес. Ждём подтверждения владельца до','Address verified. Waiting for the owner to approve by','הכתובת אומתה. נדרש אישור הבעלים עד')} {new Date(pending.expires!).toLocaleString()}</small>
          <button className="ym-link" disabled={action.busy} onClick={()=>void action.run(async()=>{
            await send(team+'google-requests',{action:'cancel',id:pending.id});accounts.revalidate()
          })}>{w('Скасувати запит','Отменить запрос','Withdraw request','ביטול בקשה')}</button>
        </div>}
        {pending&&!pending.id&&<>
          <small>{w('Підтвердьте робочу адресу в Google. Власник побачить запит на прив’язку до цього профілю.',
            'Подтвердите рабочий адрес в Google. Владелец получит запрос на привязку к профилю.',
            'Verify your work address in Google. The owner can then approve it for this profile.',
            'אמתו את כתובת העבודה ב־Google. לאחר מכן הבעלים יוכלו לאשר אותה לפרופיל הזה.')}</small>
          <button className="ym-btn" disabled={action.busy} onClick={()=>{if(canNavigate())void action.run(()=>signIn('google','link'))}}>
            {w('Підтвердити через Google','Подтвердить через Google','Verify with Google','אימות דרך Google')}<ChevronRight size={16}/>
          </button>
        </>}
        {note&&<small className="ax-protected"><LockKeyhole size={14}/>{note}</small>}
        {p.canUnlink&&<button className="ym-link" disabled={action.busy} aria-label={ui('Від’єднати')+' '+title} onClick={()=>{action.clear();setConfirm(p)}}>
          <Unlink2 size={14}/>{ui('Від’єднати')}</button>}
        {!p.linked&&p.configured&&p.email&&data.canVerify&&<button className="ym-btn" disabled={action.busy} onClick={()=>{
          if(canNavigate())void action.run(()=>signIn(p.provider,'link'))
        }}>{ui('Прив’язати')} {title}<ChevronRight size={16}/></button>}
      </div>
    })}
    <AccessKeys/>
    {confirm&&<Modal title={ui('Від’єднати')+' '+service(confirm.provider)+'?'} busy={action.busy} onClose={()=>{action.clear();setConfirm(undefined)}}>
      <div className="ym-stack ax-confirm">
        <bdi>{confirm.email}</bdi>
        <p>{ui(confirm.provider==='google'?'Сеанси Workspace bOS з входом через Google завершаться. Доступ простору до пошти, календаря й каталогу буде вимкнено.':'Сеанси Workspace bOS з входом через ChatGPT завершаться. Для роботи з асистентом через ChatGPT потрібно повторно підтвердити прив’язку.')}</p>
        <p>{ui('Ваш робочий профіль, завдання й досвід міньйона збережуться.')}</p>
        {action.feedback}
        <div className="ym-row ym-end">
          <button className="ym-btn" disabled={action.busy} onClick={()=>{action.clear();setConfirm(undefined)}}>{ui('Скасувати')}</button>
          <button className="ym-btn ax-danger" disabled={action.busy} onClick={()=>unlink(confirm)}>{ui('Від’єднати')}</button>
        </div>
      </div>
    </Modal>}
  </div>
}
