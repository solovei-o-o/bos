'use client';

import {useRef,useState} from 'react';
import {Activity,ChevronDown,Pause,Play,RefreshCw} from 'lucide-react';
import {api,jsonBody} from '../api';
import {useI18n,localeFormat} from '../i18n';
import {PanelState,useLivePanel} from './live-panel';
import {isLaunchFollowup,symText,type SymWord} from './symbiotic-copy';
import type {SymbioticAction as Finding} from '../../server/symbiotic-monitor';
import './symbiotic.css';

type Monitor={enabled:boolean;revision:number;lastRunAt:string|null;recent:Finding[];active:number;waiting:number};
type Changed=Monitor&{created?:number;cleared?:number};
const endpoint='/api/core/symbiotic';
export function MonitorPanel(){
  const {locale}=useI18n(),t=(key:SymWord)=>symText(locale,key);
  const {data,error,reload,replace}=useLivePanel<Monitor>(endpoint);
  const lock=useRef(false),[busy,setBusy]=useState(false);
  const [notice,setNotice]=useState<string|null>(null),[issue,setIssue]=useState<'changed'|'failed'|null>(null);
  const fmt=new Intl.DateTimeFormat(localeFormat(locale),{dateStyle:'medium',timeStyle:'short'});
  const day=new Intl.DateTimeFormat(localeFormat(locale),{dateStyle:'medium',timeZone:'UTC'});
  const due=(value:string)=>value.length===10?day.format(new Date(value+'T00:00:00Z')):fmt.format(new Date(value));
  async function act(action:'run'|'settings'){
    if(!data||lock.current)return;
    lock.current=true;setBusy(true);setIssue(null);setNotice(null);
    try{
      const result=await api<Changed>(endpoint,{method:'POST',...jsonBody(action==='run'?{action}:{action,enabled:!data.enabled,revision:data.revision})});
      replace(result);
      if(action==='run')setNotice(t('newResult')+' · '+(result.created??0)+' / '+t('clearedResult')+' · '+(result.cleared??0));
      else setNotice(t(result.enabled?'monitoring':'paused'));
    }catch(cause){
      setIssue((cause as {status?:number}).status===409?'changed':'failed');
      reload();
    }finally{lock.current=false;setBusy(false);}
  }
  const finding=(r:Finding)=><li key={r.id} className="sym-finding">
    <div><div className="sym-finding-head"><strong>{t(r.kind)}</strong>
      {(r.clearedAt||r.status==='done')&&<span>{t(r.clearedAt?'cleared':'done')}</span>}</div>
      <p><bdi>{r.assignee}</bdi>{!isLaunchFollowup(r.kind)&&r.kind!=='callback'&&r.title&&<> · <bdi>{r.title}</bdi></>}</p>
      {r.sourceDue&&<small>{t('due')} · <time dateTime={r.sourceDue}>{due(r.sourceDue)}</time></small>}</div>
    {r.advice&&<details className="sym-advice"><summary>{t('advice')}</summary><p dir="auto">{r.advice}</p></details>}
    <div className="sym-links"><a href={r.taskHref}>{t('task')}</a><a href={r.sourceHref}>{t('source')}</a></div>
  </li>;
  return <section className="sym-card sym-monitor" aria-labelledby="sym-monitor-title">
    <header className="sym-head"><Activity size={19} aria-hidden="true"/><h2 id="sym-monitor-title">{t('monitor')}</h2>
      {data&&<span className="sym-mode" data-enabled={data.enabled}>{t(data.enabled?'monitoring':'paused')}</span>}</header>
    {!data?<PanelState error={error} reload={reload}/>:<>
      <div className="sym-monitor-state"><div><span>{t('active')}</span><strong>{data.active}</strong></div>
        <button type="button" disabled={busy||!data.enabled} onClick={()=>void act('run')}><RefreshCw size={15} aria-hidden="true"/>{t(busy?'running':'run')}</button></div>
      {data.waiting>0&&<p>{t('waiting')} · <strong>{data.waiting}</strong></p>}
      <p className="sym-seen">{data.lastRunAt?<>{t('last')} · <time dateTime={data.lastRunAt}>{fmt.format(new Date(data.lastRunAt))}</time></>:t('first')}</p>
      {notice&&<p role="status">{notice}</p>}
      {data.recent.length>0?<><ul className="sym-findings">{finding(data.recent[0])}</ul>
        {data.recent.length>1&&<details className="sym-more"><summary>{t('recent')}<ChevronDown size={15} aria-hidden="true"/></summary>
          <ul className="sym-findings">{data.recent.slice(1).map(finding)}</ul></details>}</>:<p>{t('noEvents')}</p>}
      <details className="sym-more"><summary>{t('controls')}<ChevronDown size={15} aria-hidden="true"/></summary>
        <p>{t('scope')}</p><button type="button" disabled={busy} onClick={()=>void act('settings')}>{data.enabled?<Pause size={15} aria-hidden="true"/>:<Play size={15} aria-hidden="true"/>}{t(data.enabled?'pause':'resume')}</button></details>
    </>}
    {issue&&<p role="alert">{t(issue)}</p>}
  </section>;
}
