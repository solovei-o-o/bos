import {serverCare} from '../../../../lib/server-seat'
import {CareBadge} from '../../server-care'
import {viewChunk} from '../view-chunks'
import {Suspense,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {ArrowUpRight,Box,ChartNoAxesColumn,CloudOff,MapPin,Grid2X2,
  Layers3,MessageSquare,PanelLeftClose,PanelLeftOpen,Plug,Search,SquarePen,User,UserPlus,LogOut,Languages} from 'lucide-react'
import type {Session} from '../../../leadgen/types'
import {ui} from '../../../i18n/interface'
import {useI18n} from '../../../i18n'
import {activeRuns,runFor,runLabel} from '../orbit/model-run'
import {Upgrade} from '../../../upgrade'
import {surfaceTitle} from '../../../../lib/surface-release'
import {SignOut} from '../../../auth/sign-out'
import {PackageButton} from '../../store/PackageButton'
import {officeStyles} from '../../../auth/office-styles'
import {languages,type Language} from '../../../../lib/journey'
import {words} from '../../../../lib/journey'
import {icon} from '../../commands'
import type {Area} from '../activity'
import {zones} from '../work-log'
import type {Log} from '../orbit/board-data'
import {rankApp} from '../../catalog-names'
import {appQuery} from '../../../../lib/discovery'
import Find from './Find'
import {body,fork,inRoom,privateDrafts,stationKey} from '../orbit/conversations'
import type {Instrument,ShelfTarget} from '../orbit/stations'
import {RoomThread,type ThreadProps} from '../orbit/RoomThread'
import {threadControls} from './thread-controls'
import {PinRail,AppPin,PinNotice} from './AppPins'
import {useCatalog} from './directory'
import {Empty,Filter,Heading,Row,SearchBox,Waiting} from './elements'
import type {Desktop,DeskPage,LocalClient} from './route'
import {Boards,type BoardEvents} from './Boards'
import './webdesk.css'
import {LocalModel} from './LocalModel'
import {FlowButton,FlowOverlay} from './FlowButton'
import {ThreadStart} from './ThreadStart'
import {ThreadProjection,useProjection,type Projector} from './ThreadProjection'

const Invite=viewChunk(async()=>(await Promise.all([import('../../Crew'),officeStyles(true)]))[0])
const Connectors=viewChunk(()=>import('./Connectors'))
type Props=BoardEvents&{canResume:boolean;projector?:Projector;session:Session;scene?:import('./results').Actions['scene'];prepare:(draft:import('./intent').TaskDraft)=>void;log:Log;thread:ThreadProps;active:Desktop;go:(nav?:Desktop)=>void;
  pointTo?:(app:ShelfTarget)=>void;launch:(app:Instrument)=>void;collapsed:boolean;collapse:(v:boolean)=>void;spatial:boolean;offline:boolean}


export default function WebDesk(props:Props){
  const {active,go,session,thread,spatial,collapsed,collapse,offline,log}=props
  const {locale,dir,setLocale}=useI18n(),w=words(locale)
  const [process,showProcess]=useState<{initial?:string;filter?:string}>()
  const [inviting,invite]=useState(false)
  const [setup,showSetup]=useState(false)
  const invitation=w('Запросити в команду','Пригласить в команду','Invite a teammate','הזמנה לצוות')
  const lang=w('Мова','Язык','Language','שפה')
  const {s}=thread,screen=active.page,room=active.room??'dot'
  const projector=props.projector
  const link=useProjection(projector,active)
  const agent=active.client
  const [term,type]=useState(''),[group,filter]=useState<Area|'all'|'pinned'>('all')
  const [alert,warn]=useState(false)
  const frame=useRef<HTMLElement>(null)
  const rooms=zones(s.user.role,w,s.user.rooms)
  const {apps,reload,quick}=useCatalog(session,rooms.map(r=>r.id),s.user.packageTag)
  const pages={
    thread:w('Новий тред','Новый тред','New thread','שיחה חדשה'),search:w('Пошук','Поиск','Search','חיפוש'),
    dashboards:w('Дашборди','Дашборды','Dashboards','לוחות בקרה'),apps:w('Застосунки','Приложения','Apps','יישומים'),
    connectors:w('Конектори','Коннекторы','Connectors','מחברים'),mcp:'MCP'
  }
  const shortcuts={thread:SquarePen,search:Search,dashboards:ChartNoAxesColumn,apps:Grid2X2,connectors:Plug,mcp:Layers3}
  const actions=Object.keys(shortcuts) as DeskPage[]
  const roomName=w('Кімнати','Комнаты','Rooms','חדרים')
  const close=spatial?w('3D-простір','3D-пространство','3D space','מרחב תלת ממד'):w('Карта','Карта','Map','מפה')
  const exit=w('Класичний офіс','Классический офис','Classic office','משרד קלאסי')
  const locked=thread.busy||inviting||setup
  const open=(dest:Desktop)=>{
    if(locked)return
    type('');filter('all');warn(false);go(dest)
  }
  const page=(page:DeskPage)=>{
    if(page==='search'&&screen==='search'){frame.current?.querySelector('input')?.select();return}
    open(page==='search'?{page,origin:active}:page==='thread'?{page,room:active.origin?.room??room,thread:crypto.randomUUID()}:{page})
  }
  const exitSearch=()=>{if(!locked)go(active.origin)}
  const focusApp=(id:string)=>{
    const match=apps?.find(a=>a.page.id===id)
    if(match)props.launch(match)
    else {warn(true);reload()}
  }
  const choose=(client?:LocalClient)=>open({page:client?'mcp':'connectors',client})
  useLayoutEffect(()=>{
    frame.current?.scrollTo(0,0)
    if(screen==='search')frame.current?.querySelector('input')?.focus()
    if(screen==='thread')frame.current?.querySelector('textarea')?.focus({preventScroll:true})
  },[screen,active.thread,room,agent,active.overview,active.board])
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(frame.current?.closest('[hidden],[inert]')||e.defaultPrevented||e.isComposing||e.repeat||locked||document.querySelector('dialog[open]:not(.cw-lens:not(:modal))'))return
      if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&e.code==='KeyK'){
        e.preventDefault();page('search');frame.current?.querySelector('input')?.focus()
      }
      if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&e.code==='KeyJ'){
        e.preventDefault()
        if(screen==='thread')frame.current?.querySelector('textarea')?.focus()
        else open({page:'thread',room:'dot'})
      }
      if(e.key==='Escape'){
        if(document.querySelector('dialog:modal'))return
        if(e.target instanceof HTMLInputElement&&e.target.value)return
        if(screen==='search')exitSearch()
        else if(link?.showing){e.preventDefault();link.close()}
        else if(screen==='dashboards'&&active.origin?.page==='thread')open(active.origin)
        else if(agent)choose(undefined)
        else go()
      }
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  // Recent titles are derived solely from this seat's current private page.
  // Never write a thread id, prompt, event or search term to browser storage.
  const runs=activeRuns(s)
  const glow=(room?:string,thread='')=>{
    const run=runFor(runs,room,thread)
    return run?<i className="wd-light" data-room-job={run.phase} title={runLabel(run.phase,w)} role="img" aria-label={runLabel(run.phase,w)}/>:null
  }
  const recent=new Map<string,{name:string;dest:Desktop}>()
  for(const item of s.briefs){
    if(typeof item.text!=='string')continue
    const base=rooms.find(z=>inRoom(item,stationKey(z.id)))
    if(!base)continue
    const key=stationKey(base.id),hash=fork(item,key)
    if(!hash)continue
    if(!recent.has(hash))recent.set(hash,{name:body(item,key).slice(0,90),dest:{room:key,page:'thread',thread:hash}})
  }
  const saved=privateDrafts(s.user,thread.drafts).filter(t=>t.thread!==active.thread)
  for(const draft of saved)recent.delete(draft.thread)
  const backToReport=active.origin?.page==='dashboards'?active.origin:undefined
  const searchThread=screen==='search'&&active.origin?.page==='thread'&&!active.origin.spatial?active.origin:undefined
  const returnThread=screen==='dashboards'&&active.origin?.page==='thread'?active.origin:undefined
  const chartLabel=link&&!backToReport?(link.showing?close:w('Дашборд поруч','Дашборд рядом','Show a chart alongside','הצגת לוח לצד השיחה')):pages.dashboards
  const matchesRoom=(id:Area)=>rooms.find(r=>r.id===id)?.name??'bOS'
  const search=appQuery(term)
  const options=apps?.filter(({area,page})=>(group==='all'||group===area||group==='pinned'&&quick.shortcuts.some(a=>a.page.id===page.id))&&
    (active.app?active.app===page.id:!!rankApp(search,page,matchesRoom(area),ui(page.name))))
  const source=screen==='thread'&&active.app?apps?.find(a=>a.page.id===active.app&&a.area===room):undefined
  const home=()=>{if(!locked)go()}
  const expand=collapsed?w('Розгорнути панель','Развернуть панель','Expand sidebar','הרחבת הסרגל'):
    w('Згорнути панель','Свернуть панель','Collapse sidebar','כיווץ הסרגל')
  const role={owner:w('Власник','Владелец','Owner','בעלים'),finance:w('Фінанси','Финансы','Finance','כספים'),
    buyer:w('Медіабаєр','Медиабайер','Media buyer','רכש מדיה'),assistant:w('Асистент','Ассистент','Assistant','עוזר')}[s.user.role]
  const classic=()=>{if(!locked)location.assign('/crm')}
  return <section className="wd-shell" dir={dir} data-webdesk={screen} data-panel={link?.showing||undefined} data-mini={collapsed||undefined} aria-label="bOS">
    {screen==='thread'&&<h1 className="wd-sr">{w('Тред','Тред','Thread','שרשור')} · {rooms.find(r=>r.id===room)?.name??'Dot'}</h1>}
    <aside className="wd-rail">
      <header><button type="button" className="wd-logo" onClick={classic} disabled={locked} title={surfaceTitle+' · '+exit}><Box/><strong>bOS{s.host?.company&&<small title={s.host.company} dir="auto">{s.host.company}</small>}</strong><bdi className="wd-sr">{exit}</bdi></button>
        <button type="button" className="wd-collapse" aria-label={expand} title={expand} onClick={()=>collapse(!collapsed)}>
          {collapsed?<PanelLeftOpen/>:<PanelLeftClose/>}
        </button>
      </header>
      <nav className="wd-scroll" aria-label="bOS">
        {actions.map(key=>{
          const Icon=shortcuts[key]
          return <button key={key} type="button" className="wd-nav" data-destination={key} title={pages[key]}
            aria-label={pages[key]} aria-current={key===screen&&key!=='thread'?'page':undefined} onClick={()=>page(key)} disabled={locked}>
            <Icon/><span>{pages[key]}</span>
            {key==='connectors'&&s.user.role==='owner'&&serverCare&&screen!=='connectors'&&<CareBadge/>}
          </button>
        })}
        <PinRail quick={quick} open={props.launch} locked={locked}/>
        <h2>{roomName}</h2>
        {rooms.map(({id,name,Icon})=><button key={id} type="button" className="wd-nav" data-room-link={id}
          aria-label={name} title={name} aria-current={screen==='thread'&&room===id&&!active.thread?'page':undefined}
          onClick={()=>open({page:'thread',room:stationKey(id)})} disabled={locked}>{id==='dot'?<Box/>:<Icon/>}<span>{name}</span>{glow(id)}</button>)}
        {!!saved.length&&<><h2>{w('Чернетки','Черновики','Drafts','טיוטות')}</h2>
          {saved.map(t=><button type="button" className="wd-nav wd-private" key={t.thread} disabled={locked}
            data-draft-thread title={t.title} onClick={()=>open({page:'thread',room:t.room,thread:t.thread})}>
            <SquarePen/><span dir="auto">{t.title}</span>{glow(t.room,t.thread)}</button>)}</>}
        {!!recent.size&&<><h2>{w('Останні треди','Недавние треды','Recent threads','שיחות אחרונות')}</h2>
          {[...recent].slice(0,12).map(([id,t])=><button type="button" key={id} className="wd-nav wd-private" disabled={locked}
            aria-current={screen==='thread'&&active.thread===id?'page':undefined}
            onClick={()=>open(t.dest)} title={t.name}><MessageSquare/><span dir="auto">{t.name}</span>{glow(t.dest.room,id)}</button>)}</>}
      </nav>
      <Upgrade lang={locale} manual blocked={locked}/>
      {s.host&&s.user.role==='owner'&&<div className="wd-invite"><button className="wd-nav" type="button" title={invitation} aria-label={invitation}
        disabled={locked||offline} data-bos="invite" onClick={()=>invite(true)}><UserPlus/><span>{w('Запросити','Пригласить','Invite','הזמנה')}</span></button></div>}
      <footer><button type="button" className="wd-nav" disabled={!apps||locked} title={s.user.name} aria-label={role}
        onClick={()=>focusApp('profile')} data-personal><i><User/></i><span>{role}</span></button>
        <label className="wd-icon wd-language" title={lang}><Languages/><select aria-label={lang} value={locale} onChange={e=>setLocale(e.target.value as Language)}>
          {languages.map(k=><option key={k} value={k}>{{uk:'Українська',en:'English',ru:'Русский',he:'עברית'}[k]}</option>)}
        </select></label>
        <SignOut single className="wd-icon wd-leave"><LogOut/></SignOut>
      </footer>
    </aside>
    {setup&&s.host&&s.user.role==='owner'&&<LocalModel host={s.host} exit={()=>showSetup(false)} reload={thread.reload}/>}
    {inviting&&s.host&&s.user.role==='owner'&&<div className="wd-invite-modal">
      <Suspense fallback={<button className="wd-button" onClick={()=>invite(false)}>{w('Скасувати','Отменить','Cancel','ביטול')}</button>}>
        <div className="ym ya wd-styled"><Invite update={()=>{thread.reload();reload()}} returnToDesk={()=>invite(false)}/></div>
      </Suspense>
    </div>}
    {process&&<FlowOverlay {...process} log={log} session={session} launch={props.launch} updated={thread.reload}
      areas={rooms.map(r=>r.id)} close={()=>showProcess(undefined)}/>}
    <section className="wd-content" ref={frame}>
      {screen!=='thread'?<div className="wd-container">
        <header className="wd-top">
          <h1>{pages[screen]}</h1>
          {returnThread?<button type="button" className="wd-button" data-resume-projection onClick={()=>open(returnThread)}>
            <MessageSquare/>{w('До треду','К треду','Back to thread','חזרה לשרשור')}</button>:
          <button type="button" className="wd-button" onClick={home} data-return-world>
            {spatial?<Box/>:<MapPin/>}{close}</button>}
        </header>
        {offline&&<p className="wd-help" role="alert"><CloudOff/>{w('Зв’язок втрачено','Нет связи','Offline','לא מקוון')}</p>}
        {alert&&<Waiting retry={()=>{warn(false);reload()}}/>}
        {screen==='dashboards'&&<Boards add={()=>props.prepare({title:''})} level={props.scene?()=>props.scene?.('level'):undefined} s={s} log={log} initial={active} task={props.task} contact={props.contact} start={open} discuss={props.discuss} openReport={props.openReport} drill={props.drill}
          spatial={spatial} remember={choice=>go({page:'dashboards',...choice,origin:returnThread})}/>}
        {screen==='search'&&<Find s={s} start={active.query} scope={active.origin??active} apps={apps} exit={exitSearch}
          events={{log,workflow:id=>showProcess({initial:id}),go:next=>open(searchThread&&next.page==='dashboards'?{...next,origin:searchThread}:next),
            chart:spatial?props.openReport:undefined,
            beside:searchThread&&props.canResume?choice=>open({...searchThread,...choice}):undefined,
            scene:props.scene,pointTo:props.pointTo,select:id=>thread.visit(stationKey(id)),contact:props.contact,task:props.task,launch:props.launch,prepare:props.prepare,
            invite:s.host&&s.user.role==='owner'&&!offline?()=>invite(true):undefined}}/>}
        {screen==='apps'&&<>
          <div className="wd-tools">
            <Filter<Area|'all'|'pinned'> items={[[ 'all',w('Усі','Все','All','הכול')],
              ...(quick.shortcuts.length||group==='pinned'?[['pinned' as const,w('Закріплені','Закреплены','Pinned','נעוצים')+' · '+quick.shortcuts.length] as ['pinned',string]]:[]),...rooms.filter(r=>apps?.some(a=>a.area===r.id))
              .map<[Area,string]>(r=>[r.id,r.name])]} current={group} onChange={id=>{if(active.app)go({page:'apps'});filter(id)}}/>
            <SearchBox value={term} change={val=>{if(active.app)go({page:'apps'});type(val)}}
              label={w('Знайти застосунок','Найти приложение','Find an app','חיפוש יישום')}/>
            {s.host&&s.user.role==='owner'&&!offline&&<PackageButton className="wd-button" updated={thread.reload}/>}
            {apps?.some(a=>a.page.id==='plan')&&<FlowButton log={log} session={session} launch={props.launch} updated={thread.reload} areas={rooms.map(r=>r.id)}/>}
          </div>
          <PinNotice quick={quick}/>
          {active.app&&<button type="button" className="wd-button" onClick={()=>open({page:'apps'})}>{w('Усі застосунки','Все приложения','All apps','כל היישומים')}</button>}
          {!apps?<Waiting retry={apps===null&&reload}/>:
            !options?.length?
              <Empty clear={()=>{type('');filter('all')}}/>:rooms.map(({id,name})=>{
                const group=options?.filter(a=>a.area===id)
                if(!group?.length)return null
                return <section key={id}><Heading>{name}<small>{group.length}</small></Heading><div className="wd-app-list">{group.map(a=>{
                  const Icon=icon(a.page.id)
                  return <div key={a.page.id} className="wd-application">
                    <Row id={a.page.id} title={ui(a.page.name)} icon={<Icon/>} click={()=>props.launch(a)}/>
                    <AppPin quick={quick} app={a}/>
                  </div>
                })}</div></section>
              })}
        </>}
        {(screen==='connectors'||screen==='mcp')&&<Suspense fallback={<Waiting/>}>
          <Connectors openCore={!locked&&apps?.some(a=>a.page.id==='agentHub')?()=>focusApp('agentHub'):undefined} fleet={props.scene?()=>props.scene?.('agents'):undefined} key={screen+'/'+(active.service??'')} initialService={active.service} mcp={screen==='mcp'} thread={thread} profile={()=>{
            if(!s.host&&s.user.role==='owner')location.assign('/crm?view=workspace-team')
            else focusApp('profile')
          }} review={item=>{
            const ids=item.action==='tasks'?['plan']:item.action==='callbacks'?['callbacks']:item.action==='sources'?['insights','traffic']:
              item.action==='intake'?['leads','adLeads']:[]
            const app=ids.map(id=>apps?.find(a=>a.page.id===id)).find(Boolean)
            if(app&&!locked)return {open:()=>props.launch(app)}
          }} agent={agent} choose={choose} showThread={()=>open({page:'thread',room:'dot'})}/>
        </Suspense>}
      </div>:<>
        <RoomThread key={room+(active.thread??'')} {...thread} initial={room} branch={active.thread??''} anchor={active.anchor} span={active.span} embedded projection={link}
          start={steps=><ThreadStart {...steps} snapshot={s} room={room}
            setup={s.host&&s.user.role==='owner'?()=>showSetup(true):undefined} level={props.scene?()=>props.scene?.('level'):undefined}
            shown={projector?.board?.[0]} find={()=>page('search')} graph={board=>{
              if(projector){
                projector.change({board,metric:undefined,channel:undefined,angle:undefined})
                projector.scope.sound.cue('link')
              }else open({page:'dashboards',board,origin:active})
            }}/>}
          mcp={()=>open({page:'mcp'})} subtitle={active.thread?recent.get(active.thread)?.name??pages.thread:undefined}
          tools={<>
            <button type="button" className="wd-icon" data-return-report={backToReport?.board} data-project-thread={link&&!backToReport?room:undefined} onClick={()=>{
              if(backToReport||!link)open(backToReport??{page:'dashboards',board:room})
              else if(link.showing)link.close()
              else link.hint('')?.open()
            }} disabled={locked} aria-label={chartLabel} title={chartLabel} aria-pressed={link&&!backToReport?link.showing:undefined}><ChartNoAxesColumn/></button>
            <button type="button" className="wd-icon" data-go-topic onClick={()=>thread.visit(room)} disabled={locked}
              aria-label={close} title={close}><ArrowUpRight/></button>
          </>}
          source={source?{title:ui(source.page.name),open:()=>focusApp(source.page.id)}:undefined}
          {...threadControls({active,open,apps,workflow:q=>showProcess({filter:q}),scene:props.scene,pointTo:props.pointTo,launch:props.launch,s,log,w})} flatReport={!projector}
          onSelect={room=>open({page:'thread',room})}/>
      </>}
    </section>
    {projector&&link?.showing&&<ThreadProjection projector={projector} at={active} link={link} more={open}/>}
  </section>
}
