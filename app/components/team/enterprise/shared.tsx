import {createContext,useContext,useEffect,useId,useRef,useState,type ReactNode,type ComponentProps} from 'react'
import {AlertCircle,ArrowLeft,ArrowRight,ChevronLeft,ChevronRight,RefreshCw,X} from 'lucide-react'
import {timelineStamp,type Language} from '../../../lib/journey'
import {statuses} from './labels'
import {currencies,digits,parseMoney,read,active,route,titleFor,type T,type Home,type Target,type Mutation,type Result,type Records,type RecordKind,type Kind,type Card} from './model'

export type App={
  t:T;locale:Language;home:Home;stamp:ReturnType<typeof timelineStamp>;busy:boolean;epoch:number;error:string
  clear:()=>void;fail:(msg:string)=>void;reload:()=>void
  post:(mutation:Mutation,message?:string,path?:string)=>Promise<Result|undefined>
  view:(target:Target)=>void;open:(name:string,params?:Record<string,string>)=>void
  design:(kind?:Kind,id?:string)=>void;has:(name:string)=>boolean
}
export const Context=createContext<App|null>(null)
export function useApp(){
  const value=useContext(Context)
  if(!value)throw new Error('ERP context')
  return value
}
export type Load<D>={url:string;data?:D;error?:string;pending?:boolean}
export function useData<D>(url:string,epoch:number){
  const [state,set]=useState<Load<D>>({url:''})
  useEffect(()=>{
    if(!url){set({url});return}
    const request=new AbortController()
    set(prev=>({url,pending:true,data:prev.url===url?prev.data:undefined}))
    read<D>(url,request.signal).then(data=>{
      if(!request.signal.aborted)set({url,data})
    },error=>{if(!request.signal.aborted)set({url,error:code(error)})})
    return ()=>request.abort()
  },[url,epoch])
  return state.url===url?state:{url,pending:true} as Load<D>
}
export const useRemote=<D,>(url:string)=>useData<D>(url,useApp().epoch)
export function code(e:unknown){
  const err=e as {code?:string;status?:number}
  return err?.code||({401:'sign_in',403:'access_denied',409:'stale',429:'slow_down'} as Record<number,string>)[err?.status??0]||'offline'
}
export function why(t:T,id:string){
  const invalid=t('Перевірте заповнені поля.','Проверьте значения полей.','Check the form values.','נא לבדוק את השדות.')
  const missing=t('Оберіть активний запис у довіднику.','Выберите активную запись.','Select an active record in the directory.','בחרו רשומה פעילה.')
  const mismatch=t('Сума має збігатися з погодженою.','Сумма должна совпадать с согласованной.','Enter the exact approved amount.','הסכום חייב להיות זה שאושר.')
  const busy=t('Запис ще використовується.','Запись ещё используется.','This item is still in use.','הרשומה עדיין בשימוש.')
  const retry=t('Сервер поки не підтвердив результат. Повторіть запит без змін.','Сервер не подтвердил результат. Повторите тот же запрос.','No confirmation yet. Retry without changing the request.','התוצאה טרם אושרה. נסו שוב ללא שינוי.')
  const messages:Record<string,string>={
    stale:t('Дані змінилися. Оновіть їх і перевірте ще раз.','Данные изменились. Обновите их и проверьте снова.','The record changed. Refresh and check again.','הנתונים השתנו. רעננו ובדקו שוב.'),
    independent_reviewer:t('Цей крок має зробити інша людина.','Этот шаг выполняет другой человек.','Another person must perform this step.','אדם אחר צריך לבצע שלב זה.'),
    access_denied:t('Для цієї дії бракує прав.','Нет доступа к действию.','You do not have this permission.','אין הרשאה לפעולה זו.'),
    period_closed:t('Період заблоковано. Оберіть відкриту дату.','Период закрыт. Выберите открытую дату.','Period locked. Choose an open date.','התקופה נעולה. בחרו תאריך פתוח.'),
    unconfirmed:t('Спершу звірте незавершені записи.','Сначала сверьте незавершённые записи.','Resolve the open items first.','תחילה יש לטפל ברשומות הפתוחות.'),
    insufficient_funds:t('На рахунку бракує коштів.','Недостаточно средств на счёте.','Insufficient balance.','יתרה לא מספקת.'),
    unbalanced:t('Суми дебету й кредиту мають збігатися.','Дебет и кредит должны совпадать.','Debits must equal credits.','חובה וזכות חייבות להיות שוות.'),
    duplicate_reference:t('Такий код або документ уже існує.','Такой номер или документ уже существует.','This reference or document is in use.','מספר זה כבר קיים.'),
    duplicate_master:t('Такий код, назва або зв’язок уже існує.','Такой код, название или связь уже есть.','Code, name or linked source already in use.','הקוד, השם או הקישור כבר קיימים.'),
    rehearsal_required:t('Повторіть симуляцію з чинними ролями.','Повторите симуляцию с актуальными ролями.','Run a successful simulation with current roles first.','הפעילו הדמיה מוצלחת עם התפקידים העדכניים.'),
    edition_changed:t('Є нова версія процесу. Перевірте її перед запуском.','Версия процесса изменилась. Проверьте её.','The published version changed. Review it before starting.','גרסת התהליך השתנתה. בדקו אותה לפני התחלה.'),
    org_exists:t('Відредагуйте чинну схему команди.','Измените действующую схему команды.','Edit the existing team structure.','ערכו את מבנה הצוות הקיים.'),
    role_unavailable:t('У кроку немає виконавця з потрібними правами.','Для шага нет исполнителя с нужными правами.','A step has no eligible role holder.','אין מבצע מורשה לשלב.'),
    sign_in:t('Увійдіть знову.','Войдите снова.','Sign in again.','התחברו מחדש.'),
    package_inactive:t('Модуль вимкнено.','Модуль выключен.','This module is off.','המודול מושבת.'),
    bad_code:t('Код латиницею, цифрами, крапкою, дефісом або _.','Код латиницей, цифрами, точкой, дефисом или _.','Use letters A–Z, digits, dot, hyphen or _.','השתמשו באותיות לטיניות, ספרות, נקודה, מקף או _.'),
    invalid_reference:t('Перевірте довжину тексту й видаліть секрети та спеціальні символи.','Проверьте длину текста и уберите секреты и спецсимволы.','Check text length and remove secrets or special characters.','בדקו אורך והסירו פרטים סודיים ותווים מיוחדים.'),
    slow_down:t('Забагато запитів. Спробуйте за хвилину.','Много запросов. Повторите через минуту.','Too many requests. Try again in a minute.','יותר מדי בקשות. נסו בעוד דקה.'),
    committed_steps:t('Процес має проведені операції. Його можна призупинити.','Есть проведённые операции. Можно поставить на паузу.','Committed actions prevent cancellation. You can pause this run.','לתהליך פעולות שבוצעו. ניתן להשהות אותו.'),
    already_reversed:t('Сторно вже створено.','Сторно уже создано.','A reversal already exists.','כבר קיים ביטול.'),
    invalid_input:invalid,invalid_amount:invalid,wrong_center:missing,source_inactive:missing,master_inactive:missing,master_required:missing,
    amount_mismatch:mismatch,receipt_mismatch:mismatch,invoice_mismatch:mismatch,in_use:busy,offline:retry,cluster_sync_pending:retry,cluster_unavailable:retry,
    cluster_worker_unavailable:t('Виконавець ще не відповів. Повторіть запит, щоб перевірити результат.',
      'Исполнитель ещё не ответил. Повторите запрос для проверки результата.',
      'The worker has not replied yet. Retry to check the same request.',
      'אין עדיין תשובה מהמעבד. נסו שוב כדי לבדוק את התוצאה.')
  }
  return Object.hasOwn(messages,id)?messages[id]:invalid+' ('+id.slice(0,50)+')'
}
export function Notice({error,action}:{error:string;action?:()=>void}){
  const {t}=useApp()
  return <div className="ep-notice" role="alert"><AlertCircle size={16}/><span>{why(t,error)}</span>
    {action&&<button type="button" className="ep-link" onClick={action}><RefreshCw size={14}/>{t('Оновити','Обновить','Refresh','רענון')}</button>}</div>
}
export function Pending({error}:{error?:string}){
  const {reload,t}=useApp()
  if(error)return <Notice error={error} action={reload}/>
  return <div role="status" className="ep-wait">{t('Оновлюємо дані…','Загружаем данные…','Loading…','טוען נתונים…')}</div>
}
export function Btn({primary,danger,quiet,className='',...rest}:ComponentProps<'button'>&{primary?:boolean;danger?:boolean;quiet?:boolean}){
  return <button type="button" {...rest} className={'ep-btn '+(primary?'primary':danger?'danger':quiet?'quiet':'')+' '+className}/>
}
export function Icon({title,children,...rest}:Omit<ComponentProps<typeof Btn>,'title'>&{title:string}){
  return <Btn {...rest} title={title} aria-label={title} className={'ep-icon '+(rest.className??'')}>{children}</Btn>
}
export function Tag({value,label}:{value:string;label?:string}){
  const {t}=useApp()
  return <span className="ep-tag" data-state={value}>{label??statuses(t)[value]??value}</span>
}
export function Back({children,onClick}:{children:ReactNode;onClick:()=>void}){
  return <Btn quiet onClick={onClick}><ArrowLeft size={16} className="ep-direction"/>{children}</Btn>
}
export function Next(){return <ArrowRight size={16} className="ep-direction"/>}
export function Empty({heading,children}:{heading:string;children?:ReactNode}){
  return <div className="ep-empty"><strong>{heading}</strong>{children}</div>
}
export function Pages({page,count,limit,onPage}:{page:number;count:number;limit:number;onPage:(i:number)=>void}){
  const {t}=useApp()
  if(count<=limit)return null
  return <div className="ep-pager"><Icon title={t('Назад','Назад','Back','הקודם')} disabled={!page}
    onClick={()=>onPage(page-1)}><ChevronLeft size={16} className="ep-direction"/></Icon>
    <bdi>{page*limit+1}–{Math.min(count,(page+1)*limit)} / {count}</bdi>
    <Icon title={t('Далі','Далее','Next','הבא')} disabled={(page+1)*limit>=count}
      onClick={()=>onPage(page+1)}><ChevronRight size={16} className="ep-direction"/></Icon></div>
}
export function Sheet({title,children,close,wide=false,dirty=false}:{title:string;children:ReactNode;close:()=>void;wide?:boolean;dirty?:boolean}){
  const dialog=useRef<HTMLDialogElement>(null),id=useId()
  const {t,error,clear,busy}=useApp()
  function dismiss(){
    if(!busy&&(!dirty||window.confirm(t('Скасувати зміни?','Отменить изменения?','Discard changes?','למחוק שינויים?')))){clear();close()}
  }
  useEffect(()=>{
    const d=dialog.current!
    d.showModal()
    return ()=>d.close()
  },[])
  return <dialog ref={dialog} onCancel={e=>{e.preventDefault();dismiss()}} className={'ep-sheet'+(wide?' wide':'')} aria-labelledby={id}>
    <div className="ep-sheet-head"><h2 id={id}>{title}</h2><Icon title={t('Закрити','Закрыть','Close','סגירה')} disabled={busy} onClick={dismiss}><X size={17}/></Icon></div>
    {children}{error&&<Notice error={error}/>}</dialog>
}
export function Currency({value,set,plan=false,disabled=false}:{value:string;set:(v:string)=>void;plan?:boolean;disabled?:boolean}){
  const {t}=useApp()
  return <label>{t('Валюта','Валюта','Currency','מטבע')}<select value={value} disabled={disabled}
    onChange={e=>set(e.target.value)}>{currencies.filter(c=>!plan||c!=='USDT').map(c=><option key={c}>{c}</option>)}</select></label>
}
export function Amount({value,set,currency,label,min=0,disabled=false}:{value:string;set:(v:string)=>void;currency:string;label:string;min?:number;disabled?:boolean}){
  const n=digits(currency),valid=parseMoney(value,currency)>=min
  return <label>{label}<input required dir="ltr" type="text" inputMode="decimal" value={value} disabled={disabled} onChange={e=>set(e.target.value)}
    pattern={'[0-9]+([.,][0-9]{1,'+n+'})?'} maxLength={14} placeholder={(0).toFixed(n)} aria-invalid={value!==''&&!valid}/></label>
}
export function useDebounce(value:string,ms=200){
  const [input,set]=useState(value)
  useEffect(()=>{const timer=setTimeout(()=>set(value),ms);return ()=>clearTimeout(timer)},[value,ms])
  return input
}
export function Pick({kinds,label,value,set,optional=false,disabled=false,only,parent}:{kinds:RecordKind[];label:string;
  value:string;set:(v:string)=>void;optional?:boolean;disabled?:boolean;only?:Card['state'];parent?:string}){
  const {home,t}=useApp()
  const [text,search]=useState('')
  const query=useDebounce(text.trim())
  const large=home.records.count>home.records.limit
  const list=useRemote<Records>(large?route('registry',{kind:kinds.length===1?kinds[0]:'',search:query}):'')
  const rows=list.data?.cards??home.records.cards
  const items=active({...home,records:{...home.records,cards:rows.filter(c=>!parent||c.parent===parent).map(
    c=>only?{...c,state:c.state===only?'active':'filtered'}:c)}},kinds)
  const selected=home.records.cards.find(c=>c.id===value)
  return <label>{label}{large&&!disabled&&<input type="search" maxLength={80} aria-label={label+' · '+t('Пошук','Поиск','Search','חיפוש')}
    placeholder={t('Пошук за кодом','Поиск по коду','Find by code','חיפוש קוד')} value={text} onChange={e=>search(e.target.value)}/>}
    <select required={!optional} disabled={disabled} value={value} onChange={e=>set(e.target.value)}>
      <option value="">{optional?'—':t('Обрати…','Выбрать…','Select…','בחירה…')}</option>
      {value&&!items.some(c=>c.id===value)&&<option value={value} disabled>{selected?titleFor(selected):value.slice(0,8)}</option>}
      {items.map(c=><option key={c.id} value={c.id}>{titleFor(c)}</option>)}
    </select></label>
}
