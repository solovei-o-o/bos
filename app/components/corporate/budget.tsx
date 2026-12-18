'use client';
import {useLivePanel} from './live-panel';

import { useRef,useState,type FormEvent } from 'react';
import { api,jsonBody } from '../api';
import { localeFormat,useI18n } from '../i18n';
import { budgetCopy } from './budget-copy';
import { targetFields,type BudgetDesk,type BudgetValues,type BudgetVersion,type BudgetTargets } from './budget-types';
import { financeCurrencies,type FinanceCurrency } from './finance-types';
import './finance.css';
import './budget.css';

type Form={title:string;nodeId:string;projectId:string;sourceId:string;startDate:string;endDate:string;currency:string;
  revenue:string;media:string;expense:string;accrued:string;assumptions:string};
const empty=():Form=>({title:'',nodeId:'',projectId:'',sourceId:'',startDate:'',endDate:'',currency:'',revenue:'',media:'',expense:'',accrued:'',assumptions:''});
const draftForm=(v:BudgetVersion):Form=>({
  title:v.title,nodeId:v.nodeId??'',projectId:v.projectId??'',sourceId:v.sourceId??'',startDate:v.startDate??'',endDate:v.endDate??'',
  currency:v.currency??'',assumptions:v.assumptions,
  ...Object.fromEntries(targetFields.map(k=>[k,v[k]===null?'':(v[k]/100).toFixed(2)])) as Pick<Form,typeof targetFields[number]>
});
function toMinor(value:string) {
  if(!value.trim())return null;
  if(!/^\d{1,10}(?:[.,]\d{1,2})?$/.test(value))return NaN;
  const [units,fraction='']=value.replace(',','.').split('.');
  return Number(units)*100+Number(fraction.padEnd(2,'0'));
}
const result=(v:BudgetTargets)=>targetFields.every(k=>v[k]!==null)?v.revenue!-v.media!-v.expense!-v.accrued!:null;
export function BudgetPanel(){
  const {locale}=useI18n(),t=budgetCopy[locale];
  const [id,setId]=useState(()=>typeof window==='undefined'?'':new URLSearchParams(window.location.search).get('plan')??''),[version,setVersion]=useState(()=>{const n=typeof window==='undefined'?0:Number(new URLSearchParams(window.location.search).get('version'));return Number.isInteger(n)&&n>0&&n<=100000?n:0;}),[page,setPage]=useState(1),[historyPage,setHistoryPage]=useState(1);
  const [refresh,setRefresh]=useState(0);
  const [editing,setEditing]=useState<null|'create'|'save'>(null),[form,setForm]=useState<Form>(empty);
  const [note,setNote]=useState(''),[returning,setReturning]=useState(false);
  const [busy,setBusy]=useState(false),[writeError,setWriteError]=useState(''),[success,setSuccess]=useState(false);
  const pending=useRef(false),receipt=useRef({key:'',id:''});
  const params=new URLSearchParams({page:String(page),historyPage:String(historyPage)})
  if(id)params.set('id',id)
  if(version)params.set('version',String(version))
  const {data,code:readError}=useLivePanel<BudgetDesk>('/api/core/budget?'+params,{version:refresh,poll:0})
  function select(next:string,revision=0){
    setId(next);setVersion(revision);setHistoryPage(1);setEditing(null);setReturning(false);setNote('');setWriteError('');setSuccess(false);
  }
  function startEdit(){
    setWriteError('');setSuccess(false);setReturning(false);
    setForm(chosen?draftForm(chosen):empty());setEditing(chosen?'save':'create');
  }
  async function post(command:Record<string,unknown>){
    if(pending.current)return;
    pending.current=true;setBusy(true);setWriteError('');setSuccess(false);
    const key=JSON.stringify(command);
    if(receipt.current.key!==key)receipt.current={key,id:crypto.randomUUID()};
    try{
      const r=await api<{id:string;version:number}>('/api/core/budget',{method:'POST',...jsonBody({...command,requestId:receipt.current.id})});
      receipt.current={key:'',id:''};select(r.id);setSuccess(true);setRefresh(x=>x+1);
    }catch(e){setWriteError((e as {code?:string}).code??'failed');}finally{pending.current=false;setBusy(false);}
  }
  function save(e:FormEvent){
    e.preventDefault();if(!editing)return;
    const amounts=Object.fromEntries(targetFields.map(k=>[k,toMinor(form[k])])) as BudgetTargets;
    if(targetFields.some(k=>amounts[k]!==null&&(!Number.isSafeInteger(amounts[k])||amounts[k]!>100_000_000_000||!form.currency))){
      setWriteError('budget_invalid');return;
    }
    const values:BudgetValues={title:form.title.trim(),assumptions:form.assumptions.trim(),startDate:form.startDate||null,endDate:form.endDate||null,
      currency:(form.currency||null) as FinanceCurrency|null,nodeId:form.nodeId||null,projectId:form.projectId||null,sourceId:form.sourceId||null,...amounts};
    void post({action:editing,...(editing==='save'?{id:chosen!.planId,version:chosen!.version}:{}),values});
  }
  const chosen=data?.selected,isCurrent=!!chosen&&data?.latestVersion===chosen.version;
  const complete=!!chosen?.startDate&&!!chosen?.endDate&&!!chosen?.currency&&!!chosen.assumptions.trim()&&targetFields.every(k=>chosen[k]!==null);
  const currentPlan=editing==='save'&&chosen?.planId==='company-operating-plan';
  const scope=chosen&&(chosen.sourceId?data?.sources.find(s=>s.id===chosen.sourceId)?.name:chosen.projectId?data?.projects.find(p=>p.id===chosen.projectId)?.name:
    chosen.nodeId?data?.nodes.find(n=>n.id===chosen.nodeId)?.title:t.office);
  const money=(n:number|null|undefined)=>n===null||n===undefined||!chosen?.currency?'—':new Intl.NumberFormat(localeFormat(locale),{style:'currency',currency:chosen.currency}).format(n/100);
  const title=(s:string)=>s==='Company operating budget and financial plan'?t.company:s;
  const label=(code:string)=>code==='budget_incomplete'?t.blocked:['budget_forbidden','budget_approval_forbidden'].includes(code)?t.restricted:
    ['budget_conflict','budget_request_conflict','budget_state','budget_unavailable'].includes(code)?t.conflict:['budget_invalid','budget_scope'].includes(code)?t.invalid:t.network;
  const transition=(action:string,extra={})=>chosen&&void post({action,id:chosen.planId,version:chosen.version,...extra});
  const patch=(field:keyof Form,value:string)=>setForm(v=>({...v,[field]:value}));
  return <section className="core-fin core-budget">
    <header className="fin-heading"><h2>{t.heading}</h2><button disabled={busy||!!editing} onClick={()=>setRefresh(v=>v+1)}>{t.refresh}</button></header>
    {readError&&<p role="alert">{label(readError)}</p>}{!data&&!readError&&<p role="status">{t.loading}</p>}
    {data&&<>
      <div className="budget-controls"><label>{t.pick}<select disabled={busy||!!editing} value={chosen?.planId??''} onChange={e=>select(e.target.value)}>
        {!chosen&&<option value="">{t.select}</option>}{chosen&&!data.plans.some(p=>p.planId===chosen.planId)&&<option value={chosen.planId}>{title(chosen.title)}</option>}
        {data.plans.map(p=><option key={p.planId} value={p.planId}>{title(p.title)}</option>)}</select></label>
        {data.canDraft&&!editing&&<button disabled={busy} onClick={()=>{setForm(empty());setEditing('create');setReturning(false);setWriteError('');setSuccess(false);}}>{t.newPlan}</button>}
        {(page>1||data.hasNext)&&<div className="fin-pager"><button disabled={!!editing||busy||page===1} onClick={()=>{select('');setPage(v=>v-1);}}>{t.prev}</button>
          <button disabled={!!editing||busy||!data.hasNext} onClick={()=>{select('');setPage(v=>v+1);}}>{t.next}</button></div>}
      </div>
      {editing?<form className="budget-form" onSubmit={save}>
        <h3>{editing==='create'?t.newPlan:t.edit}</h3>
        <fieldset disabled={busy}><label>{t.title}<input required maxLength={160} name="title" value={form.title} onChange={e=>patch('title',e.target.value)}/></label>
        {!currentPlan&&<div className="budget-grid"><label>{t.node}<select value={form.nodeId} onChange={e=>setForm(v=>({...v,nodeId:e.target.value,projectId:'',sourceId:''}))}>
          <option value="">{t.office}</option>{data.nodes.filter(n=>n.id!=='core').map(n=><option key={n.id} value={n.id}>{n.title}</option>)}</select></label>
          <label>{t.project}<select value={form.projectId} onChange={e=>setForm(v=>({...v,projectId:e.target.value,nodeId:'',sourceId:''}))}><option value="">{t.all}</option>
            {data.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label>{t.source}<select disabled={!form.projectId} value={form.sourceId} onChange={e=>patch('sourceId',e.target.value)}><option value="">{t.all}</option>
            {data.sources.filter(s=>s.projectId===form.projectId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label></div>}
        <div className="budget-grid"><label>{t.start}<input type="date" max={form.endDate||undefined} value={form.startDate} onChange={e=>patch('startDate',e.target.value)}/></label>
          <label>{t.end}<input type="date" min={form.startDate||undefined} value={form.endDate} onChange={e=>patch('endDate',e.target.value)}/></label>
          <label>{t.currency}<select value={form.currency} onChange={e=>patch('currency',e.target.value)}><option value="">{t.unknown}</option>{financeCurrencies.map(c=><option key={c}>{c}</option>)}</select></label></div>
        <div className="budget-grid">{targetFields.map(k=><label key={k}>{t[k]}<input inputMode="decimal" name={k} value={form[k]} onChange={e=>patch(k,e.target.value)} placeholder="—" autoComplete="off"/></label>)}</div>
        <label>{t.assumptions}<textarea maxLength={3000} rows={3} value={form.assumptions} onChange={e=>patch('assumptions',e.target.value)} placeholder={t.explain}/></label>
        <div className="budget-buttons"><button type="submit" className="fin-primary">{busy?t.posting:t.saveBtn}</button><button type="button" onClick={()=>{setEditing(null);setWriteError('');}}>{t.cancel}</button></div>
        </fieldset></form>:chosen?<>
        <div className="budget-document"><h3>{title(chosen.title)}</h3><p>{scope} · {t[chosen.status]} · {t.version} {chosen.version}</p>
          <p>{chosen.startDate??'—'} – {chosen.endDate??'—'} · {chosen.currency??t.unknown}</p>
          <div className="budget-buttons">{!isCurrent&&<button disabled={busy} onClick={()=>select(chosen.planId)}>{t.latest}</button>}
          {data.approvedVersion&&chosen.version!==data.approvedVersion&&<button disabled={busy} onClick={()=>select(chosen.planId,data.approvedVersion!)}>{t.effective} {data.approvedVersion}</button>}</div>
          {chosen.assumptions&&<p className="budget-notes">{chosen.assumptions}</p>}{chosen.decisionNote&&<p>{t.note} · {chosen.decisionNote}</p>}
        </div>
        <h3>{t.table}</h3><div className="fin-scroll"><table><thead><tr>{[t.category,t.target,t.actual,t.variance].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>
          {([...targetFields,'net'] as const).map(k=>{
            const plan=k==='net'?result(chosen):chosen[k];
            const actual=k==='net'?(data.actual?.resultMinor??null):data.actual?.values[k]??null;
            return <tr key={k}><th>{t[k]}</th><td>{money(plan)}</td><td>{money(actual)}</td><td>{money(plan!==null&&actual!==null?actual-plan:null)}</td></tr>;
          })}</tbody></table></div>
        <p>{data.actual? t.coverage+' '+data.actual.through+'. '+t.reviewActual:t.noActual} {t.missing}</p>
        {data.actual?.unallocatedMedia&&<p>{t.unallocated}</p>}
        {isCurrent&&<div className="budget-buttons">
          {data.canDraft&&chosen.status==='draft'&&<><button disabled={busy} onClick={startEdit}>{t.edit}</button><button className="fin-primary" disabled={busy||!complete} onClick={()=>transition('submit')}>{t.submitBtn}</button></>}
          {data.canDraft&&chosen.status==='approved'&&<button disabled={busy} onClick={()=>transition('revise')}>{t.reviseBtn}</button>}
          {data.canApprove&&chosen.status==='submitted'&&!returning&&<><button className="fin-primary" disabled={busy} onClick={()=>transition('approve')}>{t.approveBtn}</button>
              <button disabled={busy} onClick={()=>setReturning(true)}>{t.request}</button></>}
        </div>}
        {isCurrent&&data.canDraft&&chosen.status==='draft'&&!complete&&<p>{t.blocked}</p>}
        {isCurrent&&data.canApprove&&chosen.status==='submitted'&&returning&&<form className="budget-form" onSubmit={e=>{e.preventDefault();transition('return',{note});}}>
          <label>{t.note}<textarea required maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
          <div className="budget-buttons"><button disabled={busy||!note.trim()}>{t.returnBtn}</button><button type="button" disabled={busy} onClick={()=>setReturning(false)}>{t.cancel}</button></div></form>}
        <details className="budget-history"><summary>{t.history}</summary><ul>{data.history.map(h=><li key={h.version}><div>
          <strong>{t.version} {h.version} · {t[h.action]}</strong><span>{new Date(h.createdAt).toLocaleString(localeFormat(locale))} · {t[h.actorLabel as 'release']||h.actorLabel}</span>
          {h.decisionNote&&<small>{h.decisionNote}</small>}</div>
          <button disabled={busy||h.version===chosen.version} onClick={()=>select(chosen.planId,h.version)}>{t.view}</button></li>)}</ul>
          {(historyPage>1||data.moreHistory)&&<div className="fin-pager"><button disabled={busy||historyPage===1} onClick={()=>setHistoryPage(v=>v-1)}>{t.prev}</button><span>{historyPage}</span>
          <button disabled={busy||!data.moreHistory} onClick={()=>setHistoryPage(v=>v+1)}>{t.next}</button></div>}
        </details>
      </>:<p>{t.empty}</p>}
    </>}
    {writeError&&<p role="alert">{label(writeError)}</p>}{success&&<p role="status">{t.writeOk}</p>}
  </section>;
}
export default BudgetPanel;
