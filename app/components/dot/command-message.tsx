'use client';
import {registerLanguages} from '../i18n/uk.ts'
import {useId,useRef,useState,type FormEvent} from 'react';
import {ChevronDown} from 'lucide-react';
import {assistantPath} from '../../lib/assistant'
import {api,jsonBody} from '../api';
import {useI18n} from '../i18n';
import {amountMinor,financeCurrencies} from '../corporate/finance-types';
import {decisionLabel,OwnerDecisionPanel} from '../corporate/owner-decision';
import {ownerReviewPath,type DotBalanceDraft,type DotMessage} from './request';

const words=registerLanguages({
  ru:{similar:'В этот день уже есть похожая запись. Сверьте основание перед новой проводкой.',original:'Исходный ответ ассистента',pending:'Запись подготовлена. Проверьте реквизиты и подтвердите её здесь.',available:'Эту запись можно подготовить здесь и проверить перед сохранением.',credit:'Пополнение рекламного баланса',debit:'Списание с рекламного баланса',amount:'Сумма',currency:'Валюта',buyer:'Баер',channel:'Рекламный канал',date:'Дата записи',reference:'Основание записи',choose:'Выберите…',details:'Уточнить запись',review:'Проверить предложение',prepare:'Подготовить к проверке',noChannels:'Для записи нужен рекламный канал в разделе финансов.',invalid:'Проверьте сумму и реквизиты записи.',error:'Не удалось подготовить запись. Повторите попытку.'},
  en:{similar:'There is a similar entry on this date. Check its reference before recording another.',original:'Original assistant reply',pending:'The entry is ready for review. Check its details and confirm it here.',available:'You can prepare this entry here and review it before saving.',credit:'Ad balance credit',debit:'Ad balance debit',amount:'Amount',currency:'Currency',buyer:'Buyer',channel:'Ad channel',date:'Entry date',reference:'Entry reference',choose:'Select…',details:'Complete entry details',review:'Review proposal',prepare:'Prepare for review',noChannels:'Set up an advertising channel in Finance to record this entry.',invalid:'Check the amount and entry details.',error:'Could not prepare this entry. Try again.'},
  he:{similar:'קיים רישום דומה בתאריך הזה. יש לבדוק את האסמכתה לפני יצירת רישום נוסף.',original:'התשובה המקורית של העוזר',pending:'הרישום מוכן לבדיקה. אפשר לבדוק את פרטיו ולאשר אותו כאן.',available:'אפשר להכין כאן את הרישום ולבדוק אותו לפני השמירה.',credit:'זיכוי יתרת פרסום',debit:'חיוב יתרת פרסום',amount:'סכום',currency:'מטבע',buyer:'קניין מדיה',channel:'ערוץ פרסום',date:'תאריך הרישום',reference:'אסמכתה לרישום',choose:'בחירה…',details:'השלמת פרטי הרישום',review:'בדיקת ההצעה',prepare:'הכנה לבדיקה',noChannels:'לצורך הרישום יש להגדיר ערוץ פרסום באזור הכספים.',invalid:'יש לבדוק את הסכום ואת פרטי הרישום.',error:'הכנת הרישום נכשלה. אפשר לנסות שוב.'},
});

function BalanceDetails({draft,id,onMessage,refresh}:{draft:DotBalanceDraft;id:string;onMessage:(message:DotMessage)=>void;refresh:()=>void}){
  const {locale}=useI18n(),l=words[locale];
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),lock=useRef(false);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(lock.current)return;
    const data=new FormData(event.currentTarget);
    const value=(name:string)=>String(data.get(name)??'').trim();
    const amount=amountMinor(value('amount')),buyer=value('buyer'),reference=value('reference');
    if(!amount||amount>100_000_000_000||!buyer||!reference){setError(l.invalid);return;}
    lock.current=true;setBusy(true);setError('');
    try{
      const result=await api<{message:DotMessage}>(assistantPath+'?operation=balance',{method:'POST',...jsonBody({
        id,kind:draft.kind,amountMinor:amount,buyer,reference,nodeId:value('channel'),currency:value('currency'),bookedOn:value('date'),
      })});
      onMessage(result.message);
    }catch(cause){
      setError((cause as {status?:number}).status===422?l.invalid:l.error);
      if((cause as {status?:number}).status===409)refresh();
    }finally{lock.current=false;setBusy(false);}
  }
  if(!draft.channels.length)return <p role="status">{l.noChannels}</p>;
  return <form className="dot-balance-form" onSubmit={submit}>
    <fieldset disabled={busy}><legend>{draft.kind==='ad_credit'?l.credit:l.debit}</legend>
      <label>{l.amount}<input name="amount" dir="ltr" inputMode="decimal" required maxLength={13} pattern="[0-9]{1,10}([.,][0-9]{1,2})?" defaultValue={draft.amountMinor==null?'':String(draft.amountMinor/100)}/></label>
      <label>{l.currency}<select name="currency" required defaultValue={draft.currency??''}><option value="">{l.choose}</option>{financeCurrencies.map(c=><option key={c}>{c}</option>)}</select></label>
      <label>{l.buyer}<input name="buyer" dir="auto" required maxLength={80} defaultValue={draft.buyer??''}/></label>
      <label>{l.channel}<select name="channel" required defaultValue={draft.nodeId??''}><option value="">{l.choose}</option>{draft.channels.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label>{l.date}<input type="date" name="date" required max={new Date().toISOString().slice(0,10)} defaultValue={draft.bookedOn}/></label>
      <label>{l.reference}<input name="reference" dir="auto" required maxLength={140} defaultValue={draft.reference??''}/></label>
      <button className="dot-command-primary" type="submit">{l.prepare}</button>
    </fieldset>
    {error&&<p className="dot-error" role="alert">{error}</p>}
  </form>;
}

function PossibleEntries({draft}:{draft:DotBalanceDraft}){
  const {locale}=useI18n(),l=words[locale];
  if(!draft.possibleEntries?.length)return null;
  const day=new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeZone:'UTC'});
  return <aside className="dot-possible-entries" aria-label={l.similar}>
    <p>{l.similar}</p>
    <ul>{draft.possibleEntries.map((item,index)=><li key={index}>
      <strong><bdi>{new Intl.NumberFormat(locale,{style:'currency',currency:item.currency,signDisplay:'always'}).format(item.amountMinor*(draft.kind==='ad_debit'?-1:1)/100)}</bdi></strong>
      <time dateTime={item.bookedOn}>{day.format(new Date(item.bookedOn+'T00:00:00Z'))}</time>
      <span><bdi>{item.channel}</bdi> · <bdi>{item.buyer}</bdi></span>
      <span>{l.reference} · <bdi>{item.reference}</bdi></span>
    </li>)}</ul>
  </aside>;
}

export function PriorBalanceReply({message}:{message:DotMessage}){
  const {locale}=useI18n(),l=words[locale],state=message.balanceDecision?.state;
  return <><p>{!state?l.available:state==='pending'?l.pending:decisionLabel(locale,state)}</p>
    <details className="dot-prior-response"><summary>{l.original}</summary><p dir="auto">{message.reply}</p></details></>;
}

export function MessageCommand({message,latest,onMessage,refresh}:{message:DotMessage;latest:boolean;onMessage:(message:DotMessage)=>void;refresh:()=>void}){
  const {locale}=useI18n(),l=words[locale],panelId=useId();
  const path=message.reply&&message.source==='chatgpt'?ownerReviewPath(message.reply):null;
  const decision=message.balanceDecision?.id??(path?new URLSearchParams(path.split('?')[1]).get('decision'):null);
  const [expanded,setExpanded]=useState(latest&&!!message.balanceDraft&&!decision);
  if(!decision&&!message.balanceDraft)return null;
  return <div className="dot-command">{!decision&&message.balanceDraft&&<PossibleEntries draft={message.balanceDraft}/>}<button className="dot-command-toggle" type="button" aria-expanded={expanded} aria-controls={panelId} onClick={()=>setExpanded(open=>!open)}>
    {decision?l.review:l.details}<ChevronDown size={15} aria-hidden="true"/>
  </button>
  <div id={panelId} hidden={!expanded}>{expanded&&(decision
    ?<OwnerDecisionPanel key={decision} proposalId={decision} onChange={refresh}/>
    :message.balanceDraft&&<BalanceDetails id={message.id} draft={message.balanceDraft} onMessage={onMessage} refresh={refresh}/>)}</div>
  </div>;
}
