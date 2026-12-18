'use client';
import {useLivePanel} from './live-panel';
import {registerLanguages} from '../i18n/uk.ts'
import {useRef,useState} from 'react';
import {AlarmClock,BriefcaseBusiness,ClipboardCheck,Inbox,PhoneCall,RotateCcw,UserRoundCheck,Wallet} from 'lucide-react';
import {api,jsonBody} from '../api';
import {useI18n,localeFormat} from '../i18n';
import type {readWorkInbox} from '../../server/core-inbox';
import './inbox.css';

type Desk=Awaited<ReturnType<typeof readWorkInbox>>;
type Item=Desk['items'][number];
const kindIcon={callback:PhoneCall,job:BriefcaseBusiness,task:ClipboardCheck,budget:Wallet,onboarding:UserRoundCheck} as const;
const words=registerLanguages({
  en:{active:'Needs action',snoozed:'Snoozed',callback:'Call back',job:'Field order',task:'Assigned task',budget:'Financial plan',onboarding:'Onboarding',
    assigned:'Start work',in_progress:'Submit field report',blocked:'Resolve blocker',planned:'Due task',activeTask:'Due task',
    draft:'Prepare budget',submitted:'Review for approval',role:'Confirm your role',goal:'Read and confirm the goal',
    company:'Company operating budget',wake:'Returns',short:'15 min',long:'1 hour',undo:'Show now',later:'Remind me later',
    empty:'No work currently needs your action.',none:'No snoozed items.',load:'Loading work…',error:'Could not load this inbox.',
    stale:'This item changed. Check its current state before trying again.',retry:'Refresh',next:'Next',prev:'Previous',page:'Page'},
  ru:{active:'Требуют действия',snoozed:'Отложены',callback:'Перезвонить',job:'Выездной заказ',task:'Моя задача',budget:'Финансовый план',onboarding:'Онбординг',
    assigned:'Начать работу',in_progress:'Сдать отчёт',blocked:'Устранить препятствие',planned:'Задача к сроку',activeTask:'Задача к сроку',
    draft:'Подготовить бюджет',submitted:'Рассмотреть бюджет',role:'Подтвердить свою роль',goal:'Прочитать и подтвердить цель',
    company:'Бюджет компании',wake:'Вернётся',short:'15 мин',long:'1 час',undo:'Вернуть сейчас',later:'Напомнить позже',
    empty:'Сейчас нет работы, требующей вашего действия.',none:'Нет отложенных дел.',load:'Загрузка задач…',error:'Не удалось загрузить входящие.',
    stale:'Запись изменилась. Проверьте её текущий статус.',retry:'Обновить',next:'Далее',prev:'Назад',page:'Страница'},
  he:{active:'לטיפול',snoozed:'נדחו',callback:'שיחה חוזרת',job:'הזמנת שטח',task:'משימה שלי',budget:'תוכנית פיננסית',onboarding:'קליטה לצוות',
    assigned:'התחלת העבודה',in_progress:'הגשת דוח שטח',blocked:'טיפול בחסם',planned:'משימה שהגיע מועדה',activeTask:'משימה שהגיע מועדה',
    draft:'הכנת התקציב',submitted:'בדיקת התקציב לאישור',role:'אישור התפקיד שלי',goal:'קריאת היעד ואישורו',
    company:'תקציב החברה',wake:'יופיע שוב',short:'15 דקות',long:'שעה',undo:'הצגה עכשיו',later:'הזכר לי אחר כך',
    empty:'אין כרגע פריטים הדורשים את הטיפול שלך.',none:'אין פריטים שנדחו.',load:'טוען משימות…',error:'לא ניתן לטעון את התיבה.',
    stale:'הפריט השתנה. יש לבדוק את מצבו הנוכחי.',retry:'רענון',next:'הבא',prev:'הקודם',page:'עמוד'},
});
export function inboxItemText(locale:keyof typeof words,item:Item){
  const l=words[locale],stage=item.stage==='active'?'activeTask':item.stage;
  const action=l[stage as keyof typeof l]??l[item.kind];
  const title=item.id==='company-operating-plan'&&item.title==='Company operating budget and financial plan'?l.company:item.title;
  return {title,action};
}
export function WorkInboxPanel(){
  const {locale}=useI18n(),l=words[locale];
  const [lane,setLane]=useState<Desk['lane']>('active'),[page,setPage]=useState(1);
  const [rev,refresh]=useState(0),[changed,setChanged]=useState(false),[busy,setBusy]=useState(false);
  const lock=useRef(false)
  const params=new URLSearchParams({lane,page:String(page)})
  const {data:desk,error,received}=useLivePanel<Desk>('/api/core/inbox?'+params,{version:rev})
  if(page>1&&desk&&!desk.items.length)setPage(page-1)
  async function snooze(item:Item,minutes:number,at:number){
    if(lock.current||!desk)return;
    lock.current=true;setBusy(true);setChanged(false);
    const clock=Date.parse(desk.observedAt)+Math.max(0,at-received);
    const wakeAt=minutes?new Date(clock+minutes*60000).toISOString():null;
    try{await api('/api/core/inbox',{method:'POST',...jsonBody({kind:item.kind,id:item.id,revision:item.revision,previous:item.wakeAt,wakeAt})});}
    catch{setChanged(true);}
    finally{refresh(v=>v+1);setBusy(false);lock.current=false;}
  }
  const date=(v:string)=>new Intl.DateTimeFormat(localeFormat(locale),v.length===10?{dateStyle:'medium',timeZone:'UTC'}:{dateStyle:'medium',timeStyle:'short'}).format(new Date(v.length===10?v+'T00:00:00Z':v));
  return <section className="work-inbox">
    <div className="inbox-segments" aria-label={l.active}>
      {(['active','snoozed'] as const).map(k=><button type="button" key={k} aria-pressed={k===lane} onClick={()=>{setPage(1);setLane(k);setChanged(false);}}>{l[k]}{desk&&<span>{desk.counts[k]}</span>}</button>)}
    </div>
    {changed&&<p role="alert">{l.stale}</p>}{error&&<p role="alert">{l.error} <button onClick={()=>refresh(v=>v+1)}>{l.retry}</button></p>}
    {!desk&&!error&&<p role="status">{l.load}</p>}
    {desk&&(!desk.items.length?<p className="inbox-empty" role="status"><Inbox size={24} aria-hidden="true"/>{lane==='active'?l.empty:l.none}</p>:<ul className="inbox-items">{desk.items.map(item=>{
      const {title,action}=inboxItemText(locale,item);
      const Icon=kindIcon[item.kind];
      const dueTask=item.kind==='task'&&['planned','active'].includes(item.stage);
      return <li key={item.kind+'/'+item.id}>
        <div className="inbox-record">
          <small className="inbox-meta"><Icon size={15} aria-hidden="true"/>{l[item.kind]}
            {item.due&&<><span aria-hidden="true">·</span><time dateTime={item.due}>{date(item.due)}</time></>}
          </small>
          <a href={item.href}><bdi>{title||action}</bdi></a>
          {title&&action!==title&&action!==l[item.kind]&&!dueTask&&<small>{action}</small>}
          {lane==='snoozed'&&item.wakeAt&&<small>{l.wake} · <time dateTime={item.wakeAt}>{date(item.wakeAt)}</time></small>}
        </div>
        {lane==='snoozed'?<button className="inbox-row-control" type="button" title={l.undo} disabled={busy} onClick={event=>snooze(item,0,event.timeStamp)}>
          <RotateCcw size={18} aria-hidden="true"/><span>{l.undo}</span></button>:
          <details><summary className="inbox-row-control" title={l.later}><AlarmClock size={18} aria-hidden="true"/><span>{l.later}</span></summary>
            <div className="inbox-snooze-times">{([15,60] as const).map(m=><button type="button" key={m} disabled={busy} onClick={event=>snooze(item,m,event.timeStamp)}>{m===15?l.short:l.long}</button>)}</div></details>}
      </li>;})}</ul>)}
    {desk&&(page>1||desk.more)&&<footer><button disabled={page===1} onClick={()=>setPage(n=>n-1)}>{l.prev}</button><span>{l.page} {page}</span><button disabled={!desk.more} onClick={()=>setPage(n=>n+1)}>{l.next}</button></footer>}
  </section>;
}
