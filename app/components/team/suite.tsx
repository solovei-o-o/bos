'use client'
import Crew from './Crew'
import ServerLab from './ServerLab'
import ReleaseCheck from './ReleaseCheck'
import {localSeat,serverSeat} from '../../lib/server-seat'
import {SeatLink} from './server-panel'
import Development from './Development'
import {productCatalog,type Product} from '../../lib/product-suite'
import {productFlows} from '../../lib/product-flows'
import {Code2,Wallet,BriefcaseBusiness,ChevronDown,Boxes} from 'lucide-react'
import {CoreFinance} from './ledger/pulse'
import {kinds,type Pulse} from './ledger/model'
import {PackageButton} from './store/PackageButton'
import {labels} from './store/labels'
import {selectable,serviceIds} from '../../lib/package-catalog'
import {Connections,links} from './connections'
import {useEffect,useRef,useState} from 'react'
import {Box,Activity,ChartCandlestick,ArrowUpRight,Check,ChevronRight,ClipboardList,Contact,FileText,Globe2,KeyRound,Layers3,LockKeyhole,Network,Palette,Plug,ShieldCheck,SlidersHorizontal,UsersRound,Workflow} from 'lucide-react'
import {surfaceEdition,surfaceVersion} from '../../lib/surface-release'
import {requestFrontier} from '../../lib/frontier'
import {chatLink} from './messenger-state'
import {words} from '../../lib/journey'
import {useI18n} from '../i18n'
import {ui,localizedDate} from '../i18n/interface'
import type {Page} from '../../lib/team-navigation'
import type {BrandInfo} from './identity'
import {State,send,useAction,useDraftGuard,useLoad} from './tools'

export type Summary=BrandInfo & {
  owner:boolean;demo?:boolean;release:string;standards:number;updatedAt:string;documentRevision:number
  counts?:{members:number;sources:number;projects:number;campaigns:number;leads:number;sold:number}
  finance?:Pulse[]
  activity:{entries:{id:string;actor:string;operation:string;at:string;outcome:string}[]}
  configs?:Record<string,boolean>
}
type Props={role?:'control'|'lead'|'chat';develop?:boolean;showConnections?:boolean;clearConnections?:()=>void;pages:Page[];go:(page:string)=>void;open:(path:string)=>unknown}
const endpoint='/api/bos/core'
export default function Suite(props:Props){
  const query=useLoad<Summary>(endpoint,30000)
  return <div className="bc-suite">
    <State query={query}/>
    {serverSeat&&props.develop&&query.data?.owner?<ServerLab exit={()=>props.open('/crm?view=suite')}/>:
      !serverSeat&&props.role&&props.role!=='chat'&&props.develop&&query.data?<Development demo={!!query.data.demo} exit={()=>props.open('/crm?view=suite')} tier={props.role}/>:query.data&&<Core {...props} data={query.data} refresh={query.revalidate}/>}
  </div>
}

function Core({role,pages,open,go,data,refresh,showConnections,clearConnections}:Props & {data:Summary;refresh:()=>void}){
  const {locale}=useI18n()
  const tr=words(locale)
  const connections=useRef<HTMLElement>(null)
  useEffect(()=>{
    if(new URL(location.href).searchParams.get('pane')==='connections'){
      connections.current?.focus({preventScroll:true})
      connections.current?.scrollIntoView({block:'start'})
    }
  },[])
  const can=(id:string)=>pages.some(p=>p.id===id)
  const pageName=(id:string)=>ui(pages.find(p=>p.id===id)?.name??'')
  const when=localizedDate({month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})
  const {counts:c,owner,brand,configs}=data
  const [draft,set]=useState<typeof brand>()
  const action=useAction()
  useDraftGuard(!!draft&&(draft.mark!==brand.mark||draft.tone!==brand.tone))
  const value=draft??brand,stale=draft&&draft.revision!==brand.revision
  const invalid=!/^[\p{L}\p{N}]{0,3}$/u.test(value.mark)
  const save=async()=>{
    if(!stale&&!invalid&&await action.run(()=>send(endpoint,{action:'identity',...value}),tr('Стиль оновлено','Стиль обновлён','Brand saved','המיתוג נשמר')))set(undefined)
  }
  const options=[
    ['violet',tr('Лавандовий','Лавандовый','Lavender','לבנדר')],
    ['sky',tr('Блакитний','Голубой','Sky','תכלת')],
    ['mint',tr('М’ятний','Мятный','Mint','מנטה')],
    ['amber',tr('Бурштиновий','Янтарный','Amber','ענבר')],
    ['rose',tr('Рожевий','Розовый','Rose','ורוד')],
  ]
  const services=[
    {name:'Google Workspace',id:'google',to:'profile',href:'/crm?view=profile&pane=links'},
    {name:'Microsoft 365',id:'sharedMail',to:'mail'},
    {name:'Slack',id:'slack',to:'chat',href:chatLink({slack:true})},
    {name:'Telegram',id:'bot',to:'chat',href:chatLink({telegram:true})},
    {name:serverSeat?'ChatGPT · Dot':'ChatGPT · Codex / Claude Code',id:'local-agent',to:'profile'},
    {name:'Apple · iCloud',id:'icloud',to:'calendar'},
    {name:'ClickUp',id:'clickup',to:'plan'},
    {name:'WalletConnect',id:'wallet',to:'wallets'},
    {name:'CRM API',id:'intake',to:'integrations'},
  ].filter(s=>can(s.to))
  const {apps,groups}=productCatalog(pages)
  const flows=productFlows(locale,apps.map(a=>a.id))
  const modules:Record<Product,{icon:typeof Box;details:string}>={
    Workspace:{icon:Layers3,details:tr('План дня, цілі та документи','План дня, цели и документы','Daily plan, goals and documents','תכנון יומי, מטרות ומסמכים')},
    CRM:{icon:Contact,details:c&&can('leads')?
      tr(`Заявки · ${c.leads}  /  Продажі · ${c.sold}`,`Заявки · ${c.leads}  /  Продажи · ${c.sold}`,`${c.leads} ${c.leads===1?'lead':'leads'} · ${c.sold} sold`,`${c.leads} פניות · ${c.sold} מכירות`):tr('Від заявки до продажу','От заявки к продаже','From inquiry to sale','מפנייה למכירה')},
    Tracker:{icon:Activity,details:c&&['campaigns','traffic','insights'].some(can)?
      tr(`Активні кампанії · ${c.campaigns}`,`Активных кампаний · ${c.campaigns}`,`${c.campaigns} active ${c.campaigns===1?'campaign':'campaigns'}`,`${c.campaigns} קמפיינים פעילים`):tr('Трафік і якість заявок','Трафик и качество заявок','Traffic and lead quality','תנועה ואיכות פניות')},
    Finance:{icon:Wallet,details:can('wallets')?tr('Запити, облік і бюджет','Запросы, учёт и бюджет','Requests, accounts and budget','בקשות, חשבונות ותקציב'):pageName('finance')},
    Trading:{icon:ChartCandlestick,details:tr('Навчальний симулятор','Учебный симулятор','Practice simulator','סימולטור לתרגול')},
    Operations:{icon:BriefcaseBusiness,details:tr('Виконання та перевірка робіт','Выполнение и проверка работ','Delivery and review','ביצוע ובקרה')},
    Team:{icon:UsersRound,details:tr('Спілкування й адаптація','Общение и адаптация','Conversations and onboarding','שיחות וקליטה')},
    Core:{icon:Boxes,details:tr('Налаштування й доступ','Настройки и доступ','Settings and access','הגדרות וגישה')},
  }
  const packageText=labels(locale)
  const journal:Record<string,string>={
    ...Object.fromEntries([...selectable,...serviceIds].flatMap(id=>[
      ['bos.install.'+id,tr('Встановлено','Установлено','Installed','הותקן')+' · '+packageText.name(id)],
      ['bos.uninstall.'+id,tr('Видалено з офісу','Удалено из офиса','Removed from office','הוסר מהמשרד')+' · '+packageText.name(id)],
    ])),
    ...Object.fromEntries(Object.entries(links).flatMap(([id,name])=>[
      ['bos.link.save.'+id,tr('Підключення','Подключение','Configured','הוגדר')+' · '+name],
      ['bos.link.remove.'+id,tr('Від’єднання','Отключение','Disconnected','נותק')+' · '+name],
    ])),
    ...Object.fromEntries(Object.entries(kinds(tr)).map(([k,label])=>['bos.finance.'+k,'Finance · '+label])),
    'bos.review.generate':tr('Запит до Codex','Запрос к Codex','Codex requested','בקשה ל־Codex'),
    'bos.review.ready':tr('Правка на розгляді','Правка на рассмотрении','Change ready for review','השינוי ממתין לבדיקה'),
    'bos.review.discard':tr('Правку відхилено','Правка отклонена','Change discarded','השינוי נדחה'),
    'bos.review.requested':tr('Запит на локальну гілку','Запрос на локальную ветку','Local branch requested','בקשה לענף מקומי'),
    'bos.review.saved':tr('Створено гілку Git','Создана ветка Git','Git branch created','נוצר ענף Git'),
    'bos.standards':pageName('resources'),
    'bos.invite.create':tr('Запрошення створено','Приглашение создано','Invitation created','הזמנה נוצרה'),
    'bos.invite.revoke':tr('Запрошення відкликано','Приглашение отозвано','Invitation revoked','הזמנה בוטלה'),
    'bos.invite.join':tr('Учасник приєднався','Участник присоединился','Teammate joined','חבר צוות הצטרף'),
    'bos.invite.activate':tr('Доступ підтверджено','Доступ подтверждён','Access activated','גישה אושרה'),
    'bos.identity':tr('Зміна бренду','Изменение бренда','Brand updated','עדכון מיתוג'),
    'bos.setup':tr('Початок продажів','Начало продаж','Sales setup','הגדרת מכירות'),
    'bos.tracker.create':tr('Створення кампанії','Создание кампании','Campaign created','יצירת קמפיין'),
    'bos.tracker.pause':tr('Пауза кампанії','Пауза кампании','Campaign paused','השהיית קמפיין'),
    'bos.tracker.resume':tr('Запуск кампанії','Запуск кампании','Campaign resumed','חידוש קמפיין'),
  }
  return <>
    <header className="bc-identity">
      <i data-tone={value.tone} className="bc-mark">{value.mark||[...data.company][0]?.toUpperCase()}</i>
      <div><h2 dir="auto">{data.company}</h2><span><LockKeyhole size={14}/>{data.demo?tr('Тестові дані','Тестовые данные','Sample data','נתוני דוגמה'):!serverSeat&&['localhost','127.0.0.1'].includes(location.hostname)?
        tr('Зашифровано на цьому пристрої','Зашифровано на этом устройстве','Encrypted on this device','מוצפן במכשיר זה'):
        tr('Сервер компанії','Сервер компании','Company server','שרת החברה')} · {data.release===surfaceVersion?surfaceEdition:`v${data.release}`}</span></div>
      {can('space')&&<button type="button" className="ym-btn bc-orbit" onClick={()=>open('/crm?view=space&scene=core')} data-bos="core-3d" aria-label="bOS Core 3D"><Box size={16}/>3D</button>}
      {role&&role!=='chat'&&(!serverSeat||owner)&&<button type="button" className="ym-btn" data-bos="development" onClick={()=>open('/crm?view=suite&pane=development')}><Code2 size={16}/>{tr('Розробка','Разработка','Development','פיתוח')}</button>}
      {owner&&localSeat&&<PackageButton updated={refresh}/>}
      {owner&&(serverSeat?<SeatLink/>:<Crew update={refresh}/>)}
      {owner&&<button className="ym-btn" data-bos="visual" onClick={()=>set(draft?undefined:{...brand})}><Palette size={16}/>{tr('Стиль компанії','Стиль компании','Company brand','מיתוג החברה')}</button>}
    </header>
    {draft&&owner&&<form className="bc-config" onSubmit={e=>{e.preventDefault();void save()}}>
      <label>{tr('Монограма','Монограмма','Monogram','ראשי תיבות')}
        <input autoComplete="off" name="mark" aria-invalid={invalid} dir="auto" maxLength={3} value={draft.mark} placeholder={[...data.company][0]?.toUpperCase()} onChange={e=>set({...draft,mark:e.target.value.toUpperCase().slice(0,3)})}/>
      </label>
      <fieldset><legend>{tr('Колір акценту','Цвет акцента','Accent colour','צבע הדגשה')}</legend>
        {options.map(([tone,name])=><button key={tone} type="button" data-tone={tone} aria-label={name} title={name} aria-pressed={tone===draft.tone} onClick={()=>set({...draft,tone})}>{tone===draft.tone&&<Check size={16}/>}</button>)}</fieldset>
      <button className="ym-btn ym-primary" data-bos="brand-save" type="submit" disabled={!!stale||action.busy||invalid}>{ui('Зберегти')}</button>
      <button className="ym-btn" type="button" onClick={()=>set(undefined)}>{ui('Скасувати')}</button>
      {stale&&<p role="alert">{tr('Стиль змінився в іншому вікні. Відкрий налаштування знову.','Стиль изменился. Открой настройки заново.','Brand changed elsewhere. Reopen settings.','יש לפתוח שוב את ההגדרות לאחר שינוי המיתוג.')}</p>}
      {invalid&&<p role="alert">{tr('Введи до трьох літер або цифр.','Введи до трёх букв или цифр.','Use up to three letters or digits.','עד שלוש אותיות או ספרות.')}</p>}
    </form>}
    {action.feedback}
    {owner&&c&&!c.projects&&['projects','leads','campaigns'].some(can)&&<button type="button" className="ym-btn ym-primary" disabled={action.busy} onClick={()=>void action.run(()=>send(endpoint,{action:'prepare',revision:brand.revision}))}><Network size={16}/>{tr('Підготувати CRM та джерела','Подготовить CRM и источники','Set up sales and traffic','הכנת מכירות ומקורות')}</button>}
    <section className="bc-overview" data-product-map>
      <header>
        <h3>{tr('Мій доступ','Мой доступ','My access','הגישה שלי')}</h3>
        <span>{tr('Модулі','Модули','Modules','מודולים')} <b>{groups.length}</b></span>
        <span>{tr('Застосунки','Приложения','Apps','יישומים')} <b>{apps.length}</b></span>
        <span>{tr('Робочі процеси','Рабочие процессы','Workflows','תהליכי עבודה')} <b>{flows.length}</b></span>
      </header>
      <div className="bc-products">{groups.map(({name,list,to})=>{
        const {icon:Icon,details}=modules[name]
        return <article key={name} data-suite={name}>
          <button type="button" onClick={()=>go(to)} title={pageName(to)}>
            <span><Icon size={22}/><ArrowUpRight size={17}/></span>
            <strong dir="ltr">bOS {name}</strong>
            <em>{list.length===1?pageName(to):details||pageName(to)}</em>
          </button>
          <details>
            <summary>{tr('Застосунки','Приложения','Apps','יישומים')} · {list.length} <ChevronDown size={16}/></summary>
            {list.map(p=><button type="button" key={p.id} data-suite-app={p.id} disabled={p.id==='suite'} onClick={()=>go(p.id)}>
              {pageName(p.id)}{p.id==='suite'?<Check size={15}/>:<ArrowUpRight size={14}/>}
            </button>)}
          </details>
        </article>
      })}</div>
    </section>
    {localSeat&&owner&&<ReleaseCheck/>}
    {owner&&can('finance')&&<CoreFinance items={data.finance} open={open}/>}
    <div className="bc-work">
      <section className="bc-pane">
        <h3><ClipboardList size={19}/>{tr('Як працює компанія','Как работает компания','Operating guidelines','נהלי הארגון')}</h3>
        {[
          {to:'resources',icon:FileText,detail:tr(`${data.standards} з 3 · редакція ${data.documentRevision}`,`${data.standards} из 3 · версия ${data.documentRevision}`,`${data.standards} of 3 · revision ${data.documentRevision}`,`${data.standards} מתוך 3 · גרסה ${data.documentRevision}`)},
          {to:'staff',icon:UsersRound,detail:c?tr(`Активні профілі · ${c.members}`,`Активные профили · ${c.members}`,`Active members · ${c.members}`,`חברים פעילים · ${c.members}`):''},
          {to:'access',icon:KeyRound,detail:''},
          {to:'projects',icon:SlidersHorizontal,detail:c?tr(`Групи · ${c.projects}  /  Джерела · ${c.sources}`,`Группы · ${c.projects}  /  Источники · ${c.sources}`,`${c.projects} ${c.projects===1?'desk':'desks'}  /  ${c.sources} ${c.sources===1?'source':'sources'}`,`${c.projects} צוותים · ${c.sources} מקורות`):''},
          {to:'review',icon:ShieldCheck,detail:''},
          {to:'profile',icon:Globe2,detail:''},
        ].map(item=>can(item.to)&&<button className="bc-line" key={item.to} type="button" onClick={()=>go(item.to)}><item.icon size={17}/><span>{pageName(item.to)}{item.detail&&<small>{item.detail}</small>}</span><ChevronRight size={15}/></button>)}
      </section>
      <section className="bc-pane" tabIndex={-1} ref={connections} style={{scrollMarginBlockStart:88}}>
        <h3><Plug size={19}/>{tr('Підключення','Подключения','Connections','חיבורים')}</h3>
        <p>{tr('Для кожного сервісу окремо вибери робочий акаунт і підтвердь дозволи.','Для каждого сервиса выбери рабочий аккаунт и подтверди разрешения.','Choose your work account and approve permissions for each service.','יש לבחור חשבון עבודה ולאשר הרשאות בנפרד לכל שירות.')}</p>
        {owner&&<Connections refresh={refresh} requested={showConnections} clear={clearConnections}/>}
        {services.map(s=><button className="bc-line" type="button" key={s.name} data-connector={s.id} onClick={()=>s.id==='local-agent'?requestFrontier('agents'):s.href?open(s.href):go(s.to)}>
          <span dir="ltr">{s.name}</span>
          <small>{s.id==='local-agent'?tr('Доступ агента','Доступ агента','Agent permissions','הרשאות סוכן'):configs&&s.id in configs?configs[s.id]?tr('Налаштовано на сервері','Настроено на сервере','Server configured','השרת מוגדר'):tr('Потрібне налаштування','Нужна настройка','Setup needed','נדרשת הגדרה'):pageName(s.to)}</small>
          <ChevronRight size={15}/></button>)}
      </section>
    </div>
    <section className="bc-pane bc-log">
      <h3><Workflow size={19}/>{tr('Останні зміни','Последние изменения','Recent changes','שינויים אחרונים')}
        {can('core-audit')&&<button type="button" className="ym-link" onClick={()=>go('core-audit')}>{pageName('core-audit')} <ArrowUpRight size={14}/></button>}
      </h3>
      {data.activity.entries.length?data.activity.entries.slice(0,5).map(item=><div className="bc-line" key={item.id}>
        <i data-state={item.outcome}/><span>{journal[item.operation]??item.operation}<small>{item.actor}</small></span>
        <small>{item.outcome==='ok'?tr('Готово','Готово','Done','בוצע'):item.outcome==='failed'?tr('Помилка','Ошибка','Failed','שגיאה'):tr('Без підтвердження','Нет подтверждения','Unconfirmed','לא אושר')}</small>
        <time dateTime={item.at}>{when.format(new Date(item.at))}</time>
      </div>):<p>{tr('Після першої зміни тут з’явиться запис із часом, автором і результатом.','Здесь появятся время, автор и результат первого изменения.','Your first change will appear here with its author, time and outcome.','השינוי הראשון יוצג כאן עם שם, זמן ותוצאה.')}</p>}
    </section>
  </>
}
