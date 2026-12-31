'use client'
import {officeMail} from '../../lib/server-seat'
import {useEffect,useState,type ReactNode} from 'react'
import {Activity,ArrowUpRight,Blocks,Bot,CalendarDays,ChartNoAxesCombined,Check,CircleUserRound,ClipboardList,Clock3,Inbox,KeyRound,Mail,MessagesSquare,PanelRightOpen,PhoneCall,Plug,Route,ShieldCheck,Sparkles,Wallet,Workflow,X,type LucideIcon} from 'lucide-react'
import {clientName,entry,periods,type Area,type Control,type Activity as Item} from '../../lib/frontier'
import {documentSource,recordUrl,type RecordSource} from '../../lib/record-source'
import {usePhoneDock} from '../leadgen/call-window'
import {words} from '../../lib/journey'
import {currentLocale} from '../i18n/core'
import {chatLink} from './messenger-state'
import type {Launch,Part} from './frontier-launcher'
import {canNavigate,clockText,dateText,Modal,send,State,useAction,useLoad,type Desk} from './tools'
import {BusinessReport} from './frontier-report'
import './frontier.css'

type Props=Launch&{part:Part;pick:(p:Part)=>void;close:()=>void}
type Visit=(href:string)=>boolean
const text=()=>words(currentLocale())
const nameOf=(a:Area)=>a==='sales'?'bOS CRM':a==='traffic'?'bOS Tracker':text()('Мої задачі','Мои задачи','My tasks','המשימות שלי')
function titleOf(i:Item){
  const w=text()
  switch(i.action){
    case 'read':return w('Отримано зведення','Получена сводка','Summary read','הסיכום נקרא')
    case 'tasks':return w('Переглянути план','Проверить план','Review plan','בדיקת התוכנית')
    case 'sources':return w('Звірити джерела','Сверить источники','Compare sources','השוואת מקורות')
    case 'intake':return w('Перевірити заявки','Проверить заявки','Review leads','בדיקת פניות')
    case 'callbacks':return w('Перевірити передзвони','Проверить перезвоны','Review callbacks','בדיקת שיחות חוזרות')
  }
}
function timeline(i:Item){
  return dateText(new Date(i.at).toISOString())+' · '+clockText(i.at)
}
function destination(d:Desk,i:Item){
  const l=d.toolLinks
  switch(i.action){
    case 'tasks':return '/crm?view=plan'
    case 'sources':return l.traffic??l.insights??l.sources
    case 'callbacks':return l.callbacks??l.callQueue
    case 'intake':return l.leads
  }
}
type Project=Exclude<Area,'work'>
function Flow({d,data,home,visit,updated,report}:{d:Desk;data:Control;home:RecordSource;visit:Visit;updated:()=>void;report:(area:Project)=>void}){
  const phone=usePhoneDock()
  return <AgentInbox data={data} updated={updated} resolve={i=>{
    if(i.action==='intake'&&i.area!=='work'&&data.areas.includes(i.area)){
      const area=i.area
      return {open:()=>report(area)}
    }
    const href=destination(d,i)
    if(!href)return
    // A review belongs to the user's own dataset. A similarly named project
    // in a secondary CRM must not silently become the destination.
    const other=i.area!=='work'&&(documentSource()??home)!==home
    return {ready:()=>!other||!phone.busy&&canNavigate(),
      open:()=>{if(other)location.assign(recordUrl(href,home));else visit(href)}}
  }}/>
}
type ReviewTarget={open:()=>void;ready?:()=>boolean}
export function AgentInbox({data,updated,resolve,when}:{
  data:Control;updated:()=>void;resolve:(i:Item)=>ReviewTarget|undefined;when?:(at:number)=>ReactNode
}){
  const w=text(),action=useAction(updated)
  async function choose(i:Item,decision:'opened'|'dismissed'){
    const target=decision==='opened'?resolve(i):undefined
    if(decision==='opened'&&(!target||target.ready&&!target.ready()))return
    const here=location.href
    if(!await action.run(()=>send(entry,{action:'review',id:i.id,decision})))return
    if(here===location.href)target?.open()
  }
  return <section className="bf-flow" aria-live="polite">
    {action.feedback}
    {!data.events.length&&<div className="bf-empty"><Inbox size={28}/>
      <b>{w('Нових запитів немає','Новых запросов нет','No pending reviews','אין בקשות חדשות')}</b>
      <p>{w('Тут видно дії підключених агентів за 30 днів. Особисті чати залишаються у вашому застосунку.',
        'Здесь видны действия подключённых агентов за 30 дней. Личные чаты остаются в вашем приложении.',
        'See 30 days of agent activity here. Personal conversations stay in your app.',
        'כאן מוצגות פעולות הסוכנים ב־30 הימים האחרונים. שיחות פרטיות נשארות ביישום שלך.')}</p></div>}
    {data.events.map(i=>{
      const expired=i.at<data.at-86400000,review=i.action!=='read'&&!i.decision&&!expired
      const target=review&&resolve(i),Icon=i.action==='read'?ShieldCheck:i.action==='tasks'?ClipboardList:i.action==='callbacks'?PhoneCall:ChartNoAxesCombined
      return <article className="bf-row" key={i.id} data-ready={review}>
        <span className="bf-mark"><Icon size={18}/></span>
        <div><small>{clientName[i.client]} · {nameOf(i.area)}</small>
          <h3>{titleOf(i)}</h3><small>{when?when(i.at):timeline(i)+' Kyiv'}</small>
          {review?<div className="bf-actions">
            {target&&<button disabled={action.busy} className="ym-btn ym-primary" onClick={()=>choose(i,'opened')}>
              <PanelRightOpen size={15}/>{w('Відкрити','Открыть','Open','פתיחה')}</button>}
            <button className="ym-btn" disabled={action.busy} onClick={()=>choose(i,'dismissed')}>
              <X size={15}/>{w('Відхилити','Отклонить','Dismiss','דחייה')}</button>
          </div>:i.action!=='read'&&<small> · {i.decision==='opened'?w('Переглянуто','Просмотрено','Opened','נצפה'):
            i.decision==='dismissed'?w('Відхилено','Отклонено','Dismissed','נדחה'):w('Час минув','Срок истёк','Expired','פג תוקף')}</small>}
        </div>
      </article>
    })}
  </section>
}
type App={name:string;icon:LucideIcon;subtitle:string;href?:string;status?:'ready'|'setup';run?:()=>void}
function Apps({d,visit,pick}:{d:Desk;visit:Visit;pick:(part:Part)=>void}){
  const w=text(),l=d.toolLinks
  const link=w('Підключити','Подключить','Connect','חיבור')
  const ready=w('Підключено','Подключено','Connected','מחובר')
  const setup=w('Потрібне налаштування','Нужна настройка','Setup required','נדרשת הגדרה')
  const google=(p:'directory'|'mail'|'calendar'|'docs')=>{
    const active=d.google.connected.includes(p),configured=d.google.configured&&d.google.email
    return {status:active?'ready' as const:'setup' as const,subtitle:active?ready:configured?link:setup}
  }
  const [nativeGoogle]=useState(()=>!window.dispatchEvent(new Event('ym:display-capable',{cancelable:true})))
  const apps:App[]=[
    {name:'bOS CRM',subtitle:w('Заявки й статуси','Заявки и статусы','Leads and statuses','פניות וסטטוסים'),href:l.leads,icon:Inbox},
    {name:w('Трафік','Трафик','Traffic','תנועה'),subtitle:w('Кампанії й атрибуція','Кампании и атрибуция','Campaigns and attribution','קמפיינים וייחוס'),href:l.campaigns??l.traffic??l.insights,icon:Route},
    {name:w('Команда','Команда','Team','צוות'),subtitle:w('Чати, групи, канали','Чаты, группы, каналы','Chats, groups, channels','שיחות, קבוצות וערוצים'),href:'/crm?view=chat',icon:MessagesSquare},
    {name:'Codex · Claude Code',subtitle:w('Доступ на час сесії','Доступ на время сессии','Session access','גישה זמנית'),run:()=>pick('agents'),icon:Bot},
    {name:'bOS',subtitle:w('Задачі й спринти','Задачи и спринты','Tasks and sprints','משימות וספרינטים'),href:'/crm?view=plan',icon:ClipboardList},
    {name:w('Дзвінки','Звонки','Calls','שיחות'),subtitle:'bOS CRM',href:l.calls??l.callbacks,icon:PhoneCall},
    officeMail?{name:'bOS Mail',icon:Mail,href:'/crm?view=mail',subtitle:w('Пошта компанії','Почта компании','Company mail','דואר ארגוני')}:{name:'Gmail',icon:Mail,href:l.mail,...google('mail')},
    {name:'Google Docs',icon:ClipboardList,href:'/crm?view=docs',...google('docs')},
    {name:'Google Calendar',icon:CalendarDays,href:l.calendarSetup,...google('calendar')},
    officeMail?{name:w('Поштові адреси','Почтовые адреса','Email addresses','כתובות דוא״ל'),icon:CircleUserRound,href:d.full?'/crm?view=mail&pane=addresses':undefined,subtitle:'bOS Mail'}:{name:'Google Admin',icon:CircleUserRound,href:l.directory,...google('directory')},
    {name:'Telegram',icon:MessagesSquare,href:d.frontierStatus?chatLink({telegram:true}):undefined,subtitle:w('Діалоги через бота','Чаты через бота','Bot conversations','שיחות דרך בוט')},
    {name:'Slack',icon:MessagesSquare,href:d.slack?chatLink({slack:true}):undefined,subtitle:w('Канали та гілки','Каналы и ветки','Channels and threads','ערוצים ושרשורים')},
    {name:'ClickUp',icon:Workflow,href:l.clickup?l.clickup+'&focus=clickup':undefined,subtitle:w('Переглянути списки','Просмотреть списки','Browse lists','צפייה ברשימות')},
    {name:'Apple Calendar',icon:CalendarDays,href:l.calendarSetup,subtitle:d.icloud?'iCloud · CalDAV':w('Підписка на календар','Подписка на календарь','Calendar subscription','מינוי ללוח שנה')},
    {name:'TRC20',icon:Wallet,href:l.wallets,subtitle:w('Гаманці й операції','Кошельки и операции','Wallets and activity','ארנקים ופעולות')},
    {name:w('Документи','Документы','Documents','מסמכים'),icon:ClipboardList,href:l.docs,subtitle:w('Стандарти й процеси','Стандарты и процессы','Standards and processes','נהלים ותהליכים')},
    {name:w('Акаунти','Аккаунты','Accounts','חשבונות'),icon:KeyRound,href:'/crm?view=profile&pane=links',subtitle:w('Вхід та безпека','Вход и безопасность','Sign-in and security','כניסה ואבטחה')},
    {name:w('Інтеграції','Интеграции','Integrations','חיבורים'),icon:Plug,href:l.integrations,subtitle:'CRM · API'}
  ]
  return <div className="bf-grid">
    {nativeGoogle&&!officeMail&&<a className="bf-app" href="/app-google">
      <span className="bf-mark"><Mail size={19}/></span>
      <span><b>Google · ChatGPT</b><small>Gmail · Calendar · Drive <kbd dir="ltr">⌘8</kbd></small></span>
      <ArrowUpRight size={14}/></a>}
    {apps.filter(a=>a.href||a.run).map(({icon:Icon,...a})=>
    <button key={a.name} type="button" className="bf-app" onClick={()=>a.run?a.run():a.href&&visit(a.href)}>
      <span className="bf-mark"><Icon size={19}/></span>
      <span><b>{a.name}</b><small data-status={a.status}>{a.subtitle}</small></span>
      <ArrowUpRight size={14}/></button>)}</div>
}
export function LinkAgent({data,visit,updated,client,dayOnly=false,receipt,when}:{
  data:Control;visit:Visit;updated:()=>void;client?:keyof typeof clientName;dayOnly?:boolean
  receipt?:(grant:Control['grants'][number])=>ReactNode;when?:(at:number)=>ReactNode
}){
  const w=text(),action=useAction(updated)
  const [code,codeInput]=useState(''),[selected,select]=useState<Area[]>([]),[minutes,time]=useState<number>(dayOnly?5:15)
  const [allowReview,review]=useState(false)
  const parsed=/^BOS[12]\.(codex|claude|openclaw|hermes|qwencode|mcp)\.[\w-]{43}$/.exec(code)
  const match=parsed&&(!client||parsed[1]===client)?parsed:null
  const allow=async()=>{
    if(!match||!selected.length||selected.some(a=>!data.areas.includes(a)||dayOnly&&a!=='work')||dayOnly&&allowReview)return
    if(await action.run(()=>send(entry,{action:'allow',code,areas:selected,allowReview,minutes}),
      w('Доступ надано','Доступ предоставлен','Access granted','הגישה אושרה'))){codeInput('');select([]);review(false)}
  }
  return <div className="bf-agents">
    {action.feedback}
    {data.grants.filter(g=>!client||client===g.client).map(g=><article className="bf-row" key={g.id}>
      <span className="bf-mark"><Bot size={18}/></span><div>
      <h3>{clientName[g.client]} · {w('до','до','until','עד')} {when?when(g.expires):clockText(g.expires)+' Kyiv'}</h3>
      <small>{g.areas.map(nameOf).join(' · ')} · {g.uses}/90 · <bdi dir="ltr">{g.protocol==='BOS2'?'Ed25519 + ML-DSA-65':'BOS1 · Ed25519'}</bdi></small>
      {receipt?.(g)}
      {g.allowReview&&<p>{w('Може запросити перевірку','Может запросить проверку','May request reviews','יכול לבקש בדיקה')}</p>}
      </div>
      <button className="ym-btn bf-revoke" disabled={action.busy} onClick={()=>void action.run(()=>send(entry,{action:'close',id:g.id}),
        w('Доступ відкликано','Доступ отозван','Access revoked','הגישה בוטלה'))}>
        {w('Відкликати','Отозвать','Revoke','ביטול')}</button>
    </article>)}
    {!client&&<div className="bf-intro"><h3><Sparkles size={17}/>bOS · MCP</h3>
      <p>{w('Відкрий робочий чат, з’єднай свого агента й вибери, що саме йому показати. Дозвіл діє лише протягом обраного часу.',
        'Открой рабочий чат и выбери, что показать агенту на время сеанса.',
        'Open a work chat, pair your agent and choose which summaries it may read for this session.',
        'יש לפתוח שיחת עבודה ולבחור אילו סיכומים לשתף עם הסוכן ולכמה זמן.')}</p>
    </div>}
    <section><h3>{client?w('Дозвіл на цей сеанс','Доступ на этот сеанс','Session permission','הרשאה למפגש זה'):'Codex · OpenClaw · Hermes · Qwen Code · Claude Code'} <span className="bf-chip" dir="ltr">MCP</span></h3>
      {!data.areas.some(a=>!dayOnly||a==='work')?<p data-no-grant>{w('Немає доступних звітів. Перевірте склад офісу й свою роль.',
        'Нет доступных отчётов. Проверьте состав офиса и свою роль.','No reports available. Check office setup and your role.',
        'אין דוחות זמינים. בדקו את הרכב המשרד ואת התפקיד שלכם.')}</p>:data.ready?<>{!client&&<p>{w('Запусти bos_pair у своєму агенті. Не закриваючи його, введи код і вибери дозволи.',
        'Запусти bos_pair в своём агенте. Не закрывая его, введи код и выбери разрешения.',
        'Run bos_pair in your agent. Keep that session open, enter its code and choose permissions.',
        'יש להריץ bos_pair בסוכן שלך, להשאיר את ההפעלה פתוחה, להזין את הקוד ולבחור הרשאות.')}</p>}
        <input aria-label={w('Код агента','Код агента','Agent code','קוד סוכן')} placeholder="BOS2.…" value={code} dir="ltr" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false}
          maxLength={62} onChange={e=>codeInput(e.target.value.trim())}/>
        {match&&<small dir="ltr">{code.startsWith('BOS2.')?'Ed25519 + ML-DSA-65':'BOS1 · Ed25519'}</small>}
        {code&&!match&&<p role="alert">{parsed&&client?w('Потрібен код від','Нужен код от','Use a code from','יש להשתמש בקוד של')+' '+clientName[client]:w('Встав повний код із bos_pair','Вставь полный код из bos_pair','Paste the complete bos_pair code','יש להדביק את הקוד המלא')}</p>}
        {match&&<p className="bf-sensitive">{w('Підтверджуй лише код, який запросив особисто. Назву програми вказує сам агент.',
          'Подтверждай только код, который запросил лично. Название программы указывает сам агент.',
          'Only accept a code you requested yourself. The client name is self-reported.',
          'יש לאשר רק קוד שביקשת בעצמך. שם היישום נמסר על ידי הסוכן.')}</p>}
        <fieldset><legend>{w('Які зведення можна прочитати','Какие сводки можно прочитать','Which summaries may it read?','אילו סיכומים ניתנים לקריאה?')}</legend>
          <div className="bf-actions">{data.areas.filter(a=>!dayOnly||a==='work').map(a=>
            <button className="ym-btn" data-scope={a} aria-pressed={selected.includes(a)} key={a} onClick={()=>select(selected.includes(a)?selected.filter(c=>c!==a):[...selected,a])}>
              {selected.includes(a)&&<Check size={15}/>}{nameOf(a)}</button>)}</div>
        </fieldset>
        {dayOnly?<p data-day-only>{w('Локальний режим показує тільки кількість твоїх завдань.',
          'Локальный режим показывает только количество твоих задач.',
          'This local session can read only your task counts.',
          'מצב מקומי מציג רק כמה משימות יש לך.')}</p>:
        <label className="bf-check"><input type="checkbox" checked={allowReview} onChange={e=>review(e.target.checked)}/>
          {w('Може надсилати мені запити на перевірку','Может отправлять мне запросы на проверку','Allow requests for my review','לאפשר לשלוח לי בקשות לבדיקה')}</label>}
        <div className="bf-actions"><Clock3 size={16}/>{periods.map(v=>
          <button className="ym-btn" key={v} aria-pressed={minutes===v} onClick={()=>time(v)}>{v} {w('хв','мин','min','דק׳')}</button>)}
          <button className="ym-btn ym-primary bf-grant" disabled={action.busy||!match||!selected.length} onClick={()=>void allow()}>
            <ShieldCheck size={16}/>{w('Дозволити','Разрешить','Allow','אישור')}{match?' · '+clientName[match[1] as keyof typeof clientName]:''}</button></div>
        <p>{w('Агент отримує лічильники без контактів і листування. Дії видно у вкладці «Події». Вихід із цього сеансу припиняє доступ.',
          'Агент получает цифры без контактов и переписки. Действия видны в «Событиях». Выход из сеанса прекращает доступ.',
          'Counts only. Contacts and conversations stay private. Activity is logged. Signing out ends access.',
          'רק נתונים מצטברים. פרטי קשר ושיחות נשארים פרטיים. הפעילות נרשמת. יציאה מסיימת את הגישה.')}</p>
      </>:<div><p>{data.blocked==='pin'?w('Підтвердь обліковий запис власника інсталяції bOS.','Подтверди аккаунт владельца установки bOS.','Verify the owner account for this bOS installation.','יש לאמת את חשבון הבעלים של התקנת bOS זו.'):
        data.blocked==='settings'?w('Передачу робочого контексту вимкнено в профілі.','Передача рабочего контекста отключена в профиле.','Sharing work context is off in your profile.','שיתוף הקשר העבודה כבוי בפרופיל.'):
        w('Щоб підключити агента, увійди в основне вікно.','Чтобы подключить агента, войди в основное окно.','Sign in to the main window to add an agent.','להוספת סוכן יש להיכנס לחלון הראשי.')}</p>
        <button className="ym-btn" onClick={()=>visit('/crm?view=profile&pane=links')}>{w('Мій профіль','Мой профиль','My profile','הפרופיל שלי')}</button>
      </div>}
    </section>
  </div>
}

export default function Frontier({desk,home,linked,open,part,pick,close,start}:Props){
  const w=text()
  const [focus,focusReport]=useState<Project|undefined>(start==='trafficReport'?'traffic':start?'sales':undefined)
  const q=useLoad<Control>(entry,part==='activity'?10000:45000)
  const updated=()=>{window.dispatchEvent(new Event('office:comms-updated'));q.revalidate()}
  const visit=(href:string)=>{if(!open(href))return false;close();return true}
  const data=q.error?undefined:q.data
  const showReports=data?.areas.some(a=>a!=='work')??!!desk.toolLinks.leads
  const tabs:[Part,LucideIcon,string][]=[
    ['apps',Blocks,w('Інструменти','Инструменты','Apps','יישומים')],
    ['report',ChartNoAxesCombined,w('Зведення','Сводка','Reports','דוחות')],
    ['agents',Bot,w('Агенти','Агенты','Agents','סוכנים')],
    ['activity',Activity,w('Події','События','Activity','פעילות')]
  ]
  useEffect(()=>{if(data&&part==='report'&&!showReports)pick('apps')},[data,part,pick,showReports])
  let pane:ReactNode
  if(part==='apps')pane=<Apps d={desk} visit={visit} pick={pick}/>
  else if(data&&part==='agents')pane=<LinkAgent data={data} visit={visit} updated={updated}/>
  else if(data&&part==='activity')pane=<Flow home={home} data={data} d={desk} visit={visit} updated={updated}
    report={area=>{focusReport(area);pick('report')}}/>
  else if(data&&part==='report'&&showReports)pane=<BusinessReport focus={focus} data={data} desk={desk} visit={visit}/>
  return <Modal title={w("Агенти та інструменти","Агенты и инструменты","Agents and tools","סוכנים וכלים")} onClose={close}>
    <div className="bf" data-part={part}>
      <nav aria-label="bOS">{tabs.filter(([id])=>id!=='report'||showReports).map(([id,Icon,name])=>
        <button key={id} type="button" aria-pressed={part===id} onClick={()=>{focusReport(undefined);pick(id)}}><Icon size={16}/>{name}
          {id==='activity'&&!!desk.frontierStatus?.count&&<b>{desk.frontierStatus.count}</b>}</button>)}</nav>
      {part!=='apps'&&<State query={q}/>}
      {pane}
      {part==='apps'&&<footer><ShieldCheck size={15}/>{desk.frontierStatus?.pinned?w('Власник bOS · підтверджено','Владелец bOS · подтверждён','bOS owner · verified','בעלי bOS · מאומת'):
        w('Доступ за роллю','Доступ по роли','Role-based access','גישה לפי תפקיד')}<span dir="ltr">/apps</span></footer>}
    </div>
  </Modal>
}
