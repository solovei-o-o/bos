'use client'

import {ArrowUpRight, Check, Copy, RefreshCw, ShieldCheck} from 'lucide-react'
import {useState} from 'react'
import {buyingPath} from '../../lib/buying'
import type {ZapCheck} from '../../lib/buyer-zapier'
import {words} from '../../lib/journey'
import {useBuyerPath} from '../buying/buyer-access'
import {useI18n} from '../i18n'
import {localeFormat} from '../i18n/core'
import {useLoad} from '../team/tools'
import './primary-tools.css'

type CheckRow=Pick<ZapCheck,'id'|'project'|'title'|'lastLiveAt'|'approval'>
const validOrigin=(value?:string)=>!!value&&/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(value)

function RecentForms(){
  const t=words(useI18n().locale)
  const path=useBuyerPath(buyingPath+'/zapier')
  const q=useLoad<{checks:CheckRow[]}>(path,90000)
  const forms=q.data?.checks
  const label=t('Остання заявка з форми','Последняя заявка из формы','Last live submission','הפנייה האחרונה מהטופס')
  return <section className="bp-forms">
    <header><h3>{label}</h3><button type="button" onClick={q.retry}>
      <RefreshCw size={15}/>{t('Оновити','Обновить','Refresh','רענון')}</button></header>
    {q.error&&<p role="alert">{q.error}</p>}
    {!forms&&!q.error&&<p role="status">{t('Перевіряю форми…','Проверяю формы…','Checking forms…','בודק טפסים…')}</p>}
    {forms?.length===0&&<p>{t('Немає прив’язаних форм.','Нет подключённых форм.','No forms connected.','אין טפסים מחוברים.')}</p>}
    {forms?.map(f=><div key={f.id}>
      <span><bdi>{f.title}</bdi><small><bdi>{f.project}</bdi>
        {f.approval==='paused'&&' · '+t('На паузі','На паузе','Paused','בהשהיה')}</small></span>
      {f.lastLiveAt&&Number.isFinite(Date.parse(f.lastLiveAt))?<time dateTime={f.lastLiveAt}>
        {new Date(f.lastLiveAt).toLocaleString(localeFormat(),{dateStyle:'medium',timeStyle:'short'})}
      </time>:<span>{t('Ще немає заявок','Заявок пока нет','No live submissions yet','טרם התקבלו פניות')}</span>}
    </div>)}
  </section>
}

// Only fixed sections on the authenticated record source. Never append
// a tab id, query string, intake key, lead id or any authentication data.
export function PrimaryTools({origin,mode}:{origin?:string;mode:'admin'|'buyer'|'calls'|'numbers'}){
  const t=words(useI18n().locale)
  const [copied,copy]=useState('')
  const href=validOrigin(origin)?origin+({admin:'/admin?tab=integrations',buyer:'/buyer?view=zapier',calls:'/manager?tab=calls',numbers:'/admin?tab=telephony'})[mode]:''
  const phone=mode==='calls'||mode==='numbers'
  const link=mode==='buyer'?t('Налаштувати Zapier','Настроить Zapier','Configure Zapier','הגדרות Zapier'):
    mode==='calls'?t('Відкрити дзвінки','Открыть звонки','Open calls','פתיחת שיחות'):
    mode==='numbers'?t('Керувати лініями','Управлять линиями','Manage lines','ניהול קווים'):
    t('Керувати інтеграціями','Управлять интеграциями','Manage integrations','ניהול חיבורים')
  const clipboard=t('Скопіювати посилання','Скопировать ссылку','Copy link','העתקת קישור')
  return <aside className="bp-origin" data-primary={mode}>
    <header><ShieldCheck size={18}/><strong>{phone?t('Робоча телефонія','Рабочая телефония','Live phone service','שירות הטלפוניה הפעיל'):
      t('Приймання заявок','Приём заявок','Live lead intake','קבלת פניות')}</strong></header>
    <p>{phone?t('Лінії й історія дзвінків синхронізуються. Щоб подзвонити або змінити лінію, відкрийте джерело.',
      'Линии и история звонков синхронизируются. Для звонков и изменения линий откройте источник.',
      'Lines and call history sync here. Open the source to call or change a line.',
      'הקווים והיסטוריית השיחות מסתנכרנים כאן. לביצוע שיחה או שינוי קו עברו למקור.'):
      t('Заявки надходять в основну CRM. Там можна змінювати форми, ключі й вебхуки. Система може попросити увійти ще раз.',
      'Заявки поступают в основную CRM. Там можно менять формы, ключи и вебхуки. Может потребоваться вход.',
      'Leads go to the primary CRM. Manage forms, keys and webhooks there. You may need to sign in.',
      'הפניות מתקבלות במערכת הראשית. שם מנהלים את הטפסים, המפתחות והחיבורים. ייתכן שתידרש כניסה נוספת.')}</p>
    {href?<><nav><a href={href} target="_blank" rel="noreferrer noopener">{link}<ArrowUpRight size={17}/></a>
      {typeof navigator!=='undefined'&&navigator.clipboard&&<button type="button" onClick={async()=>{
        try{await navigator.clipboard.writeText(href);copy(href)}catch{copy('failed')}
      }}>{copied===href?<Check size={15}/>:<Copy size={15}/>}{copied===href?t('Скопійовано','Скопировано','Copied','הועתק'):clipboard}</button>}</nav>
      <bdi dir="ltr">{copied==='failed'?href:origin}</bdi></>:
      <p role="alert">{t('Оновіть сторінку, щоб отримати адресу.','Обновите страницу, чтобы получить адрес.','Refresh to get the source address.','רעננו כדי לקבל את כתובת המקור.')}</p>}
    {mode==='buyer'&&<RecentForms/>}
  </aside>
}
