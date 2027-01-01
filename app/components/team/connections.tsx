'use client'
import {useEffect,useRef,useState,type FormEvent} from 'react'
import {ArrowLeft,Check,ChevronRight,ChevronDown,ShieldCheck,AlertCircle,Copy,KeyRound,LockKeyhole,Plug,Search,Settings2,X} from 'lucide-react'
import {RouteCard,type RouteState} from './DestinationCard'
import {Passphrase} from './server-panel'
import {CareBadge,ServerCare} from './server-care'
import {serverSeat,localSeat,serverCare as showCare} from '../../lib/server-seat'
import {words} from '../../lib/journey'
import {useI18n} from '../i18n'
import {State,send,useLoad} from './tools'

import {reading,ProviderScope,type Metric} from './store/receipts'
const path='/api/bos/connectors'
type Field={name:string;label:string;kind:string;optional:boolean}
type Provider={id:string;internal?:boolean;verifiable:boolean;checked?:{at:string;resources:string[];metric?:Metric;prior?:{at:string;metric:Metric}};configured:boolean;fields:Field[];automatic:boolean;callback:string|null}
export type Setup={revision:string;providers:Provider[];destinations?:RouteState[]}
import {links} from '../../lib/connector-names'
export {links}

export function Connections({refresh,requested,clear}:{refresh:()=>void;requested?:boolean;clear?:()=>void}){
  const tr=words(useI18n().locale)
  const [open,set]=useState(false)
  return <>
    <button type="button" className="ym-btn bc-edit-links" data-bos="connectors" onClick={()=>set(true)}>
      <Settings2 size={16}/>{tr('Сервіси компанії','Сервисы компании','Company services','שירותי הארגון')}{showCare&&<CareBadge/>}
    </button>
    {(open||requested)&&<ConnectionEditor close={()=>{set(false);clear?.()}} refresh={refresh}/>}
  </>
}
type Protection={
  server?:boolean;gateway?:boolean;lock?:boolean
  at:number;ok:boolean;storage:boolean;envelopes:boolean;signatures:boolean;hybrid:boolean
  handshake:boolean;policy:boolean;fallback:'allowed'|'blocked'|'unknown'
  valid:boolean;until:number|null;mode:'required'|'preferred'
}
function SelfTest(){
  const {locale}=useI18n(),tr=words(locale)
  const query=useLoad<Protection>('/api/bos/protection')
  const d=query.data
  if(!d||query.error)return <State query={query}/>
  const until=d.until?new Date(d.until).toLocaleDateString(locale,{day:'numeric',month:'short',year:'numeric'}):'—'
  const rows:[boolean,string,string][]=d.server?[
    [!!d.gateway,tr('Вхід і роль','Вход и роль','Identity and role','זהות ותפקיד'),'ChatGPT · HMAC-SHA-256'],
    [d.storage,tr('Сховище компанії','Хранилище компании','Company storage','אחסון החברה'),'Durable Object · SQLite'],
    [d.envelopes,tr('Цілісність файлів і ключів','Целостность файлов и ключей','File and key integrity','שלמות קבצים ומפתחות'),'AES-256-GCM'],
  ]:[
    [d.storage,tr('База даних','База данных','Database','מסד נתונים'),'SQLCipher 4'],
    [d.envelopes,tr('Файли та ключі','Файлы и ключи','File encryption','הצפנת קבצים'),'X-Wing · AES-256-GCM'],
    [d.signatures,tr('Підпис','Подпись','Signatures','חתימה'),'ML-DSA-65'],
    [d.hybrid&&d.handshake,tr('Тест TLS 1.3','Тест TLS 1.3','TLS 1.3 probe','בדיקת TLS 1.3'),'X25519MLKEM768'],
    [d.policy,'X25519',d.fallback==='blocked'?tr('Заблоковано','Заблокировано','Blocked','נחסם'):tr('Дозволено','Разрешено','Allowed','מותר')],
    [d.valid,tr('Сертифікат до','Сертификат до','Certificate expires','תוקף התעודה'),until],
  ]
  return <div className="bl-diagnostics" data-bl="results" data-ok={d.ok}>
    <div className="bl-summary" role={d.ok?'status':'alert'}>
      <strong>{d.ok?tr('Перевірки пройдено','Проверки пройдены','Checks passed','הבדיקות עברו בהצלחה'):
        tr('Потрібна увага адміністратора','Нужна помощь администратора','Administrator attention needed','נדרש טיפול של מנהל המערכת')}</strong>
      <time dateTime={new Date(d.at).toISOString()}>{new Date(d.at).toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit'})}</time>
    </div>
    <dl>{rows.map(([ok,label,value])=><div key={label} data-ok={ok}>
      <dt>{ok?<Check aria-hidden size={15}/>:<AlertCircle aria-hidden size={15}/>}{label}</dt>
      <dd>{ok?<bdi>{value}</bdi>:tr('Збій','Ошибка','Failed','נכשל')}</dd>
    </div>)}</dl>
    {!d.server&&<small>{d.mode==='required'?
      tr('Сервер вимагає гібридного обміну ключами.','Сервер требует гибридного обмена ключами.','The server requires hybrid key exchange.','השרת דורש החלפת מפתחות היברידית.'):
      tr('Сервер надає перевагу гібридному обміну ключами. Старіші пристрої можуть підключатися через X25519 або P-256.',
        'Сервер предпочитает гибридный обмен ключами. Старые устройства могут использовать X25519 или P-256.',
        'The server prefers hybrid key exchange. Older devices can use X25519 or P-256.',
        'השרת מעדיף החלפת מפתחות היברידית. מכשירים ישנים יכולים להשתמש ב־X25519 או ב־P-256.')}</small>}
    <small>{d.server?tr('Перевірено доступ до сховища та шифрування в пам’яті. З’єднання браузера й сторонніх сервісів перевіряються окремо.',
      'Проверены доступ к хранилищу и шифрование в памяти. Соединения браузера и сторонних сервисов проверяются отдельно.',
      'Storage access and in-memory encryption checked. Browser and provider connections require separate checks.',
      'גישה לאחסון והצפנה בזיכרון נבדקו. חיבורי הדפדפן והספקים דורשים בדיקה נפרדת.'):tr('Два тестові з’єднання всередині сервера. Маршрут від браузера та зовнішні сервіси перевіряються окремо.',
      'Два тестовых соединения внутри сервера. Маршрут от браузера и внешние сервисы проверяются отдельно.',
      'Two in-memory server connections. Check the browser path and external services separately.',
      'שני חיבורים פנימיים בשרת. יש לבדוק בנפרד את הנתיב מהדפדפן ואת השירותים החיצוניים.')}</small>
    <button type="button" className="ym-link" data-bl="retest" onClick={query.retry}>{tr('Перевірити ще раз','Повторить проверку','Run again','בדיקה חוזרת')}</button>
  </div>
}
function ServerProtection(){
  const tr=words(useI18n().locale),[show,toggle]=useState(false)
  return <section className="bl-protection">
    <button type="button" data-bl="protection" aria-expanded={show} aria-controls="bl-report" onClick={()=>toggle(!show)}>
      <ShieldCheck size={17}/>{tr('Перевірити захист сервера','Проверить защиту сервера','Check server protection','בדיקת אבטחת השרת')}
      <ChevronDown size={16}/>
    </button>
    <div id="bl-report" hidden={!show}>{show&&<SelfTest/>}</div>
  </section>
}
export function ConnectionEditor({close,refresh,initial}:{close:()=>void;refresh:()=>void;initial?:string}){
  const {locale}=useI18n(),tr=words(locale)
  const query=useLoad<Setup>(path,30000)
  const vault=useLoad<{configured:boolean}>(serverSeat?'/api/bos/step-up':null,60000)
  const dialog=useRef<HTMLDialogElement>(null)
  // This read is authoritative, including after a successful write.
  // A rejected refresh must unmount any form containing an unsaved key.
  const current=query.data
  const [editing,begin]=useState('')
  const [id,select]=useState(''),[filter,search]=useState(''),[status,say]=useState(''),[error,warn]=useState('')
  const [busy,lock]=useState(false),[remove,disconnect]=useState(false),[advanced,more]=useState(false)
  const [copied,mark]=useState(false),pending=useRef(false)
  const settingsChanged=tr('Налаштування змінилися. Вибери сервіс ще раз.','Настройки изменились. Выбери сервис заново.','Settings changed. Select the service again.','ההגדרות השתנו. בחרו שוב בשירות.')
  const provider=editing===current?.revision?current?.providers.find(x=>x.id===id):undefined
  useEffect(()=>{
    if(!current){
      begin('');select('');search('');disconnect(false);more(false);mark(false);say('');warn('')
    }else if(id&&editing!==current.revision){
      begin('');select('');disconnect(false);more(false);mark(false)
      say(settingsChanged)
    }
  },[current,id,editing,settingsChanged])
  useEffect(()=>{
    const el=dialog.current!
    el.showModal()
    const v=window.visualViewport
    const sync=()=>{
      el.style.setProperty('--bl-height',(v?.height??window.innerHeight)+'px')
      el.style.setProperty('--bl-top',(v?.offsetTop??0)+'px')
      const input=document.activeElement
      if(input instanceof HTMLInputElement&&el.contains(input))input.scrollIntoView({block:'nearest'})
    }
    sync()
    v?.addEventListener('resize',sync);v?.addEventListener('scroll',sync)
    return ()=>{v?.removeEventListener('resize',sync);v?.removeEventListener('scroll',sync);el.close()}
  },[])
  useEffect(()=>{const box=dialog.current?.querySelector<HTMLElement>('.bl-body')
    if(box)box.scrollTop=0
    dialog.current?.querySelector<HTMLButtonElement>('.bl-head button')?.focus({preventScroll:true})
  },[id,remove])
  const visit=(next:string)=>{if(pending.current)return
    warn('');say('');disconnect(false);mark(false);more(false);begin(current?.revision??'');select(next)
  }
  const preselected=useRef(false)
  useEffect(()=>{
    if(!current||!initial||preselected.current)return
    preselected.current=true
    if(current.providers.some(p=>p.id===initial))visit(initial)
  },[current,initial])
  const leave=()=>{if(!pending.current)close()}
  const done=tr('Налаштовано','Настроено','Configured','הוגדר')
  const verified=tr('Перевірено','Проверено','Verified','אומת')
  const verify=tr('Перевірити доступ','Проверить доступ','Check access','בדיקת גישה')
  const setup=tr('Налаштувати','Настроить','Set up','הגדרה')
  const add=tr('Додати','Добавить','Add','הוספה')
  const off=tr('Від’єднати','Отключить','Disconnect','ניתוק')
  const cancel=tr('Скасувати','Отмена','Cancel','ביטול')
  const opt=tr('за потреби','по желанию','optional','רשות')
  const back=tr('Назад','Назад','Back','חזרה')
  const auto=id==='clickup'?tr('Імпортувати задачі з підключених списків кожні 5 хвилин','Импортировать задачи из подключённых списков каждые 5 минут','Import tasks from selected lists every 5 minutes','ייבוא משימות מדי חמש דקות'):
    id==='conversions'?tr('Передавати дозволені конверсії в рекламні кабінети','Передавать разрешённые конверсии в рекламные кабинеты','Send eligible conversions to ad accounts','שליחת המרות מורשות לחשבונות הפרסום'):
    tr('Автоматично надсилати події з черги','Автоматически отправлять события из очереди','Automatically send queued events','שליחת אירועים מהתור באופן אוטומטי')
  const agent=tr('Вводь ключі лише тут. Помічник і команда їх не бачать.','Вводи ключи только здесь. Помощник и команда их не видят.','Enter keys here only. They stay out of assistant and team conversations.','הזינו מפתחות רק כאן. הם לא יוצגו בשיחות עם הצוות או העוזר.')
  const failure=tr('Перевір поля та залежності сервісу.','Проверь поля и зависимости сервиса.','Check the fields and service dependencies.','בדקו את השדות וההגדרות הנדרשות.')
  const context:Record<string,string>={
    github:tr('Токен лише для вибраного репозиторію. Достатньо читання метаданих.','Токен только для выбранного репозитория. Достаточно чтения метаданных.','Scope the token to the selected repository. Metadata read access is enough.','נדרשת רק הרשאת קריאה למטא־נתונים במאגר הנבחר.'),
    cloudflare:tr('Вкажи акаунт та хоча б один ресурс для читання. Перевірю доступ до кожного окремо.','Укажи аккаунт и хотя бы один ресурс для чтения. Проверю доступ к каждому.','Enter the account and at least one resource. Each selection is checked with a read request.','בחרו חשבון ולפחות משאב אחד. כל בחירה תיבדק בבקשת קריאה.'),
    dynadot:tr('Вкажи домен і пару ключів REST v2. Перевірю домен без змін DNS.','Укажи домен и пару ключей REST v2. Проверю домен без изменений DNS.','Use your domain and REST v2 credentials. Verification leaves DNS unchanged.','הזינו דומיין ומפתחות REST v2. הבדיקה לא תשנה רשומות DNS.'),
    phone:tr('Потрібен хоча б один маршрут SIP або шлюз WebRTC.','Нужен маршрут SIP или шлюз WebRTC.','Supply a SIP route or a WebRTC gateway.','יש לציין נתיב SIP או שער WebRTC.'),
    conversions:tr('Додай принаймні один список маршрутів. Відправлення за розкладом вимкнене.','Добавь хотя бы один список маршрутов. Отправка по расписанию отключена.','Supply at least one route list. Scheduled delivery is off by default.','נדרשת רשימת יעדים אחת לפחות. השליחה המתוזמנת כבויה כברירת מחדל.'),
    whatsapp:tr('Укажи хоча б один схвалений шаблон.','Укажи хотя бы один одобренный шаблон.','Supply at least one approved template.','נדרשת תבנית מאושרת אחת לפחות.'),
    push:tr('bOS створить ключі на сервері. Після заміни користувачі мають повторно підписатися на сповіщення.','bOS создаст ключи на сервере. После замены нужна повторная подписка.','bOS generates keys on the server. Changing them requires new subscriptions.','המפתחות ייווצרו בשרת. לאחר החלפה יש להירשם מחדש להתראות.'),
    model:tr('Запити надходитимуть до API компанії. Оплата API й підписка ChatGPT окремі.','Запросы пойдут через API компании. Доступ к API оплачивается отдельно от ChatGPT.','Company requests use the API. API billing is separate from ChatGPT subscriptions.','החיוב על ה־API נפרד מהמנוי ל־ChatGPT.'),
    openai:tr('Потрібен виданий компанії OAuth-клієнт. Для особистого Codex скористайся доступом агента.','Нужен OAuth-клиент компании. Личный Codex подключается через доступ агента.','Requires an issued OAuth client. Use Agent permissions for your personal Codex.','נדרש לקוח OAuth מאושר. לחיבור Codex אישי יש לבחור הרשאות סוכן.'),
    clickup:tr('Базовий режим підключає один список. Імпорт запускається окремо.','Базовый режим подключает один список. Импорт включается отдельно.','Start with one list. Import is a separate choice.','אפשר להתחיל ברשימה אחת. הייבוא מופעל בנפרד.'),
    browser:tr('Вкажи повні публічні адреси HTTPS через кому. Лише матеріали, які дозволено показувати у фреймі. Без токенів, параметрів і сторінок входу. Після зміни онови вікно.','Полные публичные адреса HTTPS через запятую. Только материалы для встраивания. Без параметров, токенов и форм входа. Затем обнови окно.','Comma-separated public HTTPS pages approved for framing. Exclude tokens, login pages and query strings. Reload after saving.','דפי HTTPS ציבוריים שמותר להטמיע, מופרדים בפסיקים. בלי טפסי כניסה, אסימונים או פרמטרים. יש לרענן לאחר השמירה.'),
    webhooks:tr('Укажи точні домени через кому. Адреси й типи подій вибираються в інтеграціях CRM.','Укажи точные домены через запятую. Адреса и события выбираются в интеграциях CRM.','Enter exact domains separated by commas. Choose endpoints and events in CRM integrations.','הזינו שמות מארחים מופרדים בפסיקים. בחרו כתובות ואירועים ב־CRM.'),
  }
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!provider||pending.current||!current)return
    const form=event.currentTarget
    const again=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('data-bl')==='verify'
    const values=new FormData(form)
    const fields:Record<string,string>={}
    const sensitive=form.querySelectorAll<HTMLInputElement>('input[type=password]')
    pending.current=true;lock(true);warn('')
    try{
      if(!remove&&!again)for(const field of provider.fields){
        if(field.kind==='json'||field.kind==='pem'){
          if(id==='clickup'&&!advanced){
            fields[field.name]=JSON.stringify({workspaceId:'leadgen-sites-v1',listId:String(values.get('list')),token:String(values.get('token')),
              sync:values.has('BOS_CLICKUP_SYNC')})
            continue
          }
          const f=values.get(field.name)
          if(f instanceof File&&f.size){
            if(f.size>=64000)throw new Error()
            const content=await f.text()
            fields[field.name]=field.kind==='json'?JSON.stringify(JSON.parse(content)):content.trim()
          }
          continue
        }
        const raw=values.get(field.name)
        if(typeof raw==='string'&&raw.trim())fields[field.name]=raw.trim()
      }
      const result=await send<Setup>(path,{id,fields,action:again?'verify':remove?'remove':'save',revision:current.revision,password:values.get('proof')})
      form.reset()
      query.retry();refresh();search('');begin('');select('');disconnect(false)
      const test=result.providers.find(p=>p.id===id)?.checked
      say(links[id]+' · '+(test?verified+' · '+(reading(locale,id,test.metric)||test.resources.join(' · ')):remove?tr('Від’єднано','Отключено','Disconnected','נותק'):tr('Збережено. Перевір роботу в сервісі.','Сохранено. Проверь работу в сервисе.','Saved. Verify access in the service.','נשמר. יש לבדוק גישה לשירות.')))
    }catch(e){
      const code=(e as {status?:number}).status
      if(code===401||code===403||code===409||code===424)query.revalidate()
      warn(code===409?tr('Налаштування змінилися. Закрий діалог і відкрий знову.','Настройки изменились. Открой диалог заново.','Settings changed. Close and reopen this dialog.','ההגדרות השתנו. פתחו מחדש.'):
        code===424?tr('Немає підтвердження від сервісу. Перевір ресурс, права та з’єднання.','Нет подтверждения от сервиса. Проверь ресурс, права и соединение.','Could not verify access. Check the resource, permissions and connection.','לא ניתן לאמת גישה. בדקו את המשאב, ההרשאות והחיבור.'):
        code===403?tr('Перевір пароль власника й доступ.','Проверь пароль владельца и доступ.','Check the owner password and access.','בדקו סיסמה וגישה.'):
        code===429?tr('Забагато спроб. Повтори через 15 хвилин.','Слишком много попыток. Повтори через 15 минут.','Too many attempts. Retry in 15 minutes.','נסיונות רבים מדי. נסו בעוד רבע שעה.'):failure)
    }finally{
      sensitive.forEach(el=>{el.value=''})
      pending.current=false;lock(false)
    }
  }
  const options=current?.providers.filter(p=>links[p.id]?.toLowerCase().includes(filter.trim().toLowerCase()))
  const routes=current?.destinations?.filter(r=>{
    const term=r.mode==='offline'?'':[r.label,r.company,r.campaign,r.language,r.id].filter(Boolean).join(' ')
    return ('aio '+term).toLowerCase().includes(filter.trim().toLowerCase())
  })
  return <dialog ref={dialog} className="bl-modal" aria-labelledby="bl-name" onCancel={e=>{e.preventDefault();leave()}}>
    <div className="bl-head">
      {provider&&<button aria-label={back} type="button" disabled={busy} onClick={()=>visit('')}><ArrowLeft size={19}/></button>}
      <strong id="bl-name">{provider?<bdi>{links[id]}</bdi>:tr('Сервіси компанії','Сервисы компании','Company services','שירותי הארגון')}</strong>
      <button type="button" disabled={busy} aria-label={tr('Закрити','Закрыть','Close','סגירה')} data-bl="close" onClick={leave}><X size={19}/></button>
    </div>
    <div className="bl-body" data-private="true">
      <State query={query}/>
      {current&&!provider&&<>
        <p>{tr('Тут налаштовується доступ компанії. Кожен учасник окремо надає доступ до свого акаунта.','Здесь настраивается доступ компании. Каждый отдельно подключает свой аккаунт.','Configure the company connection here. Each person authorizes their own account.','כאן מגדירים חיבור ארגוני. כל משתתף מאשר גישה לחשבון שלו בנפרד.')}</p>
        {!filter&&showCare&&<ServerCare/>}
        {!filter&&<ServerProtection/>}
        <label className="bl-search"><Search size={16}/><input type="search" value={filter} placeholder={tr('Знайти сервіс','Найти сервис','Find a service','חיפוש שירות')} onChange={e=>search(e.target.value)}/></label>
        {status&&<div className="bl-success" role="status"><Check size={16}/>{status}</div>}
        {routes?.map((r,i)=><RouteCard key={r.mode==='offline'?i:r.id} route={r} jump/>)}
        {options?.map(p=><button type="button" className="bl-row" data-service={p.id} key={p.id} onClick={()=>visit(p.id)}>
          <Plug size={16}/><bdi>{links[p.id]}</bdi>
          <small data-ready={p.verifiable?!!p.checked:p.configured}>{p.checked?reading(locale,p.id,p.checked.metric)||verified:p.configured?done:setup}{p.automatic?' · Auto':''}</small><ChevronRight size={15}/>
        </button>)}
        {!options?.length&&!routes?.length&&<p>{tr('Сервісів не знайдено','Ничего не найдено','No matching services','לא נמצאו שירותים')}</p>}
      </>}
      {current&&provider&&serverSeat&&!vault.data?.configured&&(vault.data?<Passphrase saved={()=>vault.retry()}/>:<State query={vault}/>)}
      {current&&provider&&(!serverSeat||vault.data?.configured)&&<form onSubmit={submit} key={id+remove} autoComplete="off" onInput={()=>warn('')}>
        <p className="bl-info"><LockKeyhole size={16}/>{agent}</p>
        {remove?<p>{tr('Від’єднати цей сервіс для всієї компанії? Історія збережеться.','Отключить этот сервис для всей компании? История сохранится.','Disconnect this service for everyone? History will remain.','לנתק את השירות לכל הארגון? ההיסטוריה תישמר.')}</p>:<>
          {provider.configured&&<p>{tr('Збереження замінить попередні налаштування сервісу.','Новые настройки заменят предыдущие.','Saving replaces the current connection.','השמירה תחליף את החיבור הקיים.')}</p>}
          <ProviderScope id={id} internal={provider.internal}/>
          {provider.checked&&<p className="bl-info" data-service-verified={id}><Check size={16}/><span>{reading(locale,id,provider.checked.metric)||provider.checked.resources.join(' · ')}<br/>{verified} · <time dateTime={provider.checked.at}>{new Date(provider.checked.at).toLocaleString(locale)}</time></span></p>}
          {provider.verifiable&&provider.configured&&<button type="submit" className="ym-btn" data-bl="verify" formNoValidate disabled={busy}>{verify}</button>}
          {context[id]&&<p>{context[id]}</p>}
          {provider.callback&&<div className="bl-return"><span>Redirect URI</span><bdi dir="ltr">{provider.callback}</bdi>
            <button type="button" aria-label={tr('Скопіювати адресу','Скопировать адрес','Copy URL','העתקת כתובת')} onClick={async()=>{try{await navigator.clipboard.writeText(provider.callback!);mark(true)}catch{warn(failure)}}}>
              {copied?<Check size={16}/>:<Copy size={16}/>}</button></div>}
          {id==='clickup'&&<label className="bl-check"><input type="checkbox" checked={advanced} onChange={e=>more(e.target.checked)}/> {tr('Кілька списків через JSON','Несколько списков через JSON','Multiple lists from JSON','מספר רשימות מ־JSON')}</label>}
          {provider.fields.map(f=>f.kind==='flag'?<label className="bl-check" key={f.name}>
            <input type="checkbox" value="enabled" name={f.name}/>{auto}</label>:
            f.kind==='json'&&id==='clickup'&&!advanced?<div className="bl-pair" key={f.name}>
              <label>List ID<input name="list" dir="ltr" required inputMode="numeric" pattern="[1-9][0-9]{0,24}"/></label>
              <label>ClickUp API token<input type="password" name="token" dir="ltr" required autoComplete="off"/></label>
            </div>:
            <label key={f.name} className="bl-field">
              <span>{f.label}{f.optional&&' · '+opt}</span>
              {f.kind==='method'?<select name={f.name} dir="ltr"><option value="">Auto</option>
                <option>client_secret_basic</option><option>client_secret_post</option><option>none</option></select>:
               f.kind==='json'||f.kind==='pem'?<input type="file" name={f.name} accept={f.kind==='json'?'.json,application/json':'.p8,.pem'} required={!f.optional}/>:
               <input name={f.name} type={f.kind==='secret'?'password':f.kind==='contact'?'email':'text'}
                 autoComplete="off" spellCheck={false} dir="ltr" required={!f.optional} maxLength={4096}/>}
            </label>)}
        </>}
        <label className="bl-field bl-proof"><span><KeyRound size={15}/>{serverSeat?tr('Пароль сховища','Пароль хранилища','Vault passphrase','סיסמה לכספת'):tr('Пароль власника bOS','Пароль владельца bOS','bOS owner password','סיסמת הבעלים של bOS')}</span>
          <input type="password" name="proof" dir="ltr" autoComplete="current-password" required maxLength={128}/></label>
        {error&&<div role="alert">{error}</div>}
        <footer>
          <button className="ym-btn ym-primary" data-bl="save" disabled={busy} type="submit">{busy?'…':remove?off:provider.verifiable?tr('Перевірити й зберегти','Проверить и сохранить','Verify and save','אימות ושמירה'):provider.configured?tr('Замінити','Заменить','Replace','החלפה'):add}</button>
          {provider.configured&&<button className="ym-btn" data-bl="toggle" type="button" disabled={busy} onClick={()=>{warn('');disconnect(!remove)}}>{remove?cancel:off}</button>}
        </footer>
      </form>}
    </div>
  </dialog>
}
