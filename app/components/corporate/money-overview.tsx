'use client';
import {useLivePanel} from './live-panel';

import {registerLanguages} from '../i18n/uk.ts'
import {useId,useState} from 'react';
import {api} from '../api';
import {localeFormat,useI18n} from '../i18n';
import {financeCurrencies,type FinanceReport} from './finance-types';
import {paymentCategories,type PaymentCalendar,type PlannedPayment} from './payment-types';
import {moneyOverviewCopy} from './money-overview-copy';
import {assertMoneyCalendarComplete,moneyCalendarTotalsKey,selectedMoneyPlans,sumMoney} from './money-overview-model';
import { AdHistory } from './ad-history';
import './money-overview.css';

const onDay=(offset=0)=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
const views=['overview','payments','operations','coverage'] as const;
type View=typeof views[number];
type Plans={from:string;to:string;rows:PlannedPayment[]};

async function readCalendar(path:string,signal:AbortSignal):Promise<Plans>{
  const from=onDay(),to=new Date(Date.parse(from)+365*86400000).toISOString().slice(0,10)
  const rows:PlannedPayment[]=[],seen=new Set<string>()
  let totals:PaymentCalendar['totals']|null=null
  for(let index=1;index<=100;index++){
    const data=await api<PaymentCalendar>(path+'?'+new URLSearchParams({from,to,page:String(index)}),{signal})
    signal.throwIfAborted()
    if(totals===null)totals=data.totals
    else if(moneyCalendarTotalsKey(totals)!==moneyCalendarTotalsKey(data.totals))throw new Error('Calendar totals changed during read.')
    for(const row of data.rows){
      if(seen.has(row.id))throw new Error('Calendar changed during read.')
      seen.add(row.id)
      rows.push(row)
    }
    if(!data.more){assertMoneyCalendarComplete(rows,totals);return {from,to,rows}}
  }
  throw new Error('Calendar exceeds the complete summary limit.')
}
const readFinance=(path:string,signal:AbortSignal)=>api<FinanceReport>(path+'&to='+onDay(),{signal})

export function MoneyOverview({refreshKey=0}:{refreshKey?:number}){
  const {locale}=useI18n(),t=moneyOverviewCopy[locale],format=localeFormat(locale),id=useId();
  const [view,setView]=useState<View>(()=>typeof window!=='undefined' && new URLSearchParams(window.location.search).get('view')==='operations'?'operations':'overview'),[currency,setCurrency]=useState('USD'),[branch,setBranch]=useState('');
  const [tick,setTick]=useState(0),[page,setPage]=useState(1),[planPage,setPlanPage]=useState(1);
  const [lastKey,rememberKey]=useState(refreshKey)
  if(lastKey!==refreshKey){rememberKey(refreshKey);setPage(1);setPlanPage(1)}
  const params=new URLSearchParams({from:'1900-01-01',page:String(page)})
  if(branch)params.set('nodeId',branch)
  const version=refreshKey+'-'+tick
  const {data:report,code:reportError,readAt}=useLivePanel('/api/core/finance?'+params,{version,read:readFinance,poll:0})
  const {data:plans,code:planError}=useLivePanel('/api/core/finance/calendar',{version,read:readCalendar,poll:0})
  const money=(value:number,code=currency)=>new Intl.NumberFormat(format,{style:'currency',currency:code,currencyDisplay:'code',maximumFractionDigits:2}).format(value/100);
  const date=(value:string)=>new Intl.DateTimeFormat(format,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z'));
  const node=(value:string)=>report?.nodes.find(item=>item.id===value)?.title??value;
  const error=reportError||planError,ready=!!report&&!!plans&&!error;
  const selected=ready?selectedMoneyPlans(plans.rows,currency,branch,report.nodes):[];
  const coverage=!branch && report?.adPlanCoverage?.currency===currency ? report.adPlanCoverage : null;
  const cash=!branch && report?.ownerCashReport?.currency===currency ? report.ownerCashReport : null;
  const corporateCash = !branch && report?.corporateCash?.find(row => row.currency === currency);
  const fundingLabel = registerLanguages({
    en: ['Corporate cash ledger balance', 'Last confirmed movement'],
    ru: ['Баланс корпорации по журналу', 'Последнее подтверждённое движение'],
    he: ['יתרת התאגיד לפי היומן', 'התנועה המאושרת האחרונה'],
  })[locale];
  const cashLabels=registerLanguages({
    ru:['Движение по кошелькам компании','По сообщению владельца','Поступило','Отправлено','Изменение по этим операциям','Аванс на рекламу','Комиссия','Остаток рекламного кабинета','Источник поступления и кошельки не указаны. Фактический рекламный спенд не подтверждён.'],
    en:['Company wallet movements','Reported by the owner','Received','Sent','Net movement','Advertising advance','Fee','Advertising account balance','The funding source and wallets are unspecified. Actual advertising spend is unconfirmed.'],
    he:['תנועות בארנקי החברה','לפי דיווח הבעלים','התקבל','נשלח','שינוי נטו בתנועות אלה','מקדמה לפרסום','עמלה','יתרת חשבון הפרסום','מקור ההפקדה והארנקים לא צוינו. הוצאות הפרסום בפועל טרם אומתו.']
  })[locale];
  const coverageText=registerLanguages({
    ru:['Рекламный план','План направления','Покрыто пополнением','Осталось покрыть','Пополнение учтено на уровне направления. Распределение по проектам ожидается.'],
    en:['Advertising plan','Direction total','Covered by funding','Remaining to fund','Funding is reconciled at direction level. Project allocation is pending.'],
    he:['תוכנית הפרסום','סך התוכנית','כוסה בהפקדה','נותר למימון','המימון משויך לתחום הפרסום. השיוך לפרויקטים ממתין.']
  })[locale];
  const adRows=report?.adBalances.filter(row=>row.currency===currency)??[];
  const profit=report?.profit.rows.find(row=>row.currency===currency);
  let planned:number|null=null,ad:number|null=null,categories:{key:typeof paymentCategories[number];amount:number}[]=[],precisionError=false;
  try{
    if(ready){
      planned=sumMoney(selected.map(row=>row.amountMinor));
      ad=adRows.length?sumMoney(adRows.map(row=>row.balanceMinor)):null;
      categories=paymentCategories.map(key=>({key,amount:sumMoney(selected.filter(row=>row.category===key).map(row=>row.amountMinor))})).sort((a,b)=>b.amount-a.amount);
    }
  }catch{precisionError=true;}
  const maxCategory=Math.max(1,...categories.map(row=>row.amount)),pageSize=25;
  const currencies=Array.from(new Set([...financeCurrencies,...(report?.adBalances.map(row=>row.currency)??[]),...(plans?.rows.map(row=>row.currency)??[]),...(report?.profit.rows.map(row=>row.currency)??[])])).sort();
  const readTime=readAt?new Intl.DateTimeFormat(format,{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Kyiv'}).format(new Date(readAt)):'';
  const scopeSource=(row:FinanceReport['ledger'][number])=>report?.sources.find(source=>source.id===row.sourceId)?.name??report?.projects.find(project=>project.id===row.projectId)?.name??node(row.nodeId);
  const changeBranch=(value:string)=>{setBranch(value);setPage(1);setPlanPage(1);};
  const refresh=()=>{setPage(1);setPlanPage(1);setTick(value=>value+1);};
  return <section className="money-overview" aria-labelledby={id+'-title'}>
    <header className="money-top"><div><h2 id={id+'-title'}>{t.title}</h2><p>{t.intro}</p></div><button type="button" onClick={refresh}>{t.refresh}</button></header>
    <div className="money-controls">
      <label>{t.currency}<select value={currency} onChange={event=>{setCurrency(event.target.value);setPlanPage(1);}}>{currencies.map(value=><option key={value}>{value}</option>)}</select></label>
      <label>{t.branch}<select value={branch} onChange={event=>changeBranch(event.target.value)}><option value="">{t.all}</option>{report?.nodes.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
    </div>
    <div className="money-view-switch" role="group" aria-label={t.view}>{views.map(value=><button type="button" key={value} aria-pressed={view===value} onClick={()=>setView(value)}>{t[value]}</button>)}</div>
    {view==='operations'&&<AdHistory key={refreshKey+'-'+tick}/>}
    {(error||precisionError)?<p role="alert">{error==='finance_forbidden'?t.denied:t.error}</p>:!ready?<p role="status">{t.loading}</p>:<>
      <div className="money-scope"><p>{t.updated}: <time dateTime={readAt}>{readTime}</time> · Europe/Kyiv</p><p>{t.planPeriod}: {date(plans.from)} – {date(plans.to)}</p><p>{t.history} {date(report.to)}</p></div>
      {(view==='overview'||view==='operations') && cash && <section id="wallet-movements">
        <h3>{cashLabels[0]}</h3><p>{cashLabels[1]} · {date(cash.day)}</p>
        <dl className="money-metrics">{[cash.received,-cash.sent,cash.net,cash.advance,cash.fee,cash.providerBalance].map((value,i)=>
          <div key={i}><dt>{cashLabels[i+2]}</dt><dd><bdi>{money(value)}</bdi></dd></div>)}</dl>
        <p>{cashLabels[8]}</p>
      </section>}
      {(view==='overview'||view==='payments') && coverage && <section id="ad-plan-coverage">
        <h3>{coverageText[0]}</h3><p>{date(coverage.from)} – {date(coverage.to)}</p>
        <div className="money-split">{[coverage.planned,coverage.covered,coverage.remaining].map((v,i)=>
          <div key={i}><span>{coverageText[i+1]}</span><p><strong><bdi>{money(v)}</bdi></strong></p></div>)}</div>
        <p>{coverageText[4]}</p>
      </section>}
      {(view==='overview' || view==='operations') && corporateCash && <section className="money-cash" id="corporate-balance">
        <div><h3>{fundingLabel[0]}</h3><strong><bdi>{money(corporateCash.balanceMinor)}</bdi></strong></div>
        <p>{fundingLabel[1]} · {date(corporateCash.lastDay)} · <bdi>{corporateCash.lastDeltaMinor > 0 ? '+' : ''}{money(corporateCash.lastDeltaMinor)}</bdi> · <bdi>{corporateCash.receipt}</bdi></p>
      </section>}
      {view==='overview'&&<>
        {!corporateCash && <div className="money-cash"><div><h3>{t.cash}</h3><strong>{t.unknown}</strong></div><p>{t.cashNote}</p></div>}
        <dl className="money-metrics">
          <div><dt>{t.ads}</dt><dd><bdi>{ad===null?t.unknown:money(ad)}</bdi></dd><p>{ad===null?t.noAds:t.adsNote}</p></div>
          <div><dt>{t.plans}</dt><dd><bdi>{money(planned!)}</bdi></dd><p>{t.plansNote}</p></div>
          <div><dt>{t.result}</dt><dd><bdi>{profit?money(profit.netMinor):t.unknown}</bdi></dd><p>{profit?t.resultNote:t.noResult}</p></div>
        </dl>
        {report.profit.uncoveredLeads>0&&<p className="money-notice">{t.costGaps}</p>}
        <div className="money-split"><section aria-labelledby={id+'-categories'}><h3 id={id+'-categories'}>{t.category}</h3>{selected.length?<div className="money-bars">{categories.filter(row=>row.amount>0).map(row=><div key={row.key}><div><span>{t[row.key]}</span><strong><bdi>{money(row.amount)}</bdi></strong></div><div className="money-bar-track" aria-hidden="true"><span style={{width:`${row.amount/maxCategory*100}%`}}/></div></div>)}</div>:<p>{t.noPlans}</p>}<p>{t.recordCount}: {selected.length}</p></section><section aria-labelledby={id+'-ads'}><h3 id={id+'-ads'}>{t.adAccounts}</h3>{adRows.length?<ul className="money-account-list">{adRows.map(row=><li key={JSON.stringify([row.nodeId,row.buyer,row.currency])}><div><strong>{node(row.nodeId)} · {row.buyer}</strong><small>{t.lastChange}: {date(row.lastChange)}</small></div><bdi>{money(row.balanceMinor)}</bdi></li>)}</ul>:<p>{t.noAds}</p>}<p>{t.adsNote}</p></section></div>
      </>}
      {view==='payments'&&<section aria-labelledby={id+'-payments'}><h3 id={id+'-payments'}>{t.paymentsTable}</h3><p>{t.plans}: <strong><bdi>{money(planned!)}</bdi></strong></p><p>{t.paymentNote}</p>{selected.length?<>
        <div className="money-table-scroll" role="region" aria-labelledby={id+'-payments'} tabIndex={0}><table><thead><tr>{[t.due,t.purpose,t.direction,t.amount,t.state].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{selected.slice((planPage-1)*pageSize,planPage*pageSize).map(row=><tr key={row.id}><td>{date(row.dueFrom)}{row.dueTo!==row.dueFrom&&<> – {date(row.dueTo)}</>}</td><th scope="row"><details><summary>{row.title}</summary><p>{t[row.category]}</p>{row.note&&<p>{row.note}</p>}</details></th><td>{node(row.nodeId)}</td><td><bdi>{money(row.amountMinor)}</bdi></td><td>{t.planned}</td></tr>)}</tbody></table></div>
        {selected.length>pageSize&&<nav className="money-pagination" aria-label={t.paymentsTable}><button type="button" disabled={planPage===1} onClick={()=>setPlanPage(value=>value-1)}>{t.prev}</button><span>{t.page} {planPage}</span><button type="button" disabled={planPage*pageSize>=selected.length} onClick={()=>setPlanPage(value=>value+1)}>{t.next}</button></nav>}
      </>:<p>{t.noPlans}</p>}</section>}
      {view==='operations'&&<section aria-labelledby={id+'-ledger'}><h3 id={id+'-ledger'}>{t.ledgerTable}</h3><p>{t.allCurrencies}</p><p>{t.flowNote}</p>{report.ledger.length?<div className="money-table-scroll" role="region" aria-labelledby={id+'-ledger'} tabIndex={0}><table><thead><tr>{[t.date,t.kind,t.source,t.amount,t.reference].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{report.ledger.map(row=><tr key={row.id}><td>{date(row.bookedOn)}</td><th scope="row">{t[row.kind]}{!!row.voided&&<> · {t.voided}</>}</th><td>{scopeSource(row)}</td><td><bdi>{money(row.amountMinor,row.currency)}</bdi></td><td>{row.reference}</td></tr>)}</tbody></table></div>:<p>{t.noEntries}</p>}
        {(page>1||report.hasNext)&&<nav className="money-pagination" aria-label={t.ledgerTable}><button type="button" disabled={page===1} onClick={()=>setPage(value=>value-1)}>{t.prev}</button><span>{t.page} {page}</span><button type="button" disabled={!report.hasNext} onClick={()=>setPage(value=>value+1)}>{t.next}</button></nav>}
      </section>}
      {view==='coverage'&&<section aria-labelledby={id+'-coverage'}><h3 id={id+'-coverage'}>{t.scope}</h3><dl className="money-coverage">{([
        [t.bank,t.bankState,t.bankNote],[t.crypto,t.cryptoState,t.cryptoNote],[t.journal,t.journalState,t.journalNote],[t.calendar,t.calendarState,t.calendarNote],
      ] as const).map(([name,state,note])=><div key={name}><dt>{name}</dt><dd><strong>{state}</strong><p>{note}</p></dd></div>)}</dl><h3>{t.rules}</h3><p>{t.rulesNote}</p></section>}
    </>}
  </section>;
}
