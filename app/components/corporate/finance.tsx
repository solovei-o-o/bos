'use client';
import {useLivePanel} from './live-panel';

import {registerLanguages} from '../i18n/uk.ts'
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {WalletCards} from 'lucide-react';
import { api, jsonBody } from '../api';
import { localeFormat, useI18n } from '../i18n';
import { financeCopy } from './finance-copy';
import { ProfitResult } from './profit-result';
import { PaymentCalendarPanel } from './payment-calendar';
import { paymentCopy } from './payment-copy';
import { MoneyOverview } from './money-overview';
import { amountMinor, financeCurrencies, type FinanceEntry, type FinanceKind, type FinanceFunnel, type FinanceMoney, type FinanceReport } from './finance-types';
import './finance.css';

const day = () => new Date().toISOString().slice(0,10);
const initialFilters = () => {
  const defaults={from:new Date(Date.now()-29*86_400_000).toISOString().slice(0,10),to:day(),nodeId:'',projectId:'',sourceId:''};
  if(typeof window==='undefined')return defaults;
  const params=new URLSearchParams(window.location.search);
  const validDate=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().startsWith(value+'T');
  const from=params.get('from')??defaults.from,to=params.get('to')??defaults.to;
  if(!validDate(from)||!validDate(to)||from>to||to>day())return defaults;
  return {from,to,nodeId:params.get('nodeId')??'',projectId:params.get('projectId')??'',sourceId:params.get('sourceId')??''};
};
type Filters = ReturnType<typeof initialFilters>;
const initialForm = () => ({kind:'revenue' as Exclude<FinanceKind,'settlement'>|'ad_credit'|'ad_debit',buyer:'',nodeId:'',projectId:'',sourceId:'',amount:'',currency:'USD',bookedOn:day(),reference:''});


export default function FinancePanel(){
  const {locale} = useI18n();
  const t=financeCopy[locale];
  const [filters,setFilters]=useState(initialFilters), [draft,setDraft]=useState(initialFilters);
  const [page,setPage]=useState(1),[openPage,setOpenPage]=useState(1),[refresh,setRefresh]=useState(0);
  const query=new URLSearchParams({from:filters.from,to:filters.to,page:String(page),openPage:String(openPage)})
  if(filters.nodeId)query.set('nodeId',filters.nodeId)
  if(filters.projectId)query.set('projectId',filters.projectId)
  if(filters.sourceId)query.set('sourceId',filters.sourceId)
  const {data,code:readError}=useLivePanel<FinanceReport>('/api/core/finance?'+query,{version:refresh,poll:0})
  const loading=!data&&!readError
  const pendingPeriod=loading&&draft.from===filters.from&&draft.to===filters.to&&draft.projectId===filters.projectId&&draft.nodeId===filters.nodeId&&draft.sourceId===filters.sourceId
  const [writeError,setWriteError]=useState(''),[saved,setSaved]=useState(false),[busy,setBusy]=useState(false);
  const [form,setForm]=useState(initialForm),[target,setTarget]=useState<FinanceEntry|null>(null);
  const posting=useRef(false),openedEvidence=useRef(false);
  const lastRequest=useRef({body:'',id:''});
  const editor=useRef<HTMLFormElement|null>(null);
  const balanceForm=form.kind==='ad_credit'||form.kind==='ad_debit';
  const balanceCopy=registerLanguages({
    en:{title:'Ad account balances',buyer:'Buyer',credit:'Ad balance credit',debit:'Ad balance debit',asOf:'Recorded balance as of'},
    ru:{title:'Балансы рекламных кабинетов',buyer:'Баер',credit:'Пополнение рекламного баланса',debit:'Списание с рекламного баланса',asOf:'Учтённый остаток на'},
    he:{title:'יתרות בחשבונות פרסום',buyer:'קניין מדיה',credit:'זיכוי יתרת פרסום',debit:'חיוב יתרת פרסום',asOf:'יתרה רשומה ליום'},
  })[locale];
  const labels={ad_credit:balanceCopy.credit,ad_debit:balanceCopy.debit,revenue:t.received,media_spend:t.media,expense:t.expense,accrual:t.accrual,settlement:t.settlement};
  const money=(minor:number,currency:string)=>new Intl.NumberFormat(localeFormat(locale),{style:'currency',currency,maximumFractionDigits:2}).format(minor/100);
  const nodeTitle=(id?:string|null)=>data?.nodes.find(n=>n.id===id)?.title??t.office;
  const source=(sourceId:string|null,projectId:string|null,nodeId?:string|null)=> data?.sources.find(s=>s.id===sourceId)?.name
    ??(projectId?(data?.projects.find(p=>p.id===projectId)?.name??projectId)+' · '+t.projectTotal:nodeTitle(nodeId));
  const errorLabel=(code:string)=>code==='finance_invalid'||code==='finance_source_required'?t.invalid:
    code==='finance_post_unavailable'||code==='finance_request_conflict'?t.conflict:code==='finance_forbidden'?t.denied:t.unavailable;
  useEffect(()=>{
    if(!data||openedEvidence.current)return;
    openedEvidence.current=true;
    const target=window.location.hash.slice(1);
    if(['booked-profit','finance-source-rows','ad-balances','finance-register','finance-period'].includes(target)){
      const heading=document.getElementById(target);
      heading?.focus({preventScroll:true});heading?.scrollIntoView({block:'start'});
    }
  },[data]);
  function apply(e:FormEvent){
    e.preventDefault();setRefresh(v=>v+1);setPage(1);setOpenPage(1);setFilters({...draft});
    const url=new URL(window.location.href);
    for(const [key,value] of Object.entries(draft)){if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);}
    window.history.replaceState(window.history.state,'',url);
  }
  function startSettlement(row:FinanceEntry) {
    setSaved(false);setWriteError('');setTarget(row);
    setForm({...initialForm(),bookedOn:day()});
    requestAnimationFrame(()=>editor.current?.querySelector<HTMLInputElement>('input[name="reference"]')?.focus());
  }
  async function submit(e:FormEvent){
    e.preventDefault();
    if(posting.current)return;
    const values=target?{kind:'settlement',accrualId:target.id,reference:form.reference,bookedOn:form.bookedOn}:
      balanceForm?{kind:form.kind,nodeId:form.nodeId,buyer:form.buyer,currency:form.currency,amountMinor:amountMinor(form.amount),bookedOn:form.bookedOn,reference:form.reference}:
      {kind:form.kind,nodeId:form.projectId?null:form.nodeId||null,projectId:form.projectId||null,sourceId:form.sourceId||null,amountMinor:amountMinor(form.amount),currency:form.currency,bookedOn:form.bookedOn,reference:form.reference};
    if(!target&&(!values.amountMinor||values.amountMinor>100_000_000_000)){setWriteError('finance_invalid');return;}
    const body=JSON.stringify(values);
    if(lastRequest.current.body!==body)lastRequest.current={body,id:crypto.randomUUID()};
    posting.current=true;setBusy(true);setSaved(false);setWriteError('');
    try {
      await api('/api/core/finance',{method:'POST',...jsonBody({...values,requestId:lastRequest.current.id})});
      lastRequest.current={body:'',id:''};setTarget(null);setForm(initialForm());setSaved(true);setPage(1);setRefresh(v=>v+1);
    }catch(err){setWriteError((err as {code?:string}).code??'failed');}
    finally{posting.current=false;setBusy(false);}
  }
  const filterProjects=data?.projects.filter(p=>{
    if(!draft.nodeId)return true;
    let id:string|null=p.nodeId;
    const seen=new Set<string>();
    while(id&&!seen.has(id)){if(id===draft.nodeId)return true;seen.add(id);id=data?.nodes.find(n=>n.id===id)?.parentId??null;}
    return false;
  })??[];
  const selectProject=(f:Filters,value:string)=>({...f,projectId:value,sourceId:''});
  const sourceRequired=['media_spend','accrual'].includes(form.kind);
  const formSources=data?.sources.filter(s=>s.projectId===form.projectId)??[];
  const moneyRows=data?.money??[];
  const rows:{m?:FinanceMoney;f?:FinanceFunnel}[]=moneyRows.map(m=>({m,f:data?.funnel.find(f=>f.sourceId===m.sourceId)}));
  for(const item of data?.funnel??[])if(!moneyRows.some(m=>m.sourceId===item.sourceId))rows.push({f:item});
  const pager=(index:number,more:boolean,set:(n:number)=>void)=>(index>1||more)&&<nav className="fin-pager" aria-label={t.page}>
    <button type="button" disabled={index===1||loading} onClick={()=>set(index-1)}>{t.prev}</button><span>{t.page} {index}</span><button type="button" disabled={!more||loading} onClick={()=>set(index+1)}>{t.next}</button></nav>;
  return <section className="core-fin">
    <MoneyOverview refreshKey={refresh}/>
    {data&&<ProfitResult profit={data.profit}/>}
    {data&&data.adBalances.length>0&&<section className="fin-ad-balances">
      <header className="fin-balance-heading"><WalletCards size={20} aria-hidden="true"/><div>
        <h3 id="ad-balances" tabIndex={-1}>{balanceCopy.title}</h3>
        <small>{balanceCopy.asOf} <time dateTime={data.to}>{new Intl.DateTimeFormat(localeFormat(locale),{dateStyle:'medium',timeZone:'UTC'}).format(new Date(data.to+'T00:00:00Z'))}</time></small>
      </div></header>
      <ul>{data.adBalances.map(item=><li key={JSON.stringify([item.nodeId,item.buyer,item.currency])}>
        <div className="fin-balance-account"><span><bdi>{nodeTitle(item.nodeId)}</bdi></span><strong><bdi>{item.buyer}</bdi></strong></div>
        <strong className="fin-balance-amount"><bdi>{money(item.balanceMinor,item.currency)}</bdi></strong>
      </li>)}</ul></section>}
    <PaymentCalendarPanel context={data} onBooking={()=>setRefresh(v=>v+1)} onManual={()=>{
      setTarget(null);setSaved(false);setWriteError('');
      requestAnimationFrame(()=>{editor.current?.scrollIntoView({block:'center'});editor.current?.querySelector('select')?.focus({preventScroll:true});});
    }}/>
    <header className="fin-heading"><h2 id="finance-period" tabIndex={-1}>{t.report}</h2><button type="button" onClick={()=>setRefresh(v=>v+1)} disabled={loading}>{t.refresh}</button></header>
    <form className="fin-filters" onSubmit={apply}>
      <label>{t.from}<input type="date" value={draft.from} max={draft.to} required onChange={e=>setDraft({...draft,from:e.target.value})}/></label>
      <label>{t.to}<input type="date" value={draft.to} min={draft.from} max={day()} required onChange={e=>setDraft({...draft,to:e.target.value})}/></label>
      <label>{t.node}<select value={draft.nodeId} onChange={e=>setDraft({...draft,nodeId:e.target.value,projectId:'',sourceId:''})}><option value="">{t.all}</option>{data?.nodes.map(n=><option key={n.id} value={n.id}>{n.title}</option>)}</select></label>
      <label>{t.project}<select value={draft.projectId} onChange={e=>setDraft(selectProject(draft,e.target.value))}><option value="">{t.all}</option>{filterProjects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>{t.source}<select value={draft.sourceId} onChange={e=>setDraft({...draft,sourceId:e.target.value})}><option value="">{t.all}</option>{data?.sources.filter(s=>(!draft.projectId||s.projectId===draft.projectId)&&filterProjects.some(p=>p.id===s.projectId)).map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
      <button type="submit" disabled={pendingPeriod}>{t.period}</button>
    </form>
    {loading&&<p role="status">{t.loading}</p>}
    {readError&&<p role="alert">{errorLabel(readError)}</p>}
    {data&&<>
      <p className="fin-range"><bdi dir="ltr"><time dateTime={data.from}>{data.from}</time> – <time dateTime={data.to}>{data.to}</time></bdi></p>
      <details><summary>{t.details}</summary>
      {data.totals.map(row=><div className="fin-metrics" key={row.currency}>
        {([[t.received,row.revenue],[t.media,row.media],[t.expense,row.expense],[t.accrual,row.accrued],[t.result,row.result],[t.paid,row.paid],[t.due,row.due]] as const)
          .map(([label,value])=><div key={label}><span>{label}</span><strong>{money(value,row.currency)}</strong></div>)}
      </div>)}
      {!data.totals.length&&<p>{t.noMoney}</p>}
      <p>{t.rule}</p><p>{t.sourceRule}</p><p>{t.sourceNote}</p></details>
      <section><h3 id="finance-source-rows" tabIndex={-1}>{t.group}</h3>{rows.length?<div className="fin-scroll fin-source-table" role="region" aria-labelledby="finance-source-rows" tabIndex={0}><table><thead><tr>{[t.source,t.leads,t.valid,t.qualified,t.sales,t.received,t.media,t.cpl,t.expense,t.accrual,t.result,t.margin,t.paid,t.due].map(c=><th key={c} scope="col">{c}</th>)}</tr></thead>
      <tbody>{rows.map(({m,f})=>{
        const sourceId=m?.sourceId??f?.sourceId??null;
        const hasOneCostCurrency=moneyRows.filter(item=>item.sourceId===sourceId&&item.media>0).length===1;
        const cpl=m&&f?.costComplete&&f.leads&&m.media>0&&hasOneCostCurrency?money(m.media/f.leads,m.currency):'—';
        return <tr key={JSON.stringify([sourceId,m?.nodeId,m?.projectId,m?.currency])}><th scope="row">{source(sourceId,m?.projectId??f?.projectId??null,m?.nodeId)}</th>
        <td>{f?.leads??'—'}</td><td>{f?.valid??'—'}</td><td>{f?.confirmed??'—'}</td><td>{f?.sales??'—'}</td>
        <td>{m?money(m.revenue,m.currency):'—'}</td><td>{m?money(m.media,m.currency):'—'}</td><td>{cpl}</td>
        <td>{m?money(m.expense,m.currency):'—'}</td><td>{m?money(m.accrued,m.currency):'—'}</td><td>{m?money(m.result,m.currency):'—'}</td>
        <td>{m&&m.revenue>0?new Intl.NumberFormat(localeFormat(locale),{style:'percent',maximumFractionDigits:1}).format(m.result/m.revenue):'—'}</td>
        <td>{m?money(m.paid,m.currency):'—'}</td><td>{m?money(m.due,m.currency):'—'}</td></tr>;
      })}</tbody></table></div>:<p>{t.noData}</p>}</section>
      <section><h3>{t.open}</h3>{data.open.length?<ul className="fin-due-list">{data.open.map(a=><li key={a.id}><div>
        <strong>{money(a.amountMinor,a.currency)} · {source(a.sourceId,a.projectId,a.nodeId)}</strong><span>{a.bookedOn} · {a.reference}</span></div>
        {a.settledOn?<span>{t.paidOn} {a.settledOn}</span>:<button type="button" disabled={busy} onClick={()=>startSettlement(a)}>{t.pay}</button>}
      </li>)}</ul>:<p>{t.noData}</p>}{pager(openPage,data.hasNextOpen,setOpenPage)}</section>
      <section><h3>{target?t.pay:t.post}</h3>{target&&<p>{t.selected} · {source(target.sourceId,target.projectId,target.nodeId)} · {target.reference} · {money(target.amountMinor,target.currency)}</p>}
      <form className="fin-entry" ref={editor} onSubmit={submit}>
        {!target&&<>
          <label>{t.kind}<select disabled={busy} value={form.kind} onChange={e=>setForm({...form,kind:e.target.value as typeof form.kind,nodeId:'',projectId:'',sourceId:''})}>{(['revenue','media_spend','expense','accrual','ad_credit','ad_debit'] as const).map(k=><option key={k} value={k}>{labels[k]}</option>)}</select></label>
          <label>{t.node}<select value={form.nodeId} required={balanceForm} disabled={busy} onChange={e=>setForm({...form,nodeId:e.target.value,projectId:'',sourceId:''})}><option value="">{t.all}</option>{data.nodes.filter(n=>!balanceForm||n.parentId==='media').map(n=><option key={n.id} value={n.id}>{n.title}</option>)}</select></label>
          {balanceForm?<label>{balanceCopy.buyer}<input value={form.buyer} required maxLength={80} disabled={busy} onChange={e=>setForm({...form,buyer:e.target.value})}/></label>:<>
          <label>{t.project}<select disabled={busy} required={sourceRequired} value={form.projectId} onChange={e=>setForm({...form,projectId:e.target.value,sourceId:''})}><option value="">{form.nodeId?t.general:t.office}</option>{data.projects.filter(p=>!form.nodeId||p.nodeId===form.nodeId).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label>{t.source}<select disabled={busy||!form.projectId} required={sourceRequired} value={form.sourceId} onChange={e=>setForm({...form,sourceId:e.target.value})}><option value="">{sourceRequired?'—':t.projectTotal}</option>{formSources.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label></>}
          <label>{t.amount}<input type="text" inputMode="decimal" disabled={busy} autoComplete="off" required value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></label>
          <label>{t.currency}<select value={form.currency} disabled={busy} onChange={e=>setForm({...form,currency:e.target.value})}>{financeCurrencies.map(c=><option key={c}>{c}</option>)}</select></label>
        </>}
        <label>{t.date}<input type="date" value={form.bookedOn} min={target?.bookedOn} max={day()} disabled={busy} required onChange={e=>setForm({...form,bookedOn:e.target.value})}/></label>
        <label className="fin-ref">{t.ref}<input name="reference" value={form.reference} maxLength={140} required disabled={busy} onChange={e=>setForm({...form,reference:e.target.value})}/></label>
        {!target&&sourceRequired&&form.projectId&&!formSources.length&&<p>{t.noSources}</p>}
        <div className="fin-actions">{target&&<button type="button" disabled={busy} onClick={()=>{setTarget(null);setWriteError('');}}>{t.close}</button>}
        <button type="submit" className="fin-primary" disabled={busy||(!target&&sourceRequired&&!form.sourceId)}>{busy?t.working:target?t.confirm:t.save}</button></div>
      </form>
      {writeError&&<p role="alert">{errorLabel(writeError)}</p>}{saved&&<p role="status">{t.saved}</p>}</section>
      <section><h3 id="finance-register" tabIndex={-1}>{t.ledger}</h3>{data.ledger.length?<div className="fin-scroll" role="region" aria-labelledby="finance-register" tabIndex={0}><table><thead><tr>{[t.date,t.node,t.project,t.source,t.kind,t.amount,t.ref].map(k=><th key={k} scope="col">{k}</th>)}</tr></thead><tbody>
        {data.ledger.map(e=><tr key={e.id}><td>{e.bookedOn}</td><td>{nodeTitle(e.nodeId)}</td><td>{data.projects.find(p=>p.id===e.projectId)?.name??'—'}</td><td>{source(e.sourceId,e.projectId,e.nodeId)}</td><td>{labels[e.kind]}</td><td>{money(e.amountMinor,e.currency)}</td><td>{e.reference}{!!e.voided&&<> · {paymentCopy[locale].voided}</>}</td></tr>)}
      </tbody></table></div>:<p>{t.noData}</p>}{pager(page,data.hasNext,setPage)}</section>
    </>}
  </section>;
}
