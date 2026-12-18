'use client'
import {useCallback,useEffect,useState,type FormEvent} from 'react'
import {useI18n} from '../i18n'
import {jsonBody} from '../api'
import {adminBase} from '../leadgen/api'
import {Alert,Busy,Field} from '../leadgen/ui'
import {salesText} from '../leadgen/sales-text'
import type {Api} from '../leadgen/types'

type Project={id:string;name:string;memberId:string|null;revision:number;eligible:{id:string;name:string;status:'active'|'pending'}[]}
const url=adminBase+'/sales-routing'
export function SalesRouting({apiClient}:{apiClient:Api}) {
 const {locale}=useI18n(),t=salesText[locale]
 const [projects,setProjects]=useState<Project[]|null>(null),[failed,setFailed]=useState(false)
 const reload=useCallback((signal?:AbortSignal)=>
  apiClient<{projects:Project[]}>(url,{signal})
    .then(data=>{if(!signal?.aborted){setProjects(data.projects);setFailed(false)}})
    .catch(()=>{if(!signal?.aborted)setFailed(true)}),[apiClient])
 useEffect(()=>{const c=new AbortController();void reload(c.signal);return()=>c.abort()},[reload])
 return <section className="ig-panel"><h3>{t.routing}</h3><p className="lg-help">{t.routingHint}</p>
  <button type="button" className="lg-inline-button" onClick={()=>void reload()}>{t.refresh}</button>
  {failed?<Alert error>{t.unavailable}</Alert>:!projects?<Busy/>:null}
  {projects&&!projects.length&&<p>{t.empty}</p>}
  {projects?.map(p=><RoutingRow key={p.id+':'+p.revision} project={p} apiClient={apiClient} onSaved={()=>reload()}/>)}
 </section>
}
function RoutingRow({project:p,apiClient,onSaved}:{project:Project;apiClient:Api;onSaved:()=>Promise<void>}) {
 const {locale}=useI18n(),t=salesText[locale]
 const [choice,setChoice]=useState(p.memberId||''),[busy,setBusy]=useState(false),[error,setError]=useState<'conflict'|'unavailable'|null>(null)
 const unavailable=p.memberId&&!p.eligible.some(m=>m.id===p.memberId)
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy)return
  setBusy(true);setError(null)
  try{await apiClient(url+'/'+encodeURIComponent(p.id),{method:'PUT',...jsonBody({memberId:choice||null,revision:p.revision})});await onSaved()}
  catch(cause){setError((cause as {status?:number}).status===409?'conflict':'unavailable')}
  finally{setBusy(false)}
 }
 return <form className="lg-form-body" onSubmit={save}>
  <Field label={p.name} hint={p.eligible.length?undefined:t.noneEligible}><select value={choice} onChange={e=>setChoice(e.target.value)} disabled={busy}>
   <option value="">{t.unassigned}</option>
   {unavailable&&<option value={p.memberId!} disabled>{t.disabled}</option>}
   {p.eligible.map(m=><option value={m.id} key={m.id}>{m.name}{m.status==='pending'?' · '+t.pending:''}</option>)}
  </select></Field>
  {error&&<Alert error>{t[error]}</Alert>}
  <button type="submit" className="lr-secondary" disabled={busy||choice===(p.memberId||'')}>{t.save}</button>
 </form>
}
