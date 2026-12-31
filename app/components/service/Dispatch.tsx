import {serverSeat} from '../../lib/server-seat'
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react'
import {ArrowRight,BriefcaseBusiness,CheckCircle2,ClipboardList,LockKeyhole,Phone} from 'lucide-react'
import type {WorkerTicket} from '../../lib/field-order'
import type {Language} from './types'
import {LanguageContext,useTerms,Loading,Notice} from './common'
import './guest.css'
import './dispatch.css'

type Job={status:'assigned'|'in_progress'|'completed';revision:number;report:string;ticket?:WorkerTicket;sharedComments?:{body:string;createdAt:string}[]}
type Review={project:string;client:string;contact:{firstName:string;lastName:string;phone:string;email?:string;address:string;zip:string};
  qualification:{label:string;value:string|boolean|number}[];outcome:string|null;reason?:string;allowedStatuses:string[];expiresAt:string;version:number}
type RecordView=Job|Review
type Props={credential:string;job:boolean}
const langs=['uk','en','ru','he'] as const
export default function Dispatch(props:Props){
  const [lang,choose]=useState<Language>(()=>langs.find(v=>v===(new URLSearchParams(location.search).get('lang')||navigator.language.split('-')[0]))??'uk')
  useEffect(()=>{
    const root=document.documentElement
    root.lang=lang;root.dir=lang==='he'?'rtl':'ltr'
    document.body.classList.add('bs-client')
    return ()=>document.body.classList.remove('bs-client')
  },[lang])
  return <LanguageContext.Provider value={lang}><div className="bs bs-guest bs-single">
    <header className="bs-guest-bar"><b dir="ltr">bOS</b>
      <select data-bs="language" aria-label="Language" value={lang} onChange={e=>choose(e.target.value as Language)}>
        {langs.map(k=><option key={k} value={k}>{k.toUpperCase()}</option>)}
      </select>
    </header>
    <Handoff {...props}/>
  </div></LanguageContext.Provider>
}

function Handoff({credential,job}:Props){
  const {w,date}=useTerms()
  const [data,show]=useState<RecordView>(),[error,fail]=useState(0),[busy,lock]=useState(false)
  const [text,edit]=useState(''),[choice,set]=useState(''),[ok,saved]=useState(false),[hidden,mask]=useState(document.hidden)
  const request=useRef({id:'',body:''}),flight=useRef<AbortController|null>(null),writing=useRef(false)
  const rev=useRef<number|undefined>(undefined)
  const refresh=useCallback(async(change?:object)=>{
    if(writing.current||(!change&&flight.current))return
    if(!(job?/^job_[a-f\d]{64}$/:/^hnd_[a-f\d]{64}$/).test(credential)){fail(404);return}
    writing.current=!!change
    flight.current?.abort()
    const ctrl=new AbortController()
    flight.current=ctrl
    if(change){lock(true);saved(false)}
    try{
      const result=await fetch(job?'/api/worker-order':'/api/core/client-portal',{method:change?'POST':'GET',
        headers:{...(serverSeat?{'X-bOS-Dispatch':credential}:{Authorization:'Bearer '+credential}),...(change?{'Content-Type':'application/json'}:{})},
        body:change?JSON.stringify(change):undefined,credentials:serverSeat?'same-origin':'omit',cache:'no-store',referrerPolicy:'origin',
        mode:'same-origin',redirect:'error',signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(12000)])})
      if(ctrl.signal.aborted)return
      if(!result.ok){
        if([401,403,404].includes(result.status)){edit('');set('');saved(false);request.current={id:'',body:''}}
        show(undefined);fail(result.status);return
      }
      const row:RecordView=await result.json()
      if(ctrl.signal.aborted)return
      const next='revision'in row?row.revision:row.version
      if(change||rev.current!==next){
        edit('');set('');saved(!!change);request.current={id:'',body:''}
      }
      rev.current=next
      show(row);fail(0)
    }catch{
      if(!ctrl.signal.aborted){show(undefined);fail(503)}
    }finally{
      if(flight.current===ctrl){flight.current=null;writing.current=false;lock(false)}
    }
  },[job,credential])
  useEffect(()=>{
    const visibility=()=>{mask(document.hidden);if(!document.hidden)void refresh()}
    const conceal=()=>{mask(true);show(undefined)}
    visibility()
    document.addEventListener('visibilitychange',visibility)
    window.addEventListener('pageshow',visibility);window.addEventListener('pagehide',conceal)
    const timer=window.setInterval(()=>{if(!document.hidden)void refresh()},15000)
    return ()=>{window.clearInterval(timer);flight.current?.abort();document.removeEventListener('visibilitychange',visibility)
      window.removeEventListener('pageshow',visibility);window.removeEventListener('pagehide',conceal)}
  },[refresh])
  const t:Record<string,string>={
    assigned:w('Призначено','Назначено','Assigned','הוקצה'),in_progress:w('У роботі','В работе','In progress','בטיפול'),
    completed:w('Виконано','Выполнено','Completed','הושלם'),contacted:w('Зв’язалися','Связались','Contacted','נוצר קשר'),
    appointment_scheduled:w('Зустріч призначено','Встреча назначена','Meeting booked','נקבעה פגישה'),
    appointment_held:w('Зустріч відбулася','Встреча проведена','Meeting held','הפגישה התקיימה'),
    sale:w('Продаж','Продажа','Sold','נמכר'),rejected:w('Відмова','Отказ','Declined','סירוב'),
    new:w('Нове звернення','Новое обращение','New inquiry','פנייה חדשה'),
  }
  const order=data&&'status'in data?data:null,partner=data&&'contact'in data?data:null,person=partner?.contact,ticket=order?.ticket
  const phone=ticket?.phone||person?.phone||''
  const reason=choice==='rejected'
  const title=job?w('Завдання виконавцю','Задание исполнителю','Work order','הזמנת עבודה'):w('Передача клієнта','Передача клиента','Customer referral','הפניית לקוח')
  const info=[...[{label:w('Коли','Когда','When','מועד'),value:ticket?.appointment},{label:w('Адреса','Адрес','Address','כתובת'),value:ticket?.address||[person?.address,person?.zip].filter(Boolean).join(' ')},
    {label:'Email',value:person?.email},{label:w('Роботи','Работы','Work','עבודה'),value:ticket?.workType},
    {label:w('Опис','Описание','Details','פרטים'),value:ticket?.description},{label:w('Примітки','Примечания','Notes','הערות'),value:ticket?.notes},
    {label:'PDL',value:ticket?.pdl},{label:w('Звіт','Отчёт','Report','דוח'),value:order?.report||partner?.reason}],...(partner?.qualification??[])]
    .filter(x=>x.value!==''&&x.value!=null)
  const submit=(e:FormEvent)=>{
    e.preventDefault()
    if(!data||busy||order?.status==='completed'||partner&&!partner.allowedStatuses.includes(choice))return
    const values=order?{status:order.status==='assigned'?'in_progress':'completed',revision:order.revision,report:order.status==='assigned'?'':text.trim()}:
      {status:choice,version:partner?.version,...(reason?{reason:text.trim()}:{})}
    const body=JSON.stringify(values)
    if(body!==request.current.body)request.current={body,id:crypto.randomUUID()}
    void refresh({...values,requestId:request.current.id})
  }
  const gone=[401,403,404].includes(error)
  return <main className="bs-dispatch bs-block">
    <div className="bs-eyebrow">{job?<BriefcaseBusiness size={16}/>:<ClipboardList size={16}/>}{title}</div>
    {error?<Notice message={gone?w('Доступ завершено. Попроси команду видати нове посилання.','Доступ завершён. Запроси новую ссылку.','This link is unavailable. Ask the team for a new one.','הקישור אינו זמין. בקשו קישור חדש.'):
      error===409?w('Стан змінився. Онови дані.','Статус изменился. Обнови данные.','The status changed. Refresh the record.','המצב השתנה. יש לרענן.'):
      w('Не вдалося перевірити результат. Спробуй оновити.','Не удалось проверить результат. Обнови данные.','Could not verify the result. Refresh to check.','לא ניתן לאמת את השינוי. יש לרענן.')} retry={gone?undefined:()=>void refresh()}/>:
      !data||hidden?<Loading/>:<>
        <div className="bs-block bs-panel">
          <div className="bs-between"><small dir="auto">{ticket?.company||partner?.client}</small><b className="bs-good" data-bs="dispatch-state">{t[order?.status||partner?.outcome||'new']}</b></div>
          {partner&&<small dir="auto">{partner.project}</small>}
          <h1 dir="auto">{ticket?.name||[person?.firstName,person?.lastName].filter(Boolean).join(' ')}</h1>
          {phone&&<a className="bs-row" href={'tel:'+phone.replace(/[^\d+]/g,'')}><Phone size={17}/><bdi dir="ltr">{phone}</bdi></a>}
          <dl>{info.map(({label,value},i)=><div key={i}><dt>{label}</dt><dd className="bs-pre" dir="auto">{String(value)}</dd></div>)}</dl>
          {order?.sharedComments?.map((item,i)=><div key={i}><small>{date(item.createdAt)}</small><p className="bs-pre" dir="auto">{item.body}</p></div>)}
          {partner&&<small>{w('Доступ до','Доступ до','Expires','תוקף עד')} · {date(partner.expiresAt)}</small>}
        </div>
        {ok&&<p role="status" className="bs-row bs-good"><CheckCircle2 size={17}/>{w('Збережено в CRM','Сохранено в CRM','Saved to CRM','נשמר ב־CRM')}</p>}
        {(order?order.status!=='completed':!!partner?.allowedStatuses.length)&&<form className="bs-panel bs-block" onSubmit={submit}>
          {partner&&<label>{w('Результат','Результат','Outcome','תוצאה')}<select required data-bs="dispatch-choice" value={choice}
            onChange={e=>{set(e.target.value);edit('');saved(false)}}>
            <option value="">{w('Вибери статус','Выбери статус','Choose a status','בחירת סטטוס')}</option>
            {partner.allowedStatuses.map(s=><option key={s} value={s}>{t[s]}</option>)}</select></label>}
          {(order?.status==='in_progress'||reason)&&<label>{reason?w('Причина','Причина','Reason','סיבה'):w('Звіт про виконання','Отчёт о выполнении','Work report','דוח ביצוע')}
            <textarea required data-bs="dispatch-report" rows={3} dir="auto" maxLength={reason?250:2000} value={text} onChange={e=>{edit(e.target.value);saved(false)}}/></label>}
          <button type="submit" className="bs-primary" disabled={busy||!!partner&&!choice||(order?.status==='in_progress'||reason)&&!text.trim()} data-bs="dispatch-send">
            {busy?'…':order?.status==='assigned'?w('Взяти в роботу','Взять в работу','Start work','התחלת עבודה'):order?w('Завершити й подати звіт','Завершить и отправить отчёт','Complete and submit report','סיום והגשת דוח'):
              w('Підтвердити результат','Подтвердить результат','Confirm outcome','אישור התוצאה')}<ArrowRight className="bs-flip" size={16}/>
          </button>
        </form>}
      </>}
    <small className="bs-row"><LockKeyhole size={15}/>{w('Приватне посилання. Не пересилай його.','Личная ссылка. Не пересылай её.','Private link. Keep it to yourself.','קישור פרטי. אין להעביר אותו.')}</small>
  </main>
}
