import {inspect as inspectObject} from '../../lib/scene-actions'
import {ServiceFeed} from './Signal'
import {lazy,Suspense,useCallback,useContext,useEffect,useMemo,useState} from 'react'
import {CalendarClock,ClipboardCheck,FileText,Globe2,Mail,MessagesSquare,SlidersHorizontal,LifeBuoy,ArrowLeft,ArrowRight,ArrowUpRight,Check,ChevronRight,History,Inbox as InboxIcon,LockKeyhole,MessageCirclePlus,PanelLeft,PhoneIncoming,Search,Settings2,UsersRound} from 'lucide-react'
import {Back,Copy,LanguageContext,Loading,Mark,Notice,errorMessage,transport,usePolling,useTask,useTerms} from './common'
import {QuickActions} from './QuickActions'
import type {DeskFilter,Inbox,Language,Lead,Overview,Reception,Run} from './types'
import Room from './Room'
import './staff.css'

const Trading=lazy(()=>import('./Trading'))
const send=transport('clients')
type Props={leadPath:string;open:(url:string)=>unknown;trading:boolean;lang:Language;mode:string|null}

export default function Staff(props:Props){
  return <LanguageContext.Provider value={props.lang}><div className="bs bs-staff" data-bs="staff">
    {props.trading?<Suspense fallback={<Loading/>}><Trading send={send} initial="terminal"/></Suspense>:<ClientDesk {...props}/>}
  </div></LanguageContext.Provider>
}
function ClientDesk({mode,open,leadPath}:Props){
  const {w,c,title,stages,date,locale}=useTerms()
  const feed=useContext(ServiceFeed),inbox=feed?.counts
  const [prefs,filterDesk]=useState<DeskFilter>(()=>feed?.filters?.current??{order:'activity',archive:'all'})
  const custom=prefs.archive!=='all'||prefs.order!=='activity'||!!prefs.advisor
  const [filters,toggle]=useState(false)
  const folder=new URLSearchParams(location.search).get('folder')
  const group=folder&&['unclaimed','unread','due','online','waiting'].includes(folder)?folder:'all'
  const [search,set]=useState(''),[q,query]=useState(''),[page,to]=useState(0)
  const [manual,pick]=useState<Lead>()
  const id=mode&&/^[a-f0-9-]{36}$/.test(mode)?mode:null
  const inquiry=mode==='link'?new URLSearchParams(location.search).get('inquiry'):null
  useEffect(()=>{
    const id=setTimeout(()=>{query(search.trim());to(0)},260)
    return ()=>clearTimeout(id)
  },[search])
  const adjust=(update:Partial<DeskFilter>)=>{
    const next={...prefs,...update}
    if(feed?.filters)feed.filters.current=next
    filterDesk(next);to(0)
  }
  const scoped=mode!=='link'&&mode!=='setup'
  const read=useCallback((signal:AbortSignal)=>send<Inbox>('list',{q,group,
    ...(scoped?{...prefs,advisor:group==='unclaimed'?undefined:prefs.advisor,directory:filters}:{}),offset:page*60,skipLeads:page*30,inquiry,focused:id,includeLeads:mode==='link'&&!inquiry},signal),[q,page,group,id,inquiry,mode,prefs,scoped,filters])
  const {data:d,refresh,error}=usePolling(read,6500)
  const {run,loading,error:message,warn}=useTask(send,refresh)
  const lead=inquiry?d?.origin?.lead:manual
  const member=useMemo(()=>id?transport('clients',id):null,[id])
  const route=(target?:string,section=group,tool?:string)=>open('/crm?view=service'+
    (section!=='all'&&target!=='link'&&target!=='setup'?'&folder='+section:'')+(target?'&case='+encodeURIComponent(target):'')+(tool?'&tool='+tool:''))
  const filter=(value:string)=>route(mode??undefined,value)
  useEffect(()=>to(0),[group])
  const choose=async(o:Overview)=>{
    if(d?.claim&&!o.managerId){
      if(!await run('assign',{room:o.id,manager:d.claim,leadRevision:o.leadRevision}))return
    }
    inspectObject('person')
    route(o.id)
  }
  const options=mode==='setup',link=mode==='link'
  const overdue=(o:Overview)=>!!o.followAt&&Date.parse(o.followAt)<Date.now()&&!['resolved','closed'].includes(o.stage)
  const cases=d?.cases??[]
  const waiting=w('Без відповіді','Без ответа','Awaiting reply','ללא מענה')
  const clear=w('У цій черзі немає повідомлень без відповіді.','В этой очереди нет сообщений без ответа.',
    'No unanswered messages in this queue.','אין הודעות שממתינות לתשובה בתור הזה.')
  const rule=w('Відлік від першого повідомлення після відповіді, пропозиції або закриття. Перегляд і нотатки не знімають очікування.',
    'Считаем от первого сообщения после ответа, предложения или закрытия. Чтение и заметки оставляют клиента в очереди.',
    'Timing begins with the first message after a reply, proposal or resolution. Reading or adding a note keeps the client in the queue.',
    'הזמן נספר מההודעה הראשונה אחרי תשובה, הצעה או סגירה. קריאה או הוספת הערה לא מסירות את הלקוח מהתור.')
  function duration(at:string){
    const min=Math.max(0,Math.floor(((d?.waiting?.asOf??Date.now())-Date.parse(at))/60000))
    const measure=(v:number,unit:string)=>new Intl.NumberFormat(locale,{style:'unit',unit,unitDisplay:'short'}).format(v)
    return min<1?'< '+measure(1,'minute'):min<60?measure(min,'minute'):min<1440?measure(Math.floor(min/60),'hour')+' '+measure(min%60,'minute'):
      measure(Math.floor(min/1440),'day')+' '+measure(Math.floor(min/60)%24,'hour')
  }
  const bands=[
    w('До 15 хв','До 15 мин','Under 15 min','פחות מ־15 דקות'),w('15–59 хв','15–59 мин','15–59 min','15–59 דקות'),
    w('1–23 год','1–23 ч','1–23 hr','1–23 שעות'),w('Від доби','От суток','24 hr or more','יממה ומעלה')]
  const groups=[['all',c.all],['waiting',waiting],['unread',w('Нові','Новые','Unread','חדש')],['due',w('На часі','Срок','Due','לטיפול')],['online',w('Онлайн','Онлайн','Online','מחוברים')]]
  const selected=cases
  const current=cases.find(o=>o.id===id)??(d?.focused?.id===id?d.focused:undefined)
  const top=d?.waiting?cases.slice(0,1):[...cases].sort((x,y)=>Number(y.ringing)-Number(x.ringing)||Number(overdue(y))-Number(overdue(x))||Number(y.unread>0)-Number(x.unread>0)).slice(0,5)
  const pager=(more:boolean)=>(page>0||more)&&<div className="bs-between">
    <button type="button" className="bs-icon" disabled={!page} onClick={()=>to(n=>n-1)} aria-label={c.back}><ArrowLeft size={16} className="bs-flip"/></button>
    <small>{page+1}</small><button type="button" className="bs-icon" disabled={!more} aria-label={c.next} onClick={()=>to(n=>n+1)}><ArrowRight size={16} className="bs-flip"/></button>
  </div>
  const searchField=<label className="bs-search"><Search size={15}/><input type="search" maxLength={72} value={search} placeholder={w('Пошук…','Поиск…','Search…','חיפוש…')} onChange={e=>set(e.target.value)}/></label>
  const row=(o:Overview,expanded=false)=><div className="bs-case-row" key={o.id}>
    <button type="button" data-bs="case" data-active={id===o.id} className="bs-line-item" onClick={()=>void choose(o)} disabled={loading}>
    <span className="bs-avatar" dir="auto">{o.name.slice(0,2)}{o.online&&<i className="bs-dot on"/>}</span>
    <span className="bs-compact"><bdi className="bs-line">{o.name}</bdi>
      <small dir="auto" className="bs-line">{o.disabled?w('Доступ призупинено','Доступ приостановлен','Access paused','גישה מושהית'):o.last?.excerpt||o.title}</small></span>
    <span className="bs-compact bs-item-end">
      {o.ringing?<PhoneIncoming className="bs-good" size={17}/>:d?.claim&&!o.managerId?<span className="bs-badge">{w('Взяти','Взять','Take','קבלה')}</span>:o.unread?<span className="bs-badge">{o.unread}</span>:null}
      {o.waitingSince?<time dateTime={o.waitingSince} title={date(o.waitingSince,true)} className="bs-warn">
        <bdi>{duration(o.waitingSince)}</bdi></time>:
        <small className={overdue(o)?'bs-warn':''}>{overdue(o)?date(o.followAt!,true):prefs.order==='registration'&&o.registered?date(o.registered,true):expanded?(stages[o.stage]||''):date(o.updated,true)}</small>}
    </span></button>
    {o.lead&&<QuickActions compact hold target=".bs-case-row" name="case-menu" subject={o.name} label={o.name+' · '+w('Швидкі дії','Быстрые действия','Quick actions','פעולות מהירות')} items={[
      {key:'chat',label:title.messages,icon:MessagesSquare,run:()=>route(o.id)},
      {key:'record',label:'CRM',icon:ArrowUpRight,run:()=>open(leadPath+'&lead='+o.lead)},
      o.canCooperate&&{key:'browser',label:'Custom URL',icon:Globe2,run:()=>route(o.id,group,'browser')},
      o.canCooperate&&{key:'greeting',label:title.greeting,icon:Mail,run:()=>route(o.id,group,'greeting')},
      {key:'team',label:w('Контакт і нагадування','Контакт и напоминания','Follow-up and reminders','קשר ותזכורות'),icon:CalendarClock,run:()=>route(o.id,group,'team')},
      {key:'documents',label:title.documents,icon:FileText,run:()=>route(o.id,group,'documents')},
      {key:'decisions',label:title.decisions,icon:ClipboardCheck,run:()=>route(o.id,group,'decisions')},
      !o.disabled&&{key:'care',label:title.care,icon:LifeBuoy,run:()=>route(o.id,group,'care')}
    ]}/>}
  </div>
  return <>
    <Notice message={error?errorMessage(w,error):message} retry={refresh} dismiss={()=>warn('')}/>
    <div className="bs-case-grid" data-active={!!mode}>
      <aside className="bs-panel bs-case-list bs-block">
        <div className="bs-between"><b className="bs-row"><InboxIcon size={17}/>{w('Вхідні','Входящие','Inbox','תיבת פניות')}</b>
          <div className="bs-row">
          {scoped&&<button type="button" data-bs="desk-filters" className="bs-icon" aria-label={w('Фільтри','Фильтры','Filters','סינון')} aria-expanded={filters} aria-pressed={custom} onClick={()=>toggle(!filters)}><SlidersHorizontal size={16}/></button>}
          {d?.settings&&<button type="button" data-bs="setup" className="bs-icon" aria-label={w('Підключити сайт','Подключить сайт','Connect a website','חיבור אתר')} title={w('Клієнтський сайт','Клиентский сайт','Client website','אתר לקוחות')} onClick={()=>route('setup')}><Settings2 size={17}/></button>}
          <button type="button" className="bs-icon" data-bs="link" aria-label={w('Із заявки','Из заявки','From inquiry','מפנייה')} onClick={()=>route('link')}><MessageCirclePlus size={17}/></button>
          </div>
        </div>
        {!link&&searchField}
        {scoped&&filters&&<div className="bs-compact bs-inset bs-desk-filter" data-bs="desk-options">
          <label>{w('Порядок','Порядок','Order','סדר')}
            <select data-bs="case-order" disabled={group==='waiting'} value={group==='waiting'?'waiting':prefs.order} onChange={e=>adjust({order:e.target.value})}>
              {group==='waiting'&&<option value="waiting">{w('Найдовше чекають','Дольше всего ждут','Longest waiting','ממתינים הכי הרבה')}</option>}
              <option value="activity">{w('Остання активність','Последняя активность','Recent activity','פעילות אחרונה')}</option>
              <option value="registration">{w('Нові заявки спочатку','Сначала новые заявки','Newest leads first','לידים חדשים קודם')}</option>
              <option value="follow">{w('Наступний контакт','Следующий контакт','Next follow-up','המשך טיפול')}</option>
            </select>
          </label>
          <label>{w('Стан','Состояние','Status','מצב')}
            <select value={prefs.archive} data-bs="case-archive" onChange={e=>adjust({archive:e.target.value})}>
              <option value="all">{c.all}</option>
              <option value="open">{w('У роботі','В работе','Open cases','בטיפול')}</option>
              <option value="history">{w('Архів','Архив','Archive','ארכיון')}</option>
            </select>
          </label>
          {d?.directory&&group!=='unclaimed'&&<label>{w('Відповідальний','Ответственный','Assigned to','אחראי')}
            <select data-bs="case-advisor" value={prefs.advisor??''} onChange={e=>adjust({advisor:e.target.value||undefined})}>
              <option value="">{c.all}</option>
              {d.directory.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </label>}
        </div>}
        {scoped&&custom&&<button type="button" className="bs-text" data-bs="filters-clear" onClick={()=>adjust({archive:'all',order:'activity',advisor:undefined})}>
          {w('Скинути фільтри','Сбросить фильтры','Reset filters','איפוס סינון')}
        </button>}
        {!link&&!!inbox?.unclaimed&&<button className="bs-text" type="button" data-bs="unclaimed" aria-pressed={group==='unclaimed'} onClick={()=>{filter(group==='unclaimed'?'all':'unclaimed');to(0)}}>
          {w('Без відповідального','Без ответственного','Unassigned','ללא שיוך')} · {inbox.unclaimed}</button>}
        {!link&&<div className="bs-tabs">{groups.map(([key,label])=><button key={key} type="button" data-inbox={key} aria-pressed={group===key} onClick={()=>{filter(key);to(0)}} className="bs-text">{label}</button>)}</div>}
        {!link&&d?.waiting&&<div className="bs-waiting" data-bs="waiting">
          <strong>{waiting} · <b data-waiting-count>{d.waiting.count}</b></strong>
          <small>{d.waiting.count?w('Найдовше очікування вгорі','Дольше всего ждут вверху','Longest wait first','זמן ההמתנה הארוך ביותר למעלה'):clear}</small>
          {d.waiting.count>0&&<details onToggle={e=>{
            const panel=e.currentTarget
            if(panel.open)panel.parentElement?.scrollIntoView({block:'center',inline:'nearest'})
          }}><summary>{w('Час очікування','Время ожидания','Wait time','זמן המתנה')}</summary>
            <WaitBands bands={bands} waiting={d.waiting}/><small>{rule}</small></details>}
        </div>}
        <div className="bs-scroll bs-list-rows">
          {!d&&!error?<Loading/>:selected.length?selected.map(o=>row(o)):d?.waiting?null:
            <div className="bs-compact bs-blank"><small>{w('Тут немає діалогів.','Здесь нет диалогов.','No conversations here.','אין כאן שיחות.')}</small>
              <button type="button" className="bs-text" onClick={()=>route('link')}>{w('Вибрати заявку','Выбрать заявку','Choose an inquiry','בחירת פנייה')}<ChevronRight size={14} className="bs-flip"/></button></div>}
        </div>
        {!link&&pager(!!d?.more)}
        {d?.settings&&<button type="button" className="bs-text" data-bs="setup-link" onClick={()=>route('setup')}><i className={'bs-dot'+(d.enabled?' on':'')}/>
          {w('Вхід із сайту','Вход с сайта','Website entry','כניסה מהאתר')}</button>}
      </aside>
      <div className="bs-block bs-case-main">
        {mode&&<div className="bs-between">
          <button className="bs-text" data-bs="inbox" type="button" onClick={()=>route()}><PanelLeft size={16}/>{w('Усі діалоги','Все диалоги','All conversations','כל השיחות')}</button>
          {current?.lead&&<button className="bs-text" data-bs="lead" type="button" onClick={()=>open(leadPath+'&lead='+current.lead)}>CRM <ArrowUpRight size={14}/></button>}
        </div>}
        {id&&member?<Room key={id} send={member} guest={false} expired={refresh}/>:
          !d?error?null:<Loading/>:options&&d.settings?<ReceptionSettings settings={d.settings} run={run} busy={loading}/>:
          link?<div className="bs-panel bs-block"><h3>{w('Почати діалог із заявки','Начать диалог из заявки','Start from an inquiry','פתיחת שיחה מפנייה')}</h3>
            <p className="bs-hint">{w('Почни тут, якщо заявка вже є в CRM. Посилання для першого входу можна створити після перевірки одержувача.','Если заявка уже в CRM, начни здесь. Проверь получателя перед созданием ссылки.','Use an existing inquiry. Verify the recipient before creating a first sign-in link.','שימוש בפנייה קיימת. יש לוודא מי הנמען לפני יצירת קישור כניסה.')}</p>
            {inquiry&&!d.origin?<p role="alert">{w('Заявка вже недоступна. Онови список.','Заявка недоступна. Обнови список.','This inquiry is no longer available. Refresh the list.','הפנייה אינה זמינה. רעננו את הרשימה.')}</p>:
            d.origin?.room?<div className="bs-block"><b dir="auto">{lead?.first} {lead?.last}</b>
              <button type="button" className="bs-primary" disabled={loading} data-bs="resume" onClick={async()=>{
                const item=d.origin
                if(!item?.room)return
                if(item.take&&!await run('assign',{room:item.room,manager:d.claim,leadRevision:item.leadRevision}))return
                route(item.room)
              }}>{d.origin.take?w('Взяти в роботу й відкрити','Взять в работу и открыть','Take and open','קבלה ופתיחה'):c.open}</button></div>:
            lead?<form key={lead.id} className="bs-block" onSubmit={async e=>{
              e.preventDefault()
              const title=String(new FormData(e.currentTarget).get('title')||'').trim()
              const next=await run<{id:string}>('link',{lead:lead.id,title})
              if(next)route(next.id)
            }}>
              <Back go={()=>{pick(undefined);if(inquiry)route('link')}}/><b dir="auto">{lead.first} {lead.last}</b>
              <label>{w('Тема розмови','Тема разговора','Subject','נושא')}<input name="title" required maxLength={116} data-bs="subject"/></label>
              <button type="submit" className="bs-primary" disabled={loading}>{d?.claim?w('Взяти в роботу й відкрити','Взять в работу и открыть','Take and open','קבלה ופתיחה'):c.open}</button>
            </form>:<>{searchField}
              {d.leads.map(l=><button key={l.id} type="button" className="bs-line-item" data-bs="lead-link" onClick={()=>pick(l)}>
                <UsersRound size={17}/><span dir="auto">{l.first} {l.last}<small className="bs-line">{l.project} · {l.source}</small></span><ChevronRight size={16} className="bs-flip"/>
              </button>)}
              {!d.leads.length&&<small>{w('Немає заявок без діалогу.','Нет заявок без диалога.','No unlinked inquiries.','אין פניות ללא שיחה.')}</small>}
              {pager(d.moreLeads)}</>}
          </div>:
          <div className="bs-panel bs-block bs-queue">
            <div className="bs-between"><span className="bs-eyebrow"><History size={15}/>{w('Робоча черга','Рабочая очередь','Work queue','תור לטיפול')}</span>
              <Mark brand={d}/></div>
            {d.waiting?<div className="bs-block" data-bs="queue-brief">
              <h2>{d.waiting.count?waiting+' · '+d.waiting.count:clear}</h2>
              {top[0]?.waitingSince&&<>
                <WaitBands bands={bands} waiting={d.waiting}/>
                <div className="bs-next-wait">
                  <div className="bs-compact">
                    <small>{page?w('На цій сторінці','На этой странице','On this page','בעמוד הזה'):
                      w('Найдовше очікування','Самое долгое ожидание','Longest wait','ההמתנה הארוכה ביותר')}</small>
                    <strong><bdi>{top[0].name}</bdi> · <bdi>{duration(top[0].waitingSince)}</bdi></strong>
                    <small><bdi>{top[0].desk}</bdi> · {date(top[0].waitingSince)}</small>
                  </div>
                  <button type="button" data-bs="answer-next" className="bs-primary" disabled={loading}
                    onClick={()=>void choose(top[0])}>{w('До діалогу','К диалогу','Open conversation','לשיחה')}<ArrowRight size={16} className="bs-flip"/></button>
                </div>
              </>}
              <small>{rule}</small>
            </div>:<><h2>{cases.length?w('З чого почнемо?','С чего начнём?','Where shall we start?','איפה מתחילים?'):w('Відкрий перший діалог','Начни первый диалог','Start your first conversation','פתיחת השיחה הראשונה')}</h2>
            {cases.length?<><div className="bs-summary">{[
              [inbox?.unread??cases.filter(o=>o.unread).length,w('Нові повідомлення','Новые сообщения','With new messages','עם הודעות חדשות')],
              [inbox?.due??cases.filter(overdue).length,w('Час відповісти','Пора ответить','Follow-up due','זמן למעקב')],
              [inbox?.signing??cases.filter(o=>o.awaiting).length,w('На підписі','На подписи','For signature','לחתימה')]
            ].map(([value,label])=><span key={label}><b>{value}</b><small>{label}</small></span>)}</div>
            <small>{w('Пріоритет у цій черзі','Приоритет в очереди','First in this queue','בראש התור')}</small>
            <div>{top.map(o=>row(o,true))}</div></>:<p>{w('Вибери заявку з CRM або відкрий приймання нових звернень із сайту.','Выбери заявку или открой приём обращений с сайта.','Choose an inquiry from CRM or start receiving messages from your site.','בחירת פנייה ממערכת המכירות או פתיחת שירות באתר.')}</p>}
            <div className="bs-row"><button type="button" onClick={()=>route('link')}><MessageCirclePlus size={16}/>{w('Із заявки','Из заявки','From inquiry','מפנייה')}</button>
              {d.settings&&<button type="button" className="bs-primary" data-bs="connect" onClick={()=>route('setup')}><Settings2 size={16}/>{w('Налаштувати вхід','Настроить вход','Set up access','הגדרת גישה')}</button>}</div>
            {!!inbox?.rooms&&<Quality/>}</>}
            <small className="bs-row"><LockKeyhole size={13}/>{w('Приватні нотатки й чернетки доступні лише автору.','Личные заметки и черновики видит только автор.','Only you can read your private notes and drafts.','רק לך יש גישה להערות ולטיוטות האישיות שלך.')}</small>
          </div>}
      </div>
    </div>
  </>
}

function ReceptionSettings({settings:s,run,busy}:{settings:Reception;run:Run;busy:boolean}){
  const {c,w}=useTerms()
  const [changes,set]=useState<Partial<Reception>&{revision:number}>()
  const [ok,save]=useState(false)
  const value={...s,...changes},source=value.source||s.sources.find(item=>item.name==='Direct')?.id||s.sources[0]?.id||null
  const edit=(field:Partial<Reception>)=>{save(false);set(o=>({revision:s.revision,...o,...field}))}
  return <form className="bs-panel bs-block" data-bs="setup-form" onSubmit={async e=>{
    e.preventDefault()
    const {headline,intro,enabled,trading,revision}=value
    if(await run('configure',{headline:headline.trim(),intro:intro.trim(),enabled,trading,revision,source})){set(undefined);save(true)}
  }}>
    <h3>{w('Приймання звернень','Приём обращений','Visitor access','קבלת פניות')}</h3>
    <label className="bs-tick"><input type="checkbox" data-bs="enable" checked={value.enabled} onChange={e=>edit({enabled:e.target.checked})}/>{w('Дозволити нові звернення з сайту','Принимать новые обращения с сайта','Accept new requests from the website','קבלת פניות חדשות מהאתר')}</label>
    <small>{w('Відвідувачі побачать назву компанії, заголовок і вітання. Коли вхід вимкнено, чинні клієнти зберігають доступ.','Посетители увидят название компании, заголовок и приветствие. Отключение не закрывает доступ действующим клиентам.','Visitors see the company name, heading and greeting. Existing clients keep access if you close intake.','המבקרים יראו את שם החברה, הכותרת והברכה. לקוחות קיימים ישמרו על הגישה גם לאחר סגירת הקבלה.')}</small>
    <label>{w('Джерело в CRM','Источник в CRM','CRM source','מקור במערכת')}<select value={source??''} onChange={e=>edit({source:e.target.value})}>
      {s.sources.map(row=><option key={row.id} value={row.id}>{row.project} · {row.name}</option>)}</select></label>
    {!s.sources.length&&<small className="bs-warn">{w('Налаштуй відділ продажів у bOS Core.','Настрой продажи в bOS Core.','Set up sales in bOS Core.','יש להגדיר מכירות ב־bOS Core.')}</small>}
    <label>{w('Заголовок','Заголовок','Heading','כותרת')}<input maxLength={92} data-bs="headline" value={value.headline} onChange={e=>edit({headline:e.target.value})}/></label>
    <label>{w('Вітання','Приветствие','Greeting','ברכה')}<textarea maxLength={440} value={value.intro} onChange={e=>edit({intro:e.target.value})}/></label>
    {document.documentElement.dataset.bosServer!=='1'&&<label className="bs-tick"><input type="checkbox" data-bs="practice" checked={value.trading} onChange={e=>edit({trading:e.target.checked})}/>{w('Відкрити клієнтам тренажер bOS Trading','Открыть клиентам симулятор bOS Trading','Enable the bOS Trading simulator for clients','לאפשר ללקוחות לתרגל ב־bOS Trading')}</label>}
    <div className="bs-row"><button className="bs-primary" data-bs="save-setup" type="submit" disabled={busy||!changes||value.enabled&&!source||changes.revision!==s.revision}>{c.save}</button>
      {changes&&<button type="button" onClick={()=>set(undefined)}>{c.cancel}</button>}{ok&&<span className="bs-good bs-row"><Check size={15}/>{c.ok}</span>}</div>
    {s.enabled&&<div className="bs-inset bs-compact"><b>{w('Адреса для сайту','Адрес для сайта','Website link','קישור לאתר')}</b>
      <Copy value={s.url}/><small>{w('На локальному Mac адреса працює тільки на цьому пристрої.','Локальный адрес работает только на этом Mac.','A local address is only available on this Mac.','כתובת מקומית עובדת רק במחשב הזה.')}</small>
    </div>}
  </form>
}


function WaitBands({bands,waiting}:{bands:string[];waiting:NonNullable<Inbox['waiting']>}){
  return <div className="bs-wait-ages">
    <div aria-hidden>{waiting.buckets.map((n,i)=>n>0?<i key={i} data-age={i} style={{flexGrow:n}}/>:null)}</div>
    <dl>{bands.map((s,i)=><div key={i} data-age={i}><dt>{s}</dt><dd>{waiting.buckets[i]}</dd></div>)}</dl>
  </div>
}

type Summary={opened:number;resolved:number;asked:number;answered:number;medianSeconds:number|null;ratings:number;stars:number|null;accepted:number;days:number}
function Quality(){
  const [days,choose]=useState(7)
  const {w,locale}=useTerms()
  const detail=useCallback((signal:AbortSignal)=>send<Summary>('quality',{days},signal),[days])
  const {data:v,error,refresh}=usePolling(detail,45000)
  const seconds=v?.medianSeconds
  const wait=seconds==null?'—':seconds<60?seconds+' '+w('с','с','s','שנ׳'):seconds<3600?
      Math.round(seconds/60)+' '+w('хв','мин','min','דק׳'):(seconds/3600).toLocaleString(locale,{maximumFractionDigits:1})+' '+w('год','ч','h','שע׳')
  return <div className="bs-block bs-quality" data-bs="quality">
    <div className="bs-between"><b>{w('Якість сервісу','Качество сервиса','Service quality','איכות השירות')}</b>
      <div className="bs-tabs">{[7,30,90].map(n=><button type="button" className="bs-text" key={n} aria-pressed={n===days} onClick={()=>choose(n)}>{n} {w('д','д','d','י')}</button>)}</div>
    </div>
    {v?<div className="bs-results" aria-live="polite">
      <span><small>{w('Отримали відповідь','Получили ответ','Received a reply','קיבלו מענה')}</small><b dir="ltr">{v.answered} / {v.asked}</b></span>
      <span><small>{w('Час відповіді · медіана','Время ответа · медиана','Median first reply','חציון זמן מענה')}</small><b>{wait}</b></span>
      <span><small>{w('Вирішено й закрито','Решено и закрыто','Resolved or closed','טופלו או נסגרו')}</small><b dir="ltr">{v.resolved} / {v.opened}</b></span>
      <span><small>{w('Оцінки клієнтів','Оценки клиентов','Client ratings','דירוג לקוחות')}</small><b>{v.stars===null?'—':v.stars.toLocaleString(locale,{maximumFractionDigits:2})+' ★ · '+v.ratings}</b></span>
    </div>:error?<Notice message={errorMessage(w,error)} retry={refresh}/>:<Loading/>}
    <small>{w('За зверненнями, відкритими в цей період. Першою відповіддю вважаємо повідомлення команди або пропозицію після запиту клієнта.',
      'По обращениям, открытым в этот период. Ответом считаем первое сообщение команды или предложение после вопроса клиента.',
      'Cases opened during the period. The first reply is a team message or proposal after a client message.',
      'פניות שנפתחו בתקופה. מענה ראשון הוא הודעה או הצעת צוות לאחר הודעת הלקוח.')}</small>
  </div>
}
