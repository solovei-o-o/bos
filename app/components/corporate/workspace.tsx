'use client';
import { lazy, Suspense, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api, jsonBody } from '../api';
import { localeFormat, useI18n } from '../i18n';
import type { AppRole, Session } from '../leadgen/types';
import {deskText,eventLabels,type DeskWord} from './desk-copy';
import {ModuleBoundary} from './module-boundary';
import {launchText,type LaunchWord} from './launch-copy';
import {allowedAreas,type Area} from './office-navigation';
import './office.css';
import './core-x.css';

const FinancePanel=lazy(()=>import('./finance'));
const PlanningPanel=lazy(()=>import('./planning').then(m=>({default:m.PlanningPanel})));
const MaterialsPanel=lazy(()=>import('./materials').then(m=>({default:m.MaterialsPanel})));
const MonitorPanel=lazy(()=>import('./symbiotic').then(m=>({default:m.MonitorPanel})));
const GoalsPanel=lazy(()=>import('./goals').then(m=>({default:m.GoalsPanel})));
const BudgetPanel=lazy(()=>import('./budget').then(m=>({default:m.BudgetPanel})));
const PhoneConsole=lazy(()=>import('../leadgen/phone-console').then(m=>({default:m.PhoneConsole})));
const GrowthPanel=lazy(()=>import('./growth').then(m=>({default:m.GrowthPanel})));
const ClientHandoffsPanel=lazy(()=>import('./client-links').then(m=>({default:m.ClientHandoffsPanel})));
const PublishingPanel=lazy(()=>import('./publishing').then(m=>({default:m.PublishingPanel})));
const CommunityPanel=lazy(()=>import('./publishing').then(m=>({default:m.CommunityPanel})));
const WorkInboxPanel=lazy(()=>import('./inbox').then(m=>({default:m.WorkInboxPanel})));
const HandoffsPanel=lazy(()=>import('./handoffs').then(m=>({default:m.HandoffsPanel})));
const AuditPanel=lazy(()=>import('./launch').then(m=>({default:m.AuditPanel})));
const OnboardingPanel=lazy(()=>import('./launch').then(m=>({default:m.OnboardingPanel})));
const NodeWorkPanel=lazy(()=>import('./node-work').then(m=>({default:m.NodeWorkPanel})));


export function CorporatePanel({session,area}:{session:Session;area:Area}) {
  const {locale}=useI18n();
  const role=session.appRole!;
  if (!allowedAreas(role).includes(area)) return null;
  const wait=<p role="status" className="office-module-loading">{launchText(locale,'loading')}</p>;
  function currentPanel() {
    switch(area) {
      case 'growth':return <GrowthPanel/>;
      case 'client-handoffs':return <ClientHandoffsPanel/>;
      case 'node-work':return <NodeWorkPanel session={session}/>;
      case 'publishing':return <PublishingPanel role={role}/>;
      case 'community':return <CommunityPanel role={role}/>;
      case 'telephony':return <PhoneConsole apiClient={api}/>;
      case 'inbox':return <WorkInboxPanel/>;
      case 'goals':return <><GoalsPanel/>{role==='owner'&&<MonitorPanel/>}</>;
      case 'budget':return <BudgetPanel/>;
      case 'handoffs':return <HandoffsPanel needsPairing={session.needsDotPairing}/>;
      case 'onboarding':return <OnboardingPanel role={role} workUrl="/crm"/>;
      case 'audit':return <AuditPanel/>;
      case 'planning':return <PlanningPanel/>;
      case 'finance':return <FinancePanel/>;
      case 'materials':return <MaterialsPanel/>;
      case 'updates':return <FeedPanel role={role}/>;
    }
  }

  return <div className="core-shell" data-dot-context={'/core?tab='+area}>
    <div className="office-main"><div className="office-body"><div className="core-content">
      <ModuleBoundary><Suspense fallback={wait}>{currentPanel()}</Suspense></ModuleBoundary>
    </div></div></div>
  </div>;
}
type News={eventKey:string;area:string;kind:string;label:string;at:string;readAt:string|null};
type Cursor={before:string;beforeKey:string};
type Feed={events:News[];observedAt:string;next:Cursor|null};
function useSnapshot<T>(path:string) {
  const [tick,setTick]=useState(0);
  const [snapshot,setSnapshot]=useState<{path:string;data:T|null;error:boolean}|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    let sequence=0;
    async function read(){
      const request=++sequence;
      try{
        const data=await api<T>(path,{signal:controller.signal});
        if(!controller.signal.aborted&&request===sequence)setSnapshot({path,data,error:false});
      }catch{
        if(!controller.signal.aborted&&request===sequence)setSnapshot({path,data:null,error:true});
      }
    }
    void read();
    const visible=()=>{if(document.visibilityState==='visible')void read();};
    const timer=window.setInterval(visible,30000);
    document.addEventListener('visibilitychange',visible);
    return()=>{controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
  },[path,tick]);
  const current=snapshot?.path===path?snapshot:null;
  return {data:current?.data??null,error:current?.error??false,refresh:()=>setTick(v=>v+1)};
}
function FeedPanel({role}:{role:AppRole}) {
  const {locale}=useI18n(), t=(k:DeskWord)=>deskText(locale,k);
  const [unread,setUnread]=useState(false),[cursor,setCursor]=useState<Cursor|null>(null),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
  const params=new URLSearchParams({...cursor,...(unread?{unread:'1'}:{})});
  const {data,error,refresh}=useSnapshot<Feed>('/api/core/feed?'+params);
  const unreadKeys=data?.events.filter(e=>!e.readAt).map(e=>e.eventKey)??[];
  async function mark(){setBusy(true);setFailed(false);try{await api('/api/core/feed',{method:'POST',...jsonBody({keys:unreadKeys})});refresh();}catch{setFailed(true);}finally{setBusy(false);}}
  return <section className="desk-panel"><div className="desk-head"><h2>{t(['owner','admin'].includes(role)?'latest':'personal')}</h2><button onClick={refresh}><RefreshCw size={16}/>{t('refresh')}</button></div>
    <div className="desk-filter"><label><input type="checkbox" checked={unread} onChange={e=>{setUnread(e.target.checked);setCursor(null);}}/>{t('unread')}</label>{data&&<small>{t('checked')} · {new Date(data.observedAt).toLocaleTimeString(localeFormat(locale))}</small>}</div>
    {(error||failed)&&<p role="alert">{t('error')}</p>}{!data&&!error&&<p role="status">{t('loading')}</p>}
    {data&&(!data.events.length?<p>{t('empty')}</p>:<ul className="desk-feed">{data.events.map(e=><li key={e.eventKey} data-unread={!e.readAt}><div><small>{(['goals','budget','onboarding','handoffs','audit'].includes(e.area)?launchText(locale,e.area as LaunchWord):t(e.area as DeskWord))}</small><strong>{eventLabels[e.kind]?t(eventLabels[e.kind]):e.kind.replace(/[._]/g,' ')}</strong>{e.label&&<span>{e.label}</span>}</div><div><time dateTime={e.at}>{new Date(e.at).toLocaleString(localeFormat(locale))}</time><small>{t(e.readAt?'read':'fresh')}</small></div></li>)}</ul>)}
    <footer>{!!unreadKeys.length&&<button disabled={busy} onClick={mark}>{t('mark')}</button>}{data?.next&&<button onClick={()=>setCursor(data.next)}>{t('older')}</button>}{cursor&&<button onClick={()=>setCursor(null)}>{t('newest')}</button>}</footer></section>;
}
