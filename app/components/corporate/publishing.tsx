'use client';

import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {ArrowUpRight,Check,ChevronDown,ChevronUp,Copy,FileText,Globe,Heart,MessageCircle,PenLine,Plus,RefreshCw,Send} from 'lucide-react';
import {api,jsonBody} from '../api';
import {localeFormat,useI18n} from '../i18n';
import type {Locale} from '../i18n/core';
import type {AppRole} from '../leadgen/types';
import {PaidLinks} from './paid-links';
import {WorkMenuButton} from '../work-menu/context';
import {CampaignPanel,CampaignResults,discussionUrl,useCampaignLabels} from './campaign';
import {publishingCopy,type PublishingCopy} from './publishing-copy';
import './publishing.css';

const publishing='/api/core/publishing';
const community='/api/core/community';
type Project={id:string;name:string};
type Source=Project&{projectId:string};
type Cover='garage'|'adu';
type PageDraft={cover?:Cover|null;id:string;revision:number;projectId:string;sourceId:string|null;slug:string;title:string;body:string;locale:Locale};
type PageRecord=PageDraft&{published:boolean;hasChanges:boolean;publicUrl:string;leads:number};
type PageLibrary={origins?:string[];items:PageRecord[];projects:Project[];sources:Source[];page:number;more:boolean};
type Comment={id:string;author:string;at:string;body:string};
type Update=Comment&{sharedPage?:{title:string;url:string}|null;likes:number;liked:boolean;replies:number};
type Stream<T>={items:T[];more:boolean;page:number};
type ProjectFeed=Stream<Update>&{projectId:string|null;projects:Project[]};
type CopyKey=keyof PublishingCopy;
type WriteError='invalid'|'forbidden'|'conflict'|'saveError';

function writeError(cause:unknown):WriteError{
  const {status}=cause as {status?:number};
  if(status===401||status===403)return 'forbidden';
  if(status===409)return 'conflict';
  if(status===400||status===422)return 'invalid';
  return 'saveError';
}
function useRequest(){
  const lock=useRef(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState<WriteError|null>(null);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  async function submit(path:string,body:Record<string,unknown>,onSuccess:()=>void){
    if(lock.current)return;
    lock.current=true;setBusy(true);setError(null);
    try{await api(path,{method:'POST',...jsonBody(body)});if(mounted.current)onSuccess();}
    catch(cause){if(mounted.current)setError(writeError(cause));}
    finally{lock.current=false;if(mounted.current)setBusy(false);}
  }
  return {busy,error,clearError:()=>setError(null),submit};
}
function FormNotice({error,notice,labels}:{error:WriteError|null;notice:CopyKey|null;labels:PublishingCopy}){
  if(error)return <p className="publisher-warning" role="alert">{labels[error]}</p>;
  return notice?<p className="publisher-notice" role="status"><Check size={16}/>{labels[notice]}</p>:null;
}
function useCollection<T extends {id:string},D extends Stream<T>>(path:string,firstPage=1){
  const [revision,setRevision]=useState(0),[cursor,setCursor]=useState<{key:string;page:number}|null>(null);
  const scope=path+'|'+firstPage,queryKey=scope+'|'+revision;
  const [result,setResult]=useState<{key:string;scope:string;data:D}|null>(null);
  const [failure,setFailure]=useState('');
  const page=cursor?.key===queryKey?cursor.page:firstPage;
  useEffect(()=>{
    const ctrl=new AbortController(),sep=path.includes('?')?'&':'?';
    api<D>(path+sep+'page='+page,{signal:ctrl.signal}).then(value=>{
      if(ctrl.signal.aborted)return;
      setFailure('');setResult(old=>{
        if(!old||old.key!==queryKey||page===firstPage)return {key:queryKey,scope,data:value};
        const known=new Set(old.data.items.map(item=>item.id));
        return {key:queryKey,scope,data:{...value,items:[...old.data.items,...value.items.filter(item=>!known.has(item.id))]}};
      });
    }).catch(()=>{if(!ctrl.signal.aborted)setFailure(queryKey);});
    return()=>ctrl.abort();
  },[path,page,firstPage,queryKey,scope]);
  const data=result?.scope===scope&&failure!==queryKey?result.data:null;
  return {data,error:failure===queryKey,loading:!data||result?.key!==queryKey||data.page!==page,
    more:()=>{if(result?.key===queryKey&&data?.more&&data.page===page)setCursor({key:queryKey,page:page+1});},refresh:()=>setRevision(n=>n+1),
    update:(id:string,change:(row:T)=>T)=>setResult(old=>old?.scope===scope?{...old,data:{...old.data,items:old.data.items.map(row=>row.id===id?change(row):row)}}:old)};
}
function Reload({onClick,label}:{onClick:()=>void;label:string}){
  return <button type="button" className="publisher-icon" aria-label={label} title={label} onClick={onClick}><RefreshCw size={17}/></button>;
}
function safePublicUrl(value:string){
  if(!value?.trim())return null;
  try{const url=new URL(value,window.location.origin);return ['https:','http:'].includes(url.protocol)?url.href:null;}catch{return null;}
}

export function PublishingPanel({role}:{role:AppRole}){
  const {locale}=useI18n();
  return role==='owner'||role==='admin'?<PageLibraryPanel/>:<p role="alert">{publishingCopy[locale].forbidden}</p>;
}
function PageLibraryPanel(){
  const {locale}=useI18n(),l=publishingCopy[locale];
  const [page,setPage]=useState(1),[editor,setEditor]=useState<PageDraft|null>(null),[dirty,setDirty]=useState(false);
  const [notice,setNotice]=useState<CopyKey|null>(null),[manualUrl,setManualUrl]=useState('');
  const library=useCollection<PageRecord,PageLibrary>(publishing,page),data=library.data;
  const write=useRequest();
  const editorHeading=useRef<HTMLHeadingElement>(null), slugHelp=useId(),sourceHelp=useId();
  const editing=editor?.id;
  useEffect(()=>{if(editing)editorHeading.current?.focus();},[editing]);
  useEffect(()=>{
    if(!dirty)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    const navigate=(e:MouseEvent)=>{const a=e.target instanceof Element?e.target.closest('a[href]'):null;
      if(a instanceof HTMLAnchorElement&&a.target!=='_blank'&&!e.ctrlKey&&!e.metaKey&&!window.confirm(l.leaving)){e.preventDefault();e.stopPropagation();}};
    window.addEventListener('beforeunload',warn);document.addEventListener('click',navigate,true);
    return()=>{window.removeEventListener('beforeunload',warn);document.removeEventListener('click',navigate,true);};
  },[dirty,l.leaving]);
  function allowLeave(){return !write.busy&&(!dirty||window.confirm(l.leaving));}
  function close(){setEditor(null);setDirty(false);setNotice(null);write.clearError();setManualUrl('');}
  function start(record?:PageRecord){
    if(!data||!allowLeave())return;
    close();
    const next:PageDraft=record?{id:record.id,revision:record.revision,projectId:record.projectId,sourceId:record.sourceId,
      cover:record.cover??null,slug:record.slug,title:record.title,body:record.body,locale:record.locale}:
      {id:crypto.randomUUID(),revision:0,projectId:data.projects[0]?.id??'',sourceId:null,slug:'',title:'',body:'',locale};
    setEditor(next);
  }
  function patch(fields:Partial<PageDraft>){setEditor(value=>value?{...value,...fields}:null);setDirty(true);setNotice(null);}
  function save(event:FormEvent){
    event.preventDefault();if(!editor)return;
    void write.submit(publishing,{action:'save',...editor,title:editor.title.trim(),body:editor.body.trim(),slug:editor.slug.trim()},()=>{
      setDirty(false);setEditor(null);setNotice('saved');if(!editor.revision)setPage(1);library.refresh();
    });
  }
  function changePublication(record:PageRecord,action:'publish'|'unpublish'){
    if(!allowLeave()||(action==='unpublish'&&!window.confirm(l.confirmOff)))return;
    close();void write.submit(publishing,{action,id:record.id,revision:record.revision},()=>{
      setNotice(action==='publish'?'published':'offline');library.refresh();
    });
  }
  function refresh(){if(allowLeave()){close();library.refresh();}}
  async function copyLink(url:string){try{await navigator.clipboard.writeText(url);setManualUrl('');setNotice('copied');}catch{setManualUrl(url);setNotice('manual');}}
  return <section className="publisher" aria-label={l.pages}>
    <div className="publisher-tools"><h2><FileText size={19}/>{l.pages}</h2><div>
      <Reload onClick={refresh} label={l.refresh}/><button type="button" className="publisher-primary" disabled={!data?.projects.length||write.busy} onClick={()=>start()}><Plus size={17}/>{l.newPage}</button>
    </div></div>
    <FormNotice error={write.error} notice={notice} labels={l}/>
    {manualUrl&&<label>{l.pageUrl}<input value={manualUrl} dir="ltr" readOnly onFocus={e=>e.target.select()}/></label>}
    {library.error&&<p role="alert">{l.failed} <button type="button" onClick={refresh}>{l.retry}</button></p>}
    {!data&&!library.error&&<p role="status">{l.loading}</p>}
    {editor&&data&&<form className="publisher-editor" onSubmit={save}><h3 tabIndex={-1} ref={editorHeading}>{editor.revision?l.edit:l.newPage}</h3><fieldset disabled={write.busy}>
      <div className="publisher-grid"><label>{l.project}<select required aria-label={l.project} value={editor.projectId} disabled={!!editor.revision} onChange={e=>patch({projectId:e.target.value,sourceId:null})}>
        {data.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>{l.locale}<select aria-label={l.locale} value={editor.locale} onChange={e=>patch({locale:e.target.value as Locale})}><option value="en">English</option><option value="ru">Русский</option><option value="he">עברית</option></select></label></div>
      <label>{l.title}<input aria-label={l.title} dir="auto" required maxLength={150} value={editor.title} onChange={e=>patch({title:e.target.value})}/></label>
      <label>{l.slug}<input required aria-label={l.slug} aria-describedby={slugHelp} dir="ltr" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={64} value={editor.slug} disabled={!!editor.revision} onChange={e=>patch({slug:e.target.value})}/><small id={slugHelp}>{l.slugHint}</small></label>
      <label>{l.body}<textarea required aria-label={l.body} dir="auto" rows={7} maxLength={12000} value={editor.body} onChange={e=>patch({body:e.target.value})}/></label>
      <label>{l.cover}<select value={editor.cover??''} onChange={e=>patch({cover:(e.target.value||null) as Cover|null})}>
        <option value="">{l.noneCover}</option><option value="garage">{l.garageCover}</option><option value="adu">{l.aduCover}</option>
      </select></label>
      <label>{l.source}<select aria-label={l.source} aria-describedby={sourceHelp} value={editor.sourceId??''} onChange={e=>patch({sourceId:e.target.value||null})}>
        <option value="">{l.noForm}</option>{data.sources.filter(s=>s.projectId===editor.projectId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
        {editor.sourceId&&!data.sources.some(s=>s.id===editor.sourceId)&&<option disabled value={editor.sourceId}>{editor.sourceId}</option>}
      </select><small id={sourceHelp}>{l.sourceHint}</small></label>
      <div className="publisher-actions"><button type="submit" className="publisher-primary" disabled={!dirty||!editor.projectId||!editor.title.trim()||!editor.body.trim()}>{write.busy?l.busy:l.save}</button>
        <button type="button" onClick={()=>{if(allowLeave())close();}}>{l.cancel}</button></div>
    </fieldset></form>}
    {data&&<><div className="publisher-list">{!data.projects.length?<p>{l.noProjects}</p>:!data.items.length?<p>{l.noPages}</p>:data.items.map(item=>{
      const publicAddress=safePublicUrl(item.publicUrl),url=item.published?publicAddress:null;
      return <article key={item.id} className="publisher-record" data-work-record>
        <header><div><small>{data.projects.find(p=>p.id===item.projectId)?.name} · {item.locale.toUpperCase()}</small><h3 dir="auto">{item.title}</h3></div>
          <span className="publisher-state" data-live={item.published}>{item.published?<Globe size={14}/>:<PenLine size={14}/>} {item.published?l.live:l.draft}</span></header>
        <div className="publisher-details"><span dir="ltr">/{item.slug}</span><span>{l.leads} <b>{item.leads.toLocaleString(localeFormat(locale))}</b></span>{item.published&&item.hasChanges&&<span className="publisher-changes">{l.changed}</span>}{!publicAddress&&<span className="publisher-changes">{l.originRequired}</span>}</div>
        <div className="publisher-actions"><button type="button" data-record-action onClick={()=>start(item)} disabled={write.busy}><PenLine size={15}/>{l.edit}</button>
          {(!item.published||item.hasChanges)&&<button type="button" className="publisher-emphasis" disabled={write.busy||!publicAddress} onClick={()=>changePublication(item,'publish')}><Globe size={15}/>{item.published?l.update:l.publish}</button>}
          {url&&<><a href={url} data-record-action target="_blank" rel="noopener noreferrer">{l.open}<ArrowUpRight size={15}/></a><button type="button" data-record-action onClick={()=>void copyLink(url)}><Copy size={15}/>{l.copy}</button></>}
          {item.published&&<button type="button" className="publisher-subtle" disabled={write.busy} onClick={()=>changePublication(item,'unpublish')}>{l.unpublish}</button>}
          <WorkMenuButton record/>
        </div>{url&&<><PaidLinks url={url} slug={item.slug} origins={data.origins} domainHelp={l.domainHelp}/><CampaignPanel pageId={item.id} projectId={item.projectId} url={url}/></>}<CampaignResults pageId={item.id}/></article>;
    })}</div>{(page>1||data.more)&&<nav className="publisher-pager" aria-label={l.pages}><button disabled={page===1} onClick={()=>{if(allowLeave()){close();setPage(page-1);}}}>{l.previous}</button><small>{l.page} {page}</small><button disabled={!data.more} onClick={()=>{if(allowLeave()){close();setPage(page+1);}}}>{l.next}</button></nav>}</>}
  </section>;
}

function author(name:string,labels:PublishingCopy){
  if(name==='@owner')return labels.owner;
  return name||labels.person;
}
function timestamp(value:string,locale:Locale){
  return new Date(value).toLocaleString(localeFormat(locale),{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
}
function Composer({projectId,postId,after}:{projectId:string;postId?:string;after:()=>void}){
  const {locale}=useI18n(),l=publishingCopy[locale];
  const write=useRequest(),pending=useRef({id:'',body:''});
  const [body,setBody]=useState(''),[notice,setNotice]=useState<CopyKey|null>(null);
  function submit(e:FormEvent){
    e.preventDefault();const clean=body.trim();if(!clean)return;
    if(pending.current.body!==clean)pending.current={body:clean,id:crypto.randomUUID()};
    void write.submit(community,{action:postId?'reply':'post',id:pending.current.id,body:clean,projectId,...(postId?{postId}:{})},()=>{
      setNotice(postId?'replySent':'postSent');setBody('');pending.current={id:'',body:''};after();
    });
  }
  return <form className="publisher-composer" onSubmit={submit}><label>{postId?l.reply:l.writePost}
    <textarea aria-label={postId?l.reply:l.writePost} value={body} dir="auto" maxLength={postId?1200:2400} rows={postId?2:3} disabled={write.busy}
      onChange={e=>{setBody(e.target.value);setNotice(null);write.clearError();}}/></label>
    <div className="publisher-actions"><button type="submit" className={postId?'':'publisher-primary'} disabled={!body.trim()||write.busy}><Send size={15}/>{postId?l.sendReply:l.post}</button></div>
    <FormNotice error={write.error} notice={notice} labels={l}/>
  </form>;
}
function Comments({postId,projectId,onReply}:{postId:string;projectId:string;onReply:()=>void}){
  const {locale}=useI18n(),l=publishingCopy[locale];
  const path=community+'?'+new URLSearchParams({postId,projectId});
  const comments=useCollection<Comment,Stream<Comment>>(path);
  return <div className="publisher-comments">
    {comments.error?<p role="alert">{l.failed} <button onClick={comments.refresh}>{l.retry}</button></p>
    :!comments.data?<p role="status">{l.loading}</p>
    :!comments.data.items.length?<p>{l.noReplies}</p>:<ol>{comments.data.items.map(c=><li key={c.id}>
      <div className="publisher-byline"><strong dir="auto">{author(c.author,l)}</strong><time dateTime={c.at}>{timestamp(c.at,locale)}</time></div><p dir="auto">{c.body}</p>
    </li>)}</ol>}
    {comments.data?.more&&<button type="button" disabled={comments.loading} onClick={comments.more}>{l.more}<ChevronDown size={15}/></button>}
    <Composer projectId={projectId} postId={postId} after={()=>{comments.refresh();onReply();}}/>
  </div>;
}
function SocialPost({item,projectId,update,focus=false}:{item:Update;projectId:string;focus?:boolean;update:(change:(row:Update)=>Update)=>void}){
  const {locale}=useI18n(),l=publishingCopy[locale],commentsId=useId();
  const [open,setOpen]=useState(focus),write=useRequest(),c=useCampaignLabels();
  function like(){
    const liked=!item.liked;
    void write.submit(community,{action:'like',projectId,postId:item.id,liked},()=>update(row=>
      row.liked===liked?row:{...row,liked,likes:Math.max(0,row.likes+(liked?1:-1))}));
  }
  return <article className="publisher-post"><header className="publisher-byline">
    <strong dir="auto">{author(item.author,l)}</strong><time dateTime={item.at}>{timestamp(item.at,locale)}</time>
  </header>{item.body&&<p className="publisher-post-body" dir="auto">{item.body}</p>}
  {item.sharedPage?<a className="social-page" href={item.sharedPage.url} target="_blank" rel="noreferrer"><Globe size={17}/><span dir="auto">{item.sharedPage.title}</span></a>:item.sharedPage===null?<p className="publisher-changes">{c('offline')}</p>:null}
  <div className="publisher-actions"><button type="button" disabled={write.busy} aria-pressed={item.liked} onClick={like}><Heart size={16} fill={item.liked?'currentColor':'none'}/>{l.like} <b>{item.likes}</b></button>
    <button type="button" onClick={()=>setOpen(v=>!v)} aria-expanded={open} aria-controls={commentsId}><MessageCircle size={16}/>{l.comments} <b>{item.replies}</b>{open?<ChevronUp size={14}/>:<ChevronDown size={14}/>}</button>{!focus&&<a href={discussionUrl(projectId,item.id)}>{c('permalink')}</a>}</div>
    <FormNotice error={write.error} notice={null} labels={l}/>
    <div id={commentsId}>{open&&<Comments projectId={projectId} postId={item.id} onReply={()=>update(row=>({...row,replies:row.replies+1}))}/>}</div>
  </article>;
}
export function CommunityPanel({role}:{role:AppRole}){
  const {locale}=useI18n();
  return role==='affiliate'?<p role="alert">{publishingCopy[locale].forbidden}</p>:<ProjectCommunity/>;
}
function ProjectCommunity(){
  const {locale}=useI18n(),l=publishingCopy[locale];
  const initial=()=>new URLSearchParams(typeof window==='undefined'?'':window.location.search);
  const [project,setProject]=useState(()=>initial().get('project')??''),[focus,setFocus]=useState(()=>initial().get('post')??''),c=useCampaignLabels();
  const params=new URLSearchParams();if(project)params.set('projectId',project);if(focus)params.set('focus',focus);
  const feed=useCollection<Update,ProjectFeed>(community+(params.size?'?'+params:''));
  function selectProject(value:string){setProject(value);setFocus('');window.history.replaceState(null,'',discussionUrl(value));}
  const data=feed.data,projectId=data?.projectId;
  return <section className="publisher publisher-community" aria-label={l.feed}>
    <div className="publisher-tools"><label>{l.project}<select aria-label={l.project} value={projectId??project} disabled={!data?.projects.length} onChange={e=>selectProject(e.target.value)}>
      {!data?.projects.length&&<option value="">{data?l.noProjects:l.loading}</option>}{data?.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
    </select></label><Reload onClick={feed.refresh} label={l.refresh}/></div>
    {feed.error?<p role="alert">{l.failed} <a href="/core?tab=community">{c('back')}</a> <button type="button" onClick={feed.refresh}>{l.retry}</button></p>:!data?<p role="status">{l.loading}</p>:!projectId?<p>{l.noProjects}</p>:
    <>{focus?<a href={discussionUrl(projectId)}>{c('back')}</a>:<Composer key={projectId} projectId={projectId} after={feed.refresh}/>}
      <div className="publisher-list">{data.items.length?data.items.map(item=><SocialPost key={item.id} focus={!!focus} item={item} projectId={projectId} update={change=>feed.update(item.id,change)}/>):<p>{l.noPosts}</p>}</div>
      {data.more&&<button type="button" className="publisher-more" disabled={feed.loading} onClick={feed.more}>{l.more}<ChevronDown size={16}/></button>}
    </>}
  </section>;
}
