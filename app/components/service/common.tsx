import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from 'react'
import {Check,ChevronLeft,Copy as CopyIcon,LoaderCircle,X} from 'lucide-react'
import type {Brand,Endpoint,Input,Language,Route,Run,Send,Words} from './types'
import {requestTab,tabHeader} from '../../lib/tab-session'
import './service.css'

// The company server has no /tour route. The Mac rehearsal runs in a separate process.
export const inDemo=typeof location==='object'&&location.pathname==='/tour'
export const LanguageContext=createContext<Language>('uk')
export function useTerms(){
  const lang=useContext(LanguageContext)
  return useMemo(()=>{
    const w:Words=(uk,ru,en,he)=>({uk,ru,en,he})[lang]
    const title:Record<Route,string>={
      greeting:w('Привітання','Приветствие','Welcome','ברכה'),
      home:w('Огляд','Обзор','Overview','סקירה'),
      messages:w('Діалог','Диалог','Chat','שיחה'),
      decisions:w('Рішення','Решения','Decisions','החלטות'),
      documents:w('Документи','Документы','Documents','מסמכים'),
      terminal:w('Ринки','Рынки','Markets','שווקים'),
      portfolio:w('Портфель','Портфель','Portfolio','תיק'),
      orders:w('Заявки','Заявки','Orders','הוראות'),
      ledger:w('Облік','Учёт','Ledger','יומן'),
      alerts:w('Сповіщення','Оповещения','Alerts','התראות'),
      browser:'Custom URL',
      care:w('Супровід','Сопровождение','Support','ליווי'),
      payments:w('Платежі','Платежи','Payments','תשלומים'),
      activity:w('Активність','Активность','Activity','פעילות'),
      bonds:w('Облігації','Облигации','Bonds','אג"ח'),
      accounts:w('Рахунки','Счета','Accounts','חשבונות'),
      watchlist:w('Обрані','Избранное','Watchlist','מעקב'),
      lab:w('Практикум','Практикум','Practice lab','מעבדת תרגול'),
      assistant:w('Мій асистент','Мой ассистент','My assistant','העוזר שלי'),
      tools:w('Дії','Действия','Actions','פעולות'),
      team:w('Команда','Команда','Team','צוות'),device:w('Мій доступ','Мой доступ','My access','הגישה שלי')}
    const brief={...title,care:w('Поміч','Помощь','Help','עזרה'),messages:w('Чат','Чат','Chat','שיחה'),decisions:w('Кроки','Шаги','Steps','צעדים'),
      device:w('Ключ','Ключ','Key','מפתח'),team:w('Група','Группа','Team','צוות'),documents:w('Файли','Файлы','Files','קבצים'),
      alerts:w('Сигнали','Сигналы','Alerts','התראות'),portfolio:w('Активи','Активы','Assets','נכסים'),orders:w('Заявки','Заявки','Orders','הוראות')}
    const stages:Record<string,string>={
      new:w('Нова','Новая','New','חדשה'),working:w('В роботі','В работе','In progress','בטיפול'),
      waiting:w('Очікує','Ожидает','Waiting','ממתינה'),resolved:w('Вирішено','Решено','Resolved','נפתרה'),
      closed:w('Закрито','Закрыто','Closed','סגורה')}
    const states={
      proposed:w('Потрібен вибір','Нужен выбор','Choose an option','נדרשת בחירה'),
      chosen:w('В роботі','В работе','In progress','בטיפול'),
      review:w('На перевірці','На проверке','Awaiting review','ממתין לבדיקה'),
      changes:w('На доопрацюванні','На доработке','Changes requested','נדרש עדכון'),
      accepted:w('Прийнято','Принято','Accepted','אושר'),
      withdrawn:w('Відкликано','Отозвано','Withdrawn','בוטל'),declined:w('Відхилено','Отклонено','Declined','נדחה')}
    const docs={pending:w('До підпису','На подпись','Awaiting signature','ממתין לחתימה'),
      returned:w('На доопрацюванні','На доработке','Returned','הוחזר'),signed:w('Підписано','Подписано','Signed','נחתם'),
      superseded:w('Замінено','Заменено','Superseded','הוחלף')}
    const common={save:w('Зберегти','Сохранить','Save','שמירה'),send:w('Надіслати','Отправить','Send','שליחה'),
      next:w('Далі','Дальше','Next','הבא'),back:w('Назад','Назад','Back','חזרה'),close:w('Закрити','Закрыть','Close','סגירה'),
      cancel:w('Скасувати','Отмена','Cancel','ביטול'),retry:w('Оновити','Обновить','Refresh','רענון'),
      loading:w('Завантаження…','Загрузка…','Loading…','בטעינה…'),
      copy:w('Копіювати','Скопировать','Copy','העתקה'),ok:w('Готово','Готово','Done','בוצע'),
      name:w('Ім’я','Имя','Name','שם'),title:w('Назва','Название','Title','כותרת'),
      open:w('Відкрити','Открыть','Open','פתיחה'),edit:w('Редагувати','Изменить','Edit','עריכה'),
      private:w('Лише для мене','Только для меня','Only me','רק אני'),service:w('Спільна робота','Совместная работа','Working together','עבודה משותפת'),
      team:w('Лише команді','Только команде','Team only','רק לצוות'),
      paper:w('Симуляція','Симуляция','Simulation','הדמיה'),accept:w('Прийняти','Принять','Accept','אישור'),
      decline:w('Відхилити','Отклонить','Decline','דחייה'),stop:w('Зупинити','Остановить','Stop','עצירה'),
      all:w('Усі','Все','All','הכול'),choose:w('Вибрати','Выбрать','Choose','בחירה')}
    const locale={uk:'uk-UA',ru:'ru-RU',en:'en-GB',he:'he-IL'}[lang]
    function date(v:string|number,short=false){
      const d=new Date(v)
      return Number.isNaN(+d)?'—':d.toLocaleString(locale,{day:short?undefined:'numeric',month:short?undefined:'short',hour:'2-digit',minute:'2-digit'})
    }
    return {lang,w,title,brief,stages,states,docs,c:common,locale,date}
  },[lang])
}

export function errorMessage(w:Words,e:unknown){
  const key=(e as {code?:string})?.code
  switch(key){
    case 'meeting_cancelled':return w('Зустріч скасовано. Попроси нову пропозицію.','Встреча отменена. Попроси новое предложение.','Meeting cancelled. Ask for an updated result.','הפגישה בוטלה. בקשו תוצאה מעודכנת.')
    case 'template_fields':return w('Перевір назви полів та заповни їх звичайним текстом.','Проверь названия полей и заполни обычным текстом.','Check the field names and use plain text.','יש לבדוק את שמות השדות ולהשתמש בטקסט רגיל.')
    case 'template_length':return w('Скороти заголовок або текст шаблону.','Сократи заголовок или текст шаблона.','Shorten the title or the template text.','יש לקצר את הכותרת או הטקסט.')
    case 'template_limit':return w('У бібліотеці вже 36 шаблонів. Вилучи невживаний.','В библиотеке уже 36 шаблонов. Удали ненужный.','This library has 36 templates. Remove an unused one.','בספרייה כבר 36 תבניות. יש להסיר אחת.')
    case 'time_busy':return w('Цей час уже зайнятий. Вибери інше вікно.','Это время уже занято. Выбери другое время.','That time is no longer available. Choose another slot.','המועד כבר תפוס. יש לבחור מועד אחר.')
    case 'appointment_exists':return w('У цьому діалозі вже є зустріч.','В этом диалоге уже есть встреча.','There is already a meeting in this conversation.','כבר קיימת פגישה בשיחה.')
    case 'stale':case 'request_id_reused':case 'already_signed_in':return w('Дані змінилися. Перевір оновлену версію.','Данные изменились. Проверь новую версию.','The record changed. Check the current version.','הרשומה השתנתה. יש לבדוק את הגרסה הנוכחית.')
    case 'not_available':case 'access_denied':return w('Запис недоступний або дозвіл відкликано.','Запись недоступна или доступ отозван.','Record unavailable or access withdrawn.','הרשומה אינה זמינה או שהגישה בוטלה.')
    case 'slow_down':return w('Забагато спроб. Зачекай трохи.','Много попыток. Подожди немного.','Too many requests. Try again shortly.','יותר מדי בקשות. נסו שוב בהמשך.')
    case 'case_changed':case 'client_session':return w('Сеанс завершено. Увійди знову.','Сеанс истёк. Войди снова.','Session ended. Sign in again.','ההפעלה הסתיימה. יש להתחבר שוב.')
    case 'tab_limit':return w('Закрий одну із шести вкладок.','Закройте одну из шести вкладок.','Close one of the six tabs.','יש לסגור אחת משש הלשוניות.')
    case 'request_limit':return w('Спочатку закрий попередній запит.','Сначала закройте предыдущий запрос.','Close an earlier request first.','יש לסיים קודם בקשה פתוחה.')
    case 'not_enough_cash':return w('Недостатньо вільних навчальних коштів.','Недостаточно свободных учебных средств.','Not enough available practice cash.','אין מספיק יתרה פנויה לתרגול.')
    case 'not_enough_units':return w('Недостатньо вільних одиниць.','Недостаточно свободных единиц.','Not enough available units.','אין מספיק יחידות פנויות.')
    case 'already_crossed':return w('Ціна вже перетнула цей поріг. Зміни значення.','Цена уже прошла порог. Измени значение.','The price has crossed this threshold. Adjust it first.','המחיר כבר חצה את הסף. יש לעדכן אותו.')
    case 'quote_expired':return w('Час минув. Переглянь новий розрахунок.','Время истекло. Обнови расчёт.','Preview expired. Review a new quote.','זמן ההצעה עבר. יש לבדוק מחדש.')
    case 'bad_page':case 'document_limit':return w('Перевір формат і розмір сторінок.','Проверь формат и размер страниц.','Check the page format and size.','יש לבדוק את הפורמט והגודל.')
    case 'invalid_input':return w('Перевір заповнені поля.','Проверь поля.','Check the form fields.','יש לבדוק את השדות.')
    case 'cash_limit':case 'too_large':return w('Сума за межами симуляції.','Сумма вне допустимого диапазона.','Outside the allowed simulation range.','הסכום מחוץ לטווח.')
    default:return w('Не вдалося перевірити результат. Онови історію перед повтором.','Не удалось проверить результат. Обнови историю перед повтором.','Could not verify the outcome. Refresh history before retrying.','לא ניתן לאמת את התוצאה. יש לרענן לפני ניסיון נוסף.')
  }
}

export function transport(path:Endpoint,room?:string):Send{
  return async<T,>(action:string,body:Input={},signal?:AbortSignal)=>{
    const headers=new Headers({'Content-Type':'application/json','Accept':'application/json'})
    if(path==='clients'){
      const tab=await requestTab()
      if(tab)headers.set(tabHeader,tab)
    }
    const res=await fetch('/api/bos/'+path+(action==='upload'?'/upload':''),{method:'POST',cache:'no-store',credentials:'same-origin',
      redirect:'error',headers,signal,body:JSON.stringify({requestId:crypto.randomUUID(),...body,...(room?{room}:{}),action})})
    const data=await res.json().catch(()=>null)
    if(!res.ok||!data)throw Object.assign(Error('service'),{status:res.status,code:(data as {code?:string})?.code})
    return data as T
  }
}

export function usePolling<T>(read:(signal:AbortSignal)=>Promise<T>,period:number,active=true){
  const [snapshot,set]=useState<{fn:typeof read;data?:T;error?:unknown}>()
  const [tick,ping]=useState(0)
  const refresh=useCallback(()=>ping(i=>i+1),[])
  useEffect(()=>{
    if(!active)return
    const abort=new AbortController()
    let timer=0,running=false
    const poll=async()=>{
      if(running||abort.signal.aborted)return
      clearTimeout(timer)
      running=true
      try{
        const data=await read(abort.signal)
        if(!abort.signal.aborted)set({fn:read,data})
      }catch(error){
        const status=(error as {status?:number})?.status??0
        if(!abort.signal.aborted)set(old=>({fn:read,error,data:old?.fn===read&&![401,403,404,409].includes(status)?old.data:undefined}))
      }finally{
        running=false
        if(!abort.signal.aborted&&period>0)timer=window.setTimeout(()=>{if(!document.hidden)void poll()},period)
      }
    }
    const visible=()=>{if(!document.hidden)void poll()}
    if(period)document.addEventListener('visibilitychange',visible)
    void poll()
    return ()=>{abort.abort();clearTimeout(timer);document.removeEventListener('visibilitychange',visible)}
  },[read,period,active,tick])
  return {...(snapshot?.fn===read&&active?snapshot:{}),refresh}
}
export function useTask(send:Send,refresh:()=>void,conflict=refresh){
  const {w}=useTerms(),busy=useRef(false)
  const [error,warn]=useState(''),[loading,wait]=useState(false)
  const run=useCallback<Run>(async <T,>(action:string,body?:Input)=>{
    if(busy.current)return
    busy.current=true;wait(true);warn('')
    try{
      const value=await send<T>(action,body)
      refresh()
      return value
    }catch(e){warn(errorMessage(w,e));if((e as {status:number}).status===409)conflict()}
    finally{wait(false);busy.current=false}
  },[send,w,refresh,conflict])
  return {run,error,warn,loading}
}
export function Loading(){const {c}=useTerms();return <div className="bs-loading" role="status"><LoaderCircle size={18}/>{c.loading}</div>}
export function Notice({message,retry,dismiss}:{message:string;retry?:()=>void;dismiss?:()=>void}){
  const {c}=useTerms()
  return !message?null:<div className="bs-notice" role="alert"><span>{message}</span>{retry&&<button type="button" onClick={retry}>{c.retry}</button>}
    {dismiss&&<button type="button" aria-label={c.close} onClick={dismiss}><X size={16}/></button>}</div>
}
export function Mark({brand}:{brand:Partial<Brand>}){
  return <div className="bs-brand"><span dir="auto">{brand.mark||brand.company?.slice(0,2).toUpperCase()||'b'}</span>
    <b dir="auto">{brand.company||'bOS'}</b></div>
}
export function Back({children,go}:{children?:ReactNode;go:()=>void}){
  const {c}=useTerms()
  return <button type="button" data-bs="back" className="bs-text" aria-label={c.back} onClick={go}><ChevronLeft size={16} className="bs-flip"/>{children||c.back}</button>
}
export function Copy({value,secret=false}:{value:string;secret?:boolean}){
  const [ok,set]=useState(false)
  const {c,w}=useTerms()
  const field=useRef<HTMLInputElement>(null)
  return <div className="bs-copy"><input title={w('Копіюй лише в захищене місце','Копируй в безопасное место','Copy to a safe location','העתקה למקום בטוח')} ref={field} type={secret?'password':'text'} autoComplete="off" dir="ltr" readOnly value={value} onFocus={e=>e.target.select()}/>
    <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(value);set(true)}catch{if(field.current){field.current.type='text';field.current.select()}}}}>
      {ok?<Check size={15}/>:<CopyIcon size={15}/>}{ok?c.ok:c.copy}</button></div>
}
