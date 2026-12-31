import {TrafficRoutes} from './TrafficRoutes'
import {words} from '../../lib/journey'
import {useI18n} from '../i18n'
import './destination.css'

export type Placement={rev:number}&({ready:false}|{ready:true;domain:string;campaign:string;qa:boolean})
export type RouteState={mode:'offline'}|{mode:'hold'|'test'|'live'|'inbox'|'central';id:string;placement?:Placement;campaign?:string;received?:number;lastReceived?:number|null;company?:string;label:string;language:string;ip?:string;created?:number;approval?:number;review?:number;rejected?:number}
export function RouteCard({route:r,jump=false}:{route:RouteState;jump?:boolean}){
  const {locale}=useI18n(),w=words(locale)
  if(r.mode==='offline')return <p role="status">{w('Статус напрямку недоступний','Статус направления недоступен','Destination status unavailable','מצב היעד לא זמין')}</p>
  if(r.mode==='central')return <TrafficRoutes company={r.company||'bOS'} id={r.id} admin={typeof r.received==='number'}/>
  const inbox=r.mode==='inbox'
  const status=inbox?w('Лише приймання','Только приём','Inbox only','קליטה בלבד'):
    r.mode==='hold'?w('Очікує дозволу IP','Ожидает разрешения IP','IP approval pending','ממתין לאישור IP'):
    r.mode==='test'?w('Тільки тест','Только тест','Test only','בדיקה בלבד'):w('Активний','Активен','Live','פעיל')
  return <details className="bo-route" data-mode={r.mode}>
    <summary><bdi dir="ltr">{r.label} · {r.campaign||r.language}</bdi> <span>{status}{inbox&&r.received!==undefined?<bdi> · {r.received}</bdi>:null}</span></summary>
    <p><bdi dir="ltr">AIO #{r.id} → {r.company||'bOS'}{r.mode==='live'||r.mode==='test'?' → '+r.label:''}</bdi>{r.ip&&<> · <bdi dir="ltr">IP {r.ip}</bdi></>}</p>
    {inbox&&<p>{w('Заявки зберігаються у робочому просторі. Партнер їх не отримує.',
      'Заявки хранятся в рабочем пространстве. Партнёр их не получает.',
      'Leads stay in this workspace. The partner receives nothing.',
      'הלידים נשמרים בסביבת העבודה בלבד. השותף אינו מקבל אותם.')}</p>}
    {inbox&&r.received!==undefined&&<p>
      {w('Отримано','Получено','Received','התקבלו')} <b>{r.received}</b> · {w('Передано','Передано','Delivered','נשלחו')} <b>0</b>
      {!!r.lastReceived&&<> · {w('Остання заявка','Последняя заявка','Last receipt','ליד אחרון')} <time dateTime={new Date(r.lastReceived).toISOString()}>
        {new Intl.DateTimeFormat(locale,{dateStyle:'short',timeStyle:'short'}).format(r.lastReceived)}</time></>}
    </p>}
    {r.mode==='hold'&&<p>{w('Приймання й передачу зупинено до підтвердження IP.',
      'Приём и передача остановлены до подтверждения IP.',
      'Delivery paused. No leads are queued.',
      'השליחה מושהית. לידים לא נשמרים בתור.')}</p>}
    {r.created!==undefined&&<p>{w('Створено','Создано','Created','נוצרו')} {r.created} · {w('На розгляді','На рассмотрении','Pending approval','ממתינים')} {r.approval} · {w('Відхилено','Отклонено','Rejected','נדחו')} {r.rejected} · {w('Перевірити','Проверить','To check','לבדיקה')} {r.review}</p>}
    {jump&&<a href="/crm?view=aio">{w('Перейти до AIO','Перейти к AIO','Open AIO','פתיחת AIO')} →</a>}
  </details>
}
