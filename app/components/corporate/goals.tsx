'use client';
import { useRef, useState, type FormEvent } from 'react';
import { useI18n } from '../i18n';
import { api, jsonBody } from '../api';
import type { readCoreGoals } from '../../server/core-goals';
import { goalCopy,goalOutcome,goalTitle,type GoalLabels } from './goals-copy';
import { planningLabels } from './planning-labels';
import { symText } from './symbiotic-copy';
import { useLivePanel } from './live-panel';
import './planning.css';
import './goals.css';

type Data=Awaited<ReturnType<typeof readCoreGoals>>;
type Goal=Data['goals'][number];
type Write=(p:Record<string,unknown>)=>Promise<boolean>;
function GoalForm({goal,data,l,write,busy}:{goal?:Goal;data:Data;l:GoalLabels;write:Write;busy:boolean}){
  const [stage,setStage]=useState<Goal['stage']>(goal?.stage??'active');
  const {locale}=useI18n(),p=planningLabels[locale];
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const form=event.currentTarget, fields=new FormData(form);
    const title=String(fields.get('title')??''),outcome=String(fields.get('outcome')??'');
    const base={title:goal && title===goalTitle(goal.id,goal.title,l)?goal.title:title,outcome:goal && outcome===goalOutcome(goal.id,goal.outcome,l)?goal.outcome:outcome,stage};
    const ok=await write(goal?{action:'edit',id:goal.id,revision:goal.revision,...base,...(stage==='completed'?{completionNote:fields.get('completionNote')}:{})}:
      {action:'create',nodeId:fields.get('node'),...base});
    if(ok){if(!goal){form.reset();setStage('active');}form.closest('details')?.removeAttribute('open');}
  }
  function nodeName(n:Data['nodes'][number]){return ['core','ngo','boarding','media','meta','google','offers','adu','garage'].includes(n.id)?p[n.id as keyof typeof p]:n.title;}
  return <form className="plan-form goal-form" onSubmit={submit}><fieldset disabled={busy}>
    {!goal&&<label>{l.node}<select name="node" defaultValue="core">{data.nodes.map(n=><option value={n.id} key={n.id}>{nodeName(n)}</option>)}</select></label>}
    <label>{l.title}<input name="title" maxLength={160} required defaultValue={goal?goalTitle(goal.id,goal.title,l):''}/></label>
    <label>{l.outcome}<textarea name="outcome" maxLength={2400} required defaultValue={goal?goalOutcome(goal.id,goal.outcome,l):''}/></label>
    {goal?.id==='office-onboarding-financial-plan'&&<small>{l.updatedInstructions}</small>}
    <label>{l.stage}<select value={stage} onChange={e=>setStage(e.target.value as Goal['stage'])}>
      <option value="active">{l.active}</option>
      {goal&&goal.stage!=='idea'&&<option value="completed">{l.completed}</option>}</select></label>
    {stage==='completed'&&<label>{l.note}<textarea name="completionNote" required maxLength={2400} defaultValue={goal?.completionNote??''}/></label>}
    <button type="submit">{l.save}</button>
  </fieldset></form>;
}

export function GoalsPanel(){
  const {locale}=useI18n(),l=goalCopy[locale],pl=planningLabels[locale];
  const [target]=useState(()=>typeof window==='undefined'?null:new URLSearchParams(window.location.search).get('goal'));
  const requestedEdit=typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('edit')==='1';
  const [page,setPage]=useState(1),[version,setVersion]=useState(0),[busy,setBusy]=useState(false);
  const params=new URLSearchParams({page:String(page),...(target?{id:target}:{})})
  const {data,error:readFailed}=useLivePanel<Data>('/api/core/goals?'+params,{version})
  const [writeError,setError]=useState<keyof GoalLabels|null>(null),[saved,setSaved]=useState(false);
  const pending=useRef<{key:string;id:string}|null>(null),lock=useRef(false);
  const error=readFailed?'error':writeError
  const current=useLivePanel<{directionRevision:number;direction:{id:string}|null}>(data?.canDefine?'/api/core/direction':null);
  const [directionNotice,setDirectionNotice]=useState<'changed'|'failed'|'chosen'|null>(null);
  async function chooseDirection(id:string){
    if(!data?.canDefine||!current.data||lock.current)return;
    lock.current=true;setBusy(true);setDirectionNotice(null);
    try{
      const result=await api<NonNullable<typeof current.data>>('/api/core/direction',{method:'POST',...jsonBody({goalId:id,revision:current.data.directionRevision})});
      current.replace(result);setDirectionNotice('chosen');
    }catch(cause){setDirectionNotice((cause as {status?:number}).status===409?'changed':'failed');current.reload();}
    finally{lock.current=false;setBusy(false);}
  }
  async function write(payload:Record<string,unknown>){
    if(lock.current)return false;lock.current=true;setBusy(true);setError(null);setSaved(false);
    const key=JSON.stringify(payload);if(pending.current?.key!==key)pending.current={key,id:crypto.randomUUID()};
    try{await api('/api/core/goals',{method:'POST',...jsonBody({...payload,requestId:pending.current.id})});pending.current=null;setSaved(true);setVersion(v=>v+1);return true;}
    catch(e){const {status,code}=e as {status?:number;code?:string};setError(code==='goal_evidence_required'?'gate':status===409?'stale':status===422?'invalid':'error');return false;}
    finally{lock.current=false;setBusy(false);}
  }
  return <section className="core-planning core-goals"><header className="plan-header"><h2>{l.goals}</h2>
    <button onClick={()=>{setError(null);setVersion(v=>v+1)}}>{l.retry}</button></header>
    {target&&<a href="/core?tab=goals">{symText(locale,'allGoals')}</a>}
    {directionNotice&&<p role={directionNotice==='chosen'?'status':'alert'}>{symText(locale,directionNotice)}</p>}
    {data?.canDefine&&current.error&&<p role="alert">{symText(locale,'controlError')} <button type="button" onClick={current.reload}>{l.retry}</button></p>}
    {error&&<p role="alert">{l[error]}</p>}{saved&&<p role="status">{l.saved}</p>}
    {!data&&!error&&<p>{l.loading}</p>}{data&&<>
      {data.canDefine&&!target&&<details className="goal-create"><summary>{l.add}</summary><GoalForm l={l} data={data} busy={busy} write={write}/></details>}
      {data.goals.length===0&&<p>{target?symText(locale,'noAccessible'):data.canDefine?l.emptyOwner:l.empty}</p>}
      {data.goals.filter(g=>g.stage!=='idea').map(g=>{
        const initial=g.id==='office-onboarding-financial-plan',n={id:g.nodeId,title:g.nodeTitle};
        const node=n&&['core','ngo','boarding','media','meta','google','offers','adu','garage'].includes(n.id)?pl[n.id as keyof typeof pl]:n?.title;
        const params=new URLSearchParams({tab:'planning',goal:g.id,node:g.taskNodeId});
        return <article className="goal-card" key={g.id}>
          <small>{node} · {g.stage==='completed'?l.completed:l.active}</small>
          <h3 dir="auto">{goalTitle(g.id,g.title,l)}</h3>{g.outcome&&<p dir="auto">{goalOutcome(g.id,g.outcome,l)}</p>}
          <>{g.tasks>0?<div><small>{data.officeScope?l.scope:l.own}</small><progress max={g.tasks} value={g.done} aria-label={l.progress}/>
            <div className="goal-stats"><span>{l.done} <b>{g.done} / {g.tasks}</b></span><span>{l.open} <b>{g.open}</b></span>
              {g.overdue>0&&<span className="goal-risk">{l.late} <b>{g.overdue}</b></span>}{g.blocked>0&&<span className="goal-risk">{l.blocked} <b>{g.blocked}</b></span>}</div></div>:<small>{data.officeScope?l.noTasks:l.noOwnTasks}</small>}
          {initial&&data.evidence&&<div className="goal-stats"><a href="/core?tab=onboarding">{l.people} <b>{data.evidence.ready} / {data.evidence.total}</b></a><a href="/core?tab=budget">{l.budget} · {data.evidence.approved?l.accepted:l.pending}</a></div>}
          {initial&&!data.evidence&&<p><a href="/core?tab=onboarding">{l.onboarding}</a></p>}
          {g.stage==='active'&&<p><a href={'/core?'+params}>{l.tasks}</a></p>}</>
          {g.completionNote&&<p><strong>{l.note}</strong> {g.completionNote}</p>}
          {data.canDefine&&g.stage==='active'&&g.nodeId==='core'&&current.data&&(g.id===current.data.direction?.id?<p><strong>{symText(locale,'selected')}</strong></p>:
            <button type="button" onClick={()=>chooseDirection(g.id)} disabled={busy}>{symText(locale,'choose')}</button>)}
          {data.canDefine&&<details open={target===g.id&&requestedEdit||undefined}><summary>{l.edit}</summary><GoalForm key={g.revision} goal={g} l={l} data={data} busy={busy} write={write}/></details>}
        </article>;
      })}
      {(page>1||data.more)&&<footer><button disabled={page===1} onClick={()=>setPage(p=>p-1)}>{l.prev}</button> <button disabled={!data.more} onClick={()=>setPage(p=>p+1)}>{l.next}</button></footer>}
    </>}</section>
}
