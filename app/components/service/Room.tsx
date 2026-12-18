import {record} from '../work-activity'
import {ServiceFeed,observed} from './Signal'
import {kyivDay} from '../../lib/team'
import {ClientClock,civil,baseZone,followChoices,FollowZones} from './ClientClock'
import {type ReactNode,useContext,lazy,Suspense,useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {QuickActions} from './QuickActions'
import {Mail,Globe2,LifeBuoy,Blocks,CheckCheck,ChevronRight,ClipboardCheck,Ellipsis,FileText,House,KeyRound,LockKeyhole,LogOut,MessagesSquare,ShieldCheck,Sparkles,UsersRound,ChartCandlestick} from 'lucide-react'
import type {Brand,DeskProps,Detail,Route,Send,Topic} from './types'
import {inDemo,Back,Copy,Loading,Notice,errorMessage,usePolling,useTask,useTerms} from './common'
import {useLive,Controls,Connected} from './Live'
import {Decisions,Assistant} from './Steps'
import Messages from './Messages'
import {careTopics,type CarePage} from './care-model'
import {Incoming} from './Incoming'
import './room.css'

const Documents=lazy(()=>import('./Documents')),Trading=lazy(()=>import('./Trading'))
const tradeSections:Topic[]=['terminal','orders','ledger','portfolio','alerts','watchlist']
const Greeting=lazy(()=>import('./Greeting'))
const CustomURL=lazy(()=>import('./CustomURL'))
const Care=lazy(()=>import('./Care'))
export type Scene={d:Detail;route:Route;open:(target:Route)=>void;propose:(question:string,choices:string[])=>void}
type Props={guide?:(options:Scene)=>ReactNode;send:Send;guest:boolean;expired:()=>void;brand?:(b:Brand)=>void;exit?:()=>void}
type Link={value?:string;url?:string;expires?:number}
// The server gives a content-free wake-up only. Always refresh through
// the regular scoped state request. Keep the timer as a fallback for old
// servers, idle changes, read receipts and proxies that close long waits.
function useConversationChanges(send:Send,after:number|undefined,refresh:()=>void){
  useEffect(()=>{
    if(inDemo||after===undefined)return
    let stopped=false,timer=0,pending:AbortController|undefined
    const watch=async()=>{
      if(stopped||document.hidden||pending)return
      const task=new AbortController()
      pending=task
      let delay=12000
      const timeout=window.setTimeout(()=>task.abort(),22000)
      try{
        const hint=await send<{changed:boolean;retry?:boolean}>('watch',{after},task.signal)
        if(!stopped&&!task.signal.aborted){
          if(hint.changed===true)refresh()
          if(hint.changed===false&&!hint.retry)delay=120
        }
      }catch(e){
        const status=(e as {status?:number})?.status
        if(!stopped&&!task.signal.aborted&&[401,403,404,409].includes(status??0))refresh()
      }finally{
        window.clearTimeout(timeout)
        if(pending===task){
          pending=undefined
          if(!stopped&&!document.hidden)timer=window.setTimeout(watch,delay)
        }
      }
    }
    const stop=()=>{window.clearTimeout(timer);pending?.abort();pending=undefined}
    const visible=()=>{stop();if(!document.hidden)void watch()}
    void watch()
    document.addEventListener('visibilitychange',visible)
    window.addEventListener('pagehide',stop)
    window.addEventListener('pageshow',visible)
    return ()=>{
      stopped=true
      stop()
      document.removeEventListener('visibilitychange',visible)
      window.removeEventListener('pagehide',stop)
      window.removeEventListener('pageshow',visible)
    }
  },[send,after,refresh])
}

type Displayed=Detail&{history?:string}
type Snapshot=Displayed&{sameHistory?:false}|Omit<Displayed,'events'>&{sameHistory:true;history:string}
export default function Room(p:Props){
  const {w}=useTerms()
  // Only the current, mounted room may reuse the on-screen timeline.
  // No persistent client cache. Older servers return the complete state.
  const displayed=useRef<Displayed|undefined>(undefined)
  const read=useCallback(async(signal:AbortSignal):Promise<Displayed>=>{
    const previous=displayed.current
    const view=await p.send<Snapshot>('state',inDemo?{}:{history:previous?.history??''},signal)
    if(!view.sameHistory)return view
    if(previous?.history&&previous.history===view.history&&previous.case.id===view.case.id){
      return {...view,events:previous.events}
    }
    return p.send<Displayed>('state',{},signal)
  },[p.send])
  const {data:d,error,refresh}=usePolling(read,inDemo?1250:5000)
  useLayoutEffect(()=>{displayed.current=d;return()=>{displayed.current=undefined}},[d])
  useConversationChanges(p.send,d&&!d.case.disabled?(d.events.at(-1)?.seq??0):undefined,refresh)
  const {run,warn,loading,error:message}=useTask(p.send,refresh)
  const lost=[401,403,404,409].includes((error as {status?:number})?.status??0)
  const prior=useRef(false)
  const vault=useContext(ServiceFeed)?.drafts
  useEffect(()=>{
    if(d&&p.brand)p.brand(d.brand)
  },[d,p.brand])
  useEffect(()=>{
    if(lost&&!prior.current){vault?.clear();p.expired()}
    prior.current=lost
  },[lost,p.expired,vault])
  if(!d)return error?<Notice message={errorMessage(w,error)} retry={refresh}/>:<Loading/>
  return <>
    <Notice message={error?errorMessage(w,error):message} retry={refresh} dismiss={()=>warn('')}/>
    <Conversation {...p} d={d} run={run} warn={warn} loading={loading} refresh={refresh}/>
  </>
}
function Conversation({guide,d,run,send,warn,loading,guest,exit,refresh}:Props&Omit<DeskProps,'show'>&{refresh:()=>void}){
  const {w,c,title,brief,stages}=useTerms()
  const [route,show]=useState<Route>(()=>{
    if(guest||inDemo)return 'messages'
    const quick=new URLSearchParams(location.search).get('tool')
    if((quick==='greeting'||quick==='browser')&&d.browse)return quick
    if(quick==='care'&&!d.case.disabled)return quick
    if(quick==='documents'||quick==='team'||quick==='decisions')return quick
    return 'messages'
  })
  const [openedBrowser,expose]=useState(route==='browser')
  const [reply,write]=useState({message:'',serial:0})
  const [subject,edit]=useState<{question:string;choices:string[]}>()
  const [slots,plan]=useState<string[]>()
  const [doc,view]=useState<string>()
  const [book,choose]=useState<string>()
  const [symbol,select]=useState<string>()
  const [trade,to]=useState<Topic>('terminal')
  const share=(message:string)=>{write(old=>({message,serial:old.serial+1}));show('messages')}
  const propose=(message:string,choices:string[])=>{edit({question:message,choices});show('decisions')}
  const r=d.case,s=d.self
  useEffect(()=>{
    if(guest||inDemo)return
    let logged=false
    const active=()=>{if(!document.hidden&&!logged){logged=true;record('customer.open',r.id)}}
    active()
    document.addEventListener('visibilitychange',active)
    return ()=>document.removeEventListener('visibilitychange',active)
  },[guest,r.id])
  const focused=tradeSections.includes(route as Topic),available=guest&&d.brand.trading
  const caring=route==='care'||careTopics.includes(route as CarePage)
  const line=useLive({send,guest,trade:d.brand.trading,disabled:!!r.disabled,route:focused?trade:route,warn,refresh})
  const open=(v:Route)=>{
    if(inDemo&&(v==='team'||v==='device'))return
    if(v==='browser'){
      if(!d.browse)return
      expose(true)
    }
    if(tradeSections.includes(v as Topic))to(v as Topic)
    show(v)
  }
  useEffect(()=>{
    const device=()=>show('device')
    window.addEventListener('bos-device',device)
    return ()=>window.removeEventListener('bos-device',device)
  },[])
  useEffect(()=>{
    if(focused&&!available||caring&&(r.disabled||route!=='care'&&!available))show('messages')
  },[available,focused,caring,route,r.disabled])
  useEffect(()=>{
    if(!d.browse&&(route==='browser'||route==='greeting')){expose(false);show('messages')}
  },[d.browse,route])
  const pending=d.documents.filter(o=>o.status==='pending').length
  const actions=Number(!!d.appointment&&!d.appointment.starts)+d.decisions.filter(o=>['review','chosen','changes','proposed'].includes(o.state)).length
  const props={send,run,d,loading,warn,show:open}
  const buttons=[
    ['messages',MessagesSquare,0],['home',House,0],['decisions',ClipboardCheck,actions],['documents',FileText,pending],
    ...(!inDemo&&!r.disabled?[['care',LifeBuoy,d.care?.count??0] as const]:[]),
    ...(available?[['terminal',ChartCandlestick,0] as const]:[]),[guest?'device':'team',guest?KeyRound:UsersRound,0]
  ] as const
  const sideTitle=guest&&inDemo?w('Олег · Forma Studio','Олег · Forma Studio','Oleh · Forma Studio','אולג · Forma Studio'):guest?r.manager??w('Команда підтримки','Команда поддержки','Support team','צוות התמיכה'):r.name
  return <>{guide?.({d,route,open,propose})}<section className="bs-room bs-panel" data-bs="conversation" data-current={route}>
    <header className="bs-conversation" tabIndex={inDemo?undefined:0}>
      <div className="bs-contact"><span className="bs-avatar">{guest&&!r.manager?<MessagesSquare size={18}/>:sideTitle.slice(0,2)}</span><span className="bs-compact">
        <bdi className="bs-line">{sideTitle}</bdi>
        <small className="bs-row">{!guest&&<i className={'bs-dot'+(r.online?' on':'')}/>}
          {!guest&&r.online?w('Онлайн','Онлайн','Online','מחובר'):(stages[r.stage]??r.stage)}
          {r.disabled&&<LockKeyhole size={14}/>}</small></span></div>
      <div className="bs-row bs-quick">
        {!inDemo&&<Controls line={line} guest={guest} off={d.transport==='off'||!!r.disabled}/>}
        <button type="button" data-bs="assistant" aria-label={title.assistant} aria-pressed={route==='assistant'} className="bs-assist" onClick={()=>open(route==='assistant'?'messages':'assistant')}>
          <Sparkles size={16}/><span>{title.assistant}</span></button>
        {!inDemo&&<QuickActions compact target=".bs-conversation" items={[
          {key:'messages',label:title.messages,icon:MessagesSquare,run:()=>open('messages')},
          !!d.browse&&(!guest||!!d.browse.window)&&{key:'browser',label:title.browser,icon:Globe2,run:()=>open('browser')},
          !guest&&!!d.browse&&{key:'greeting',label:title.greeting,icon:Mail,run:()=>open('greeting')},
          !r.disabled&&{key:'care',label:title.care,icon:LifeBuoy,run:()=>open('care')},
          {key:'documents',label:title.documents,icon:FileText,run:()=>open('documents')},
          {key:'decisions',label:title.decisions,icon:ClipboardCheck,run:()=>open('decisions')},
          available&&{key:'accounts',label:title.accounts,icon:ChartCandlestick,run:()=>open('accounts')},
          {key:'assistant',label:title.assistant,icon:Sparkles,run:()=>open('assistant')},
          {key:'access',label:guest?title.device:title.team,icon:KeyRound,run:()=>open(guest?'device':'team')}
        ]}/>}
      </div>
    </header>
    <div className="bs-live-area">
      <Connected line={line} guest={guest} trade={d.brand.trading} show={open}/>
      {route!=='browser'&&!inDemo&&d.browse?.window&&<button type="button" className="bs-line-item" data-bs="browse-notice" onClick={()=>open('browser')}>
        <Globe2 size={16}/><span>Custom URL · {d.browse.window.phase==='invited'?w('Запрошення','Приглашение','Invitation','הזמנה'):d.browse.window.requested?
          w('Передача навігації','Передача навигации','Navigation offered','הצעת ניווט'):w('Спільний перегляд','Совместный просмотр','Shared view','צפייה משותפת')}</span>
        <ChevronRight size={15}/></button>}
      {guest&&d.care?.guide&&<Incoming {...props} message={d.care.guide}/>}
    </div>
    <nav className="bs-tabs bs-switch" aria-label={c.service}>
      {buttons.filter(([id])=>!inDemo||!['device','team'].includes(id)).map(([name,Icon,n])=><button key={name} type="button" data-guide={name} data-bs={name} aria-current={route===name||focused&&name==='terminal'||caring&&name==='care'?'page':undefined}
        className="bs-text" aria-label={name==='terminal'?'bOS Trading':title[name]} onClick={()=>open(name)}><Icon size={16}/>
        <span>{name==='terminal'?'Trading':title[name]}</span><span aria-hidden="true">{name==='terminal'?'Trade':brief[name]}</span>{n>0&&<em>{n}</em>}</button>)}
    </nav>
    <div hidden={route!=='messages'}>
      <Messages {...props} active={route==='messages'} draft={reply} pick={id=>{view(id);open('documents')}}/>
    </div>
    <div hidden={route!=='decisions'} className="bs-pane">
      <Decisions {...props} document={id=>{view(id);open('documents')}} slots={slots} clearTimes={()=>plan(undefined)} initial={subject} clear={()=>edit(undefined)} active={route==='decisions'}/>
    </div>
    {route==='home'&&<div className="bs-pane"><Home {...props}/></div>}
    <div hidden={route!=='assistant'} className="bs-pane">
      <Assistant {...props} prepareTimes={values=>{plan(values);show('decisions')}} active={route==='assistant'} share={share} propose={propose}/>
    </div>
    {route==='device'&&guest&&<div className="bs-pane"><Access {...props} exit={exit}/></div>}
    {route==='team'&&!guest&&<div className="bs-pane"><Team {...props}/></div>}
    {route==='documents'&&<div className="bs-pane"><Suspense fallback={<Loading/>}>
      <Documents {...props} selected={doc} select={view}/>
    </Suspense></div>}
    {route==='greeting'&&!guest&&d.browse&&!inDemo&&<div className="bs-pane"><Suspense fallback={<Loading/>}>
      <Greeting api={send} refresh={refresh} close={()=>open('messages')}/>
    </Suspense></div>}
    {openedBrowser&&d.browse&&!r.disabled&&!inDemo&&<div hidden={route!=='browser'} className="bs-pane"><Suspense fallback={<Loading/>}>
      <CustomURL api={send} side={s.side} refresh={refresh} active={route==='browser'}/>
    </Suspense></div>}
    {caring&&!r.disabled&&!inDemo&&<div className="bs-pane"><Suspense fallback={<Loading/>}>
      <Care {...props} route={route as CarePage} book={book} choose={choose} symbol={symbol} select={select}/>
    </Suspense></div>}
    {available&&focused&&<div className="bs-pane"><Suspense fallback={<Loading/>}>
      <Trading send={send} initial={trade} onSurface={to} onSupport={open} bookId={book} onBook={choose} instrument={symbol} onInstrument={select}/></Suspense></div>}
  </section></>
}

function Home({d,show}:DeskProps){
  const {w,c,title,date,stages}=useTerms()
  const r=d.case
  const pending=d.documents.find(x=>x.status==='pending')
  const decision=d.decisions.find(x=>['chosen','proposed','review','changes'].includes(x.state))
  return <div className="bs-block bs-home">
    <span className="bs-eyebrow">{c.service} · {date(r.created)}</span>
    <h3 dir="auto">{r.title}</h3>
    <div className="bs-pair">
      <div className="bs-inset bs-compact"><small>{w('Відповідальний','Ответственный','Case contact','איש קשר')}</small><bdi>{r.manager||d.brand.company}</bdi></div>
      <div className="bs-inset bs-compact"><small>{w('Стан','Статус','Status','מצב')}</small><b>{stages[r.stage]}</b></div>
    </div>
    <span className="bs-eyebrow">{w('Наступний крок','Следующий шаг','Next step','הצעד הבא')}</span>
    {d.browse&&(!d.browse.window?d.self.side==='staff':true)&&!inDemo&&<button type="button" className="bs-line-item" data-bs="home-browser" onClick={()=>show('browser')}><Globe2 size={17}/><span>Custom URL</span><ChevronRight size={16} className="bs-flip"/></button>}
    {d.care&&!r.disabled&&!inDemo&&<button type="button" className="bs-line-item" data-bs="home-care" onClick={()=>show('care')}><LifeBuoy size={17}/><span>{title.care}{d.care.count?' · '+d.care.count:''}</span><ChevronRight size={16} className="bs-flip"/></button>}
    {decision&&<button className="bs-line-item" type="button" onClick={()=>show('decisions')}><ClipboardCheck size={17}/><span>{decision.question}</span><ChevronRight size={16} className="bs-flip"/></button>}
    {pending&&<button className="bs-line-item" type="button" onClick={()=>show('documents')}><FileText size={17}/><span>{pending.title}</span><ChevronRight size={16} className="bs-flip"/></button>}
    <button type="button" onClick={()=>show('assistant')} className="bs-line-item"><Sparkles size={17}/><span>{title.assistant}</span><ChevronRight size={16} className="bs-flip"/></button>
    {!inDemo&&d.self.side==='client'&&!d.self.hasKey&&<button type="button" onClick={()=>show('device')}><KeyRound size={16}/>{w('Зберегти доступ для наступного входу','Сохранить доступ на будущее','Save access for your next visit','שמירת גישה לפעם הבאה')}</button>}
    <button type="button" onClick={()=>show('messages')} className="bs-primary">{title.messages}</button>
  </div>
}
function Access({d,run,loading,exit}:DeskProps&{exit?:()=>void}){
  const {c,w,title}=useTerms()
  const guest=d.self.side==='client'
  const [key,set]=useState<Link>()
  const [confirm,ask]=useState<'invite'|'recovery'|'access'|'exit'>()
  const generate=async()=>{
    if(!confirm)return
    if(confirm==='exit'){exit?.();return}
    if(confirm==='access'){
      await run('access',{revision:d.case.revision,disabled:!d.case.disabled})
      set(undefined)
    }else set(await run<Link>(confirm))
    ask(undefined)
  }
  useEffect(()=>{
    if(!key)return
    const timer=setTimeout(()=>set(undefined),120000)
    return ()=>clearTimeout(timer)
  },[key])
  return <div className="bs-block">
    <div className="bs-row"><KeyRound size={17}/><b>{guest?title.device:w('Доступ клієнта','Доступ клиента','Client access','גישת הלקוח')}</b></div>
    {key?<div className="bs-inset bs-compact">
      <b>{key.value?w('Збережи ключ у менеджері паролів','Сохрани ключ в менеджере паролей','Save this key in a password manager','שמירת המפתח במנהל סיסמאות'):w('Одноразове посилання','Одноразовая ссылка','Single-use link','קישור חד פעמי')}</b>
      <Copy secret={!!key.value} value={key.value||key.url||''}/>
      <small>{key.value?w('Для входу відкрий /client. Через дві хвилини ключ зникне з екрана.','Для входа открой /client. Ключ исчезнет с экрана через две минуты.','Return via /client. The key leaves this screen in two minutes.','לכניסה יש לפתוח את /client. המפתח ייעלם תוך שתי דקות.'):
        w('Посилання діє 15 хвилин. Передай лише одержувачу.','Действует 15 минут. Только для получателя.','Valid for 15 minutes. Share only with the recipient.','תקף למשך 15 דקות. מיועד לנמען בלבד.')}</small>
      <button type="button" onClick={()=>set(undefined)}>{c.ok}</button>
    </div>:confirm?<div className="bs-inset bs-compact">
      <p>{confirm==='exit'?(d.self.hasKey?w('Завершити цей сеанс?','Завершить сеанс?','End this session?','לצאת מהחיבור הנוכחי?'):w('Без ключа чи другого пристрою повернутися не вдасться. Вийти?','Без ключа или второго устройства войти снова не получится. Выйти?','Without a key or a second device you cannot return. Sign out?','בלי מפתח או מכשיר נוסף לא ניתן יהיה לחזור. לצאת?')):
        confirm==='recovery'?w('Попередній ключ і сеанси на інших пристроях втратять чинність.','Старый ключ и другие сеансы будут отозваны.','The old key and other device sessions will stop working.','המפתח הקודם וההפעלות במכשירים האחרים יבוטלו.'):
        confirm==='invite'?w('Посилання відкриває всю спільну історію. Перевір одержувача перед передачею.','Ссылка откроет общую историю. Проверь получателя.','The link opens shared history. Verify the recipient first.','הקישור פותח את ההיסטוריה המשותפת. יש לבדוק את הנמען.'):
        w('Усі активні сеанси клієнта завершаться.','Все активные сеансы клиента завершатся.','All active client sessions will end.','כל החיבורים הפעילים של הלקוח יסתיימו.')}</p>
      <div className="bs-row"><button type="button" onClick={()=>ask(undefined)}>{c.cancel}</button><button type="button" className="bs-primary" disabled={loading} data-bs="confirm-access" onClick={()=>void generate()}>{c.next}</button></div>
    </div>:<>
      {guest&&<div className="bs-hint">{w('Сеанс діє 12 годин. Створи особистий ключ, щоб повернутися пізніше. Зберігай його як пароль.','Сеанс действует 12 часов. Создай ключ для повторного входа и храни как пароль.','Sessions last 12 hours. Create a personal key to return later and store it like a password.','ההפעלה תקפה ל־12 שעות. יש ליצור מפתח לחזרה ולשמור אותו כמו סיסמה.')}</div>}
      <div className="bs-row">
        {guest&&<button type="button" className="bs-primary" data-bs="recovery" onClick={()=>ask('recovery')}><ShieldCheck size={16}/>{d.self.hasKey?w('Замінити ключ','Сменить ключ','Replace key','החלפת מפתח'):w('Створити ключ','Создать ключ','Create a key','יצירת מפתח')}</button>}
        {d.self.canInvite&&!d.case.disabled&&<button type="button" data-bs="invite" onClick={()=>ask('invite')}>{guest?w('Другий пристрій','Другое устройство','Another device','מכשיר נוסף'):w('Запросити клієнта','Пригласить клиента','Invite client','הזמנת לקוח')}</button>}
        {!guest&&!d.self.canInvite&&<small className="bs-good bs-row"><CheckCheck size={15}/>{w('Клієнт керує входом','Клиент управляет входом','Client controls sign-in','הלקוח שולט בכניסה')}</small>}
        {d.self.canDisable&&<button type="button" className="bs-alert" onClick={()=>ask('access')}>{d.case.disabled?w('Відновити вхід','Возобновить вход','Enable sign-in','הפעלת גישה'):w('Призупинити вхід','Приостановить вход','Pause sign-in','השהיית גישה')}</button>}
        {guest&&<button type="button" data-bs="logout" className="bs-text" onClick={()=>ask('exit')}><LogOut size={15}/>{w('Вийти','Выйти','Sign out','יציאה')}</button>}
      </div>
    </>}
  </div>
}
function Team(p:DeskProps){
  const {d,run,loading}=p,r=d.case
  const {stages,w,c,date}=useTerms()
  const feed=useContext(ServiceFeed)
  const [badTime,mark]=useState(false)
  const [text,note]=useState('')
  const [manager,pick]=useState<string>()
  const [changes,update]=useState<{stage:string;nextStep:string;due:string;revision?:number}>()
  const f=r.followAt?new Date(r.followAt):null
  const [zone,setZone]=useState(baseZone)
  const [instant,pickInstant]=useState<string>()
  const base={stage:r.stage,nextStep:r.nextStep??'',revision:r.revision,due:f?civil(f,zone):''}
  const v=changes||base
  const choices=followChoices(v.due,zone,r.followAt)
  const at=choices.length===1?choices[0]:instant&&choices.includes(instant)?instant:undefined
  const change=(next:string)=>{
    if(next===zone)return
    if(changes&&v.due&&!at){mark(true);return}
    if(changes&&at)update({...v,due:civil(new Date(at),next)})
    mark(false);pickInstant(undefined);setZone(next)
  }
  const notes=d.events.filter(e=>e.kind==='note').reverse()
  return <div className="bs-block">
    <span className="bs-eyebrow"><LockKeyhole size={14}/>{c.team} · {r.desk} / {r.source}</span>
    <Access {...p}/>
    {r.lead&&d.clock&&<ClientClock lead={r.lead} clock={d.clock} run={run} loading={loading}/>}
    {d.self.canAssign&&<div className="bs-row">
      <label style={{flex:'1 0 50%'}}>{w('Відповідальний','Ответственный','Assigned to','אחראי')}
        <select data-bs="assignee" value={manager??r.managerId??''} onChange={e=>pick(e.target.value)}>
          <option value="">{w('Загальна черга','Общая очередь','Shared queue','תור משותף')}</option>
          {d.self.managers?.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
        </select></label>
      <button type="button" disabled={loading||manager===undefined||manager===(r.managerId??'')} onClick={async()=>{if(await run('assign',{manager:manager||null,leadRevision:r.leadRevision}))pick(undefined)}}>{c.save}</button>
    </div>}
    <form className="bs-block bs-inset" onSubmit={async e=>{
      e.preventDefault()
      if(v.due&&!at){mark(true);return}
      const followAt=at??null
      if(await run('track',{revision:v.revision,stage:v.stage,followAt,nextStep:v.nextStep.trim()})){update(undefined);observed()}
    }}>
      <div className="bs-pair">
        <label>{w('Етап підтримки','Этап поддержки','Service stage','שלב שירות')}
          <select value={v.stage} onChange={e=>update({...v,stage:e.target.value})}>{Object.entries(stages).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>
        <label>{w('Наступний контакт','Следующий контакт','Next follow-up','מועד המעקב')} · <bdi>{zone===baseZone?w('Київ','Киев','Kyiv','קייב'):zone.split('/').at(-1)?.replaceAll('_',' ')}</bdi><input data-bs="follow-at" type="datetime-local" min="2000-01-01T00:00" max="2100-12-31T23:59" value={v.due} onChange={e=>{mark(false);pickInstant(undefined);update({...v,due:e.target.value})}}/></label></div>
      <FollowZones value={v.due} zone={zone} clock={d.clock} choices={choices} picked={at} choose={s=>{mark(false);pickInstant(s)}} change={change}/>
      <label>{w('Що зробити далі','Следующий шаг','Next action','הפעולה הבאה')}<input data-bs="next-step" value={v.nextStep} maxLength={300} onChange={e=>update({...v,nextStep:e.target.value})}/></label>
      {badTime&&<small role="alert">{w('Перевір час з урахуванням переведення годинника.','Проверь время с учётом перевода часов.','Choose a valid time after the clock change.','בחרו שעה תקינה לאחר שינוי השעון.')}</small>}
      {v.due&&!['resolved','closed'].includes(v.stage)&&!r.disabled&&<small>{w('Внутрішнє нагадування в bOS. Клієнт не отримає запрошення.','Внутреннее напоминание bOS. Клиент не получит приглашение.','Internal bOS reminder. No invitation goes to the customer.','תזכורת פנימית בלבד. לא תישלח הזמנה ללקוח.')}</small>}
      <div className="bs-row"><button data-bs="follow-save" type="submit" disabled={!changes||v.revision!==r.revision||loading}>{c.save}</button>
      {changes&&<button type="button" onClick={()=>{mark(false);update(undefined)}}>{c.cancel}</button>}
      {!changes&&f&&feed&&!r.disabled&&!['resolved','closed'].includes(r.stage)&&
        <button data-bs="follow-calendar" type="button" onClick={()=>feed.open('/crm?view=calendar&day='+kyivDay(f))}>
          {w('У календарі','В календаре','Open in calendar','פתיחה ביומן')}<ChevronRight size={14}/></button>}</div>
    </form>
    <form className="bs-compact" onSubmit={async e=>{e.preventDefault();if(await run('note',{text:text.trim()}))note('')}}>
      <label>{w('Нотатка команді','Заметка команде','Team note','הערה לצוות')}
        <textarea value={text} onChange={e=>note(e.target.value)} maxLength={3000} data-bs="note"/></label>
      <button type="submit" data-bs="team-note" disabled={loading||!text.trim()}>{c.save}</button>
    </form>
    {notes.map(e=><div key={e.seq} className="bs-inset bs-compact"><small>{e.label} · {date(e.at)}</small><p className="bs-pre">{e.body.text}</p></div>)}
  </div>
}
