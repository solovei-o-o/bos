'use client';
import {useLivePanel} from './live-panel';
import {registerLanguages} from '../i18n/uk.ts'
import {useState} from 'react';
import {useI18n,localeFormat} from '../i18n';
import {financeCurrencies} from './finance-types';

type Row={id:string;day:string;posted:string;channelTitle:string;buyer:string;currency:string;reference:string;delta:number;running:number;current:number};
type History={rows:Row[];more:boolean;decisions:{id:string;updated:string;state:string}[]|null};
const labels=registerLanguages({
  ru:['История рекламных счетов','Остатки по журналу CRM. Фактический остаток кабинета требует сверки.','Баер, канал, дата или референс','Все валюты','Все движения','Пополнение','Списание','Дата','Вид движения','Баер / канал','Референс','Сумма','После операции','Сейчас по CRM','Записей нет','Решения владельца по проводкам','Назад','Далее','Загрузка…','Не удалось загрузить историю','Обновить'],
  en:['Advertising account history','Balances follow the CRM ledger. Verify the provider balance separately.','Buyer, channel, date or reference','All currencies','All movements','Credit','Debit','Date','Movement','Buyer / channel','Reference','Amount','After movement','Current CRM balance','No entries','Owner booking decisions','Back','Next','Loading…','Could not load history','Refresh'],
  he:['היסטוריית חשבונות פרסום','היתרות לפי יומן ה־CRM. יתרת הספק דורשת התאמה.','קניין, ערוץ, תאריך או אסמכתה','כל המטבעות','כל התנועות','זיכוי','חיוב','תאריך','סוג תנועה','קניין / ערוץ','אסמכתה','סכום','לאחר הפעולה','יתרה נוכחית ב־CRM','אין רשומות','החלטות הבעלים','הקודם','הבא','בטעינה…','טעינת ההיסטוריה נכשלה','רענון']
});
export function AdHistory(){
  const {locale}=useI18n(),t=labels[locale];
  const [page,setPage]=useState(1),[search,setSearch]=useState(''),[currency,setCurrency]=useState(''),[kind,setKind]=useState(''),[tick,setTick]=useState(0);
  const params=new URLSearchParams({page:String(page),search})
  if(currency)params.set('currency',currency)
  if(kind)params.set('kind',kind)
  const {data,error}=useLivePanel<History>('/api/core/finance/ad-history?'+params,{version:tick,poll:0})
  const amount=(n:number,c:string)=>new Intl.NumberFormat(localeFormat(locale),{style:'currency',currency:c,currencyDisplay:'code'}).format(n/100);
  return <section><h3>{t[0]}</h3><p>{t[1]}</p><div className="money-controls">
    <input aria-label={t[2]} placeholder={t[2]} maxLength={160} value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/>
    <select aria-label={t[3]} value={currency} onChange={e=>{setCurrency(e.target.value);setPage(1);}}><option value="">{t[3]}</option>{financeCurrencies.map(c=><option key={c}>{c}</option>)}</select>
    <select aria-label={t[4]} value={kind} onChange={e=>{setKind(e.target.value);setPage(1);}}><option value="">{t[4]}</option><option value="credit">{t[5]}</option><option value="debit">{t[6]}</option></select>
    <button onClick={()=>setTick(n=>n+1)}>{t[20]}</button></div>
    {error?<p role="alert">{t[19]}</p>:!data?<p>{t[18]}</p>:<>
    {data.rows.length?<div className="money-table-scroll" role="region" aria-label={t[0]} tabIndex={0}><table><thead><tr>{t.slice(7,14).map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
    {data.rows.map(r=><tr key={r.id}><td>{r.day}</td><td>{t[r.delta>0?5:6]}</td><td>{r.buyer} · {r.channelTitle}</td><td>{r.reference}</td><td>{amount(r.delta,r.currency)}</td><td>{amount(r.running,r.currency)}</td><td>{amount(r.current,r.currency)}</td></tr>)}</tbody></table></div>:<p>{t[14]}</p>}
    {!!data.decisions?.length&&<details><summary>{t[15]}</summary><ul>{data.decisions.map(d=><li key={d.id}><a href={'/core?tab=chat&decision='+encodeURIComponent(d.id)}>{d.updated.slice(0,10)} · {d.id}</a> · {d.state}</li>)}</ul></details>}
    {(page>1||data.more)&&<nav><button disabled={page===1} onClick={()=>setPage(n=>n-1)}>{t[16]}</button> {page} <button disabled={!data.more} onClick={()=>setPage(n=>n+1)}>{t[17]}</button></nav>}</>}
  </section>;
}
