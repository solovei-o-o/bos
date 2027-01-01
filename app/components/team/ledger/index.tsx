import {utcDay as day} from '../../../lib/utc-day.ts'
import {useState} from 'react'
import {ArrowDownLeft,ArrowUpRight,ChevronDown,Plus,RefreshCw,Wallet,CheckCircle2} from 'lucide-react'
import {useI18n} from '../../i18n'
import {words} from '../../../lib/journey'
import {State,refresh,useLoad} from '../tools'
import {type Book,type Draft,type Kind,type Props,kinds,stamp,printer,currencies,endpoint} from './model'
import {Entry} from './Entry'
import {Accounts,Queue,Calendar,Match} from './Queue'
import {Reports,Budgets,Journal} from './Reports'
import Liquidity from './Liquidity'
import './ledger.css'

export default function Ledger({delegated=false}:{delegated?:boolean}){
  const {locale}=useI18n(),t=words(locale)
  const options=new URL(location.href).searchParams
  const [currency,switchCurrency]=useState(()=>currencies.find(c=>options.get('currency')===c)??'USD')
  const [period,change]=useState('30'),[page,setPage]=useState(0)
  const [section,set]=useState('summary'),[interval,setIntervalView]=useState('week')
  const [draft,edit]=useState<Draft>(),[saved,notice]=useState('')
  const now=day(0)
  const [month,setMonth]=useState(now.slice(0,7))
  const [startDay,setFrom]=useState(day(-29)),[endDay,setTo]=useState(now)
  const periodView=['reports','journal','summary'].includes(section)
  const custom=periodView&&period==='range'
  const from=custom?startDay:periodView&&period==='month'?now.slice(0,7)+'-01':day(1-(Number(period)||30))
  const to=custom?endDay:now,valid=!!from&&!!to&&from<=to&&to<=now
  const query=useLoad<Book>(valid?(delegated?endpoint+'-work':endpoint)+'?'+new URLSearchParams({currency,from,to,page:String(page),month,...section==='reports'?{interval}:{}}):null,25000)
  const d=query.data,f=printer(locale,currency),date=stamp(locale),labels=kinds(t)
  const start=(v:Draft)=>{notice('');edit(v)}
  const props:Props|undefined=d?{d,t,f,date,start}:undefined
  const menu:Kind[]=[...(d?.owner?['account' as const]:[]),'invoice','bill','payroll','topup','results','transfer','import']
  const queue=(d?.orders.length??0)+(d?.invoices.length??0)
  const sections=[
    ['summary',t('Огляд','Обзор','Overview','סקירה')],
    ['queue',t('Рахунки й оплати','Счета и оплаты','Invoices & payments','חשבוניות ותשלומים')+(queue?' · '+queue:'')],
    ['limits',t('Бюджети','Бюджеты','Budgets','תקציבים')],
    ['reconcile',t('Звірка','Сверка','Reconcile','התאמה')+(d?.reconciliation.open.length?' · '+d.reconciliation.open.length:'')],
    ['reports',t('Звіти','Отчёты','Reports','דוחות')],
    ['journal',t('Журнал','Журнал','Journal','יומן')],
  ]
  const clear=()=>{setPage(0);notice('');edit(undefined)}
  const add=t('Додати операцію','Добавить операцию','New entry','פעולה חדשה')
  return <main className="bosfin" data-bos="finance">
    <header className="bosfin-head">
      <h2><Wallet/>{section==='summary'?t('Казначейство','Казначейство','Treasury','גזברות'):sections.find(([id])=>id===section)?.[1]} {d?.demo&&<small>DEMO</small>}</h2>
      <div className="bosfin-actions">
        <select value={currency} aria-label={t('Валюта','Валюта','Currency','מטבע')} onChange={e=>{clear();switchCurrency(e.target.value)}}>
          {currencies.map(c=><option key={c}>{c}</option>)}</select>
        {section==='limits'&&<input type="month" data-bf="month" aria-label={t('Місяць бюджету','Месяц бюджета','Budget month','חודש תקציב')} value={month} min="2000-01" max="2099-12"
          onChange={e=>{const v=e.target.value;if(/^20\d\d-(0[1-9]|1[0-2])$/.test(v)){clear();setMonth(v)}}}/>}
        {periodView&&<select data-bf="period" aria-label={t('Період звіту','Период отчёта','Report period','תקופת הדוח')} value={period} onChange={e=>{clear();change(e.target.value)}}>
          <option value="1">{t('Сьогодні','Сегодня','Today','היום')}</option>
          <option value="7">7 {t('днів','дней','days','ימים')}</option><option value="30">30 {t('днів','дней','days','ימים')}</option>
          <option value="month">{t('Цей місяць','Этот месяц','This month','החודש')}</option><option value="90">90 {t('днів','дней','days','ימים')}</option>
          <option value="range">{t('Обрати дати','Выбрать даты','Choose dates','בחירת תאריכים')}</option>
        </select>}
        {d?.owner&&!d.demo&&<a className="ym-btn" href={'/api/bos/finance/schema?lang='+locale}>{t('Схема таблиць','Схема таблиц','Database schema','מבנה הטבלאות')}</a>}
        <button className="ym-icon" onClick={query.retry} aria-label={t('Оновити','Обновить','Refresh','רענון')}><RefreshCw size={16}/></button>
        <label className="bosfin-new"><Plus size={16}/>{add}<ChevronDown size={16}/>
          <select disabled={!d} aria-label={add} data-bf="new" value="" onChange={e=>e.target.value&&start({kind:e.target.value as Kind})}>
            <option value="" disabled>{add}</option>
            {menu.map(k=><option key={k} value={k} disabled={(['import','topup'].includes(k)&&!d?.accounts.length)||(k==='transfer'&&(d?.accounts.length??0)<2)}>{labels[k]}</option>)}
          </select></label>
      </div>
    </header>
    <nav className="bosfin-tabs" aria-label="bOS Finance">{sections.map(([v,label])=><button data-bf={v} key={v} aria-current={section===v?'page':undefined} onClick={()=>{clear();set(v)}}>{label}</button>)}</nav>
    {custom&&<div className="bosfin-actions bosfin-period">
      <label>{t('Від','С','From','מתאריך')} <input type="date" data-bf="from" min="2000-01-01" max={now} value={startDay} onChange={e=>{clear();setFrom(e.target.value)}}/></label>
      <label>{t('До','По','To','עד תאריך')} <input type="date" data-bf="to" min={startDay||'2000-01-01'} max={now} value={endDay} onChange={e=>{clear();setTo(e.target.value)}}/></label>
      <small>UTC</small>
      {!valid&&<small role="alert">{t('Перевірте межі періоду','Проверьте даты','Check the dates','בדקו את התאריכים')}</small>}
    </div>}
    {saved&&<div className="bosfin-note bosfin-pos" role="status"><CheckCircle2/>{saved}</div>}
    <State query={query}/>
    {d&&props&&<>
      {d.closed&&<p className="bosfin-note">{t('Заблоковано по','Заблокировано по','Locked through','נעול עד')} {d.closed}</p>}
      {section==='summary'&&<>
        <div className="bosfin-stats">
          <button onClick={()=>set('reconcile')}><small><Wallet/>{t('Гроші зараз','Деньги сейчас','Cash now','יתרה כעת')}</small><bdi>{f(d.balance.cash)}</bdi></button>
          <button onClick={()=>set('queue')}><small><ArrowDownLeft/>{t('Нам винні','Нам должны','Receivables','חייבים')}</small><bdi>{f(d.balance.receivable)}</bdi></button>
          <button onClick={()=>set('queue')}><small><ArrowUpRight/>{t('Ми винні','Мы должны','Payables','זכאים')}</small><bdi>{f(d.balance.payable)}</bdi></button>
          <button onClick={()=>set('reports')}><small>{t('Результат за період','Результат за период','Period result','תוצאת התקופה')}</small><bdi className={d.profit.result<0?'bosfin-neg':d.profit.result>0?'bosfin-pos':''}>{f(d.profit.result)}</bdi></button>
        </div>
        {!d.accounts.length&&<Accounts {...props}/>}
        <Liquidity {...props} key={currency}/>
        <div className="bosfin-pair">
          <Calendar {...props}/>
          <section className="bosfin-card"><h3>{t('Рекламні кошти','Рекламные средства','Ad funding','תקציבי פרסום')}</h3>
            {[[t('У дорозі','В пути','In transit','בדרך'),f(d.balance.transit)],
            [t('На рекламних балансах','На рекламных балансах','Ad balance','יתרת פרסום'),f(d.balance.prepaid)],
            [t('Витрати за період','Расходы за период','Period spend','הוצאות לתקופה'),f(d.profit.media)],
            ['Media CPA',f(d.kpis.mediaCPA)],['Full cost CPA',f(d.kpis.fullCPA)]].map(([label,num])=><div key={label} className="bosfin-line"><span>{label}</span><bdi>{num}</bdi></div>)}
            <button className="ym-btn" onClick={()=>set('queue')}>{sections[1][1]}<ArrowUpRight size={16}/></button></section>
        </div>
      </>}
      {section==='queue'&&<Queue {...props}/>}
      {section==='limits'&&<Budgets {...props}/>}
      {section==='reconcile'&&<Match {...props}/>}
      {section==='reports'&&<Reports {...props} interval={interval} choose={setIntervalView}/>}
      {section==='journal'&&<Journal {...props} setPage={setPage}/>}
      {draft&&<Entry {...props} draft={draft} close={()=>edit(undefined)} done={()=>{
        edit(undefined);notice(draft.kind==='reschedule'?t('Нову дату передано на погодження. У прогнозі поки діє попередня.','Новая дата на согласовании. В прогнозе пока действует прежняя.','New date pending review. The forecast still uses the previous date.','המועד החדש ממתין לאישור. התחזית עדיין מבוססת על המועד הקודם.'):t('Запис додано. Core оновлено.','Запись добавлена. Core обновлён.','Entry saved. Core updated.','הרישום נשמר. Core עודכן.'))
        if(draft.kind==='reschedule'||draft.kind==='topup'||draft.kind==='invoice'||draft.kind==='bill'||draft.kind==='payroll'||draft.kind==='transfer')set('queue')
        if(draft.kind==='import'||draft.kind==='account')set('reconcile')
        setPage(0);refresh()
      }}/>}
    </>}
  </main>
}
