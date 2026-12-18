import {useCallback,useEffect,useState} from 'react'
import {CheckCheck,Mail,MessagesSquare,RefreshCw,Send as SendIcon} from 'lucide-react'
import type {Language,Send} from './types'
import {Loading,Notice,errorMessage,usePolling,useTask,useTerms} from './common'

type Channel='room'|'mail'
type Block='assignment'|'missing'|'permission'|'connect'
type Status='posted'|'read'|'sending'|'accepted'|'unknown'|'rejected'
type Preview={language:Language;channel:Channel;from:string;to:string;subject:string;body:string;preview:string;blocked:Block|null;
  last:{status:Status;sender:string;at:number;language:Language;number:number}|null;retry:number}
type Props={api:Send;refresh?:()=>void;close?:()=>void}
const languages={uk:'Українська',en:'English',ru:'Русский',he:'עברית'}

export default function Greeting({api,refresh:sync,close}:Props){
  const {lang,w,c,title,date}=useTerms()
  const [channel,choose]=useState<Channel>('room')
  const [language,translate]=useState<Language>(lang)
  const params=useCallback((signal:AbortSignal)=>api<Preview>('greeting',{channel,language},signal),[api,channel,language])
  const {data:d,refresh,error}=usePolling(params,5000)
  const {loading,run,error:issue}=useTask(api,refresh)
  const [approval,review]=useState<{hash:string;id:string}>()
  const [permission,allow]=useState(false)
  const [duplicate,repeat]=useState(false)
  const [now,tick]=useState(Date.now)
  const [until,update]=useState(0)
  const mail=channel==='mail'
  const retry=Math.ceil(Math.max(0,until-now)/1000)
  useEffect(()=>{
    if(!d)return
    const start=Date.now()
    tick(start);update(start+d.retry)
    if(!d.retry)return
    const timer=setInterval(()=>tick(Date.now()),1000)
    return ()=>clearInterval(timer)
  },[d])
  useEffect(()=>{review(undefined);allow(false);repeat(false)},[d?.preview,language,channel])
  if(!d)return error?<Notice message={errorMessage(w,error)} retry={refresh}/>:<Loading/>
  const active=approval?.hash===d.preview
  const prior=d.last
  const uncertain=prior?.status==='unknown'
  const blocked:Record<Block,string>={
    missing:w('У картці немає дійсної пошти клієнта.','В карточке нет действительной почты клиента.','No valid email address on the record.','אין כתובת דוא״ל תקינה בכרטיס.'),
    assignment:w('Спершу призначте відповідального.','Сначала назначьте ответственного.','Assign an adviser first.','יש לשייך נציג תחילה.'),
    permission:w('Дозвіл на контакт електронною поштою відсутній.','Нет разрешения на контакт по почте.','Email permission is missing.','אין אישור לפנייה בדוא״ל.'),
    connect:w('Під’єднайте робочий Gmail у розділі пошти.','Подключите рабочий Gmail в разделе почты.','Connect your work Gmail under Mail.','חברו Gmail ארגוני דרך הדואר.')
  }
  const statuses:Record<Status,string>={
    posted:w('Додано до діалогу','Добавлено в диалог','Posted in chat','נשלח לשיחה'),
    read:w('Клієнт прочитав','Клиент прочитал','Read by customer','הלקוח קרא'),
    sending:w('Надсилаємо…','Отправляем…','Sending…','שולח…'),
    accepted:w('Gmail прийняв лист. Доставку ще не підтверджено.','Gmail принял письмо. Доставка пока не подтверждена.','Accepted by Gmail. Delivery is unconfirmed.','ההודעה התקבלה ב-Gmail. המסירה טרם אושרה.'),
    rejected:w('Поштовий сервіс відхилив лист.','Почтовый сервис отклонил письмо.','Email rejected by the service.','הדואר נדחה.'),
    unknown:w('Результат невідомий. Спочатку перевірте надіслані листи.','Результат неизвестен. Сначала проверьте отправленные.','Outcome unknown. Check Sent first.','התוצאה לא ידועה. בדקו תחילה את הדואר שנשלח.')
  }
  const label=prior?w('Надіслати повторно','Отправить повторно','Send again','שליחה חוזרת'):w('Надіслати','Отправить','Send','שליחה')
  const disabled=loading||!!d.blocked||!!error||prior?.status==='sending'||d.retry>0||retry>0
  const send=async()=>{
    if(!active||disabled||mail&&!permission||uncertain&&!duplicate)return
    const result=await run('sendGreeting',{channel,language,preview:d.preview,confirm:true,permitted:permission,
      repeat:!!prior,uncertain:duplicate,requestId:approval.id})
    if(result){review(undefined);sync?.()}
    else refresh()
  }
  return <div className="bs-block" data-bs="greeting">
    <div className="bs-between"><h3>{title.greeting}</h3>
      <button type="button" data-bs="greeting-refresh" aria-label={c.retry} className="bs-icon bs-text" disabled={loading} onClick={refresh}><RefreshCw size={16}/></button>
    </div>
    <div className="bs-row bs-clock-tabs">
      <button data-bs="greeting-room" type="button" disabled={loading} aria-pressed={!mail} onClick={()=>choose('room')}><MessagesSquare size={15}/>{title.messages}</button>
      <button data-bs="greeting-mail" type="button" disabled={loading} aria-pressed={mail} onClick={()=>choose('mail')}><Mail size={15}/>Gmail</button>
      <select aria-label={w('Мова','Язык','Language','שפה')} style={{flex:'1 1 115px'}} data-bs="greeting-lang" disabled={loading} value={language} onChange={e=>translate(e.target.value as Language)}>
        {Object.entries(languages).map(([k,name])=><option key={k} value={k}>{name}</option>)}
      </select>
    </div>
    {prior&&<div className="bs-inset bs-block" role="status" data-bs="greeting-status" data-status={prior.status}>
      <strong>{prior.status==='read'&&<CheckCheck size={16}/>} {statuses[prior.status]}</strong>
      <small><bdi>{prior.sender}</bdi> · {date(new Date(prior.at).toISOString(),true)} · {languages[prior.language]}</small>
    </div>}
    {d.blocked&&<small className="bs-warn" data-bs="greeting-block">{blocked[d.blocked]}</small>}
    <div className="bs-block bs-inset">
      {!!d.to&&<small><bdi>{d.from}</bdi> → <bdi>{d.to}</bdi></small>}
      <strong dir={language==='he'?'rtl':'ltr'}>{d.subject}</strong>
      <p dir={language==='he'?'rtl':'ltr'} className="bs-pre">{d.body}</p>
    </div>
    {!!error&&<Notice message={errorMessage(w,error)} retry={refresh}/>}
    <Notice message={issue}/>
    {active&&mail&&<label className="bs-row">
      <input data-bs="allow-welcome" type="checkbox" checked={permission} onChange={e=>allow(e.target.checked)}/>
      {w('Маю дозвіл клієнта на цей лист.','У меня есть разрешение клиента на это письмо.','I have the customer’s permission for this email.','יש לי אישור מהלקוח לדוא״ל הזה.')}
    </label>}
    {active&&uncertain&&<label className="bs-row">
      <input data-bs="allow-repeat" type="checkbox" checked={duplicate} onChange={e=>repeat(e.target.checked)}/>
      {w('Перевірено. Можуть надійти два листи.','Проверено. Могут прийти два письма.','Checked. The customer may receive two copies.','בדקתי. ייתכן שהלקוח יקבל שני עותקים.')}
    </label>}
    <div className="bs-row">
      {!active&&!d.blocked&&<button type="button" className="bs-primary" disabled={disabled} data-bs="greeting-prepare"
        onClick={()=>review({hash:d.preview,id:crypto.randomUUID()})}><SendIcon size={15}/>{label}{retry?' · '+retry:''}</button>}
      {active&&<>
        <button type="button" className="bs-primary" disabled={disabled||mail&&!permission||uncertain&&!duplicate} data-bs="greeting-confirm"
          onClick={send}>{w('Підтвердити','Подтвердить','Confirm','אישור')} · {label}</button>
        <button type="button" disabled={loading} onClick={()=>review(undefined)}>{c.cancel}</button>
      </>}
      {close&&!active&&<button type="button" className="bs-text" onClick={close}>{title.messages}</button>}
    </div>
  </div>
}
