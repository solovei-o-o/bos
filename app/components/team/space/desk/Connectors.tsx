import {processorName,computeState} from '../orbit/model-run'
import {viewChunk} from '../view-chunks'
import {Suspense,useEffect,useRef,useState} from 'react'
import {RefreshCw,History,ArrowLeft,Boxes,BrainCircuit,Check,ChartNoAxesCombined,Cloud,CodeXml,Database,Feather,FileKey2,
  GitBranch,Globe2,Hash,Hexagon,KeyRound,LockKeyhole,MessagesSquare,Phone,Plug,Send,ShieldCheck,SquareTerminal,Wallet} from 'lucide-react'
import {agentArea,ReadTime} from '../orbit/AgentStatus'
import {LocalModel} from './LocalModel'
import {AgentSteps} from './AgentSteps'
import {useAccess} from './AgentAccess'
import {clientName,type Control,type Client,type Activity} from '../../../../lib/frontier'
import '../../suite.css'
import {serverCare} from '../../../../lib/server-seat'
import {ServerCare} from '../../server-care'
import {localSeat} from '../../../../lib/server-seat'
import {words} from '../../../../lib/journey'
import {officeStyles} from '../../../auth/office-styles'
import {useI18n} from '../../../i18n'
import {reading} from '../../store/receipts'
import {PackageButton} from '../../store/PackageButton'
import {useLoad} from '../../tools'
import {links,type Setup} from '../../connections'
import {DotChannel} from '../../DotChannel'
import type {ThreadProps} from '../orbit/RoomThread'
import {BrowserTools} from './BrowserTools'
import {Empty,Filter,Heading,matches,Row,SearchBox,Waiting} from './elements'

const OwnerSettings=viewChunk(async()=>({default:(await Promise.all([import('../../connections'),officeStyles(true)]))[0].ConnectionEditor}))
const AgentControls=viewChunk(async()=>({default:(await Promise.all([import('../../frontier'),officeStyles(true)]))[0].LinkAgent}))
const AgentInbox=viewChunk(async()=>({default:(await Promise.all([import('../../frontier'),officeStyles(true)]))[0].AgentInbox}))
import {localClients as clients} from './route'
import {serviceScore,queryOf} from '../../../../lib/discovery'
type Link=typeof clients[number]
type Props={openCore?:()=>void;fleet?:()=>void;review:(i:Activity)=>{open:()=>void}|undefined;mcp:boolean;initialService?:string;thread:ThreadProps;profile:()=>void;agent?:Link;choose:(a?:Link)=>void;showThread:()=>void}
const preferred=['google','github','slack','cloudflare','clickup','sharedMail']
const order=(id:string)=>preferred.includes(id)?preferred.indexOf(id):100
const symbols:Record<string,typeof Phone>={codex:SquareTerminal,hermes:Feather,qwencode:Hexagon,github:GitBranch,monitor:ChartNoAxesCombined,
  slack:Hash,cloudflare:Cloud,model:BrainCircuit,calls:Phone,phone:Phone,telnyx:Phone,openai:KeyRound,clickup:Check,wallet:Wallet,
  sharedMail:Send,whatsapp:MessagesSquare,browser:Globe2,webhooks:CodeXml,dynadot:Globe2,watch:Database,recordings:FileKey2,apple:LockKeyhole}
function SymbolFor({id}:{id:string}){
  if(id==='openclaw')return <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" aria-hidden>
    <path d="M5 30C2 15 13 5 24 3L17 14 29 7C26 20 17 26 7 26M7 26l3-6 7-5"/></svg>
  if(id==='google')return <svg viewBox="0 0 32 32" fill="none" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 22 13 5h6" stroke="#52d599"/><path d="M19 5l10 17-3 5" stroke="#ffbf52"/>
    <path d="M26 27H6l-3-5h26" stroke="#60a7ff"/></svg>
  if(id==='github')return <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M5 10 5 4l6 3a24 24 0 0 1 10 0l6-3v6c6 7 0 16-8 16v4M13 30v-4C5 26-1 17 5 10Zm8 18c-6 2-7-2-9-3"/></svg>
  if(id==='slack')return <svg viewBox="0 0 32 32" strokeWidth="4" strokeLinecap="round" aria-hidden>
    <path d="M4 13h8m0-7V5" stroke="#73ccff"/><path d="M19 4v9m7-1h1" stroke="#69e1ab"/>
    <path d="M28 20h-8m0 7v1" stroke="#ffc46f"/><path d="M13 28v-8m-7 0H5" stroke="#ff659a"/></svg>
  const Icon=symbols[id]??Plug
  return <Icon aria-hidden/>
}
function CloudLink({thread,showThread,profile}:{thread:ThreadProps;showThread:()=>void;profile:()=>void}){
  const {locale}=useI18n(),w=words(locale)
  return <>
    <Heading>ChatGPT · Dot</Heading>
    <div className="wd-cloud">
      <DotChannel state={thread.channel} locale={locale} counter={thread.s.pending} peek={0}/>
      <div><button className="wd-button" onClick={showThread}><MessagesSquare/>{w('Мої треди','Мои треды','My threads','השיחות שלי')}</button>
      {thread.s.user.role==='owner'&&<button className="wd-button" onClick={profile}><Boxes/>{w('Інсталяція для команди','Установка для команды','Team installation','התקנה לצוות')}</button>}</div>
    </div>
  </>
}
const deviceTime=(at:number)=><ReadTime at={at} full/>
function SessionRead({grant}:{grant:Control['grants'][number]}){
  const w=words(useI18n().locale),read=grant.lastRead
  if(read===undefined)return null
  return <small data-session-read={read?.area??'waiting'} aria-live="polite">
    {read?<><Check aria-hidden/><span>{w('Цей сеанс','Этот сеанс','This session','הפעלה זו')} · {agentArea(read.area,w)} · <ReadTime at={read.at} full/></span></>:
      w('Сеанс має дозвіл. Читань ще немає.','Сеанс получил доступ. Чтений пока нет.',
        'This session has access. No reads yet.','להפעלה יש גישה. עדיין אין קריאות.')}
  </small>
}
function ReceiptLine({data,agent,check}:{data:Control;agent?:Link;check:()=>void}){
  const w=words(useI18n().locale)
  const rows=data.reads?.filter(e=>!agent||agent===e.client)??[]
  const last=rows[0]
  if(!last&&!data.grants.some(g=>!agent||agent===g.client))return null
  return <section className="wd-receipt" data-verified-read={last?.client??'none'}>
    <details>
      <summary><History aria-hidden/>
        <span aria-live="polite">{last?<>{w('Останнє читання','Последнее чтение','Last read','קריאה אחרונה')}{' · '}
          <bdi>{clientName[last.client]}</bdi> · {agentArea(last.area,w)} · <ReadTime at={last.at} full/></>:
          w('За 30 днів немає підтверджених читань','За 30 дней нет подтверждённых чтений','No verified reads in 30 days','אין קריאות מאומתות ב-30 הימים האחרונים')}</span>
      </summary>
      <p>{w('Час на цьому пристрої. Сервер підтверджує видачу зведення, а точність відповіді перевіряєш ти. Якщо час не змінився, агент міг використати попередні дані.',
        'Время на этом устройстве. Сервер подтверждает выдачу сводки. Точность ответа проверяешь ты. Если время не изменилось, агент мог использовать прошлые данные.',
        'Times are local to this device. The server confirms a summary was issued. Check the answer separately. An unchanged time can mean the agent reused older data.',
        'הזמן מקומי למכשיר זה. השרת מאשר שתקציר הונפק. בדקו את התשובה בנפרד. אם הזמן לא השתנה, ייתכן שהסוכן השתמש במידע קודם.')}</p>
      {rows.length>1&&<ul>{rows.slice(1).map(e=><li key={e.client+'/'+e.area}><bdi>{clientName[e.client]}</bdi> · {agentArea(e.area,w)} · <ReadTime at={e.at} full/></li>)}</ul>}
      <small>{w('Перевірено','Проверено','Checked','נבדק')} <ReadTime at={data.at}/></small>
    </details>
    <button className="wd-button" onClick={check} aria-label={w('Оновити журнал читань','Обновить журнал чтений','Refresh read history','רענון היסטוריית הקריאות')}><RefreshCw aria-hidden/></button>
  </section>
}

export default function Connectors({openCore,fleet,review,mcp,initialService,thread,profile,agent,choose,showThread}:Props){
  const {locale}=useI18n(),w=words(locale)
  const own=thread.s.user.role==='owner'
  const providers=useLoad<Setup>(!mcp&&own?'/api/bos/connectors':null,30000)
  const control=useAccess()
  const data=control.data
  const launch=fleet?<button className="wd-agents" type="button" aria-haspopup="dialog" data-agent-bay onClick={fleet}>
    <Boxes aria-hidden/>{w('Агенти в 3D','Агенты в 3D','Agents in 3D','סוכנים בתלת־ממד')}</button>:null
  const [filter,set]=useState<'all'|'installed'|'available'>('all'),[term,search]=useState('')
  const [service,edit]=useState<string|undefined>(initialService)
  const [daily,restrict]=useState<Client>()
  const dayOnly=!!(localSeat&&agent&&agent===daily)
  const scope={offline:dayOnly,toggle:(value:boolean)=>restrict(value?agent:undefined)}
  const head=useRef<HTMLHeadingElement>(null)
  useEffect(()=>{if(agent)head.current?.focus()},[agent])
  const installed=w('Підключені','Подключённые','Connected','מחוברים')
  const configured=w('Налаштовано','Настроено','Configured','הוגדר')
  const verified=w('Перевірено','Проверено','Verified','מאומת')
  const act=w('Налаштувати','Настроить','Set up','הגדרה')
  const allowed=(on:boolean)=>filter==='all'||(filter==='installed')===on
  const paired=(id:Client)=>data?.grants.some(g=>g.client===id&&g.expires>data.at)??false
  const q=queryOf(term)
  const care=own&&serverCare&&allowed(true)&&matches('backup backups recovery alerts updates copy restore резервні копії відновлення бекап бекапи сповіщення алерти оновлення сервер резервные копии оповещения обновления восстановление גיבויים התראות עדכונים שחזור',term)
  const agents=clients.filter(id=>allowed(paired(id))&&matches(clientName[id]+' '+id+' MCP stdio agent connector',term))
  const serverName=w('ШІ для тредів','ИИ для тредов','AI for threads','בינה מלאכותית לשיחות')
  const host=own&&localSeat?thread.s.host:undefined
  const processor=host?.processor?processorName(host.processor,w):'bOS Local'
  const computer=host&&allowed(host.model)&&matches(serverName+' '+processor+' bOS Local model локальна модель локальная модель מודל מקומי',term)
  const services=(providers.error?[]:providers.data?.providers??[]).filter(p=>
    allowed(p.configured)&&serviceScore(q,p.id,links[p.id]??p.id)).sort((a,b)=>order(a.id)-order(b.id))
  const invalidate=()=>{control.revalidate();thread.reload()}
  const events=data?.events.filter(e=>!agent||agent===e.client)??[]
  const urgent=events.filter(e=>e.action!=='read'&&!e.decision&&e.at>(data?.at??0)-86400000)
  const inbox=(list:Control['events'],heading:string)=>!!list.length&&data&&<>
    <Heading>{heading}</Heading>
    <div className="ym ya wd-styled"><div className="bf wd-access" data-agent-updates>
      <Suspense fallback={<Waiting/>}>
        <AgentInbox when={deviceTime} data={{...data,events:list}} updated={invalidate}
          resolve={i=>data.areas.includes(i.area)?review(i):undefined}/>
      </Suspense>
    </div></div>
  </>
  if(mcp)return <>
    {openCore&&<button type="button" className="wd-button" data-agent-center onClick={openCore}><BrainCircuit/>{w('Агенти Core','Агенты Core','Core agents','סוכני Core')}</button>}
    {localSeat&&data&&<ReceiptLine key={agent??'all'} data={data} agent={agent} check={control.revalidate}/>}
    {inbox(urgent,w('На перевірку','На проверку','For review','לבדיקה'))}
    {agent&&<><button className="wd-button" onClick={()=>choose()}><ArrowLeft/>{w('Конектори','Коннекторы','Connectors','מחברים')}</button>
      <h2 className="wd-heading" tabIndex={-1} ref={head} data-setup-agent={agent}><SymbolFor id={agent}/>{clientName[agent]}</h2>
      {paired(agent)?<details className="wd-reconnect" key={agent}>
        <summary>{w('Налаштувати інший сеанс','Настроить другой сеанс','Set up another session','הגדרת חיבור נוסף')}</summary>
        <AgentSteps {...scope} client={agent} cloud={!localSeat} kits={thread.s.host?.kits}/>
      </details>:<AgentSteps {...scope} key={agent} client={agent} cloud={!localSeat} kits={thread.s.host?.kits}/>}</>}
    {localSeat?<>{data?<div className="ym ya wd-styled"><div className="bf wd-access"><Suspense fallback={<Waiting/>}>
      {!agent&&<h2 className="wd-sr">{w('Доступ до MCP','Доступ к MCP','MCP access','גישה ל-MCP')}</h2>}
      <AgentControls when={deviceTime} key={dayOnly?agent+'-day':agent??'all'} dayOnly={dayOnly} data={data} client={agent}
        receipt={grant=><SessionRead grant={grant}/>} visit={()=>{profile();return true}} updated={invalidate}/>
      </Suspense></div></div>:<Waiting retry={!!control.error&&control.retry}/>}
      {inbox(events.filter(e=>!urgent.includes(e)),w('Події агентів','События агентов','Agent events','פעילות סוכנים'))}
    </>:<CloudLink thread={thread} profile={profile} showThread={showThread}/>}
    <BrowserTools/>
    {!agent&&<><Heading>{w('Локальні агенти','Локальные агенты','Local agents','סוכנים מקומיים')}{launch}</Heading>
      {clients.map(id=><Row key={id} id={id} title={clientName[id]} icon={<SymbolFor id={id}/>} details="MCP · stdio" click={()=>choose(id)}/>)}</>}
  </>
  return <>
    <div className="wd-tools">
      <Filter items={[[ 'all',w('Усі','Все','All','הכול')],['installed',installed],['available',w('Доступні','Доступные','Available','זמין')]]}
        current={filter} onChange={set}/>
      {own&&localSeat&&<PackageButton className="wd-button" connectors updated={()=>{providers.revalidate();thread.reload()}}/>}
      <SearchBox value={term} change={search} label={w('Знайти конектор','Найти коннектор','Find a connector','חיפוש מחבר')}/>
    </div>
    {care&&<div className="ym ya wd-styled wd-care"><ServerCare/></div>}
    {!!agents.length&&<><Heading>{w('Локальні агенти','Локальные агенты','Local agents','סוכנים מקומיים')}{!term&&filter==='all'&&launch}</Heading>
      {agents.map(id=><Row key={id} id={id} icon={<SymbolFor id={id}/>} title={clientName[id]} details="MCP · stdio" live={paired(id)}
        badge={paired(id)?w('Підключено','Подключено','Connected','מחובר'):localSeat?act:w('Комплект','Комплект','Local kit','ערכה מקומית')} click={()=>choose(id)}/>)}</>}
    {localSeat&&!!control.error&&<Waiting retry={control.retry}/>}
    {!!(services.length||computer)&&<><Heading>{w('Сервіси','Сервисы','Services','שירותים')}</Heading>
      {computer&&<Row id="local-model" title={serverName} details={processor} badge={computeState(host.compute,w)||(host.model?configured:act)} icon={<BrainCircuit/>} click={()=>edit('local-model')}/>}
      {services.map(p=><Row key={p.id} id={p.id} title={links[p.id]??p.id} icon={<SymbolFor id={p.id}/>}
        details={reading(locale,p.id,p.checked?.metric)||undefined} click={()=>edit(p.id)} live={p.configured&&!!p.checked} badge={p.configured?p.checked?verified:configured:undefined}/>)}</>}
    {!localSeat&&allowed(!!thread.channel.result?.linked)&&matches('ChatGPT Dot MCP',term)&&
      <CloudLink thread={thread} profile={profile} showThread={showThread}/>}
    {service==='local-model'&&host&&<LocalModel host={host} reload={thread.reload} exit={()=>edit(undefined)}/>}
    {own&&(!providers.data||!!providers.error)?<Waiting retry={!!providers.error&&providers.retry}/>:!services.length&&!agents.length&&!computer&&!care&&
      (localSeat||!allowed(!!thread.channel.result?.linked)||!matches('ChatGPT Dot MCP',term))&&<Empty clear={()=>{search('');set('all')}}/>}
    {own&&service&&!providers.error&&providers.data?.providers.some(p=>p.id===service)&&<div className="ym ya wd-styled"><Suspense fallback={<Waiting/>}><OwnerSettings initial={service}
      close={()=>{edit(undefined);providers.revalidate()}} refresh={()=>{providers.revalidate();thread.reload()}}/></Suspense></div>}
    {!own&&<p className="wd-help"><ShieldCheck/>{w('Сервіси компанії підключає власник. Доступні тобі інструменти є в застосунках.',
      'Сервисы компании подключает владелец. Свои инструменты смотри в приложениях.',
      'The owner manages company connections. Your available tools are in Apps.',
      'הבעלים מנהל את חיבורי החברה. הכלים שלך נמצאים ביישומים.')}</p>}
  </>
}
