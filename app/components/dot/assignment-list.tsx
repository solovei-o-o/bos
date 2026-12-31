'use client';
import {registerLanguages} from '../i18n/uk.ts'
import {useEffect,useRef,useState} from 'react';
import {api,jsonBody} from '../api';
import {localeFormat,useI18n} from '../i18n';
import type {SymbioticAction} from '../../server/symbiotic-monitor';
import {isLaunchFollowup,symText} from '../corporate/symbiotic-copy';
import {CheckCheck} from 'lucide-react';
import './assignment-list.css';

const en={
  advice:'Assistant’s suggestion',title:'My follow-ups',empty:'You have no open follow-ups.',inbox:'Open my work inbox',
  callback:'Return the overdue call',blockedReason:'Help unblock this task',overdue:'Follow up on the missed deadline',due:'Original due date',
  planned:'To do',active:'In progress',blocked:'Blocked',done:'Done',source:'Open original record',task:'Open follow-up task',discuss:'Ask your assistant',
  start:'Start work',resume:'Resume work',block:'Report a blocker',complete:'Mark complete',note:'What did you do?',blockNote:'What is blocking you?',
  save:'Save',cancel:'Cancel',saved:'Task updated.',busy:'Saving…',error:'Could not confirm the update. Try again.',
  conflict:'The task changed. Review its latest status before saving.',refresh:'Refresh status',useLatest:'Use the latest status',current:'Last update',
};
type Labels=typeof en;
const copy:Record<'en'|'ru'|'he'|'uk',Labels>=registerLanguages({en,ru:{
  advice:'Совет ассистента',title:'Мои поручения',empty:'У вас нет открытых поручений.',inbox:'Открыть мои входящие',
  callback:'Сделайте просроченный перезвон',blockedReason:'Помогите разблокировать задачу',overdue:'Проверьте задачу с истёкшим сроком',due:'Изначальный срок',
  planned:'Запланировано',active:'В работе',blocked:'Заблокировано',done:'Выполнено',source:'Открыть исходную запись',task:'Открыть поручение',discuss:'Спросить ассистента',
  start:'Взять в работу',resume:'Вернуться к работе',block:'Указать препятствие',complete:'Завершить',note:'Что вы сделали?',blockNote:'Что мешает продолжить?',
  save:'Сохранить',cancel:'Отмена',saved:'Задача обновлена.',busy:'Сохранение…',error:'Не удалось подтвердить изменение. Попробуйте ещё раз.',
  conflict:'Задача изменилась. Проверьте её актуальный статус перед сохранением.',refresh:'Обновить статус',useLatest:'Принять актуальный статус',current:'Последний отчёт',
},he:{
  advice:'הצעת העוזר',title:'משימות המעקב שלי',empty:'אין כרגע משימות מעקב פתוחות.',inbox:'פתיחת תיבת העבודה שלי',
  callback:'חזרה לשיחה שמועדה עבר',blockedReason:'עזרה בהסרת החסם במשימה',overdue:'בדיקת משימה שעבר מועד הסיום שלה',due:'המועד המקורי',
  planned:'לביצוע',active:'בעבודה',blocked:'חסום',done:'הושלם',source:'פתיחת רשומת המקור',task:'פתיחת משימת המעקב',discuss:'לשאול את העוזר',
  start:'התחלת עבודה',resume:'חזרה לעבודה',block:'דיווח על חסם',complete:'סימון כהושלם',note:'מה בוצע?',blockNote:'מה מונע את המשך העבודה?',
  save:'שמירה',cancel:'ביטול',saved:'המשימה עודכנה.',busy:'בתהליך שמירה…',error:'לא התקבל אישור לעדכון. אפשר לנסות שוב.',
  conflict:'המשימה השתנתה. יש לבדוק את המצב העדכני לפני השמירה.',refresh:'רענון המצב',useLatest:'שימוש במצב העדכני',current:'עדכון אחרון',
}});

type ListProps={items:SymbioticAction[];onRefresh:()=>void;onDiscuss:(item:SymbioticAction)=>void};
type Edit={status:'blocked'|'done';progress:string;revision:number};
function AssignmentCard({item,onRefresh,onDiscuss,onSaved,onBegin}:{
  item:SymbioticAction;onSaved:()=>void;onBegin:()=>void
}&Omit<ListProps,'items'>){
  const {locale}=useI18n(),l=copy[locale];
  const [edit,setEdit]=useState<Edit|null>(null),[busy,setBusy]=useState(false);
  const [error,setError]=useState<'conflict'|'error'|null>(null),[savedRevision,setSavedRevision]=useState<number|null>(null);
  const sending=useRef(false),receipt=useRef({fingerprint:'',id:''}),input=useRef<HTMLTextAreaElement>(null);
  const controls=useRef<HTMLDivElement>(null);
  const editStatus=edit?.status;
  useEffect(()=>{if(editStatus)input.current?.focus();},[editStatus]);
  const stale=edit!==null&&edit.revision!==item.revision;
  const lock=busy||savedRevision===item.revision;
  const sourceTask=item.kind==='overdue'||item.kind==='blocked',launch=isLaunchFollowup(item.kind);
  const sourceLabel=launch?symText(locale,item.kind==='onboarding'?'openOnboarding':'openBudget'):l.source;
  const reason=isLaunchFollowup(item.kind)?symText(locale,item.kind):l[item.kind==='blocked'?'blockedReason':item.kind];
  const due=new Date(item.sourceDue),timed=item.sourceDue.length>10;
  const dateStyle:Intl.DateTimeFormatOptions=timed?{dateStyle:'medium',timeStyle:'short'}:{dateStyle:'medium',timeZone:'UTC'};
  const stamp=Number.isFinite(due.getTime())?new Intl.DateTimeFormat(localeFormat(locale),dateStyle).format(due):item.sourceDue;
  function openEditor(status:Edit['status']){
    onBegin();setError(null);setEdit({status,revision:item.revision,progress:''});
  }
  async function save(status:'active'|Edit['status']){
    if(sending.current||lock||stale)return;
    const progress=status==='active'?item.progress:edit?.progress.trim();
    if(progress===undefined||(status!=='active'&&!progress))return;
    const revision=edit?.revision??item.revision;
    const command={action:'update_task',id:item.id,revision,status,progress};
    const fingerprint=JSON.stringify(command);
    if(receipt.current.fingerprint!==fingerprint)receipt.current={fingerprint,id:crypto.randomUUID()};
    onBegin();sending.current=true;setBusy(true);setError(null);
    try{
      await api('/api/core/planning',{method:'POST',...jsonBody({...command,requestId:receipt.current.id})});
      setSavedRevision(revision);setEdit(null);receipt.current={fingerprint:'',id:''};onSaved();onRefresh();
    }catch(cause){
      const code=(cause as {status?:number}).status;
      setError(code===409?'conflict':'error');
      if(code===409||code===403||code===404)onRefresh();
    }finally{sending.current=false;setBusy(false);}
  }
  return <li><article className="dot-assignment">
    <header><div><h3 dir="auto">{sourceTask?item.title:reason}</h3>{sourceTask&&<p>{reason}</p>}</div><span className="dot-task-state" data-state={item.status}>{l[item.status]}</span></header>
    {item.sourceDue&&<p>{l.due} · <time dateTime={item.sourceDue}>{stamp}</time></p>}
    {item.advice&&<div className="dot-assignment-advice"><strong>{l.advice}</strong><p dir="auto">{item.advice}</p></div>}
    {item.progress&&<p>{l.current} · <bdi>{item.progress}</bdi></p>}
    <div className="dot-assignment-links"><a href={item.sourceHref}>{sourceLabel}</a><a href={item.taskHref}>{l.task}</a><button type="button" onClick={()=>onDiscuss(item)}>{l.discuss}</button></div>
    {!edit&&<div className="dot-assignment-controls" ref={controls}>
      {(item.status==='planned'||item.status==='blocked')&&<button type="button" disabled={lock} onClick={()=>void save('active')}>{item.status==='blocked'?l.resume:l.start}</button>}
      {!launch&&item.status!=='done'&&<button type="button" disabled={lock} onClick={()=>openEditor('done')}>{l.complete}</button>}
      {item.status!=='blocked'&&item.status!=='done'&&<button type="button" disabled={lock} onClick={()=>openEditor('blocked')}>{l.block}</button>}
    </div>}
    {edit&&<form onSubmit={event=>{event.preventDefault();void save(edit.status);}}>
      <label>{edit.status==='blocked'?l.blockNote:l.note}<textarea ref={input} dir="auto" value={edit.progress} maxLength={3000} required disabled={busy}
        onChange={event=>setEdit({...edit,progress:event.target.value})}/></label>
      <div className="dot-assignment-controls">
        <button type="submit" disabled={lock||stale||!edit.progress.trim()}>{busy?l.busy:l.save}</button>
        <button type="button" disabled={busy} onClick={()=>{
          setError(null);setEdit(null);requestAnimationFrame(()=>controls.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus());
        }}>{l.cancel}</button>
      </div>
    </form>}
    {(error||stale)&&<p role="alert">{l[stale?'conflict':error!]}{' '}
      {stale?<button type="button" onClick={()=>{setEdit({...edit!,revision:item.revision});setError(null);}}>{l.useLatest}</button>
        :error==='conflict'&&<button type="button" onClick={onRefresh}>{l.refresh}</button>}
    </p>}
  </article></li>;
}
export function DotAssignmentList({items,onRefresh,onDiscuss}:ListProps){
  const {locale}=useI18n(),l=copy[locale];
  const [saved,setSaved]=useState(false);
  return <section className="dot-assignment-list" aria-label={l.title}>
    {saved&&<p role="status">{l.saved}</p>}
    {!items.length?<div className="dot-work-empty"><CheckCheck size={24} aria-hidden="true"/><p>{l.empty}</p><a href="/core?tab=inbox">{l.inbox}</a></div>:<ul>{items.map(item=>
      <AssignmentCard key={item.id} item={item} onRefresh={onRefresh} onDiscuss={onDiscuss} onBegin={()=>setSaved(false)} onSaved={()=>setSaved(true)}/>)}</ul>}
  </section>;
}
