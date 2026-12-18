'use client'
import {useState} from 'react'
import {OwnerQueue} from './owner-queue'
import {Activity,ClipboardCheck,Inbox,ListChecks,RefreshCw,Search} from 'lucide-react'
import {assistantPath} from '../../lib/assistant'
import {ownerIndex} from '../../lib/owner-actions'
import type {control} from '../../server/team/owner'
import type {usage} from '../../server/team/usage'
import {words} from '../../lib/journey'
import {currentLocale,localeFormat} from '../i18n/core'
import {ui} from '../i18n/interface'
import {OwnerDecisionPanel,decisionLabel} from '../corporate/owner-decision'
import {Modal,openLink,send,State,useAction,useLoad} from './tools'
import './owner.css'

type Control=Awaited<ReturnType<typeof control>>
type Usage=Awaited<ReturnType<typeof usage>>
const k=assistantPath+'?operation=owner'
const when=(s:string)=>new Date(s).toLocaleString(localeFormat(),{timeZone:'Europe/Kyiv',dateStyle:'short',timeStyle:'short'})
const number=(n:number)=>n.toLocaleString(localeFormat(),{maximumFractionDigits:1})
const tabs=[
  ['execution','execution',ListChecks],['decisions','proposals',ClipboardCheck],['usage','engine',Activity],['queue','requests',Inbox],
] as const
function Metrics({rows}:{rows:Array<[string,string|number]>}){
  return <dl className="oc-metrics">{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd><bdi>{v}</bdi></dd></div>)}</dl>
}

function Overview({status}:{status:Control}){
  const t=words(currentLocale()),[pending,confirm]=useState(false)
  const {goals:g,monitoring:m}=status
  const [receipt,result]=useState<{created:number;cleared:number}>()
  const a=useAction()
  const check=async()=>{
    if(await a.run(async()=>result(await send(k,{action:'review',confirm:true})),'','saved'))confirm(false)
  }
  return <div className="ym-card ym-stack">
    <div className="ym-between ym-wrap"><h2>{t('Виконання плану','Выполнение плана','Plan progress','התקדמות התוכנית')}</h2>
      <button className="ym-link" onClick={()=>openLink('/crm?view=plan&pane=control')}>{ui('Команда')}</button>
    </div>
    <Metrics rows={[
      [t('Цілі в роботі','Цели в работе','Active goals','יעדים פעילים'),g.active],
      [t('Відкриті задачі','Открытые задачи','Open tasks','משימות פתוחות'),g.open],
      [t('Заблоковані','Заблокированы','Blocked','חסומות'),g.blocked],
      [t('Прострочені','Просрочены','Overdue','באיחור'),g.late],
    ]}/>
    <div className="ym-between ym-wrap">
      <div>
        <b>{t('Потребують перевірки','Требуют проверки','Awaiting review','ממתינות לבדיקה')} · {m.waiting}</b>
        <p>{t('Цілі без завдань','Цели без задач','Goals without tasks','יעדים ללא משימות')} · {g.gaps}</p>
        <p>{t('Контрольні задачі','Контрольные задачи','Follow-up tasks','משימות מעקב')} · {m.active}</p>
        {status.last&&<small>{t('Звіт за день','Отчёт за день','Daily snapshot','דוח יומי')} · {when(status.last.at)}</small>}
      </div>
      <div className="ym-row ym-wrap">
        <button className="ym-btn" onClick={()=>openLink('/core?tab=goals')}>{ui('Цілі')}</button>
        <button type="button" className="ym-btn ym-primary" data-check-work onClick={()=>confirm(true)}>
          <ClipboardCheck size={16}/>{t('Перевірити план','Проверить план','Review plan','בדיקת תוכנית')}</button>
      </div>
    </div>
    {receipt&&<p role="status" className="ym-success">
      {t('Створено задач','Создано задач','Follow-ups created','משימות שנוצרו')} · {receipt.created}
      {' / '}{t('Закрито','Закрыто','Closed','נסגרו')} · {receipt.cleared}</p>}
    {pending&&<Modal title={ownerIndex.execution.names[currentLocale()]} onClose={()=>confirm(false)} busy={a.busy}>
      <div className="ym-stack"><p>{t('Зберегти перший звіт за сьогодні? Якщо контроль увімкнений, система призначить задачі за виявленими проблемами та закриє усунені.',
        'Сохранить первый отчёт за сегодня? Если контроль включён, система назначит задачи по найденным проблемам и закроет устранённые.',
        'Save today’s first report? If monitoring is on, this assigns follow-ups for new issues and closes resolved ones.',
        'לשמור את הדוח היומי הראשון? אם המעקב פעיל, יוקצו משימות לבעיות חדשות וייסגרו בעיות שנפתרו.')}</p>
        {a.feedback}
        <button type="button" data-run-check className="ym-btn ym-primary" disabled={a.busy} onClick={()=>void check()}>
          {t('Провести перевірку','Провести проверку','Run review','הפעלת בדיקה')}</button>
      </div>
    </Modal>}
  </div>
}

function Decisions({status,reload}:{status:Control;reload:()=>void}){
  const t=words(currentLocale()),[id,select]=useState('')
  return <section className="ym-card ym-stack" data-private-decisions>
    <h2>{ownerIndex.proposals.names[currentLocale()]}</h2>
    {!status.decisions&&<p>{t('Сховище рішень не налаштоване.','Хранилище решений не настроено.','Decision storage isn’t configured.','מאגר ההחלטות לא הוגדר.')}</p>}
    {!status.proposals.length&&<p>{t('Рішень на перевірку немає.','Нет решений на проверку.','No proposals to review.','אין הצעות לבדיקה.')}</p>}
    {status.proposals.map(p=><div key={p.id}>
      <button type="button" className="oc-proposal ym-between" aria-expanded={id===p.id} onClick={()=>select(id===p.id?'':p.id)}>
        <b>{decisionLabel(currentLocale(),p.kind)}</b>
        <span>{p.state==='pending'?t('Очікує рішення','Ожидает решения','Awaiting review','בהמתנה'):decisionLabel(currentLocale(),p.state)}
          <small>{when(p.updated)}</small></span>
      </button>
      {p.id===id&&<OwnerDecisionPanel key={p.id} proposalId={p.id} onChange={reload}/>}
    </div>)}
  </section>
}

function Load({data:d}:{data:Usage}){
  const t=words(currentLocale()),s=d.system,r=d.totals
  const missing=t('Немає даних','Нет данных','Unavailable','אין נתונים')
  return <>
    {s&&<section className="ym-card ym-stack" data-model-load>
      <div className="ym-between ym-wrap"><h2 className="ym-row"><Activity size={19}/> {s.model}</h2>
        <small>{s.active?t('Генерує','Генерирует','Running','פעיל'):s.loaded?t('Готова','Готова','Ready','מוכן'):t('У режимі сну','В режиме сна','Sleeping','במצב שינה')}</small>
      </div>
      <Metrics rows={[
        [t('У роботі','В работе','Running','פעילות'),s.active+' / '+s.capacity],
        [t('У черзі','В очереди','Waiting','בתור'),s.queued+' / '+s.limit],
        [t('Токенів за секунду','Токенов в секунду','Tokens per second','אסימונים לשנייה'),s.last?.tps!=null?number(s.last.tps):'—'],
        [t('Пік пам’яті','Пик памяти','Peak memory','שיא זיכרון'),s.last?.peakGB!=null?number(s.last.peakGB)+' GB':'—'],
      ]}/>
      {s.last&&<small>{t('Остання генерація','Последняя генерация','Last generation','יצירה אחרונה')} · {when(s.last.at)}</small>}
    </section>}
    <section className="ym-card ym-stack" data-usage>
      <Metrics rows={[
        [t('Виклики','Запросы','Requests','בקשות'),number(r.requests)],
        [t('Вхідні токени','Входящие токены','Input tokens','אסימוני קלט'),r.metered?number(r.input):'—'],
        [t('Вихідні токени','Исходящие токены','Output tokens','אסימוני פלט'),r.metered?number(r.output):'—'],
        [t('Середній час','Среднее время','Mean latency','זמן ממוצע'),r.requests?number(r.duration/1000/r.requests)+' s':'—'],
      ]}/>
      {!!r.requests&&<small>{t('З точним обліком','С точным учётом','Metered requests','בקשות שנמדדו')} · {r.metered} / {r.requests}
        {' · '}{t('З помилкою','С ошибкой','Failed','נכשלו')} · {r.failures}</small>}
      {d.members.map((member,i)=><div className="oc-person" key={i}>
        <div><bdi>{member.person??t('Минулий профіль','Предыдущий профиль','Former profile','פרופיל קודם')}</bdi>
          <small>{member.model} · {when(member.updated)}</small></div>
        <div className="oc-numbers"><bdi>{member.metered?number(member.input+member.output):missing}</bdi>
          <small>{member.metered?('↑ '+number(member.input)+' · ↓ '+number(member.output)):member.requests}</small></div>
      </div>)}
      {!d.members.length&&<p>{t('За цей період звернень до моделі не було.','За этот период обращений к модели не было.',
        'No model calls during this period.','אין פניות למודל בפרק הזמן הזה.')}</p>}
      <small>{t('Тут враховано лише модель простору. У Mac токени приватного Codex видно у вікні CORE.',
        'Здесь учитывается только модель пространства. На Mac токены личного Codex видны в окне CORE.',
        'These totals cover the workspace model. See the CORE panel on Mac for private Codex usage.',
        'הנתונים מכסים את מודל סביבת העבודה. שימוש פרטי ב־Codex מופיע בחלונית CORE ב־Mac.')}</small>
    </section>
  </>
}
function UsagePanel(){
  const [days,period]=useState(1)
  const t=words(currentLocale())
  const report=useLoad<Usage>(assistantPath+'?operation=usage&days='+days,7000)
  return <div className="ym-stack">
    <div className="ym-between ym-wrap">
      <div className="ym-row" aria-label={ui('Період')}>
        {[1,7,30].map((n,i)=><button className="ym-btn" key={n} disabled={days===n} aria-pressed={days===n} onClick={()=>period(n)}>
          {[ui('Сьогодні'),t('7 днів','7 дней','7 days','7 ימים'),t('30 днів','30 дней','30 days','30 ימים')][i]}</button>)}
      </div>
      <button className="ym-link ym-row" type="button" onClick={report.retry}><RefreshCw size={15}/>
        {report.data?when(report.data.asOf):ui('Оновити')}</button>
    </div>
    <State query={report}/>
    {report.data&&<Load data={report.data}/>}
  </div>
}

function Management({decisions}:{decisions:boolean}){
  const report=useLoad<Control>(k,30000)
  return <><State query={report}/>
    {report.data&&(decisions?<Decisions status={report.data} reload={report.retry}/>:<Overview status={report.data}/>)}</>
}

export default function OwnerDesk(){
  const key=new URLSearchParams(location.search).get('focus')??''
  const tab=tabs.find(row=>row[0]===key)?.[0]??'execution'
  return <section className="ym-stack oc" data-owner-tab={tab}>
    <div className="ym-row ym-wrap oc-nav">{tabs.map(([id,name,Icon])=>
      <button type="button" className="ym-btn" key={id} aria-pressed={tab===id} onClick={()=>openLink('/owner?tab=dot&focus='+id)}>
        <Icon size={16}/>{ownerIndex[name].names[currentLocale()]}</button>)}
      <button type="button" className="ym-link ym-row" data-open-actions onClick={()=>window.dispatchEvent(new Event('ym:owner-actions'))}>
        <Search size={15}/>{ui('Дії власника')}</button>
    </div>
    {tab==='queue'?<OwnerQueue/>:tab==='usage'?<UsagePanel/>:<Management decisions={tab==='decisions'}/>}
  </section>
}
