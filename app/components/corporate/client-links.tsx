'use client';
import {localized} from '../i18n/uk.ts'
import {useEffect,useRef,useState} from 'react';
import {Copy,Link2,RefreshCw} from 'lucide-react';
import {api,jsonBody} from '../api';
import {useI18n,localeFormat} from '../i18n';
import './client-links.css';

const endpoint='/api/core/client-handoff';
const labels={
  title:['Client handoffs','Передачи клиентам','מסירות ללקוחות'],awaiting:['Awaiting outcome','Ожидается результат','ממתין לתוצאה'],active:['Active link','Активная ссылка','קישור פעיל'],all:['All handoffs','Все передачи','כל המסירות'],
  unissued:['No link issued','Ссылка ещё не создана','טרם הופק קישור'],expired:['Expired','Срок истёк','פג תוקף'],revoked:['Revoked','Ссылка отозвана','הקישור בוטל'],unavailable:['Access unavailable','Доступ закрыт','הגישה אינה זמינה'],
  issue:['Create client link','Создать ссылку для клиента','יצירת קישור ללקוח'],rotate:['Replace link','Заменить ссылку','החלפת קישור'],revoke:['Revoke','Отозвать','ביטול קישור'],
  replaceAsk:['Replace the current client link?','Заменить текущую ссылку клиента?','להחליף את הקישור הנוכחי של הלקוח?'],revokeAsk:['Close access through this link?','Закрыть доступ по этой ссылке?','לסגור את הגישה דרך קישור זה?'],
  share:['Copy and share directly with the assigned client.','Скопируйте ссылку и передайте её назначенному клиенту.','יש להעתיק ולמסור את הקישור ישירות ללקוח שהוקצה.'],
  copy:['Copy link','Скопировать ссылку','העתקת קישור'],copied:['Copied','Скопировано','הועתק'],retry:['Refresh','Обновить','רענון'],empty:['No handoffs in this view.','В этой очереди пока нет передач.','אין מסירות בתצוגה זו.'],
  failed:['Unable to load handoffs.','Не удалось загрузить передачи.','לא ניתן לטעון את המסירות.'],changed:['Refresh to check the current link before continuing.','Обновите запись, чтобы проверить состояние ссылки.','יש לרענן כדי לבדוק את מצב הקישור.'],
  until:['Valid until','Действует до','בתוקף עד'],prev:['Previous','Назад','הקודם'],next:['Next','Далее','הבא'],loading:['Loading…','Загрузка…','בטעינה…'],pending:['Awaiting client feedback','Ожидаем статус клиента','ממתין למשוב הלקוח'],
  contacted:['Contacted','Связались','נוצר קשר'],appointment_scheduled:['Meeting booked','Встреча назначена','נקבעה פגישה'],appointment_held:['Meeting held','Встреча состоялась','הפגישה התקיימה'],sale:['Sale','Продажа','מכירה'],rejected:['Declined','Отказ','נדחה'],
} as const;
type Key=keyof typeof labels;
type State={deliveryId:string;status:'active'|'expired'|'revoked'|'unissued'|'unavailable';revision:number;expiresAt:string|null;url?:string};
type Row=State&{projectName:string;clientName:string;leadName:string;outcome:string|null};
type List={items:Row[];more:boolean;page:number};
function useText(){const {locale}=useI18n();return {locale,t:(key:Key)=>localized(labels[key],locale)};}

export function ClientLinkControl({deliveryId,initial,onChanged}:{deliveryId:string;initial?:State;onChanged?:(status:State)=>void}){
  const {locale,t}=useText(),[result,setResult]=useState<State|null>(initial??null),[epoch,refresh]=useState(0);
  const [failed,setFailed]=useState(false),[busy,setBusy]=useState(false),[copied,setCopied]=useState(false);
  const locked=useRef(false),mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    const ctrl=new AbortController();
    if(!initial||epoch)api<State>(endpoint+'?deliveryId='+encodeURIComponent(deliveryId),{signal:ctrl.signal}).then(value=>{
      if(!ctrl.signal.aborted){setResult(old=>old?.revision===value.revision&&value.status==='active'?{...value,url:old.url}:value);setFailed(false);}
    }).catch(()=>{if(!ctrl.signal.aborted){setFailed(true);setResult(null);}});
    return()=>ctrl.abort();
  },[deliveryId,initial,epoch]);
  const state=initial&&result&&initial.revision>result.revision?initial:result;
  async function change(action:'issue'|'revoke'){
    if(!state||locked.current)return;
    if(action==='revoke'&&!window.confirm(t('revokeAsk'))||action==='issue'&&state.status==='active'&&!window.confirm(t('replaceAsk')))return;
    locked.current=true;setBusy(true);setFailed(false);setCopied(false);
    try{
      const next=await api<State>(endpoint,{method:'POST',...jsonBody({action,deliveryId,revision:state.revision})});
      if(mounted.current){setResult(next);onChanged?.(next);}
    }catch{if(mounted.current){setFailed(true);setResult(null);}}
    finally{locked.current=false;if(mounted.current)setBusy(false);}
  }
  return <div className="client-link">
    {failed?<div role="alert">{t('changed')} <button type="button" onClick={()=>refresh(n=>n+1)}>{t('retry')}</button></div>:!state?<small role="status">{t('loading')}</small>:<>
      <span><Link2 size={15}/> {t(state.status)} {state.status==='active'&&state.expiresAt&&<small>· {t('until')} {new Date(state.expiresAt).toLocaleDateString(localeFormat(locale))}</small>}</span>
      <div className="client-link-actions">{state.status!=='unavailable'&&<button type="button" disabled={busy} onClick={()=>void change('issue')}>{t(state.status==='active'?'rotate':'issue')}</button>}
      {state.status==='active'&&<button type="button" disabled={busy} onClick={()=>void change('revoke')}>{t('revoke')}</button>}</div>
      {state.status==='active'&&state.url&&<div className="client-link-share"><label>{t('share')}<input readOnly dir="ltr" value={state.url} onFocus={e=>e.currentTarget.select()}/></label>
        <button type="button" onClick={async e=>{const input=e.currentTarget.parentElement?.querySelector('input');try{await navigator.clipboard.writeText(state.url!);setCopied(true);}catch{input?.focus();input?.select();}}}><Copy size={14}/>{t(copied?'copied':'copy')}</button></div>}
    </>}
  </div>;
}
export function ClientHandoffsPanel(){
  const {t}=useText(),[filter,setFilter]=useState('awaiting'),[page,setPage]=useState(1),[epoch,refresh]=useState(0);
  const [data,setData]=useState<{key:string;list:List}|null>(null),[failure,setFailure]=useState('');
  const key=filter+'-'+page+'-'+epoch;
  useEffect(()=>{
    const ctrl=new AbortController();
    api<List>(endpoint+'?filter='+filter+'&page='+page,{signal:ctrl.signal}).then(list=>{if(!ctrl.signal.aborted)setData({key,list});})
      .catch(()=>{if(!ctrl.signal.aborted)setFailure(key);});
    return()=>ctrl.abort();
  },[filter,page,key]);
  const list=data?.key===key?data.list:null;
  return <section className="client-desk" aria-label={t('title')}><div className="client-toolbar"><select value={filter} aria-label={t('title')} onChange={e=>{setFilter(e.target.value);setPage(1);}}>
    {(['awaiting','active','all'] as const).map(f=><option key={f} value={f}>{t(f)}</option>)}</select><button type="button" onClick={()=>refresh(n=>n+1)} aria-label={t('retry')}><RefreshCw size={17}/></button></div>
    {failure===key?<p role="alert">{t('failed')}</p>:!list?<p role="status">{t('loading')}</p>:<>
      {!list.items.length&&<p>{t('empty')}</p>}{list.items.map(row=><article key={row.deliveryId}><header><div><small>{row.projectName}</small><h3 dir="auto">{row.leadName}</h3></div><strong dir="auto">{row.clientName}</strong></header>
        <p>{row.outcome&&Object.hasOwn(labels,row.outcome)?t(row.outcome as Key):t('pending')}</p><ClientLinkControl deliveryId={row.deliveryId} initial={row} onChanged={s=>{if(filter==='active'&&s.status!=='active')refresh(n=>n+1);}}/></article>)}
      {(page>1||list.more)&&<nav><button disabled={page===1} onClick={()=>setPage(v=>v-1)}>{t('prev')}</button><span>{page}</span><button disabled={!list.more} onClick={()=>setPage(v=>v+1)}>{t('next')}</button></nav>}</>}
  </section>;
}
