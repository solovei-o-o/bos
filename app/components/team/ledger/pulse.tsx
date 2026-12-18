import {useState} from 'react'
import {ArrowUpRight,ChartNoAxesCombined} from 'lucide-react'
import {useI18n} from '../../i18n'
import {words} from '../../../lib/journey'
import {useLoad} from '../tools'
import {currencies,endpoint,printer,portal,stamp,type Pulse,type Efficiency} from './model'
import './pulse.css'

export function CoreFinance({items,open}:{items?:Pulse[];open:(href:string)=>unknown}){
  const {locale}=useI18n(),t=words(locale)
  return <section className="bosfin-pulse" data-bos="finance-pulse">
    <div><h3><ChartNoAxesCombined size={18}/> bOS Finance</h3>
      <button type="button" className="ym-link" onClick={()=>open(portal)}>{t('Відкрити','Открыть','Open','פתיחה')} <ArrowUpRight size={16}/></button></div>
    {items?.length?items.map(row=>{
      const f=printer(locale,row.currency)
      return <button type="button" className="bosfin-pulse-row" key={row.currency} onClick={()=>open(portal+'&currency='+row.currency)}>
        <span><small>{t('Гроші на рахунках','На счетах','Cash on hand','יתרה בחשבונות')}</small><bdi>{f(row.cash)} {row.currency}</bdi></span>
        <span><small>{t('Нам винні','Нам должны','Receivables','חייבים')}</small><bdi>{f(row.receivable)}</bdi></span>
        <span><small>{t('Ми винні','Мы должны','Payables','זכאים')}</small><bdi>{f(row.payable)}</bdi></span>
        <span><small>{t('На погодженні','На согласовании','For review','לאישור')}</small>{row.pending}</span>
        {row.shortfall&&<strong>{t('Ризик нестачі','Риск дефицита','Projected shortfall','גירעון צפוי')} · {stamp(locale)(row.shortfall.date)} · <bdi>{f(row.shortfall.amount)} {row.currency}</bdi></strong>}
      </button>
    }):<p>{t('Додайте перший рахунок і початковий залишок.','Добавьте первый счёт и начальный остаток.','Add an account and its opening balance.','הוסיפו חשבון ויתרת פתיחה.')}</p>}
  </section>
}
export function BuyerFinance(){
  const {locale}=useI18n(),t=words(locale)
  const [currency,pick]=useState('USD'),[period,select]=useState('30')
  const now=new Date().toISOString().slice(0,10)
  const from=period==='month'?now.slice(0,7)+'-01':new Date(Date.parse(now)-(Number(period)-1)*86400000).toISOString().slice(0,10)
  const query=useLoad<Efficiency&{currency:string;from:string}>(endpoint+'?'+new URLSearchParams({mine:'1',currency,from}),30000)
  const x=query.data,f=printer(locale,currency)
  if(query.error)return null
  return <div className="bosfin-pulse" data-bf="personal"><div><h3>bOS Finance · {t('Мій трафік','Мой трафик','My traffic','התנועה שלי')}</h3>
    <div className="bosfin-personal">
      <select aria-label={t('Валюта','Валюта','Currency','מטבע')} value={currency} onChange={e=>pick(e.target.value)}>{currencies.map(c=><option key={c}>{c}</option>)}</select>
      <select aria-label={t('Період','Период','Period','תקופה')} value={period} data-bf="scope" onChange={e=>select(e.target.value)}>
        <option value="1">{t('Сьогодні','Сегодня','Today','היום')}</option>
        <option value="7">{t('7 днів','7 дней','7 days','7 ימים')}</option>
        <option value="30">{t('30 днів','30 дней','30 days','30 ימים')}</option>
        <option value="month">{t('Цей місяць','Этот месяц','This month','החודש')}</option>
      </select>
    </div>
    {x&&x.currency===currency&&x.from===from&&<bdi>{f(x.media)} {currency} · {x.ftd} FTD · Media CPA {f(x.mediaCPA)}</bdi>}
    </div></div>
}
