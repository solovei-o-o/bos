'use client';
import {useLivePanel} from './live-panel';
import {talkPath} from '../team/companion'
import {t} from '../team/astra-text'
import {openLink,useLoad} from '../team/tools'
import {registerLanguages} from '../i18n/uk.ts'
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, jsonBody } from '../api';
import { useI18n, localeFormat } from '../i18n';
import type { readCoreHandoffs } from '../../server/core-handoffs';

type View=Awaited<ReturnType<typeof readCoreHandoffs>>;
const labels=registerLanguages({
  en:{title:'Team updates',inbox:'My exchanges',newRequest:'Request an update',subject:'Topic',onboarding:'Onboarding',budget:'Company financial plan',openOnboarding:'View onboarding',openBudget:'View financial plan',recipient:'Recipient',ask:'Request',send:'Send request',
    status_request:'Status update',blocker_check:'Check for blockers',review_request:'Review readiness',acknowledged:'Acknowledged',on_track:'On track',needs_help:'Help needed',ready_for_review:'Ready for review',no_update:'No verified update',
    received:'From',sent:'To',site:'Team member',dot:'Assistant',answer:'Reply',pending:'Awaiting reply',reply:'Save reply',done:'Saved',none:'No exchanges yet.',choose:'Choose a subject',noPeer:'No eligible recipient for this subject.',owner:'Owner',
    prev:'Previous',next:'Next',page:'Page',load:'Loading…',error:'Could not load or save. Refresh to check your access and try again.',refresh:'Refresh'},
  ru:{title:'Обмен обновлениями',inbox:'Мои обращения',newRequest:'Запросить обновление',subject:'Тема обращения',onboarding:'Онбординг',budget:'Финансовый план компании',openOnboarding:'Открыть онбординг',openBudget:'Открыть финансовый план',recipient:'Получатель',ask:'Запрос',send:'Отправить запрос',
    status_request:'Статус работы',blocker_check:'Проверить препятствия',review_request:'Готовность к проверке',acknowledged:'Принято',on_track:'По плану',needs_help:'Нужна помощь',ready_for_review:'Готово к проверке',no_update:'Нет подтверждённого обновления',
    received:'От',sent:'Кому',site:'Сотрудник',dot:'Ассистент',answer:'Ответ',pending:'Ожидает ответа',reply:'Сохранить ответ',done:'Сохранено',none:'Пока нет обращений.',choose:'Выберите тему',noPeer:'Нет доступного получателя по этой работе.',owner:'Владелец',
    prev:'Назад',next:'Далее',page:'Страница',load:'Загрузка…',error:'Не удалось загрузить или сохранить. Обновите данные и проверьте доступ.',refresh:'Обновить'},
  he:{title:'עדכוני צוות',inbox:'הפניות שלי',newRequest:'בקשת עדכון',subject:'נושא הפנייה',onboarding:'קליטה לצוות',budget:'התוכנית הפיננסית של החברה',openOnboarding:'פתיחת הקליטה לצוות',openBudget:'פתיחת התוכנית הפיננסית',recipient:'נמען',ask:'בקשה',send:'שליחת בקשה',
    status_request:'עדכון מצב',blocker_check:'בדיקת חסמים',review_request:'בדיקת מוכנות',acknowledged:'התקבל',on_track:'בהתאם לתוכנית',needs_help:'נדרשת עזרה',ready_for_review:'מוכן לבדיקה',no_update:'אין עדכון מאומת',
    received:'מאת',sent:'אל',site:'איש צוות',dot:'עוזר אישי',answer:'תשובה',pending:'ממתין לתשובה',reply:'שמירת תשובה',done:'נשמר',none:'עדיין אין פניות.',choose:'בחירת נושא',noPeer:'אין נמען מורשה לעבודה זו.',owner:'בעלים',
    prev:'הקודם',next:'הבא',page:'עמוד',load:'בטעינה…',error:'לא ניתן לטעון או לשמור. יש לרענן את הנתונים ולבדוק את ההרשאות.',refresh:'רענון'},
});
const requestCodes=['status_request','blocker_check','review_request'] as const;
const answerCodes=['acknowledged','on_track','needs_help','ready_for_review','no_update'] as const;
const endpoint='/api/core/handoffs';
type Copy=typeof labels.en;
function subjectName(subject:Pick<View['subjects'][number],'kind'|'title'|'participant'>,copy:Copy){
  if(subject.kind==='budget')return copy.budget;
  if(subject.kind==='onboarding'){
    const person=subject.participant==='@owner'?copy.owner:subject.participant;
    return person?copy.onboarding+' · '+person:copy.onboarding;
  }
  return subject.title;
}
function Pager({page,more,change,copy}:{page:number;more:boolean;change:(n:number)=>void;copy:Copy}){
  if(page===1&&!more)return null;
  return <div className="desk-prompts"><button type="button" disabled={page===1} onClick={()=>change(page-1)}>{copy.prev}</button>
    <small>{copy.page} {page}</small><button type="button" disabled={!more} onClick={()=>change(page+1)}>{copy.next}</button></div>;
}
export function HandoffsPanel({needsPairing=false}:{needsPairing?:boolean}){
  const {locale}=useI18n(),l=labels[locale];
  const [subject,setSubject]=useState(''),[page,setPage]=useState(()=>{
    const args=new URLSearchParams(location.search)
    const n=Number(args.get('page'))
    return args.get('tab')==='handoffs'&&Number.isInteger(n)&&n>0&&n<=1000?n:1
  }),[subjectPage,setSubjectPage]=useState(1),[recipientPage,setRecipientPage]=useState(1);
  const [tick,reload]=useState(0),[writeFailed,setFailed]=useState(false),[saving,setSaving]=useState(false),[saved,setSaved]=useState(false);
  const lock=useRef(false),pending=useRef({key:'',id:''});
  const params=new URLSearchParams({page:String(page),subjectPage:String(subjectPage),recipientPage:String(recipientPage)})
  if(subject)params.set('subjectId',subject)
  const {data,error:readFailed}=useLivePanel<View>(endpoint+'?'+params,{version:tick})
  const failed=readFailed||writeFailed
  async function send(e:FormEvent<HTMLFormElement>,base:Record<string,string>){
    e.preventDefault();if(lock.current)return;
    const body={...base,...Object.fromEntries(new FormData(e.currentTarget))},key=JSON.stringify(body);
    if(key!==pending.current.key)pending.current={key,id:crypto.randomUUID()};
    lock.current=true;setSaving(true);setFailed(false);setSaved(false);
    try{await api(endpoint,{method:'POST',...jsonBody({...body,requestId:pending.current.id})});pending.current={key:'',id:''};setSaved(true);setPage(1);reload(n=>n+1);}
    catch{setFailed(true);}finally{lock.current=false;setSaving(false);}
  }
  const label=(person:string)=>person==='@owner'?l.owner:person;
  return <section className="desk-panel"><div className="desk-head"><h2>{l.title}</h2>{!needsPairing && <button type="button" data-orbit="exchanges" onClick={()=>openLink(talkPath+'&focus=handoffs')}>{t('orDiscuss')}</button>}</div>
    {failed&&<p role="alert">{l.error} <button onClick={()=>{setFailed(false);setSubject('');setPage(1);reload(n=>n+1);}}>{l.refresh}</button></p>}{!data&&!failed&&<p role="status">{l.load}</p>}
    {saved&&<p role="status">{l.done}</p>}
    {data&&<><h3>{l.newRequest}</h3>
      <label>{l.subject} <select value={subject} onChange={e=>{setSubject(e.target.value);setRecipientPage(1);setSaved(false);}}>
        <option value="">{l.choose}</option>{data.subjects.map(s=><option key={s.id} value={s.id}>{subjectName(s,l)}</option>)}</select></label>
      <Pager page={subjectPage} more={data.moreSubjects} change={n=>{setSubjectPage(n);setSubject('');setRecipientPage(1);}} copy={l}/>
      {data.selected?.kind==='onboarding'&&<p><a href="/core?tab=onboarding">{l.openOnboarding}</a></p>}
      {data.selected?.kind==='budget'&&<p><a href="/core?tab=budget">{l.openBudget}</a></p>}
      {data.selected&&(data.recipients.length ? <form key={subject+'-'+recipientPage} onSubmit={e=>send(e,{action:'request',subjectId:subject})}>
        <label>{l.recipient} <select name="recipientId" required>{data.recipients.map(r=><option key={r.id} value={r.id}>{label(r.label)}</option>)}</select></label>
        <Pager page={recipientPage} more={data.moreRecipients} change={setRecipientPage} copy={l}/>
        <label>{l.ask} <select name="code">{requestCodes.map(code=><option key={code} value={code}>{l[code]}</option>)}</select></label><div><button disabled={saving}>{l.send}</button></div>
      </form>:<><p>{l.noPeer}</p><Pager page={recipientPage} more={data.moreRecipients} change={setRecipientPage} copy={l}/></>)}
      <h3>{l.inbox}</h3>{data.exchanges.length===0?<p>{l.none}</p>:<ul className="desk-chat">{data.exchanges.map(item=><li key={item.id}>
        <h4 dir="auto">{subjectName(item,l)}</h4><strong>{l[item.code]}</strong><p>{item.senderId===data.selfId?l.sent:l.received} <bdi>{label(item.senderId===data.selfId?item.recipient:item.sender)}</bdi> · {l[item.channel]} · <time dateTime={item.sentAt}>{new Date(item.sentAt).toLocaleString(localeFormat(locale))}</time></p>
        {item.answer?<p>{l.answer} · {l[item.answer]} · {l[item.answerChannel!]} · {new Date(item.answeredAt!).toLocaleString(localeFormat(locale))}</p>
        :item.recipientId===data.selfId?<form onSubmit={e=>send(e,{action:'reply',handoffId:item.id})}><label>{l.answer} <select name="code" required defaultValue=""><option value="" disabled>{l.answer}</option>{answerCodes.map(code=><option key={code} value={code}>{l[code]}</option>)}</select></label><div><button disabled={saving}>{l.reply}</button></div></form>:<small>{l.pending}</small>}
      </li>)}</ul>}
      <Pager page={page} more={data.more} change={setPage} copy={l}/></>}
  </section>;
}

// Same permission-checked read as the exchange board. This card never goes
// into conversation history, a model request or the team message composer.
export function ExchangeSummary({close}:{close:()=>void}){
  const {locale}=useI18n(),l=labels[locale]
  const [page,change]=useState(1)
  const {data,error,retry}=useLoad<View>(endpoint+'?page='+page+'&subjectPage=1&recipientPage=1',30000)
  const incoming=data?.exchanges.filter(item=>!item.answer&&item.recipientId===data.selfId)??[]
  const waiting=data?.exchanges.filter(item=>!item.answer&&item.senderId===data.selfId)??[]
  const title=useRef<HTMLDivElement>(null)
  const ready=!!data
  useEffect(()=>{title.current?.scrollIntoView({block:'nearest'})},[ready,page])
  return <div ref={title} className="aj-advice ym-stack" data-exchanges="">
    <div className="ym-between"><b>{t('orExchange')}</b><button type="button" className="ym-btn" onClick={close}>{t('close')}</button></div>
    {error?<button className="ym-btn" onClick={retry}>{l.refresh}</button>:!data?<p role="status">{l.load}</p>:<>
      <small>{t('orExchangeNote')}</small>
      {([['orPending',incoming],['orSent',waiting]] as const).map(([key,items])=>
        <div key={key}><strong>{t(key)} · {items.length}</strong>
          {items.map(item=><p key={item.id}><bdi>{subjectName(item,l)}</bdi> · {l[item.code]}</p>)}
        </div>)}
      {(page>1||data.more)&&<div className="ym-row">
        <button type="button" disabled={page===1} className="ym-btn" onClick={()=>change(page-1)}>{l.prev}</button>
        <span>{page}</span>
        <button type="button" disabled={!data.more} className="ym-btn" onClick={()=>change(page+1)}>{l.next}</button>
      </div>}
      <button type="button" className="ym-btn" onClick={()=>openLink('/core?tab=handoffs&page='+page)}>{t('orExchangeGo')}</button>
    </>}
  </div>
}
