'use client';
import {useLivePanel} from './live-panel';
import {registerLanguages} from '../i18n/uk.ts'
import {useEffect,useRef,useState} from 'react';
import {Copy,ExternalLink} from 'lucide-react';
import {useI18n} from '../i18n';
import {buildUtmLink} from '../integrations/model';
import './paid-links.css';

const labels=registerLanguages({
  en:{links:'Ad links',buyer:'Buyer code',campaign:'Campaign',domain:'Landing domain',copy:'Copy',copied:'Link copied',manual:'Select and copy the link.',invalid:'Use a short buyer code and campaign without private information.',open:'Open landing page',none:'No published landing pages for this source.',load:'Loading ad links…',error:'Could not load ad links.',retry:'Try again',prev:'Previous',next:'Next'},
  ru:{links:'Рекламные ссылки',buyer:'Код баера',campaign:'Кампания',domain:'Домен лендинга',copy:'Скопировать',copied:'Ссылка скопирована',manual:'Выделите и скопируйте ссылку.',invalid:'Введите короткий код баера и название кампании без личных данных.',open:'Открыть лендинг',none:'Для этого источника ещё нет опубликованных лендингов.',load:'Загрузка рекламных ссылок…',error:'Не удалось загрузить ссылки.',retry:'Повторить',prev:'Назад',next:'Далее'},
  he:{links:'קישורים לקמפיינים',buyer:'קוד קניין',campaign:'קמפיין',domain:'דומיין דף הנחיתה',copy:'העתקה',copied:'הקישור הועתק',manual:'יש לבחור ולהעתיק את הקישור.',invalid:'יש להזין קוד קניין ושם קמפיין קצרים ללא מידע פרטי.',open:'פתיחת דף הנחיתה',none:'עדיין אין דפי נחיתה שפורסמו עבור מקור זה.',load:'קישורי הפרסום בטעינה…',error:'טעינת הקישורים נכשלה.',retry:'ניסיון נוסף',prev:'הקודם',next:'הבא'},
});
const networks=[{name:'Google Ads',source:'google',medium:'cpc'},{name:'Meta Ads',source:'meta',medium:'paid_social'}] as const;

export function PaidLinks({url,slug,origins,buyer='in-house',domainHelp}:{url:string;slug:string;origins?:string[];buyer?:string;domainHelp?:string}){
  const {locale}=useI18n(),l=labels[locale];
  const [subid,setSubid]=useState(buyer),[campaign,setCampaign]=useState(slug),[choice,setChoice]=useState(''),[message,setMessage]=useState('');
  const [manual,setManual]=useState(''),manualInput=useRef<HTMLInputElement>(null);
  const defaultOrigin=new URL(url).origin;
  const domains=origins?.includes(defaultOrigin)?origins:[defaultOrigin];
  const selected=domains.includes(choice)?choice:defaultOrigin;
  const tagOk=(v:string)=>!!v.trim()&&new TextEncoder().encode(v.trim()).length<=128&&!/[\u0000-\u001f\u007f]/.test(v);
  const links=networks.map(network=>{
    let href='';
    try{if(tagOk(subid)&&tagOk(campaign))href=buildUtmLink(new URL('/p/'+slug,selected).href,{utm_source:network.source,utm_medium:network.medium,utm_campaign:campaign,subid});}catch{}
    return {...network,href};
  });
  function reset(){setMessage('');setManual('');}
  useEffect(()=>{if(manual){manualInput.current?.focus();manualInput.current?.select();}},[manual]);
  async function copy(href:string,name:string){try{await navigator.clipboard.writeText(href);setMessage(name+' · '+l.copied);setManual('');}
    catch{setManual(href);setMessage(l.manual);}}
  return <details className="paid-links"><summary>{l.links}</summary>
    <div className="paid-fields">
      <label>{l.buyer}<input maxLength={128} value={subid} onChange={e=>{reset();setSubid(e.target.value);}}/></label>
      <label>{l.campaign}<input maxLength={128} value={campaign} onChange={e=>{reset();setCampaign(e.target.value);}}/></label>
      <label>{l.domain}<select value={selected} onChange={e=>{reset();setChoice(e.target.value);}}>{domains.map(o=><option key={o} value={o}>{new URL(o).hostname}</option>)}</select></label>
    </div>
    {domainHelp&&<small>{domainHelp}</small>}
    {!links[0].href&&<p role="alert">{l.invalid}</p>}
    {links.map(({name,href})=><div className="paid-channel" key={name}><strong>{name}</strong>
      {href&&<a href={href} aria-label={l.open+' · '+name} target="_blank" rel="noreferrer"><ExternalLink size={16}/></a>}
      <button type="button" disabled={!href} onClick={()=>void copy(href,name)} aria-label={l.copy+' · '+name}><Copy size={15}/>{l.copy}</button></div>)}
    {message&&<p role="status">{message}</p>}{manual&&<input ref={manualInput} aria-label={l.manual} readOnly dir="ltr" value={manual}/>}
  </details>;
}

type Entry={id:string;url:string;title:string;project:string;buyer:string;slug:string};
export function BuyerLandingLinks({projectId}:{projectId?:string}){
  const {locale}=useI18n(),l=labels[locale],[page,setPage]=useState(1),[epoch,setEpoch]=useState(0);
  const params=new URLSearchParams({page:String(page)})
  if(projectId)params.set('projectId',projectId)
  const {data:result,error:failed}=useLivePanel<{items:Entry[];origins:string[];more:boolean}>(
    '/api/core/campaign-links?'+params,{version:epoch,poll:0})
  return <section className="lux-panel buyer-pages"><h2>{l.links}</h2>
    {failed?<p role="alert">{l.error} <button type="button" onClick={()=>setEpoch(x=>x+1)}>{l.retry}</button></p>:!result?<p role="status">{l.load}</p>:!result.items.length?<p>{l.none}</p>:result.items.map(row=><article key={row.id}>
      <small>{row.project}</small><h3>{row.title}</h3><PaidLinks {...row} origins={result.origins}/></article>)}
    {(page>1||result?.more)&&<div className="paid-channel"><button type="button" disabled={page===1} onClick={()=>setPage(page-1)}>{l.prev}</button><button type="button" disabled={!result?.more} onClick={()=>setPage(page+1)}>{l.next}</button></div>}
  </section>;
}
