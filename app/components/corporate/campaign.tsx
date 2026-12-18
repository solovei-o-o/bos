'use client';
import {localized} from '../i18n/uk.ts'
import {useEffect,useRef,useState} from 'react';
import {Copy,Link2,MessagesSquare} from 'lucide-react';
import {api,jsonBody} from '../api';
import {useI18n} from '../i18n';
import {buildUtmLink} from '../integrations/model';
import type {Lead} from '../leadgen/types';

const fields=['utm_source','utm_medium','utm_campaign','utm_content','utm_term','subid'] as const;
const titles={
  campaign:['Campaign link','Ссылка кампании','קישור לקמפיין'],utm_source:['Traffic source','Источник рекламы','מקור התנועה'],
  utm_medium:['Medium','Канал','ערוץ'],utm_campaign:['Campaign','Кампания','קמפיין'],utm_content:['Creative','Креатив','קריאייטיב'],
  utm_term:['Keyword','Ключевое слово','מילת מפתח'],subid:['Buyer sub-ID','Sub-ID баера','מזהה משנה לקניין'],
  share:['Share in project','Поделиться в проекте','שיתוף בפרויקט'],copied:['Link copied','Ссылка скопирована','הקישור הועתק'],
  note:['Note to the team (optional)','Комментарий команде (необязательно)','הערה לצוות (רשות)'],failed:['Refresh the page and try again.','Обновите страницу и повторите.','יש לרענן את הדף ולנסות שוב.'],
  copy:['Copy campaign link','Скопировать ссылку кампании','העתקת קישור הקמפיין'],open:['Open project discussion','Открыть обсуждение','פתיחת הדיון בפרויקט'],
  invalid:['Use short campaign labels without credentials.','Введите короткие метки без ключей доступа.','יש להזין תוויות קצרות ללא פרטי גישה.'],
  offline:['This page is offline.','Страница снята с публикации.','העמוד אינו מפורסם.'],details:['Campaign attribution','Метки кампании','שיוך לקמפיין'],
  results:['Campaign results · all time','Результаты кампаний за всё время','תוצאות הקמפיינים לכל התקופה'],leads:['Leads','Лиды','לידים'],qualified:['Qualified','Подтверждены','לידים כשירים'],meetings:['Meetings','Встречи','פגישות'],sales:['Sales','Продажи','מכירות'],
  untagged:['Without campaign tags','Без меток кампании','ללא תוויות קמפיין'],none:['No inquiries recorded yet.','Заявок пока нет.','טרם התקבלו פניות.'],previous:['Previous','Назад','הקודם'],next:['Next','Далее','הבא'],refresh:['Refresh','Обновить','רענון'],loading:['Loading…','Загрузка…','בטעינה…'],
  back:['All project updates','Все записи проекта','כל עדכוני הפרויקט'],permalink:['Link to discussion','Ссылка на обсуждение','קישור לדיון'],
} as const;
export function useCampaignLabels(){const {locale}=useI18n();return (k:keyof typeof titles)=>localized(titles[k],locale);}
export function discussionUrl(project:string,post?:string){
  const q=new URLSearchParams({tab:'community',project});if(post)q.set('post',post);return '/core?'+q;
}
export function CampaignPanel({pageId,projectId,url}:{pageId:string;projectId:string;url:string}){
  const l=useCampaignLabels(),[values,setValues]=useState<Record<string,string>>({}),[body,setBody]=useState('');
  const [copied,setCopied]=useState(false),[shared,setShared]=useState(''),[failure,setFailure]=useState(false),[pending,setPending]=useState(false);
  const pendingId=useRef(''),locked=useRef(false),output=useRef<HTMLInputElement>(null);
  function reset(){pendingId.current='';setCopied(false);setShared('');setFailure(false);}
  const tags=Object.fromEntries(fields.map(k=>[k,values[k]?.trim()??''] as const).filter(([,v])=>v));
  let href='';try{if(Object.values(tags).every(v=>new TextEncoder().encode(v).length<=128&&!/[\u0000-\u001F\u007F]/.test(v)))href=buildUtmLink(url,tags);}catch{}
  async function share(){
    if(locked.current||!href||shared)return;
    locked.current=true;setPending(true);setFailure(false);
    const id=pendingId.current||crypto.randomUUID();pendingId.current=id;
    try{await api('/api/core/community',{method:'POST',...jsonBody({action:'share_page',projectId,pageId,id,body:body.trim(),...(Object.keys(tags).length?{attribution:tags}:{})})});setShared(discussionUrl(projectId,id));}
    catch{setFailure(true);}finally{locked.current=false;setPending(false);}
  }
  return <details className="campaign-builder"><summary><Link2 size={16}/>{l('campaign')}</summary><fieldset disabled={pending}><div className="publisher-grid">{fields.map(key=><label key={key}>{l(key)}<input maxLength={128} autoComplete="off" value={values[key]??''} dir="auto" onChange={e=>{reset();setValues(v=>({...v,[key]:e.target.value}));}}/></label>)}</div>
    <label>{l('campaign')}<input ref={output} value={href} readOnly dir="ltr" onFocus={e=>e.currentTarget.select()}/></label>
    {!href&&<p role="alert">{l('invalid')}</p>}<button type="button" disabled={!href} onClick={async()=>{try{await navigator.clipboard.writeText(href);setCopied(true);}catch{output.current?.focus();output.current?.select();}}}><Copy size={15}/>{l(copied?'copied':'copy')}</button>
    <label>{l('note')}<textarea rows={2} maxLength={2400} value={body} onChange={e=>{reset();setBody(e.target.value);}}/></label>
    {shared?<a href={shared}>{l('open')}</a>:<button type="button" disabled={!href||pending} onClick={()=>void share()}><MessagesSquare size={15}/>{l('share')}</button>}{failure&&<p role="alert">{l('failed')}</p>}
  </fieldset></details>;
}
type CampaignRow={campaign:string;network:string;buyer:string;creative:string;leads:number;qualified:number;meetings:number;sales:number};
export function CampaignResults({pageId}:{pageId:string}){
  const l=useCampaignLabels(),[open,setOpen]=useState(false),[page,setPage]=useState(1),[epoch,refresh]=useState(0),[error,setError]=useState('');
  const key=pageId+'.'+page+'.'+epoch;
  const [result,setResult]=useState<{key:string;items:CampaignRow[];more:boolean}|null>(null);
  useEffect(()=>{
    if(!open)return;
    const ctrl=new AbortController();
    api<{items:CampaignRow[];more:boolean}>('/api/core/publishing?'+new URLSearchParams({campaignPage:pageId,page:String(page)}),{signal:ctrl.signal}).then(v=>{
      if(!ctrl.signal.aborted)setResult({key,...v});
    }).catch(()=>{if(!ctrl.signal.aborted)setError(key);});
    return()=>ctrl.abort();
  },[key,open,page,pageId]);
  const rows=result?.key===key?result:null;
  return <details className="campaign-builder" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>{l('results')}</summary>{open&&<div>
    <button type="button" onClick={()=>refresh(x=>x+1)}>{l('refresh')}</button>
    {error===key&&!rows?<p role="alert">{l('failed')}</p>:!rows?<p role="status">{l('loading')}</p>:!rows.items.length?<p>{l('none')}</p>:<div className="campaign-results">{rows.items.map(v=><article key={JSON.stringify([v.campaign,v.network,v.buyer,v.creative])}>
      <strong dir="auto">{v.campaign||l('untagged')}</strong><p>{[v.network&&l('utm_source')+' · '+v.network,v.buyer&&l('subid')+' · '+v.buyer,v.creative&&l('utm_content')+' · '+v.creative].filter(Boolean).join(' / ')}</p>
      <dl>{(['leads','qualified','meetings','sales'] as const).map(k=><div key={k}><dt>{l(k)}</dt><dd>{v[k]}</dd></div>)}</dl></article>)}</div>}
    {(page>1||rows?.more)&&<nav><button type="button" disabled={page===1} onClick={()=>setPage(p=>p-1)}>{l('previous')}</button><span>{page}</span><button type="button" disabled={!rows?.more} onClick={()=>setPage(p=>p+1)}>{l('next')}</button></nav>}</div>}</details>;
}
export function LeadCampaign({lead}:{lead:Lead}){
  const l=useCampaignLabels(),v=lead.events?.find(e=>e.type==='lead.received')?.data?.attribution;
  if(!v||typeof v!=='object'||Array.isArray(v))return null;
  const tags=v as Record<string,unknown>;
  return <details className="lead-campaign"><summary>{l('details')}</summary><dl className="lg-contact-grid">{fields.map(k=>typeof tags[k]==='string'&&<div key={k}><dt>{l(k)}</dt><dd dir="auto">{tags[k]}</dd></div>)}</dl></details>;
}

