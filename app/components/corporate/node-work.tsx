'use client';

import {useCallback,useEffect,useRef,useState,type RefObject} from 'react';
import {BookLock,Check,CloudOff,FileDown,LockKeyhole,MessagesSquare,Plus,RefreshCw,UsersRound} from 'lucide-react';
import {api,jsonBody} from '../api';
import {useI18n,localeFormat} from '../i18n';
import type {Session} from '../leadgen/types';
import {discussionUrl} from './campaign';
import {nodeWords,type NodeWorkLabel} from './node-work-copy';
import {archiveLimit,openDraft,sealDraft,type DraftFields,type DraftScope} from './node-work-file';
import {offlineDocument} from './node-work-offline';
import './node-work.css';

type Row = DraftFields & {postId:string|null;updatedAt:string};
type Project = {id:string;name:string;nodeId:string|null;nodeTitle:string|null};
type View = {projects:Project[];projectId:string|null;scopeKey:string|null;drafts:Row[];page:number;more:boolean};
type Labels = (key:NodeWorkLabel)=>string;
type Command = DraftScope & {action:'save'|'publish';id:string;revision:number;requestId:string;teamUpdate:string;privateNote?:string};
type Receipt = {id:string;revision:number;postId:string|null};
const endpoint='/api/core/node-work';
const fresh=():DraftFields=>({id:crypto.randomUUID(),revision:0,privateNote:'',teamUpdate:''});
function fields(r:DraftFields):DraftFields {return {id:r.id,revision:r.revision,privateNote:r.privateNote,teamUpdate:r.teamUpdate};}
function failureStatus(e:unknown){return (e as {status?:number}|null)?.status;}
function useLeaveGuard(dirty:boolean,l:Labels){
  useEffect(()=>{
    if(!dirty)return;
    const unload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    const navigate=(e:MouseEvent)=>{
      const a=e.target instanceof Element?e.target.closest('a[href]'):null;
      if(!(a instanceof HTMLAnchorElement)||a.target==='_blank'||e.button!==0||e.metaKey||e.altKey||e.shiftKey||e.ctrlKey)return;
      if(!window.confirm(l('leave'))){e.preventDefault();e.stopPropagation();}
    };
    window.addEventListener('beforeunload',unload);
    document.addEventListener('click',navigate,true);
    return ()=>{window.removeEventListener('beforeunload',unload);document.removeEventListener('click',navigate,true);};
  },[dirty,l]);
}
function OfflineFile({scope,draft,onRestore,l}:{scope:DraftScope;draft:DraftFields;onRestore:(draft:DraftFields)=>void;l:Labels}){
  const {locale}=useI18n();
  const [expanded,setExpanded]=useState(false),[restore,setRestore]=useState(false);
  const [secret,setSecret]=useState(''),[shown,setShown]=useState(false),[recover,setRecover]=useState(''),[file,setFile]=useState<File|null>(null);
  const [message,setMessage]=useState<NodeWorkLabel|null>(null),[busy,setBusy]=useState(false);
  const mounted=useRef(true),lock=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  function clear(){setSecret('');setShown(false);setRecover('');setFile(null);setMessage(null);setRestore(false);}
  async function download(){
    if(lock.current)return;
    lock.current=true;setBusy(true);setMessage(null);
    try{
      const archive=await sealDraft(scope,draft);if(!mounted.current)return;
      const portable=await offlineDocument(archive.file,locale);if(!mounted.current)return;
      const url=URL.createObjectURL(new Blob([portable],{type:'text/html;charset=utf-8'}));
      const a=document.createElement('a');a.href=url;a.download='Core-draft.corework.html';a.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setSecret(archive.key);setShown(true);
    }catch{if(mounted.current)setMessage('failedBackup');}
    finally{lock.current=false;if(mounted.current)setBusy(false);}
  }
  async function unlock(){
    if(!file||lock.current)return;lock.current=true;setBusy(true);setMessage(null);
    try{
      if(file.size>archiveLimit)throw Error('file');
      const recovered=await openDraft(scope,await file.text(),recover);
      if(mounted.current){onRestore(recovered);clear();setExpanded(false);}
    }catch(error){if(mounted.current)setMessage(error instanceof Error&&error.message==='scope'?'wrongScope':'invalidFile');}
    finally{lock.current=false;if(mounted.current)setBusy(false);}
  }
  return <div className="node-file"><button type="button" className="node-link" aria-expanded={expanded} disabled={busy} onClick={()=>{clear();setExpanded(!expanded);}}><FileDown size={16}/>{l('backup')}</button>
    {expanded&&<div className="node-file-content"><p>{l('backupHelp')}</p>
      <div className="node-actions"><button type="button" disabled={busy||!draft.privateNote.trim()&&!draft.teamUpdate.trim()} onClick={download}>{l('download')}</button>
      <button type="button" disabled={busy} aria-expanded={restore} onClick={()=>{setRestore(!restore);setSecret('');setRecover('');setFile(null);setMessage(null);}}>{l('unlock')}</button></div>
      {secret&&<div><label>{l('recovery')}<input value={secret} readOnly type={shown?'text':'password'} dir="ltr" onFocus={e=>e.currentTarget.select()} autoComplete="off"/></label>
        <small>{l('keep')}</small><button type="button" className="node-link" onClick={()=>setShown(!shown)}>{l(shown?'hideKey':'getKey')}</button></div>}
      {restore&&<div className="node-file-restore"><label>{l('file')}<input type="file" accept=".html,.corework" onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
        <label>{l('recovery')}<input type="password" dir="ltr" autoComplete="off" maxLength={64} value={recover} onChange={e=>setRecover(e.target.value)}/></label>
        <button type="button" disabled={busy||!file||!recover.trim()} onClick={unlock}>{l('restore')}</button></div>}
      {message&&<p role="alert">{l(message)}</p>}
    </div>}
  </div>;
}
export function NodeWorkPanel({session}:{session:Session}){
  const {locale}=useI18n(),l=nodeWords(locale);
  if(session.appRole==='affiliate')return <p role="alert">{l('denied')}</p>;
  const key=JSON.stringify([session.tenantId,session.userId,session.appRole,session.scopeId,session.projectIds]);
  return <Notebook key={key}/>;
}
function Notebook(){
  const {locale}=useI18n(),l=nodeWords(locale);
  const [project,setProject]=useState(()=>typeof window==='undefined'?'':new URLSearchParams(window.location.search).get('project')??'');
  const [page,setPage]=useState(1),[tick,setTick]=useState(0),[view,setView]=useState<View|null>(null);
  const [online,setOnline]=useState(true),[verified,setVerified]=useState(false),[problem,setProblem]=useState<'denied'|'loadFail'|null>(null);
  const dirty=useRef(false);const pending=useRef(false);const sequence=useRef(0);
  const reload=useCallback(()=>{setTick(n=>n+1);},[]);
  const revoke=useCallback(()=>{sequence.current++;setView(null);setVerified(false);setProblem('denied');dirty.current=false;pending.current=false;},[]);
  useEffect(()=>{
    const offline=()=>{++sequence.current;setOnline(false);setVerified(false);};
    const connected=()=>{setOnline(navigator.onLine);setVerified(false);if(navigator.onLine)reload();};
    const visible=()=>{if(document.visibilityState==='visible')connected();};
    const restored=(e:PageTransitionEvent)=>{if(e.persisted){revoke();connected();}};
    if(!navigator.onLine)offline();
    window.addEventListener('pageshow',restored);
    window.addEventListener('online',connected);window.addEventListener('offline',offline);document.addEventListener('visibilitychange',visible);
    const t=window.setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine)reload();},45000);
    return ()=>{window.removeEventListener('pageshow',restored);window.removeEventListener('online',connected);window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',visible);window.clearInterval(t);};
  },[reload,revoke]);
  useEffect(()=>{
    if(!navigator.onLine)return;
    const controller=new AbortController(),n=++sequence.current;
    const params=new URLSearchParams({page:String(page)});if(project)params.set('projectId',project);
    api<View>(endpoint+'?'+params,{signal:controller.signal}).then(data=>{
      if(controller.signal.aborted||sequence.current!==n)return;
      setView(data);setVerified(true);setProblem(null);if(!project&&data.projectId)setProject(data.projectId);
    }).catch(e=>{
      if(controller.signal.aborted||sequence.current!==n)return;
      if([401,403,404].includes(failureStatus(e)??0)){revoke();return;}
      setVerified(false);setProblem('loadFail');
    });
    return ()=>controller.abort();
  },[project,page,tick,online,revoke]);
  function chooseProject(id:string){
    if(pending.current||dirty.current&&!window.confirm(l('leave')))return;
    ++sequence.current;dirty.current=false;pending.current=false;setView(null);setVerified(false);setProblem(null);setProject(id);setPage(1);
  }
  function reopen(){setProblem(null);setView(null);setVerified(false);setProject('');setPage(1);reload();}
  return <section className="node-work" aria-label={l('title')}>
    {!online&&<p className="node-banner" role="status"><CloudOff size={18}/>{l('offline')}</p>}
    {problem&&<div className="node-banner" role="alert">{l(problem)}<button type="button" disabled={!online} onClick={problem==='denied'?reopen:reload}>{l(problem==='denied'?'reopen':'retry')}</button></div>}
    {!view&&!problem&&online&&<p role="status">{l('loading')}</p>}
    {view&&<><header className="node-toolbar"><label>{l('project')}<select value={view.projectId??''} disabled={!online||!view.projects.length} onChange={e=>chooseProject(e.target.value)}>
      {!view.projects.length&&<option value="">{l('noProjects')}</option>}{view.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <button type="button" disabled={!online} aria-label={l('refresh')} title={l('refresh')} onClick={reload}><RefreshCw size={18}/></button></header>
      {view.projectId&&view.scopeKey?<DraftDesk key={view.projectId+'|'+view.scopeKey} view={view} scope={{projectId:view.projectId,scopeKey:view.scopeKey}} online={online&&verified}
        reload={reload} revoke={revoke} page={setPage} dirtyRef={dirty} pendingRef={pending}/>:<p>{l('noProjects')}</p>}
    </>}
  </section>;
}

type DeskProps = {view:View;scope:DraftScope;online:boolean;reload:()=>void;revoke:()=>void;page:(page:number)=>void;
  dirtyRef:RefObject<boolean>;pendingRef:RefObject<boolean>};
function DraftDesk({view,scope,online,reload,revoke,page,dirtyRef,pendingRef}:DeskProps){
  const {locale}=useI18n(),l=nodeWords(locale);
  const [draft,setDraft]=useState<DraftFields>(fresh),[base,setBase]=useState<DraftFields|null>(null),[post,setPost]=useState<string|null>(null);
  const [review,setReview]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState<NodeWorkLabel|null>(null);
  const [pending,setPending]=useState<Command|null>(null),[conflict,setConflict]=useState(false);
  const mounted=useRef(true),lock=useRef(false);
  const currentProject=view.projects.find(p=>p.id===scope.projectId);
  const dirty=base?base.privateNote!==draft.privateNote||base.teamUpdate!==draft.teamUpdate:!!(draft.privateNote||draft.teamUpdate);
  const source=view.drafts.find(r=>r.id===draft.id);
  const stale=conflict||!!source&&source.revision>draft.revision&&!pending;
  const latestPost=post;
  const editable=!latestPost&&!busy&&!review;
  useLeaveGuard(dirty||busy||!!pending,l);
  useEffect(()=>{dirtyRef.current=dirty||!!pending;pendingRef.current=busy;
    return()=>{dirtyRef.current=false;pendingRef.current=false;};},[dirty,busy,pending,dirtyRef,pendingRef]);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  function select(d:DraftFields,serverRow:Row|null){
    if(lock.current)return;
    setDraft(fields(d));setBase(serverRow?fields(serverRow):null);setPost(serverRow?.postId??null);setPending(null);setReview(false);setNotice(null);setConflict(false);
  }
  function canLeave(){return !lock.current&&(!(dirty||pending)||window.confirm(l('leave')));}
  function change(key:'privateNote'|'teamUpdate',value:string){setDraft(v=>({...v,[key]:value}));if(!pending)setNotice(null);}
  async function run(action:Command['action'],retry?:Command){
    if(!online||!navigator.onLine||lock.current||(!retry&&(!editable&&action==='save'||stale||latestPost)))return;
    if(!retry&&action==='publish'&&(!review||!base||dirty||!base.teamUpdate.trim()))return;
    const sent=retry??{...scope,id:draft.id,revision:draft.revision,requestId:crypto.randomUUID(),action,teamUpdate:draft.teamUpdate,
      ...(action==='save'?{privateNote:draft.privateNote}:{})};
    lock.current=true;setBusy(true);setNotice(null);
    try {
      const result=await api<Receipt>(endpoint,{method:'POST',...jsonBody(sent)});
      if(!mounted.current)return;
      setPending(null);setConflict(false);setReview(false);setPost(result.postId);
      const saved={id:result.id,revision:result.revision,privateNote:sent.privateNote??draft.privateNote,teamUpdate:sent.teamUpdate};
      setBase(saved);setDraft(v=>({...v,revision:result.revision}));setNotice(result.postId?'published':'saved');reload();
    }catch(e){
      if(!mounted.current)return;const status=failureStatus(e);
      if(status===401||status===403||status===404){revoke();return;}
      setReview(false);
      if(status===409){setPending(null);setConflict(true);setNotice(null);}
      else if(status===400||status===422){setPending(null);setNotice('invalid');}
      else {setPending(sent);setNotice('uncertain');}
    }finally{lock.current=false;if(mounted.current)setBusy(false);}
  }
  async function latest(){
    if(!online||!canLeave())return;
    lock.current=true;setBusy(true);
    try{
      const q=new URLSearchParams({projectId:scope.projectId,id:draft.id});
      const current=await api<View>(endpoint+'?'+q);
      if(!mounted.current)return;
      if(current.scopeKey!==scope.scopeKey||!current.drafts[0]){revoke();return;}
      lock.current=false;select(current.drafts[0],current.drafts[0]);reload();
    }catch(e){if(!mounted.current)return;if([401,403,404].includes(failureStatus(e)??0))revoke();else setNotice('loadFail');}
    finally{lock.current=false;if(mounted.current)setBusy(false);}
  }
  function recover(value:DraftFields){
    if(!canLeave())return;
    const row=view.drafts.find(i=>i.id===value.id);
    select(value,null);setNotice('restored');
    if(row&&(row.revision!==value.revision||row.postId))setConflict(true);
  }
  const stamp=(at:string)=>new Date(at).toLocaleString(localeFormat(locale),{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  return <>
    <div className="node-editor" aria-busy={busy}>
      <div className="node-editor-title"><span><BookLock size={21}/>{l('draft')}</span>
        <small>{latestPost?l('published'):dirty?l('unsaved'):draft.revision?l('saved'):null}</small></div>
      <label className="node-field"><span><LockKeyhole size={16}/>{l('note')}</span><small>{l('noteHelp')}</small>
        <textarea value={draft.privateNote} aria-label={l('note')} dir="auto" rows={5} maxLength={4000} spellCheck={false} autoComplete="off" readOnly={!editable} onChange={e=>change('privateNote',e.target.value)}/></label>
      <label className="node-field"><span><UsersRound size={17}/>{l('team')}</span><small>{l('teamHelp')}</small>
        <textarea value={draft.teamUpdate} aria-label={l('team')} dir="auto" rows={3} maxLength={1200} spellCheck={false} autoComplete="off" readOnly={!editable} onChange={e=>change('teamUpdate',e.target.value)}/></label>
      {stale&&<div className="node-banner node-conflict" role="alert"><p>{l('conflict')}</p><div className="node-actions">
        <button type="button" disabled={!online||busy} onClick={latest}>{l('latest')}</button>
        <button type="button" disabled={busy} onClick={()=>{select({...draft,id:crypto.randomUUID(),revision:0},null);setNotice('restored');}}>{l('separate')}</button></div></div>}
      {notice&&<div className="node-notice" role={notice==='uncertain'||notice==='invalid'||notice==='loadFail'?'alert':'status'}>{l(notice)}
        {pending&&<button type="button" disabled={!online||busy} onClick={()=>run(pending.action,pending)}>{l('retry')}</button>}</div>}
      {review&&!stale&&!latestPost?<section className="node-preview" aria-label={l('preview')}><h3>{l('preview')}</h3>
        <p className="node-audience"><UsersRound size={16}/><bdi>{currentProject?.name}</bdi></p><blockquote dir="auto">{base?.teamUpdate}</blockquote>
        <div className="node-actions"><button type="button" className="node-primary" disabled={!online||busy} onClick={()=>run('publish')}>{l('publish')}</button>
        <button type="button" disabled={busy} onClick={()=>setReview(false)}>{l('cancel')}</button></div></section>:
        latestPost?<a className="node-discussion" href={discussionUrl(scope.projectId,latestPost)}><MessagesSquare size={17}/>{l('feed')}</a>:
        <div className="node-actions"><button type="button" className="node-primary" disabled={!online||busy||!dirty||!!pending||stale||!draft.privateNote.trim()&&!draft.teamUpdate.trim()} onClick={()=>run('save')}>{l(busy?'busy':'save')}</button>
        <button type="button" disabled={!online||busy||!!pending||dirty||stale||!base?.teamUpdate.trim()} onClick={()=>{setReview(true);setNotice(null);}}>{l('share')}</button></div>}
      {!review&&!latestPost&&<OfflineFile key={draft.id} scope={scope} draft={draft} onRestore={recover} l={l}/>}
    </div>
    <section className="node-library"><div className="node-library-header"><h3>{l('drafts')}</h3><button type="button" disabled={busy} onClick={()=>{if(canLeave())select(fresh(),null);}}><Plus size={16}/>{l('new')}</button></div>
      {!view.drafts.length?<p>{l('empty')}</p>:<ul>{view.drafts.map((row,i)=><li key={row.id}><button type="button" disabled={busy} aria-current={draft.id===row.id?'true':undefined}
        onClick={()=>{if(canLeave())select(row,row);}}><span>{row.postId?<Check size={16}/>:<LockKeyhole size={16}/>}
        <bdi>{row.teamUpdate.trim().split('\n')[0].slice(0,90)||l('draft')+' · '+((view.page-1)*20+i+1)}</bdi></span>
        <time dateTime={row.updatedAt}>{stamp(row.updatedAt)}</time></button></li>)}</ul>}
      {(view.page>1||view.more)&&<div className="node-actions"><button type="button" disabled={view.page===1||!online||busy} onClick={()=>page(view.page-1)}>{l('prev')}</button><span>{view.page}</span>
        <button type="button" disabled={!view.more||!online||busy} onClick={()=>page(view.page+1)}>{l('next')}</button></div>}
    </section></>;
}
