import {useState} from 'react'
import {RefreshCw,Wallet} from 'lucide-react'
import {useI18n} from '../../i18n'
import {ui} from '../../i18n/interface'
import {words} from '../../../lib/journey'
import {formatAsset} from '../../../lib/team'
import {utcDay} from '../../../lib/utc-day'
import {State,useLoad} from '../tools'
import {currencies,digits,kinds,printer} from './model'
import {FinanceWork,CardLabel,ReportReview} from './FinanceWork'
import './ledger.css'

type Cell=number|string|null
type Report={rows:Record<string,Cell>[];more?:boolean;unavailable?:boolean}
const titles:Record<string,string>={
  summary:'Казначейство',queue:'Рахунки й оплати',limits:'Бюджети',reconcile:'Звірка',reports:'Звіти',
  journal:'Журнал',liquidity:'Ліквідність',cashflow:'Рух коштів',payables:'Черга платежів',
  published:'Опубліковані звіти про трафік',wallets:'Гаманці TRC20',flexcard:'FlexCard',movements:'Обіг TRC20',
  register:'Реєстр проводок','core-finance':'Фінансовий облік','core-budget':'Затверджені бюджети','core-growth':'Фінансовий результат',
}
const fields:Record<string,string>={
  day:'Дата',due:'Строк',kind:'Операція',state:'Статус',stage:'Етап',amount:'Сума',fee:'Комісія',
  limit:'Ліміт',used:'Використано',reserved:'Зарезервовано',free:'Доступно',start:'Від',end:'До',
  income:'Дохід',revenue:'Дохід',expense:'Витрати',payroll:'Оплата праці',fees:'Комісії',media:'Реклама',
  costs:'Загальні витрати',result:'Результат',cash:'Гроші зараз',receivable:'Нам винні',payable:'Ми винні',
  prepaid:'Передплата',transit:'У дорозі',opening:'На початок',closing:'На кінець',net:'Зміна',delta:'Зміна',
  incoming:'Надходження',outgoing:'Вибуття',accrued:'Нараховано',paid:'Сплачено',balance:'Баланс',available:'Доступно',
  currency:'Валюта',daily:'Денний ліміт',dailyUsed:'За сьогодні',lifetime:'Використано загалом',
  debit:'Дебет',credit:'Кредит',direction:'Напрямок',topup:'Поповнення',setup:'Налаштування',
}
const groups:Record<string,string[]>={
  ledger:['summary','queue','limits','reconcile','reports','journal','liquidity','cashflow'],
  wallets:['wallets','movements'],payables:['payables','register'],
  reports:['published','reports','cashflow'],
}

export default function FinanceReader({section}:{section:string}){
  return <FinanceWork section={section} overview={<Overview section={section}/>}/>
}
function Overview({section}:{section:string}){
  const {locale}=useI18n(),operations:Record<string,string>=kinds(words(locale))
  const tabs=groups[section]
  const [view,choose]=useState(tabs?.[0]??section)
  const [currency,change]=useState('USD'),[page,setPage]=useState(0)
  const current=utcDay(0).slice(0,7),[month,period]=useState(current)
  const byMonth=['register','movements','journal','reports','limits','core-finance','core-growth','cashflow','published'].includes(view)
  const ownCurrency=section==='flexcard'||section==='wallets'
  const c=view==='published'?'USD':currency
  const query=useLoad<Report>('/api/bos/finance-overview?'+new URLSearchParams({view,currency:c,month,page:String(page)}))
  const data=query.data,fmt=printer(locale,c)
  function display(key:string,value:Cell,row:Report['rows'][number]){
    if(value===null)return '—'
    if(key==='kind'&&Object.hasOwn(operations,value))return operations[String(value)]
    if(section==='wallets'&&key==='balance')return typeof row.decimals==='number'&&row.decimals>=0&&row.decimals<=30?
      formatAsset(String(value),row.decimals,String(row.currency??'')):'—'
    if(key==='amount'&&typeof value==='string')return formatAsset(value,digits(c),c)
    return typeof value==='number'?fmt(value):value
  }
  return <section className="bosfin" data-bos="finance-reader">
    <header className="bosfin-head">
      <h2><Wallet/>{ui(titles[view])} {view!=='flexcard'&&<small>{ui('Лише перегляд')}</small>}</h2>
      <div className="bosfin-actions">
        {byMonth&&<input type="month" aria-label={ui('Місяць')} min="2000-01" max={current} value={month}
          onChange={e=>{if(e.target.validity.valid&&e.target.value){period(e.target.value);setPage(0)}}}/>}
        {!ownCurrency&&(view==='published'?<bdi>USD</bdi>:<select aria-label={ui('Валюта')} value={currency}
          onChange={e=>{change(e.target.value);setPage(0)}}>{currencies.map(x=><option key={x}>{x}</option>)}</select>)}
        <button type="button" className="ym-btn" onClick={()=>query.retry()}><RefreshCw size={15}/>{ui('Оновити')}</button>
      </div>
    </header>
    {tabs&&<nav className="bosfin-tabs" aria-label="bOS Finance">{tabs.map(id=><button type="button" key={id}
      data-bf={id} aria-current={id===view?'page':undefined} onClick={()=>{choose(id);setPage(0)}}>{ui(titles[id])}</button>)}</nav>}
    <State query={query}/>
    {data&&<div className="bosfin-card" data-finance-read={view}>
      {data.unavailable?<p role="status">{ui('FlexCard недоступний')}</p>:!data.rows.length?<p>{ui(view==='flexcard'?'Немає доступних карток. Тут з’являться лише картки, які власник відкрив для фінансової команди.':'Немає даних')}</p>:
        data.rows.map((row,i)=><div className="bosfin-context" key={i} style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,125px),1fr))'}}>
          {view==='flexcard'&&typeof row.labelKey==='string'&&<CardLabel key={row.labelKey} id={row.labelKey}/>}
          {view==='published'&&typeof row.reportId==='string'&&typeof row.eventId==='string'&&
            (row.reviewed?<strong>{ui('Звірено')}</strong>:<ReportReview key={row.eventId} id={row.reportId} event={row.eventId} refresh={query.retry}/>)}
          {Object.entries(row).filter(([key])=>Object.hasOwn(fields,key)).map(([key,v])=>
            <div key={key}><small>{ui(view==='movements'&&key==='balance'?'Сума':fields[key])}</small><bdi>{display(key,v,row)}</bdi></div>)}
        </div>)}
      {(page>0||data.more)&&<div className="bosfin-actions">
        <button className="ym-btn" disabled={!page} onClick={()=>setPage(page-1)}>{ui('Назад')}</button>
        <span>{page+1}</span>
        <button className="ym-btn" disabled={!data.more||page>=999} onClick={()=>setPage(page+1)}>{ui('Далі')}</button>
      </div>}
    </div>}
  </section>
}
