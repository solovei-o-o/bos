'use client';

import {ui,localizedDate} from '../i18n/interface'
import { useEffect, useState } from 'react';
import { ArrowUpRight, MessageSquare } from 'lucide-react';
import { api } from '../api';
import { buyingPath } from '../../lib/buying';
import { useBuyerPath } from './buyer-access';
import { BuyerLeadNotes } from './buyer-leads';

type ProjectOutcomes = {
  projectId: string; project: string; submitted: number; sold:number; confirmed: number; callback: number;
  noAnswer: number; rejected: number; working: number; newLeads: number;
};
type Outcome = {eventId: string; leadId: string; project: string; status: string; at: string; campaignId: string | null; campaign: string | null};
type Feedback = {startDate: string; endDate: string; projects: ProjectOutcomes[]; recent: Outcome[]};
const stamp = localizedDate({day:'numeric', month:'short', hour:'2-digit', minute:'2-digit', timeZone:'UTC'});
const statuses: Record<string,string> = {new:'New', new_lead:'New', newLeads:'New', not_started:'New', pending:'Pending', callback:'Callback', no_answer:'No answer', contacting:'In progress', working:'In progress', confirmed:'Confirmed', bypassed:'No confirmation required', rejected:'Rejected'};
const columns = [
  ['newLeads','New'], ['working','In progress'], ['callback','Callback'], ['noAnswer','No answer'],
  ['confirmed','Confirmed'], ['rejected','Rejected'], ['sold','Sold'],
] as const;

export function SalesFeedback({params, version}: {params:string; version:number}) {
  const path = useBuyerPath(buyingPath + '/sales-feedback?' + params);
  const [result,setResult] = useState<{path:string; data?:Feedback}>();
  const [retry,setRetry] = useState(0);
  const [open,setOpen] = useState<Outcome|null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api<Feedback>(path,{signal:controller.signal}).then(data=>{
      if (!controller.signal.aborted) setResult({path,data});
    }).catch(()=>{if (!controller.signal.aborted) setResult({path});});
    return ()=>controller.abort();
  },[path,version,retry]);
  const feedback = result?.path === path ? result.data : undefined;
  return <section className="buyer-panel buyer-sales-feedback" id="sales-feedback" aria-labelledby="buyer-sales-title">
    <header className="buyer-panel-heading"><div>
      <h2 id="buyer-sales-title">{ui("Sales feedback")}</h2>
      <p>{ui("Latest CRM status of leads received in the selected period.")}</p>
    </div><MessageSquare size={19} aria-hidden="true"/></header>
    {!feedback ? result?.path === path
      ? <p className="buyer-empty" role="alert">{ui("Could not load sales feedback. ")}<button type="button" className="buyer-text-action" onClick={()=>setRetry(n=>n+1)}>{ui("Try again")}</button></p>
      : <p className="buyer-empty" role="status">{ui("Loading sales feedback…")}</p>
    : <>
      {feedback.projects.length ? <div className="buyer-table-scroll"><table className="buyer-table buyer-outcomes-table">
        <thead><tr><th scope="col">{ui("Offer")}</th><th scope="col">{ui("Leads")}</th>{columns.map(([key,label])=><th key={key} scope="col">{ui(label)}</th>)}</tr></thead>
        <tbody>{feedback.projects.map(p=><tr key={p.projectId}><th scope="row">{p.project}</th><td data-label={ui("Leads")}>{p.submitted}</td>
          {columns.map(([key,label])=><td data-label={ui(label)} data-outcome={key} key={key}>{p[key]}</td>)}</tr>)}</tbody>
      </table></div> : <p className="buyer-empty">{ui("No leads received for this selection.")}</p>}
      {!!feedback.recent.length && <details className="buyer-outcome-journal">
        <summary>{ui("Recent CRM updates ")}<span>{feedback.recent.length}</span></summary>
        <ul>{feedback.recent.map(row=><li key={row.eventId}>
          <div><strong>{row.campaign || row.project}</strong><small>{row.project} · <time dateTime={row.at}>{stamp.format(new Date(row.at))} UTC</time></small></div>
          <span className="buyer-status" data-state={row.status === 'confirmed'||row.status==='sold' ? 'Active' : ''}>{statuses[row.status] ?? row.status.replaceAll('_',' ')}</span>
          <button className="buyer-text-action" aria-label={ui('View comments and qualification for lead {0}',row.leadId)} type="button" onClick={()=>setOpen(row)}>{ui("Comments ")}<ArrowUpRight size={14} aria-hidden="true"/></button>
        </li>)}</ul>
      </details>}
    </>}
    {open && <BuyerLeadNotes key={open.leadId} lead={{id:open.leadId, reference:open.leadId, fullName:'', project:open.project}} date={stamp} close={()=>setOpen(null)}/>}
  </section>;
}
