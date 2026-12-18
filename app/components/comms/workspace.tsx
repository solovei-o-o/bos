'use client'
import {useFeedback} from '../team/feedback';
import {createContext,useContext,useCallback,useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {ArrowLeft,CheckCheck,Inbox,Mail,PenLine,RefreshCw,Reply,Send} from 'lucide-react';
import {api,jsonBody} from '../api';
import {localeFormat,useI18n} from '../i18n';
import {deskText} from '../corporate/desk-copy';
import type {CommsView} from '../../server/core-comms';
import {commsCopy,roleNameUk,type CommsCopy} from './copy';
import './workspace.css';

const Embedded=createContext(false);
function useLabels(){
  const {locale}=useI18n(),uk=useContext(Embedded);
  return {locale,embedded:uk,uk:locale==='uk',l:commsCopy[locale],dateLocale:localeFormat(locale)};
}

const kind='mail';
const endpoint='/api/core/comms';
type Folder='inbox'|'sent';
type Draft=NonNullable<CommsView['draft']>;
type Target={id:string;label:string};
type Editor={recipientId:string;threadId:string;subject:string;body:string};
const blank:Editor={recipientId:'',threadId:'',subject:'',body:''};
const emptyDraft=(d:Draft|null)=>!d||!(d.recipientId||d.subject||d.body||d.threadId);
const editorFor=(d:Draft|null):Editor=>d?{recipientId:d.recipientId??'',threadId:d.threadId??'',subject:d.subject,body:d.body}:{...blank};
function writeFolder(next:Folder|'external'){
  const url=new URL(window.location.href);
  if(next==='inbox')url.searchParams.delete('folder');else url.searchParams.set('folder',next==='external'?'shared':next);
  window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
}
function notify(){window.dispatchEvent(new Event('office:comms-updated'));}
function person(id:string,label:string,l:CommsCopy){return id==='@owner'||label==='@owner'?l.owner:label;}
function formatTime(value:string,locale:string){return new Date(value).toLocaleString(locale,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});}
async function post<T>(body:Record<string,unknown>){return api<T>(endpoint,{method:'POST',...jsonBody(body)});}

function Pager({page,more,change,instance,history=false}:{page:number;more:boolean;change:(n:number)=>void;instance:'contactsPage'|'listPage'|'historyPage';history?:boolean}){
  const {l}=useLabels();
  if(page===1&&!more)return null;
  return <nav className="comms-pages" aria-label={l[instance]}>
    <button type="button" disabled={page===1} onClick={()=>change(page-1)}>{history?l.newer:l.previous}</button>
    <small>{l.page} {page}</small><button type="button" disabled={!more} onClick={()=>change(page+1)}>{history?l.older:l.next}</button>
  </nav>;
}
function useMailbox(folder:Folder,threadId:string,page:number,messagePage:number,contactPage:number,search:string,enabled:boolean){
  const [bump,setBump]=useState(0);
  const [state,setState]=useState<{key:string;data:CommsView|null;error:boolean}|null>(null);
  const refresh=useCallback(()=>setBump(n=>n+1),[]);
  const key=kind+'|'+folder+'|'+threadId+'|'+page+'|'+messagePage;
  useEffect(()=>{
    if(!enabled)return;
    const a=new AbortController();let n=0;
    const query=new URLSearchParams({kind,page:String(page),messagePage:String(messagePage),contactPage:String(contactPage)});
    query.set('folder',folder);
    if(threadId)query.set('threadId',threadId);
    if(search)query.set('q',search);
    const read=async()=>{const turn=++n;try{
      const value=await api<CommsView>(endpoint+'?'+query,{signal:a.signal});
      if(!a.signal.aborted&&turn===n)setState({key,data:value,error:false});
    }catch{if(!a.signal.aborted&&turn===n)setState({key,data:null,error:true});}};
    void read();
    const visible=()=>{if(document.visibilityState==='visible')void read();};
    const timer=window.setInterval(visible,12000);
    document.addEventListener('visibilitychange',visible);window.addEventListener('focus',visible);
    return()=>{a.abort();clearInterval(timer);document.removeEventListener('visibilitychange',visible);window.removeEventListener('focus',visible);};
  },[folder,threadId,page,messagePage,contactPage,search,enabled,key,bump]);
  return {data:enabled&&state?.key===key?state.data:null,error:enabled&&state?.key===key&&state.error,refresh};
}

function ContactPicker({data,id,setId,page,setPage,query,setQuery,picked}:{data:CommsView;id:string;setId:(contact:Target)=>void;page:number;setPage:(n:number)=>void;query:string;setQuery:(q:string)=>void;picked:Target|null}){
  const {locale,l,uk}=useLabels();
  return <div className="comms-directory"><label>{l.find}<input type="search" aria-label={l.find} value={query} maxLength={80} onChange={e=>setQuery(e.target.value)} /></label>
    <label>{l.recipient}<select aria-label={l.recipient} value={id} onChange={e=>{const c=data.contacts.find(item=>item.id===e.target.value);setId({id:e.target.value,label:c?.label??''});}}>
      <option value="">{l.choose}</option>
      {id&&!data.contacts.some(c=>c.id===id)&&<option value={id}>{picked?.id===id?person(id,picked.label,l):l.recipient}</option>}
      {data.contacts.map(c=><option value={c.id} key={c.id}>{person(c.id,c.label,l)}{uk?(c.role==='owner'?'':' · '+roleNameUk[c.role]):' · '+deskText(locale,c.role==='finance'?'financeRole':c.role)}</option>)}
    </select></label>
    {!data.contacts.length&&<p className="comms-muted">{l.noContacts}</p>}
    <Pager page={page} more={data.moreContacts} change={setPage} instance="contactsPage"/>
  </div>;
}
export function MailPanel({external,embedded=false}:{external?:ReactNode;embedded?:boolean}){return <Embedded.Provider value={embedded}><Communications external={external}/></Embedded.Provider>;}

function Communications({external}:{external?:ReactNode}){
  const {cue}=useFeedback()
  const {l,dateLocale,embedded:uk}=useLabels();
  const [folder,setFolder]=useState<Folder>('inbox'),[outside,setOutside]=useState(false);
  const [thread,setThread]=useState(()=>{
    const id=uk&&typeof location!=='undefined'?new URLSearchParams(location.search).get('thread'):'';
    return id&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)?id:'';
  }),[page,setPage]=useState(1),[messagePage,setMessagePage]=useState(1);
  useEffect(()=>{
    if(!uk)return
    const url=new URL(window.location.href)
    if(!url.searchParams.has('thread')||url.searchParams.get('thread')===thread)return
    if(thread)url.searchParams.set('thread',thread)
    else url.searchParams.delete('thread')
    history.replaceState(history.state,'',url)
  },[uk,thread])
  const [contactPage,setContactPage]=useState(1),[search,setSearch]=useState(''),[query,setQuery]=useState('');
  const [compose,setCompose]=useState(false),[values,setValues]=useState<Editor>({...blank}),[picked,setPicked]=useState<Target|null>(null);
  const [boundDraft,setBoundDraft]=useState(false);
  const [dirty,setDirty]=useState(false),[baseRevision,setBaseRevision]=useState(0),[status,setStatus]=useState<keyof CommsCopy|null>(null);
  const [conflicted,setConflicted]=useState(false),[busy,setBusy]=useState(false);
  const lock=useRef(false),pending=useRef<{key:string;id:string;draftRevision?:number}>({key:'',id:''}),lastRead=useRef(''),active=useRef(true);
  const focusReturn=useRef<HTMLButtonElement|null>(null),detailHeading=useRef<HTMLHeadingElement>(null);
  const [focused,setFocused]=useState(true);
  const {data,error,refresh}=useMailbox(folder,thread,page,messagePage,contactPage,query,!outside);
  const selected=data?.selected;
  const threadName=selected?person(selected.peerId,selected.peerLabel,l):'';
  const draft=data?.draft??null,stored=!emptyDraft(draft);
  const showDetail=!!(compose||thread);
  const relatedDraft=stored&&boundDraft;
  const hasShared=!!external;
  useEffect(()=>{
    const sync=()=>{
      const url=new URL(window.location.href);
      if(url.searchParams.get(uk?'view':'tab')!=='mail')return;
      const requested=url.searchParams.get('folder');
      setOutside(hasShared&&requested==='shared');setFolder(requested==='sent'?'sent':'inbox');
    };
    sync();window.addEventListener('popstate',sync);return()=>window.removeEventListener('popstate',sync);
  },[hasShared,uk]);
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  useEffect(()=>{const t=window.setTimeout(()=>{setQuery(search.trim());setContactPage(1);},230);return()=>clearTimeout(t);},[search]);
  useEffect(()=>{
    const update=()=>setFocused(document.visibilityState==='visible'&&document.hasFocus());
    update();window.addEventListener('focus',update);window.addEventListener('blur',update);document.addEventListener('visibilitychange',update);
    return()=>{window.removeEventListener('focus',update);window.removeEventListener('blur',update);document.removeEventListener('visibilitychange',update);};
  },[]);
  useEffect(()=>{
    if(!dirty)return;
    const unload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    const leaving=(e:MouseEvent)=>{const link=e.target instanceof Element?e.target.closest('a[href]'):null;
      if(link instanceof HTMLAnchorElement&&link.target!=='_blank'&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey&&!window.confirm(l.leave)){e.preventDefault();e.stopPropagation();}};
    const navigate=(e:Event)=>{if(uk&&!window.confirm(l.leave))e.preventDefault();};
    window.addEventListener('beforeunload',unload);document.addEventListener('click',leaving,true);
    window.addEventListener('office:before-navigate',navigate);
    return()=>{window.removeEventListener('beforeunload',unload);document.removeEventListener('click',leaving,true);
      window.removeEventListener('office:before-navigate',navigate);};
  },[dirty,l.leave,uk]);
  useEffect(()=>{if(showDetail)detailHeading.current?.focus({preventScroll:true});},[thread,compose,showDetail]);
  useEffect(()=>{
    if(!data||!selected||!focused||outside||compose)return;
    const incoming=data.messages.filter(m=>m.senderId!==data.selfId&&!m.readAt).at(-1);
    if(!incoming||incoming.id===lastRead.current)return;
    lastRead.current=incoming.id;
    void post({action:'read',kind,threadId:selected.id,throughId:incoming.id})
      .then(()=>{if(active.current){refresh();notify();}})
      .catch(()=>{lastRead.current='';if(active.current)setStatus('readError');});
  },[data,selected,focused,outside,compose,refresh]);
  function edit(field:Partial<Editor>){setValues(prev=>({...prev,...field}));setDirty(true);setStatus(null);}
  function allowLeave(){return !lock.current&&(!dirty||window.confirm(l.leave));}
  function resetEditor(){setBoundDraft(false);setValues({...blank});setPicked(null);setCompose(false);setDirty(false);setStatus(null);setConflicted(false);setSearch('');setQuery('');setContactPage(1);pending.current={key:'',id:''};}
  function openThread(id:string){if(!allowLeave())return;resetEditor();setThread(id);setMessagePage(1);}
  function back(){if(!allowLeave())return;resetEditor();setThread('');setMessagePage(1);focusReturn.current?.focus({preventScroll:true});}
  function changeFolder(next:Folder|'external'){
    if((next==='external'&&outside)||(!outside&&next===folder))return;
    if(!allowLeave())return;resetEditor();setThread('');setMessagePage(1);setPage(1);setOutside(next==='external');if(next!=='external')setFolder(next);writeFolder(next);
  }
  function openEditor(mode:'new'|'draft'|'reply'){
    if(!data||!allowLeave())return;
    resetEditor();
    const saved=data.draft;
    const replying=mode==='reply'&&!!data.selected;
    const previous=replying?(saved?.threadId===data.selected!.id?editorFor(saved):null):mode==='draft'&&stored?editorFor(saved):null;
    const initial=previous??(replying?{...blank,threadId:data.selected!.id,recipientId:data.selected!.peerId,subject:data.selected!.subject??''}:{...blank});
    setBoundDraft(previous!==null);setValues(initial);setBaseRevision(saved?.revision??0);
    setThread(initial.threadId);setMessagePage(1);setCompose(true);
    if(replying)setPicked({id:data.selected!.peerId,label:data.selected!.peerLabel});
  }
  async function mutate(task:()=>Promise<void>,failure:'sendError'|'draftError'){
    if(lock.current)return;lock.current=true;setBusy(true);setStatus(null);
    try{await task();if(active.current)cue(failure==='sendError'?'sent':'saved');}catch(e){if(active.current){cue('error');if((e as {status?:number}).status===409){setConflicted(true);setStatus('conflict');refresh();}else setStatus(failure);}}
    finally{lock.current=false;if(active.current)setBusy(false);}
  }
  async function send(e:FormEvent){
    e.preventDefault();if(!data)return;
    const {threadId:reply,recipientId}=values;
    if(!recipientId||!values.body.trim()||(!reply&&!values.subject.trim()))return;
    const payload={action:'send',kind,recipientId,body:values.body.trim(),...(reply?{threadId:reply}:{}),
      ...(!reply?{subject:values.subject.trim()}:{})};
    const key=JSON.stringify(payload);
    if(pending.current.key!==key)pending.current={key,id:crypto.randomUUID(),...((!stored||relatedDraft)?{draftRevision:baseRevision}:{})};
    await mutate(async()=>{
      const result=await post<{threadId:string}>({...payload,requestId:pending.current.id,...(pending.current.draftRevision!==undefined?{draftRevision:pending.current.draftRevision}:{})});if(!active.current)return;
      resetEditor();setStatus('done');setThread(result.threadId);setMessagePage(1);setPage(1);setFolder('sent');writeFolder('sent');refresh();notify();
    },'sendError');
  }
  function save(){
    if(!data)return;
    if(stored&&!relatedDraft&&!window.confirm(l.replaceConfirm))return;
    void mutate(async()=>{
      const result=await post<{revision:number}>({action:'save_draft',revision:baseRevision,
        ...(values.recipientId?{recipientId:values.recipientId}:{}),...(values.threadId?{threadId:values.threadId}:{}),subject:values.subject,body:values.body});
      if(active.current){setBaseRevision(result.revision);setBoundDraft(true);setDirty(false);setStatus('saved');setConflicted(false);refresh();}
    },'draftError');
  }
  function discard(){
    if(!data||!window.confirm(l.discardConfirm))return;
    void mutate(async()=>{await post({action:'discard_draft',revision:baseRevision});if(active.current){resetEditor();setThread('');refresh();}},'draftError');
  }
  function loadLatestDraft(){if(!data||!allowLeave())return;setValues(editorFor(draft));setBoundDraft(!emptyDraft(draft));setBaseRevision(draft?.revision??0);setThread(draft?.threadId??'');setCompose(true);setDirty(false);setStatus(null);setConflicted(false);setPicked(null);}
  const ready=!!data&&!busy;
  const draftAction=l.newMail;
  const heading=compose?(values.threadId?l.reply:l.newMail):selected?.subject;
  const handleChange=(contact:Target)=>{setPicked(contact);edit({recipientId:contact.id});};
  return <section className="comms" aria-label={l.mail}>
    <nav className="comms-folders" aria-label={l.folders}>{(['inbox','sent',...(external?['external']:[])] as Array<Folder|'external'>).map(f=><button type="button" key={f} aria-pressed={outside?f==='external':f===folder} onClick={()=>changeFolder(f)}>{f==='inbox'?<Inbox size={16}/>:f==='sent'?<Send size={16}/>:<Mail size={16}/>} {l[f]}{f==='inbox'&&!!data?.unread.mail&&<b>{data.unread.mail}</b>}</button>)}</nav>
    {outside?external:<div className="comms-frame" data-detail={showDetail}>
      <aside className="comms-rail"><header><div><h2>{l[folder]}</h2></div>
        <button type="button" className="comms-icon" onClick={refresh} aria-label={l.refresh} title={l.refresh}><RefreshCw size={17}/></button></header>
        <button type="button" className="comms-new" disabled={!ready} ref={focusReturn} onClick={()=>openEditor('new')}><PenLine size={16}/>{draftAction}</button>
        {stored&&<button type="button" className="comms-draft" onClick={()=>openEditor('draft')} disabled={!ready}>{l.resume}</button>}
        {error&&<div role="alert" className="comms-notice">{l.loadError} <button type="button" onClick={refresh}>{l.retry}</button></div>}
        {!data&&!error&&<p className="comms-notice" role="status">{l.loading}</p>}
        {data&&(!data.threads.length?<p className="comms-notice">{folder==='inbox'?l.emptyInbox:l.emptySent}</p>:<ul className="comms-threads">{data.threads.map(t=><li key={t.id}><button type="button" aria-current={thread===t.id&&!compose?'true':undefined} onClick={()=>openThread(t.id)}>
          <span className="comms-thread-top"><strong dir="auto">{t.subject}</strong>{t.unread>0&&<b className="comms-count" aria-label={l.unread+' '+t.unread}>{t.unread}</b>}</span>
          <small dir="auto">{person(t.peerId,t.peerLabel,l)}</small><span className="comms-preview" dir="auto">{t.preview}</span><time dateTime={t.updatedAt}>{formatTime(t.updatedAt,dateLocale)}</time>
        </button></li>)}</ul>)}
        {data&&<Pager page={page} more={data.moreThreads} change={setPage} instance="listPage"/>}
      </aside>
      <div className="comms-detail">
        {showDetail&&<div className="comms-detail-head"><button type="button" aria-label={l.back} title={l.back} onClick={back} className="comms-icon"><ArrowLeft size={19}/></button>
          <div><h2 tabIndex={-1} ref={detailHeading} dir="auto">{heading||l.mail}</h2>
            {selected&&<small dir="auto">{threadName}</small>}</div></div>}
        {!showDetail?<div className="comms-empty"><Mail size={28}/><p>{l.selectMail}</p></div>
        :!data?<div className="comms-notice" role={error?'alert':'status'}>{error?l.loadError:l.loading} {error&&<button type="button" onClick={back}>{l.back}</button>}</div>
        :<>
          {selected&&!compose&&<div className="comms-history comms-letters"><Pager page={messagePage} more={data.moreMessages} change={setMessagePage} instance="historyPage" history/>
            <ol aria-label={l.receipts}>{data.messages.map(m=>{const own=m.senderId===data.selfId;return <li key={m.id} data-own={own}><article>
              <header><strong dir="auto">{own?l.you:threadName}</strong><time dateTime={m.createdAt}>{formatTime(m.createdAt,dateLocale)}</time></header><p dir="auto">{m.body}</p>
              {own&&<small>{m.readAt?<><CheckCheck size={14}/>{l.read}</>:l.delivered}</small>}</article></li>;})}</ol>
          </div>}
          {selected&&!compose&&<div className="comms-reply"><button type="button" className="comms-secondary" onClick={()=>openEditor('reply')}><Reply size={16}/>{l.reply}</button></div>}
          {compose&&<form className="comms-editor" onSubmit={send}><fieldset disabled={busy}>
            {compose&&!values.threadId&&<ContactPicker data={data} id={values.recipientId} setId={handleChange} page={contactPage} setPage={setContactPage} query={search} setQuery={setSearch} picked={picked}/>}
            {compose&&(!values.threadId?<label>{l.subject}<input aria-label={l.subject} value={values.subject} onChange={e=>edit({subject:e.target.value})} maxLength={160}/></label>:<p className="comms-reply-context" dir="auto">{l.reply} · {values.subject}</p>)}
            <label>{l.body}<textarea aria-label={l.body} rows={6} dir="auto" maxLength={8000} placeholder={l.writing} value={values.body} onChange={e=>edit({body:e.target.value})}/></label>
            <div className="comms-actions"><button type="submit" className="comms-primary" disabled={!values.body.trim()||!values.recipientId||(!values.threadId&&!values.subject.trim())||conflicted}><Send size={16}/>{busy?l.sending:l.send}</button>
              <button type="button" className="comms-secondary" disabled={!dirty||conflicted} onClick={save}>{stored&&!relatedDraft?l.replace:l.save}</button>
              {stored&&relatedDraft&&<button type="button" className="comms-link" onClick={discard}>{l.discard}</button>}
              {dirty&&<small className="comms-muted">{l.unsaved}</small>}</div>
          </fieldset></form>}
          {status&&<div className="comms-status" role={['sendError','draftError','conflict','readError'].includes(status)?'alert':'status'}>{l[status]} {conflicted&&<button type="button" onClick={loadLatestDraft}>{l.reloadDraft}</button>}</div>}
        </>}
      </div></div>}
  </section>;
}
