'use client';
import {useLivePanel} from './live-panel';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, jsonBody } from '../api';
import { localeFormat, useI18n } from '../i18n';
import { financeCurrencies, type FinanceReport } from './finance-types';
import { paymentCopy } from './payment-copy';
import { WorkMenuButton } from '../work-menu/context';
import { paymentCategories, type PaymentCalendar as Calendar, type PlannedPayment, type PaymentCategory } from './payment-types';

const day=(offset=0)=>new Date(Date.now()+offset*86400_000).toISOString().slice(0,10);
const getRange=(month:string)=>{
  if(!month)return {from:day(),to:day(34)};
  const [year,number]=month.split('-').map(Number);
  return {from:month+'-01',to:new Date(Date.UTC(year,number,0)).toISOString().slice(0,10)};
};
type Mode='create'|'edit'|'record'|'void'|'cancel'|'restore';
type Editor={mode:Mode;item?:PlannedPayment};
function fields(item?:PlannedPayment){return {
  title:item?.title??'', nodeId:item?.nodeId??'core', category:item?.category??'other' as PaymentCategory,
  amount:item?String(item.amountMinor/100):'', currency:item?.currency??'USD',
  from:item?.dueFrom??day(),to:item?.dueTo??day(),note:item?.note??'',
  actualDate:day(),reference:'',reason:'',projectId:'',sourceId:'',
};}
export function PaymentCalendarPanel({context,onBooking,onManual}:{
  context:Pick<FinanceReport,'nodes'|'sources'|'projects'>|null;onBooking:()=>void;onManual:()=>void;
}){
  const {locale}=useI18n(), t=paymentCopy[locale], format=localeFormat(locale);
  const money=(n:number,c:string)=>new Intl.NumberFormat(format,{style:'currency',currency:c}).format(n/100);
  const date=(d:string)=>new Intl.DateTimeFormat(format,{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
  const [month,setMonth]=useState(''),[selectedDate,setSelectedDate]=useState(''),[page,setPage]=useState(1),[tick,setTick]=useState(0);
  const [editor,setEditor]=useState<Editor|null>(null),[form,setForm]=useState(()=>fields()),[error,setError]=useState(''),[saved,setSaved]=useState(false),[busy,setBusy]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null),lastRequest=useRef({body:'',id:''}),pending=useRef(false);
  const params=new URLSearchParams({...(selectedDate?{from:selectedDate,to:selectedDate}:getRange(month)),page:String(page)})
  const {data,error:loadError}=useLivePanel<Calendar>('/api/core/finance/calendar?'+params,{version:tick,poll:0})
  useEffect(()=>{if(editor&&!dialog.current?.open)dialog.current?.showModal();},[editor]);
  const start=(mode:Mode,item?:PlannedPayment)=>{
    const values=fields(item),project=context?.projects.filter(p=>p.nodeId===values.nodeId);
    if(mode==='record'&&project?.length===1){values.projectId=project[0].id;const sources=context?.sources.filter(s=>s.projectId===values.projectId);if(sources?.length===1)values.sourceId=sources[0].id;}
    setForm(values);setError('');setSaved(false);setEditor({mode,item});
  };
  function close(){if(pending.current)return; dialog.current?.close();setEditor(null);}
  async function submit(e:FormEvent){
    e.preventDefault();if(!editor||pending.current)return;
    const {mode,item}=editor;setError('');
    const command:Record<string,unknown>={action:mode};
    if(item){command.id=item.id;command.version=item.version;}
    if(mode==='create'||mode==='edit'){
      if(!/^\d{1,10}(?:[.,]\d{1,2})?$/.test(form.amount)){setError(t.invalid);return;}
      const [units,fraction='']=form.amount.replace(',','.').split('.'),amountMinor=Number(units)*100+Number(fraction.padEnd(2,'0'));
      if(amountMinor<=0||amountMinor>100000000000){setError(t.invalid);return;}
      command.values={title:form.title,nodeId:form.nodeId,category:form.category,amountMinor,currency:form.currency,dueFrom:form.from,dueTo:form.to,note:form.note};
    }else if(mode==='record'){
      const media=item?.category==='media';Object.assign(command,{bookedOn:form.actualDate,reference:form.reference,projectId:media?form.projectId:null,sourceId:media?form.sourceId:null});
    }else if(mode==='void'||mode==='cancel')command.reason=form.reason;
    const body=JSON.stringify(command);if(lastRequest.current.body!==body)lastRequest.current={body,id:crypto.randomUUID()};
    pending.current=true;setBusy(true);
    try{
      await api('/api/core/finance/calendar',{method:'POST',...jsonBody({...command,requestId:lastRequest.current.id})});
      lastRequest.current={body:'',id:''};dialog.current?.close();setEditor(null);setSaved(true);setTick(x=>x+1);
      if(mode==='record'||mode==='void')onBooking();
    }catch(err){const code=(err as {code?:string}).code??'';
      setError(['payment_changed','payment_retry_conflict','finance_post_unavailable'].includes(code)?t.conflict:['finance_source_required','payment_invalid'].includes(code)?t.invalid:t.error);
    }finally{pending.current=false;setBusy(false);}
  }
  const pickMonth=(value:string)=>{setPage(1);setMonth(value);setSelectedDate('');setSaved(false);};
  const monthDays=month?Number(getRange(month).to.slice(-2)):0;
  const offset=month?(new Date(month+'-01T12:00:00Z').getUTCDay()+6)%7:0;
  const weekday=new Intl.DateTimeFormat(format,{weekday:'short',timeZone:'UTC'});
  const modeNames={create:t.new,edit:t.edit,record:t.record,void:t.void,cancel:t.cancel,restore:t.restore};
  const nodeName=(id:string)=>context?.nodes.find(n=>n.id===id)?.title??id;
  return <section className="fin-calendar" aria-labelledby="payment-title">
    <header className="fin-heading"><h2 id="payment-title">{t.calendar}</h2><button type="button" onClick={()=>setTick(x=>x+1)}>{t.refresh}</button></header>
    <div className="fin-calendar-tools">
      <button type="button" className="fin-primary" disabled={!context} onClick={()=>start('create')}>{t.new}</button>
      <button type="button" disabled={!context} onClick={onManual}>{t.book}</button>
      <button type="button" aria-pressed={!month} onClick={()=>pickMonth('')}>{t.upcoming}</button>
      <label>{t.month}<input type="month" value={month} onChange={e=>pickMonth(e.target.value)}/></label>
    </div>
    {month&&<div className="fin-month-view">
      <div className="fin-month-grid" role="group" aria-label={t.month+' '+month}>
        {Array.from({length:7},(_,i)=><span key={'w'+i}>{weekday.format(new Date(Date.UTC(2024,0,1+i)))}</span>)}
        {Array.from({length:offset},(_,i)=><i key={'b'+i} aria-hidden="true"/>)}
        {Array.from({length:monthDays},(_,i)=>{const id=month+'-'+String(i+1).padStart(2,'0');return <button type="button" key={id} aria-pressed={selectedDate===id}
          aria-current={id===day()?'date':undefined} aria-label={t.dayFilter+' '+date(id)} onClick={()=>{setSelectedDate(selectedDate===id?'':id);setPage(1);}}>{i+1}</button>;})}
      </div>
      {selectedDate&&<button type="button" onClick={()=>{setSelectedDate('');setPage(1);}}>{t.allDates}</button>}
    </div>}
    {saved&&<p role="status">{t.done}</p>}
    {loadError?<p role="alert">{t.error}</p>:!data?<p role="status">{t.wait}</p>:<>
      <p>{date(data.from)} – {date(data.to)}</p>
      {data.totals.map(s=><div key={s.currency} className="fin-calendar-totals"><span>{t.planned} <b>{money(s.planned,s.currency)}</b></span><span>{t.recorded} <b>{money(s.recorded,s.currency)}</b></span></div>)}
      {data.rows.length===0?<p>{t.noRows}</p>:<div className="fin-calendar-list">{data.rows.map(row=><article key={row.id} data-work-record className="fin-plan-row"><details>
        <summary data-record-action={t.more}><span><strong>{row.title}</strong><small>{date(row.dueFrom)}{row.dueFrom!==row.dueTo?' – '+date(row.dueTo):''}</small></span>
          <span><strong>{money(row.amountMinor,row.currency)}</strong><small>{t[row.state]}</small></span></summary>
        <div className="fin-payment-detail"><span>{nodeName(row.nodeId)} · {t[row.category]}</span>
        {row.note&&<p>{row.note}</p>}{row.bookedOn&&<p>{t.recordedDate} {date(row.bookedOn)} · {row.reference}</p>}{row.reason&&<p>{t.reason}: {row.reason}</p>}
        <div className="fin-calendar-tools">
        {(row.state==='planned'?(['record','edit','cancel'] as const):row.state==='recorded'?(['void'] as const):(['restore'] as const)).map(mode=>
          <button key={mode} type="button" data-record-action={mode==='record'||mode==='edit'?modeNames[mode]:undefined} disabled={!context} onClick={()=>start(mode,row)}>{modeNames[mode]}</button>)}</div></div>
      </details><WorkMenuButton record/></article>)}</div>}
      {(page>1||data.more)&&<nav className="fin-pager"><button disabled={page<=1} onClick={()=>setPage(n=>n-1)}>{t.prev}</button><span>{t.page} {page}</span><button disabled={!data.more} onClick={()=>setPage(n=>n+1)}>{t.next}</button></nav>}
    </>}
    {editor&&<dialog ref={dialog} className="fin-dialog" aria-labelledby="payment-action-title" onCancel={e=>{e.preventDefault();close();}} onClose={()=>{if(!pending.current)setEditor(null);}}>
      <form onSubmit={submit}><header className="fin-heading"><h3 id="payment-action-title">{modeNames[editor.mode]}</h3><button type="button" disabled={busy} onClick={close}>{t.close}</button></header>
      {editor.item&&<p>{editor.item.title} · {money(editor.item.amountMinor,editor.item.currency)}</p>}
      <fieldset disabled={busy}>
      {(editor.mode==='create'||editor.mode==='edit')&&<>
        <label>{t.title}<input autoFocus required maxLength={140} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
        <label>{t.node}<select required value={form.nodeId} onChange={e=>setForm({...form,nodeId:e.target.value})}>{context?.nodes.map(n=><option value={n.id} key={n.id}>{n.title}</option>)}</select></label>
        <label>{t.category}<select value={form.category} onChange={e=>setForm({...form,category:e.target.value as PaymentCategory})}>{paymentCategories.map(k=><option key={k} value={k}>{t[k]}</option>)}</select></label>
        <label>{t.amount}<input inputMode="decimal" required value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></label>
        <label>{t.currency}<select value={form.currency} onChange={e=>setForm({...form,currency:e.target.value as typeof form.currency})}>{financeCurrencies.map(c=><option key={c}>{c}</option>)}</select></label>
        <label>{t.from}<input required type="date" value={form.from} onChange={e=>{const from=e.target.value;setForm({...form,from,to:form.to<from||form.to===form.from?from:form.to});}}/></label>
        <label>{t.to}<input required type="date" min={form.from} value={form.to} onChange={e=>setForm({...form,to:e.target.value})}/></label>
        <label className="fin-wide">{t.note}<textarea rows={3} maxLength={1800} value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/></label>
      </>}
      {editor.mode==='record'&&<>
        <label>{t.day}<input autoFocus required type="date" max={day()} value={form.actualDate} onChange={e=>setForm({...form,actualDate:e.target.value})}/></label>
        <label>{t.ref}<input required maxLength={140} value={form.reference} onChange={e=>setForm({...form,reference:e.target.value})}/></label>
        {editor.item?.category==='media'&&<>
          <label>{t.project}<select required value={form.projectId} onChange={e=>setForm({...form,projectId:e.target.value,sourceId:''})}><option value="">—</option>{context?.projects.filter(p=>p.nodeId===editor.item?.nodeId).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label>{t.source}<select required value={form.sourceId} onChange={e=>setForm({...form,sourceId:e.target.value})}><option value="">—</option>{context?.sources.filter(s=>s.projectId===form.projectId).map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
        </>}
      </>}
      {(editor.mode==='void'||editor.mode==='cancel')&&<>{editor.mode==='void'&&<p className="fin-wide">{t.voidNote}</p>}<label className="fin-wide">{t.reason}<input autoFocus required maxLength={240} value={form.reason} onChange={e=>setForm({...form,reason:e.target.value})}/></label></>}
      </fieldset>
      {error&&<p role="alert">{error}</p>}
      <button type="submit" className="fin-primary" disabled={busy}>{busy?t.working:editor.mode==='cancel'?t.confirmCancel:editor.mode==='void'?t.confirmVoid:editor.mode==='restore'?t.restore:editor.mode==='record'?t.record:t.save}</button>
      </form></dialog>}
  </section>;
}
