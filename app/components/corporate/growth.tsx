'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {RefreshCw} from 'lucide-react';
import {api} from '../api';
import {localeFormat,useI18n} from '../i18n';
import type {readGrowth} from '../../server/core-growth';
import {growthCopy} from './growth-copy';
import './growth.css';

type Report=Awaited<ReturnType<typeof readGrowth>>;
type Filter={from:string;to:string;projectId:string;sourceId:string;page:number};
const date=(t:number)=>new Date(t).toISOString().slice(0,10);
const initial=():Filter=>({from:date(Date.now()-29*86400000),to:date(Date.now()),projectId:'',sourceId:'',page:1});
function address(f:Filter){
  const params=new URLSearchParams({from:f.from,to:f.to,page:String(f.page)});
  if(f.projectId)params.set('projectId',f.projectId);
  if(f.sourceId)params.set('sourceId',f.sourceId);
  return '/api/core/growth?'+params;
}
const stages=['leads','valid','qualified','appointments','sales','cms'] as const;
const finances=['revenue','media','expenses','accruals','paid','result'] as const;
const moneyLabels={revenue:'revenue',media:'spend',expenses:'expense',accruals:'accruals',paid:'paid',result:'result'} as const;
export function GrowthPanel(){
  const {locale}=useI18n(),l=growthCopy[locale],format=localeFormat(locale);
  const [today]=useState(()=>date(Date.now()));
  const [draft,setDraft]=useState(initial),[applied,setApplied]=useState(initial),[refresh,setRefresh]=useState(0);
  const path=address(applied),key=path+'#'+refresh;
  const [state,setState]=useState<{key:string;data:Report|null;failed:boolean}|null>(null);
  const [catalog,setCatalog]=useState<{projects:Report['projects'];sources:Report['sources']}>({projects:[],sources:[]});
  useEffect(()=>{
    const c=new AbortController();
    api<Report>(path,{signal:c.signal}).then(data=>{
      if(c.signal.aborted)return;
      setCatalog(old=>({projects:data.projects,sources:[...new Map([...old.sources,...data.sources].map(s=>[s.id,s])).values()]}));
      setState({key,data,failed:false});
    }).catch(()=>{if(!c.signal.aborted)setState({key,data:null,failed:true});});return()=>c.abort();
  },[path,key]);
  const report=state?.key===key?state.data:null,failed=state?.key===key&&state.failed;
  const money=(n:number|null,c:string)=>n===null?l.unknown:new Intl.NumberFormat(format,{style:'currency',currency:c,currencyDisplay:'code',maximumFractionDigits:2}).format(n/100);
  const number=(n:number)=>new Intl.NumberFormat(format).format(n);
  function apply(e:FormEvent<HTMLFormElement>){e.preventDefault();setApplied({...draft,page:1});setRefresh(n=>n+1);}
  function page(n:number){setApplied(v=>({...v,page:n}));}
  const names=new Map(catalog.sources.map(s=>[s.id,s.name])),projects=new Map(catalog.projects.map(p=>[p.id,p.name]));
  const hints=report?[report.hasUnallocated?l.pooled:'',report.totals.missingCost?l.missing:'',report.hasMixedSpend?l.mixed:''].filter(Boolean):[];
  return <div className="growth-desk">
    <form onSubmit={apply} className="growth-filters">
      <label>{l.from}<input type="date" required value={draft.from} max={draft.to} onChange={e=>setDraft({...draft,from:e.target.value})}/></label>
      <label>{l.to}<input type="date" required value={draft.to} min={draft.from} max={today} onChange={e=>setDraft({...draft,to:e.target.value})}/></label>
      <label>{l.project}<select aria-label={l.project} value={draft.projectId} onChange={e=>setDraft({...draft,projectId:e.target.value,sourceId:''})}><option value="">{l.allProjects}</option>{catalog.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>{l.source}<select aria-label={l.source} value={draft.sourceId} onChange={e=>setDraft({...draft,sourceId:e.target.value})}><option value="">{l.allSources}</option>{catalog.sources.filter(s=>!draft.projectId||s.projectId===draft.projectId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <button type="submit">{l.apply}</button><button type="button" aria-label={l.refresh} title={l.refresh} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={17}/></button>
    </form>
    {failed?<p role="alert">{l.failed} <button onClick={()=>setRefresh(n=>n+1)}>{l.retry}</button></p>:!report?<p role="status">{l.loading}</p>:<>
      <section><h2>{l.funnel}</h2><p className="growth-hint">{l.cohort}</p><dl className="growth-metrics">{stages.map(s=><div key={s}><dt>{l[s]}</dt><dd>{number(report.totals[s])}</dd></div>)}</dl></section>
      <section><h2>{l.units}</h2>{hints.map(h=><p className="growth-note" key={h}>{h}</p>)}
        {report.unitCosts?<dl className="growth-unit"><div><dt>{l.cpl}</dt><dd>{money(report.unitCosts.perLead,report.unitCosts.currency)}</dd></div><div><dt>{l.cpa}</dt><dd>{money(report.unitCosts.perAppointment,report.unitCosts.currency)}</dd></div></dl>:
        !hints.length&&<p className="growth-hint">{l.emptyUnit}</p>}</section>
      <section><h2>{l.fin}</h2><p className="growth-hint">{l.calc}</p>
        {report.money.length?<div className="growth-scroll" role="region" aria-label={l.fin} tabIndex={0}><table><thead><tr><th>{l.currencies}</th>{finances.map(k=><th key={k}>{l[moneyLabels[k]]}</th>)}</tr></thead>
        <tbody>{report.money.map(r=><tr key={r.currency}><th scope="row">{r.currency}</th>{finances.map(k=><td key={k}><bdi>{money(r[k],r.currency)}</bdi></td>)}</tr>)}</tbody></table></div>:<p>{l.noMoney}</p>}</section>
      <section><h2>{l.sourceTable}</h2>{report.hasPooledProjects&&<p className="growth-note">{l.pooled}</p>}{report.bySource.length?<div className="growth-scroll" role="region" aria-label={l.sourceTable} tabIndex={0}><table><thead><tr><th>{l.source}</th>{stages.map(s=><th key={s}>{l[s]}</th>)}<th>{l.spend}</th><th>{l.cpl}</th></tr></thead>
        <tbody>{report.bySource.map(r=><tr key={r.sourceId}><th scope="row"><button type="button" onClick={()=>{const next={...applied,projectId:r.projectId,sourceId:r.sourceId,page:1};setDraft(next);setApplied(next);}}>{names.get(r.sourceId)??r.sourceId}</button><small>{projects.get(r.projectId)}</small></th>{stages.map(s=><td key={s}>{number(r[s])}</td>)}<td>{r.pooled||!r.spend.length?l.unknown:r.spend.map(m=><div key={m.currency}><bdi>{money(m.amount,m.currency)}</bdi></div>)}</td><td><bdi>{r.unitCost?money(r.unitCost.perLead,r.unitCost.currency):l.unknown}</bdi></td></tr>)}</tbody></table></div>:<p>{l.noLeads}</p>}
        {(report.more||report.page>1)&&<nav aria-label={l.page} className="growth-pages"><button disabled={report.page<=1} onClick={()=>page(report.page-1)}>{l.previous}</button><span>{l.page} {report.page}</span><button disabled={!report.more} onClick={()=>page(report.page+1)}>{l.next}</button></nav>}</section>
      <section><h2>{l.budgets}</h2><p className="growth-hint">{l.budgetHint}</p>
        {report.plans.length?report.plans.map(b=>{const target=b.revenue-b.media-b.expense-b.accrued,actual=report.money.find(r=>r.currency===b.currency)?.result??null;
          return <article className="growth-plan" key={b.id}><a href={'/core?tab=budget&plan='+encodeURIComponent(b.id)+'&version='+b.version}>{b.title}</a><dl className="growth-unit">
            <div><dt>{l.target}</dt><dd>{money(target,b.currency)}</dd></div><div><dt>{l.actual}</dt><dd>{money(actual,b.currency)}</dd></div><div><dt>{l.delta}</dt><dd>{money(actual===null?null:actual-target,b.currency)}</dd></div></dl></article>;
        }):<p>{l.noPlan}</p>}{report.morePlans&&<a href="/core?tab=budget">{l.viewBudgets}</a>}</section>
    </>}
  </div>;
}
