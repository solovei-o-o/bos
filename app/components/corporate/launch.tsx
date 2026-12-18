'use client';
import {useState} from 'react';
import { Check,Circle } from 'lucide-react';
import {api,jsonBody} from '../api';
import {useI18n,localeFormat} from '../i18n';
import {deskText} from './desk-copy';
import {goalCopy,goalTitle,goalOutcome} from './goals-copy';
import {launchText,roleAction,type LaunchWord} from './launch-copy';
import type {AppRole} from '../leadgen/types';
import type {readOnboarding} from '../../server/core-onboarding';
import type {readAudit} from '../../server/core-audit';

import {PanelState as Waiting,useLivePanel as useRemote} from './live-panel';

export function OnboardingPanel({role,workUrl}:{role:AppRole;workUrl:string}){
 const {locale}=useI18n(),t=(k:LaunchWord)=>launchText(locale,k);
 const {data,error,reload}=useRemote<Awaited<ReturnType<typeof readOnboarding>>>('/api/core/onboarding');
 const [busy,setBusy]=useState(false),[errorKey,setErrorKey]=useState<'goalChanged'|'saveError'|null>(null);
 if(!data)return <Waiting error={error} reload={reload}/>;
 const {me,goal,roster}=data;
 async function confirm(step:'role'|'goal'){setBusy(true);setErrorKey(null);try{await api('/api/core/onboarding',{method:'POST',...jsonBody({step,...(step==='goal'?{goalRevision:goal?.revision}:{})})});reload();}catch(e){if((e as {code?:string}).code==='onboarding_changed'){setErrorKey('goalChanged');reload();}else setErrorKey('saveError');}finally{setBusy(false);}}
 const check=(yes:boolean)=>yes?<Check aria-label={t('check')} size={19}/>:<Circle aria-label={t('notYet')} size={16}/>;
 return <div className="launch-stack"><section className="office-group"><h2>{t('mySteps')}</h2><ul className="office-checklist">
 <li>{check(true)}<div><strong>{t('signIn')}</strong><small>{deskText(locale,role==='finance'?'financeRole':role)}</small></div></li>
 <li>{check(!!me.roleRead)}<div><strong>{t('role')}</strong><p>{roleAction(locale,role)}</p><a href={workUrl}>{t('openRole')}</a>{!me.roleRead&&<button className="core-primary" disabled={busy} onClick={()=>confirm('role')}>{t('ackRole')}</button>}</div></li>
 <li>{check(!!me.goalRead)}<div><strong>{t('goal')}</strong><p dir="auto">{goal?goalTitle(goal.id,goal.title,goalCopy[locale]):t('noGoal')}</p>{goal&&<p dir="auto">{goalOutcome(goal.id,goal.outcome,goalCopy[locale])}</p>}{!me.goalRead&&<button className="core-primary" disabled={!me.roleRead||!goal||busy} onClick={()=>confirm('goal')}>{t('ackGoal')}</button>}</div></li>
 </ul>{errorKey&&<p role="alert">{t(errorKey)}</p>}</section>
 {roster&&<section className="office-group"><h2>{t('team')}</h2><ul className="office-rows">{roster.map(m=><li key={m.principalId}><div><strong>{m.principalId==='@owner'?deskText(locale,'owner'):m.name}</strong><small>{deskText(locale,m.appRole==='finance'?'financeRole':m.appRole as AppRole)}</small></div><span>{m.ready?t('prepared'):m.memberState==='pending'?t('waiting'):!m.roleRead?t('role'):t('goal')}</span></li>)}</ul>{role==='owner'&&<a href="/owner?tab=members">{t('members')}</a>}</section>}</div>;
}
export function AuditPanel(){
 const {locale}=useI18n(),t=(k:LaunchWord)=>launchText(locale,k);
 const [channel,setChannel]=useState(''),[page,setPage]=useState<{before:string;cursor:string}|null>(null);
 const {data,error,reload}=useRemote<Awaited<ReturnType<typeof readAudit>>>('/api/core/audit?'+new URLSearchParams({...page,...(channel?{channel}:{})}));
 return <section className="office-group"><label className="office-label">{t('source')}<select value={channel} onChange={e=>{setPage(null);setChannel(e.target.value);}}>{['all','site','dot'].map(k=><option key={k} value={k==='all'?'':k}>{t(k as LaunchWord)}</option>)}</select></label>
 {!data?<Waiting error={error} reload={reload}/>:!data.entries.length?<p>{t('noEvents')}</p>:<ul className="office-rows">{data.entries.map(row=><li key={row.id}><details><summary><span><strong>{row.actor}</strong> · {t(row.channel as LaunchWord)}<small>{row.operation.replace(/^crm_core_|^(post|put|patch|delete)\.core\./,'').replace(/[._]/g,' ')}</small></span><span>{t(row.outcome as LaunchWord)}<small>{new Date(row.at).toLocaleString(localeFormat(locale))}</small></span></summary><p>{t('ref')} · <bdi>{row.id}</bdi>{row.status?' · HTTP '+row.status:''}</p></details></li>)}</ul>}
 <footer>{page&&<button onClick={()=>setPage(null)}>{t('latest')}</button>}{data?.next&&<button onClick={()=>setPage(data.next)}>{t('older')}</button>}</footer></section>;
}
