'use client'
import {logPage} from '../work-activity'
import {lazy,Suspense,useEffect,useEffectEvent,useMemo,useRef,useState,type MouseEvent} from 'react'
import {Bell,BellOff,ChevronDown,Ellipsis,LogOut,PanelLeftClose,PanelLeftOpen,Pin,PinOff,Plus,
  RefreshCw,Search,Settings2,SlidersHorizontal,X} from 'lucide-react'
import {useConversationViewport} from './visual-viewport'
import {Upgrade} from '../upgrade'
import {surfaceTitle} from '../../lib/surface-release'
import {WorkspacePortal,CompactSpace} from './WorkspacePortal'
import {Box,LayoutGrid,Lightbulb} from 'lucide-react'
import {words} from '../../lib/journey'
import type {BrandInfo} from './identity'
import './suite.css'
import {Sections} from './sections'
import {Control} from './control'
import {closeMessenger,Messenger} from './messenger'
import {serverSeat,localSeat,showSidecar,officeMail} from '../../lib/server-seat'
import {ServerStart} from './server-start'
import {Sidecar} from './server-panel'
import {MessengerState,openMessenger,useMessenger,useThreadDraft} from './messenger-state'
import {messageRequest} from '../../lib/message-request'
import {sessionTarget} from '../../lib/session-target'
import {readDraft} from '../../lib/native-drafts'
import {localEditor} from '../../lib/private-route'
import {layoutRequest} from '../../lib/workspace-agent'
import {prepare} from '../../lib/prepared'
import {jobLabel} from '../../lib/server-seat'
import {t} from './astra-text'
import {PrivateDraft} from './private-draft'
import {GuideProvider} from './guide-context'
import {Arrival} from './arrival'
import {GuideBar} from './guide'
import {ownerActions as founderActions} from '../../lib/owner-actions'
import {showMe} from './orbit-actions'
import {RoamingPilot} from './orbit'
import {AstraProvider,FocusChip,PilotBadge,talkPath,useAstra} from './companion'
import {roomNames,kyivDay} from '../../lib/team'
import {wakePins,watchPins} from './pin-updates'
import {destinations,favorites,officeFavorites,groups,groupLabels,resolvePage,canonicalWorkspaceUrl,launchers,canMonitor,menuPages,type Page} from '../../lib/team-navigation'
import {CommsIndicators,useCommsCounts} from '../comms/indicators'
import {AppearanceSettings} from '../display/appearance-settings'
import {SignOut} from '../auth/sign-out'
import {useI18n,localeFormat,type Locale} from '../i18n'
import {ui} from '../i18n/interface'
import {DeviceFeedback,Notices,quiet,useFeedback} from './feedback'
import {AlertBell,type AlertControls,type AlertSignal} from './alerts'
import {GarageInbox,inboxWords} from '../manager/garage-inbox'
import {CallDesk} from '../leadgen/call-window'
import {WorkMenu} from '../work-menu/menu'
import {MessengerClock} from './chat/clock'
import {DotAssignmentsProvider} from '../dot/assignments-state'
import type {Session} from '../leadgen/types'
import {requestFrontier} from '../../lib/frontier'
import {FrontierLauncher} from './frontier-launcher'
import {canNavigate,clockText,refresh,send,State,team,useAction,useLoad,type Desk} from './tools'
import {Brand,Language} from './identity'
import {useConversationDrafts} from '../service/conversation-drafts'
import {ServiceFeed,ServiceRing,useService} from '../service/Signal'
import {WorkspacePages} from './panel'
import {Overview,Planner} from './planner'
import {Commands,createActions,icon,type CommandMode} from './commands'
import './workspace.css'
import {ReplicaControl} from './replica'
import {documentSource,recordUrl} from '../../lib/record-source'
import {RecordError,RecordsMenu,recordPage,type OtherRecords} from './record-source'
import './unified.css'
import './feedback.css'
import './astra.css'
import './workday.css'
import './guide.css'
import './sections.css'
import './portal.css'
import './cloud-skin.css'

const OutsidePanel=lazy(()=>import('./private/Outside'))
const Locker=lazy(()=>import('./private/Locker'))
const Consultations=lazy(()=>import('../manager/consultations'))
const OwnerDesk=lazy(()=>import('./owner'))
const AgentHub=lazy(()=>import('./agents/AgentHub'))
const AccessMap=lazy(()=>import('./identity/AccessMap'))
const Enterprise=lazy(()=>import('./enterprise/Enterprise'))
const Studio=lazy(()=>import('./funnels/Studio'))
const Profile=lazy(()=>import('./profile'))
const Arena=lazy(()=>import('./arena'))
const StaffPanel=lazy(()=>import('../leadgen/staff-workspace'))
const Chat=lazy(()=>import('./chat'))
const FlexCard=lazy(()=>import('./flexcard'))
const FinanceReader=lazy(()=>import('./ledger/FinanceReader'))
const Finance=lazy(()=>import('./finance'))
const WorkspaceOverview=lazy(()=>import('./WorkspaceOverview'))
const ServerLab=lazy(()=>import('./ServerLab'))
const GoogleDocs=lazy(()=>import('./google-docs'))
const Calendar=lazy(()=>import('./calendar'))
const Acceptance=lazy(()=>import('./acceptance'))
const Collaboration=lazy(()=>import('../service/Staff'))
const Space=lazy(()=>import('./space'))
const Suite=lazy(()=>import('./suite'))
const Resources=lazy(()=>import('./resources'))
const CompanyMail=lazy(()=>import('./CompanyMail'))
const Communications=lazy(()=>import('./communications'))

type Prefs=NonNullable<Desk['preferences']>
const taskContext:Record<string,string>={
  overview:'today',plan:'planning',calendar:'planning',chat:'messenger',mail:'mail',
}
const calendarLabel=(locale:Locale)=>new Intl.DateTimeFormat(localeFormat(locale),{timeZone:'Europe/Kyiv',weekday:'long',day:'numeric',month:'long'}).format(new Date())
const readUrl=()=>new URL(location.href)
function scopeLink(href:string,remembered?:URL){
  const url=new URL(href,location.origin)
  if(url.pathname==='/buyer'&&url.searchParams.has('resetSource')){
    url.searchParams.delete('resetSource')
    return url
  }
  if(url.pathname==='/buyer'&&url.searchParams.get('view')!=='channels'&&!['buyerId','channel','personal'].some(k=>url.searchParams.has(k))){
    const active=readUrl()
    const original=active.pathname==='/buyer'&&active.searchParams.get('view')!=='channels'?active:remembered
    if(original?.pathname==='/buyer')for(const k of ['buyerId','channel','personal']){
      const selected=original.searchParams.get(k)
      if(selected)url.searchParams.set(k,selected)
    }
  }
  return url
}
type Terminal={sharedRewards?:boolean;alerts?:'list'|'settings';close:(target:'thread'|'room'|'mcp')=>void;label:(name:string,page:Page)=>void}
export default function TeamWorkspace({session,terminal}:{session:Session;terminal?:Terminal}){
  const role=session.appRole!
  const desk=useLoad<Desk>(team+'desk',10000)
  const d=desk.data
  const reloadDesk=desk.retry
  useEffect(()=>watchPins(desk.revalidate),[desk.revalidate])
  useEffect(()=>{
    try{sessionStorage.removeItem('ym.signin.attempt')}catch{}
    window.addEventListener('office:comms-updated',reloadDesk)
    return ()=>window.removeEventListener('office:comms-updated',reloadDesk)
  },[reloadDesk])
  useEffect(()=>{
    if(d&&d.role!==role)window.location.replace('/crm')
  },[d,role])
  if(!d||d.role!==role)return serverSeat&&!desk.error?<ServerStart/>:<main className="ym ym-loading-page"><State query={desk}/><SignOut/></main>
  return <CallDesk sharedNotes={role==='manager'} scope={session.tenantId+'/'+session.userId+(session.replica?'/'+(documentSource()??session.replica):'')}
    telnyxEnabled={['owner','admin','manager'].includes(role)}
    telnyxDial={role==='manager'&&!session.capabilities?.includes('shift.read')}>
    <DotAssignmentsProvider enabled={!!session.chatgptLinked}>
      <DeviceFeedback key={session.tenantId+'/'+session.userId}>
        <MessengerClock device={!!terminal}><CommsIndicators>
          <AstraProvider key={d.key} member={d.key} sharedRewards={terminal?.sharedRewards} linked={!!session.chatgptLinked}>
            <GuideProvider key={[d.key,d.department,d.role,d.position,d.grant].join('/')}><MessengerState events={d.chatEvents}><Arrival enabled={!!d.frontierStatus} reviews={d.frontierStatus?.count??0}><EmployeeDesk session={session} terminal={terminal} desk={d} at={desk.at!} failed={!!desk.error}/></Arrival></MessengerState></GuideProvider>
          </AstraProvider>
        </CommsIndicators></MessengerClock>
      </DeviceFeedback>
    </DotAssignmentsProvider>
  </CallDesk>
}

// Compact Cosmo uses a real dialog over the current workspace. It can
// yield to a native shortcut without discarding the seat's composer draft.
// Never dismiss a work form, nested prompt, active recording or message edit.
function nativeBlocked(frontier=false){
  for(const layer of document.querySelectorAll('dialog[open],[aria-modal=true]')){
    if(layer.matches('dialog.ym-messenger-window')){
      if(layer.querySelector('[data-recording=true],.im-preview,.im-staged,.im-alert,.aj-typing,[aria-busy=true]'))return true
      // Third-party composers can hold unsaved edits outside MessengerState.
      if(layer.querySelector('.bt-telegram input[type=password]'))return true
      for(const input of layer.querySelectorAll<HTMLTextAreaElement>('.bt-telegram textarea,.bs-slack textarea')){
        if(input.value||input.disabled)return true
      }
      continue
    }
    if(frontier&&layer.matches('dialog.ym-modal:has(>.bf)'))continue
    return true
  }
  return false
}

function EmployeeDesk({session,desk:d,at,failed,terminal}:{terminal?:Terminal;session:Session;desk:Desk;at:number;failed:boolean}){
  const {device,cue,notify}=useFeedback()
  const [embeddedChat]=useState(()=>{
    try{return sessionStorage.getItem('astra.panel.chat')==='1'}catch{return false}
  })
  useEffect(()=>{
    const failed=()=>notify(t('imMissing'),'error')
    window.addEventListener('ym:download-error',failed)
    return ()=>window.removeEventListener('ym:download-error',failed)
  },[notify])
  const {query:{retry:refreshCompanion,data:companion}}=useAstra()
  const counts=useCommsCounts()
  const {prepare:clearPrepared,planLayout,compose:writeMessage}=useMessenger()
  const studioBrief=useThreadDraft('studio-brief')
  const {locale,dir,setLocale}=useI18n()
  const action=useAction()
  const {buyer,wallets,owner,tracker,garageInbox}=d
  const brand=useLoad<BrandInfo>('/api/bos/core?identity',60000).data
  const companyTitle=brand?.company??'bOS'
  const channels=d.buying.join(','),review=!!d.reviewScope
  const pages=useMemo(()=>destinations(session,{installed:d.installed,buyer,wallets,owner,tracker,review,garageInbox,buying:channels?channels.split(','):[]}),
    [session,d.installed,buyer,wallets,owner,tracker,channels,review,garageInbox])
  const canonical=useMemo(()=>(url:URL)=>canonicalWorkspaceUrl(url,pages),[pages])
  const [url,setUrl]=useState(()=>canonical(readUrl()))
  // Pass the intended audience directly to the installer for this navigation.
  // Never store membership IDs in URLs, local storage or browser history.
  const [audience,prepareAgents]=useState<import('../../lib/agents/catalog').AgentAudience>()
  const live=serverSeat&&url.searchParams.get('companion')==='codex'?/^#bos-live=([a-f0-9]{32})$/.exec(url.hash)?.[1]:undefined
  const records=useLoad<OtherRecords>(session.replica?team+'records':null,120000)
  const source=session.replica&&(documentSource()??session.replica)
  const away=!!source&&source!==session.replica
  const linkedRecords=records.data?.session?records.data:undefined
  const peer=linkedRecords&&destinations(linkedRecords.session,linkedRecords.scope)
  const [visit,advance]=useState(0)
  const [watch,screen]=useState(false)
  const [text,offer]=useState<string>()
  const [menu,setMenu]=useState(false),[flatCompact,flatCollapse]=useState(false),[spaceCompact,spaceCollapse]=useState(true)
  const [banners,mountBanners]=useState<HTMLDivElement|null>(null)
  const alerts=useRef<AlertControls>(null)
  useEffect(()=>{
    const mode=terminal?.alerts
    if(!mode)return
    // Open the existing center once, without acknowledging any work alert.
    const id=requestAnimationFrame(()=>alerts.current?.reveal(mode))
    return ()=>cancelAnimationFrame(id)
  },[terminal?.alerts])
  const [signals,signal]=useState<AlertSignal[]>([])
  const [commands,show]=useState<CommandMode>()
  const [localPref,updatePref]=useState<Prefs>()
  const prefs=localPref&&(localPref.revision>(d.preferences?.revision??0))?localPref:d.preferences
  const settings=useRef<HTMLDialogElement>(null)
  const side=useRef<HTMLElement>(null),more=useRef<HTMLButtonElement>(null)
  const lastSource=useRef<URL|undefined>(undefined)
  const current=resolvePage(pages,url)
  const page=current??pages[0]
  const view=page.id
  // Spatial mode belongs to this history entry. Reuse the canonical module
  // router, preserving account checks, draft guards, back and native deep links.
  type Scene='core'|'workspace'
  const [dock,setDock]=useState<Scene|undefined>(()=>{
    const key=history.state?.bosScene??(serverSeat&&url.searchParams.get('companion')==='codex'?'workspace':undefined)
    return key==='workspace'||key==='core'?key:undefined
  })
  const scene=!terminal&&pages.some(p=>p.id==='space')?(view==='space'?(url.searchParams.get('scene')==='core'?'core':'workspace'):dock):undefined
  const compact=scene&&view!=='space'?spaceCompact:flatCompact
  const collapse=scene&&view!=='space'?spaceCollapse:flatCollapse
  const leaving3D=useRef(false)
  const activePanel=useRef<HTMLDivElement>(null)
  useEffect(()=>{if(scene&&view!=='space')activePanel.current?.scrollTo(0,0)},[visit])
  function exitScene(){
    leaving3D.current=true
    try{
      if(view==='space'&&!open(pages.find(p=>p.id===(scene==='core'?'suite':'overview'))?.href??pages[0].href))return
      setDock(undefined)
      const {bosScene:_,...rest}=history.state??{}
      const flat=readUrl()
      flat.searchParams.delete('companion')
      if(live)flat.hash=''
      history.replaceState(rest,'',flat.href)
      setUrl(flat)
    }finally{leaving3D.current=false}
  }
  const product=serverSeat&&(view==='finance'||view==='wallets')?'Finance':view==='space'&&url.searchParams.get('scene')==='core'?'Core':view==='trading'?'Trading':view==='suite'?'Core':page.group==='sales'?'CRM':page.group==='ads'?'Tracker':'Workspace'
  const [webCall,setWebCall]=useState(false)
  const visitors=view==='visitors'&&garageInbox
  const viewportRoot=useConversationViewport(!terminal&&(visitors||view==='chat'||view==='service'))
  const [openedInbox,mountInbox]=useState(!!visitors)
  // Once opened, a website call survives navigation until this seat loses access.
  if(visitors&&!openedInbox)mountInbox(true)
  if(!garageInbox&&openedInbox)mountInbox(false)
  const monitor=canMonitor(session)
  const financeReader=session.workspaceAssistant&&session.managed&&session.membershipRole==='project_manager'&&session.appRole==='worker'
  const reports=!!financeReader||d.full||d.role==='finance'
  const requested=view==='plan'?url.searchParams.get('pane'):null
  const ledger=!!financeReader||d.owner||d.role==='finance'
  const financeDev=serverSeat&&view==='finance'&&d.role==='finance'&&session.appRole==='finance'
  const pane=financeDev&&url.searchParams.get('show')==='development'?'development':
    view==='finance'&&ledger&&url.searchParams.get('show')==='ledger'?'ledger':
    view==='finance'&&url.searchParams.get('show')==='payables'&&(reports||url.searchParams.has('item'))?'payables':
    view==='finance'&&reports&&url.searchParams.get('show')==='reports'?'reports':
    requested==='standings'||(monitor&&requested==='control')?requested:''
  const parent=page.parent??view
  const active=pane||view
  const heading=view==='chat'?t('messengerTitle'):parent==='finance'&&reports?ui('Фінанси'):ui(page.name)
  // The server provides these launchers for every allowed seat. Never
  // consume a personal pin or repeat them in a second navigation group.
  const {officeMap,permanent,configurable,pins}=launchers(pages,serverSeat,prefs?.pins)
  const shortcuts=serverSeat?officeFavorites(session,pages,pins):favorites(session,pages,pins)
  const actions=createActions(pages,officeMail||d.google.connected.includes('mail'))
  const [slot]=useState(()=>crypto.randomUUID())
  const draftKinds=!failed&&d.frontierStatus?[
    ...actions.filter(a=>a.id==='plan'||a.id==='mail').map(a=>a.id),
    ...(pages.some(p=>p.id==='studio')&&!studioBrief.text?['studio']:[])
  ]:[]
  const role=session.appRole!
  const rail=[...new Set([...shortcuts,...permanent])]
  const chatPage=pages.find(p=>p.id==='chat')
  const mobile=[...shortcuts.filter(p=>p!==chatPage).slice(0,chatPage?3:4),...(chatPage?[chatPage]:[])]
  const allowedGroups=groups.map(group=>({group,items:menuPages(pages).filter(p=>p.group===group&&!rail.includes(p)&&(!officeMap||p.id!=='space'))})).filter(g=>g.items.length)
  const openCloud=officeMap&&!terminal?()=>{if(canNavigate())location.assign('/crm?view=space&mode=cloud')}:undefined
  // Keep the active item inside the menu's own scrollport without moving
  // the document, the current chat, or a user's manually opened group.
  useEffect(()=>{
    if(!serverSeat)return
    const handle=requestAnimationFrame(()=>{
      const nav=side.current?.querySelector('nav')
      const row=nav?.querySelector<HTMLElement>('button[aria-current="page"]')
      if(!nav||!row?.getClientRects().length)return
      const bounds=nav.getBoundingClientRect(),box=row.getBoundingClientRect()
      if(box.bottom>bounds.bottom-6)nav.scrollTop+=box.bottom-bounds.bottom+10
      else if(box.top<bounds.top+6)nav.scrollTop+=box.top-bounds.top-10
    })
    return ()=>cancelAnimationFrame(handle)
  },[parent,menu,compact])
  const pinned=pins.includes(view)
  // The affiliate entry list is a tracker view, not a sales-desk visit.
  const activityView=page.panel==='operations'&&view==='leads'?(role==='affiliate'?'traffic':'space'):view
  useEffect(()=>{if(!failed&&!away)return logPage(activityView)},[activityView,failed,away,d.key])
  const canServe=pages.some(p=>p.id==='service')
  const service=useService(canServe&&!failed)
  const customerFilters=useMemo(()=>({}),[canServe,failed,d.key])
  const caseDrafts=useConversationDrafts(canServe&&!failed?d.key:undefined)
  const unread=(service?.unread??0)+d.rooms.reduce((sum,r)=>sum+r.unread,counts?.chat??0)
  const badges:Record<string,number>={service:service?.unread??0,consultations:d.consultations??0,calls:d.consultations??0,visitors:d.visitors?.waiting||d.visitors?.unanswered||0,chat:unread,mail:counts?.mail??0,finance:d.finance?.review??0}

  useEffect(()=>{
    if(prefs?.language&&prefs.language!==locale)setLocale(prefs.language)
  },[prefs?.language,locale,setLocale])
  async function save(patch:Partial<Prefs>){
    if(action.busy)return
    const next={language:locale,layout:'list' as const,revision:0,...prefs,pins,...patch}
    await action.run(async()=>{
      const saved=await send<Prefs>(team+'preferences',next)
      updatePref(saved)
      if(patch.pins)wakePins()
      if(saved.language!==locale)setLocale(saved.language)
    })
  }
  useEffect(()=>{
    if(!current){
      history.replaceState({},'',pages[0].href)
    }else if(url.href!==location.href&&canonical(readUrl()).href===url.href){
      history.replaceState(history.state,'',url)
    }
    terminal?.label(ui(page.name),page)
    document.title=ui(page.name)+' · '+companyTitle+' · '+surfaceTitle
  },[current,pages,page.name,url,locale,canonical,companyTitle])
  useEffect(()=>{
    if(!menu)return
    const prev=document.body.style.overflow
    document.body.style.overflow='hidden'
    side.current?.querySelector<HTMLElement>('.ym-close-nav')?.focus()
    const desktop=matchMedia('(min-width: 961px)')
    function dismiss(){if(desktop.matches)setMenu(false)}
    desktop.addEventListener('change',dismiss)
    const last=more.current
    return ()=>{document.body.style.overflow=prev;desktop.removeEventListener('change',dismiss);last?.focus({preventScroll:true})}
  },[menu])

  function close(){show(undefined);setMenu(false)}
  function restore(next:URL,remount=true){
    const target=canonical(next)
    if(remount&&target.pathname==='/crm'&&['overview','profile','plan','chat'].includes(target.searchParams.get('view')||'overview'))refreshCompanion()
    if(remount)cue('tap')
    if(remount)screen(false)
    clearPrepared(undefined);prepareAgents(undefined);setUrl(target);close()
    if(remount)advance(n=>n+1)
    if(remount)window.scrollTo(0,0)
  }
  function open(href:string){
    if(terminal&&(href===talkPath||href.startsWith(talkPath+'&')&&!href.includes('pane='))){
      terminal.close('thread')
      return true
    }
    if(serverSeat&&(href===talkPath||href.startsWith(talkPath+'&')&&!href.includes('pane='))){
      showSidecar('dot')
      return true
    }
    const active=readUrl()
    if(active.pathname==='/buyer'&&active.searchParams.get('view')!=='channels')lastSource.current=active
    const target=canonical(scopeLink(href,lastSource.current))
    if(target.origin!==location.origin||!resolvePage(pages,target))return
    if(terminal&&resolvePage(pages,target)?.id==='space'){
      terminal.close('room')
      return true
    }
    if(source&&documentSource()&&recordPage(resolvePage(pages,target)!)){
      target.search=recordUrl(target.href,source).search
    }
    if(serverSeat&&scene&&!leaving3D.current&&url.searchParams.get('companion')==='codex'){
      target.searchParams.set('companion','codex')
      if(live&&!target.hash)target.hash=url.hash
    }
    const unchanged=target.href===location.href
    if(unchanged&&!target.searchParams.has('create')&&!target.searchParams.has('createCampaign')&&!target.searchParams.has('clickup')){
      window.dispatchEvent(new Event(closeMessenger))
      screen(false);close();window.scrollTo(0,0);return true
    }
    if(!canNavigate())return
    window.dispatchEvent(new Event(closeMessenger))
    const activeScene=leaving3D.current?undefined:scene
    setDock(activeScene)
    if(!unchanged&&terminal)history.replaceState({bosTerminal:true},'',target)
    else if(!unchanged)history.pushState(activeScene?{bosScene:activeScene}:{},'',target)
    restore(target)
    return true
  }
  const go=(next:string,day?:string)=>{
    const dest=pages.find(p=>p.id===next)
    if(dest)open(dest.href+(day?'&day='+encodeURIComponent(day):''))
  }
  const handleKey=useEffectEvent((e:KeyboardEvent)=>{
    if(e.defaultPrevented)return
    if(e.key==='Escape'&&menu){setMenu(false);return}
    if(e.key==='Tab'&&menu&&side.current){
      const buttons=[...side.current.querySelectorAll<HTMLElement>('a,button,summary,select')].filter(el=>el.getClientRects().length&&!el.matches(':disabled'))
      if(e.shiftKey&&document.activeElement===buttons[0]){buttons.at(-1)?.focus();e.preventDefault()}
      else if(!e.shiftKey&&document.activeElement===buttons.at(-1)){buttons[0]?.focus();e.preventDefault()}
    }
    if(document.querySelector('dialog[open],[aria-modal="true"]'))return
    if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&e.code==='KeyK'){
      e.preventDefault();setMenu(false);show('search')
    }else if(e.key==='/'&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&!(e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]')){
      e.preventDefault();setMenu(false);show('search')
    }
  })
  // Commands are independent of the native session. Never interpret a URL,
  // tool parameter or executable content supplied by an external model.
  const nativeCompose=useEffectEvent((event:Event)=>{
    if(!owner||failed||document.querySelector('dialog[open],[aria-modal=true]'))return
    const detail=(event as CustomEvent<{editor?:string;text?:string}>).detail
    const {text,editor}=detail??{}
    if(!editor||typeof text!=='string'||text.length>900||localEditor(text)!==editor)return
    if(editor==='message'){
      const note=messageRequest(text)
      if(!note)return
      writeMessage({note,cancelled:()=>offer(text)})
    }else if(editor==='studio'){
      if(studioBrief.text)return
      const dest=pages.find(p=>p.id==='studio')
      const keep=view==='studio'
      if(keep){
        const input=document.querySelector<HTMLTextAreaElement>('[data-studio-brief]')
        if(!input||input.disabled)return
        input.focus()
      }else if(!dest||!open(dest.href))return
      studioBrief.set(text)
      showMe('tools',{section:'studio',local:true})
    }else if(editor==='layout'){
      const change=layoutRequest(text),dest=pages.find(p=>p.id==='overview')
      if(!dest||!change||!open(dest.href))return
      planLayout(change)
    }else{
      const form=prepare(text)
      const dest=actions.find(a=>a.id===form?.id)
      if(!dest||!form||!open(dest.href))return
      clearPrepared(form)
    }
    event.preventDefault()
  })
  const nativeFocus=useEffectEvent((event:Event)=>{
    if(failed||!d.frontierStatus||!event.cancelable||nativeBlocked())return
    const info=(event as CustomEvent<{slot?:string;room?:string;kind?:string}>).detail
    if(info?.slot!==slot||info.kind==='chat'&&!d.rooms.some(r=>r.id===info.room))return
    const path=sessionTarget(info)
    if(path&&open(path))event.preventDefault()
  })
  const nativeDraft=useEffectEvent((event:Event)=>{
    if(failed||!event.cancelable||nativeBlocked())return
    const form=readDraft((event as CustomEvent<unknown>).detail,slot,draftKinds)
    if(!form)return
    if(form.id==='studio'){
      const page=pages.find(p=>p.id==='studio')
      if(!page||studioBrief.text||!open(page.href))return
      studioBrief.set(form.body)
    }else{
      const action=actions.find(a=>a.id===form.id)
      if(!action||!open(action.href))return
      clearPrepared({id:form.id,title:form.title,body:form.body})
    }
    event.preventDefault()
  })
  const [showConnections,requestConnections]=useState(false)
  useEffect(()=>{if(view!=='suite')requestConnections(false)},[view])
  const nativeIntent=useEffectEvent((event:Event)=>{
    const key=(event as CustomEvent<unknown>).detail
    if(typeof key!=='string')return
    if(key==='apps'||key==='agents'||key==='activity'||key==='report'||key==='handoff'||key==='salesReport'||key==='trafficReport'){
      if(!d.frontierStatus||nativeBlocked(true)||!requestFrontier(key))return
      window.dispatchEvent(new Event(closeMessenger))
      event.preventDefault()
      return
    }
    if(key==='team'||key==='pilot'||key==='autopilot'){
      openMessenger(key==='team'?{list:true}:{assistant:true,pane:key==='autopilot'?'autopilot':undefined})
      event.preventDefault();return
    }
    if(nativeBlocked())return
    if(key==='services'){
      if(failed||away||!owner||!pages.some(page=>page.id==='suite'))return
      if(open('/crm?view=suite&pane=connections')){
        requestConnections(true)
        event.preventDefault()
      }
      return
    }
    if(key==='waiting'){
      if(pages.some(p=>p.id==='service')&&open('/crm?view=service&folder=waiting'))event.preventDefault()
      return
    }
    if(key==='aio'||key==='adspower'||key==='locker'||key==='aioKey'||key==='adsKey'){
      const page=key==='aio'||key==='adspower'?key:'locker'
      if(!failed&&!away&&pages.some(p=>p.id===page)&&open('/crm?view='+page+
        (key==='aioKey'?'&app=aio':key==='adsKey'?'&app=adspower':'')))event.preventDefault()
      return
    }
    if(key==='playback'){
      if(failed||away||!pages.some(p=>p.id==='space'))return
      if(!scene&&!open('/crm?view=space'))return
      window.dispatchEvent(new Event(closeMessenger))
      close();screen(true);event.preventDefault()
      return
    }
    if(key==='space'||key==='core3d'){
      if(open('/crm?view=space'+(key==='core3d'?'&scene=core':'')))event.preventDefault()
      return
    }
    if(key.startsWith('owner')){
      if(!owner)return
      if(key==='owner'){window.dispatchEvent(new Event(closeMessenger));setMenu(false);show('owner');event.preventDefault();return}
      const item=founderActions(pages,locale).find(i=>'owner'+i.id===key)
      if(!item||!open(item.href))return
      showMe('tools',{section:item.section,local:true})
      event.preventDefault()
      return
    }
    if(key==='progress'&&monitor){
      if(open('/crm?view=plan&pane=control'))event.preventDefault()
      return
    }
    const target=new Map([
      ['leads','leads'],['dashboard','overview'],['visits','service'],['service','service'],['trading','trading'],['suite','suite'],
      ['plan','plan'],['studio','studio'],['calendar','calendar'],['traffic','insights'],
      ['campaigns','campaigns'],['calls','calls'],['finance','finance'],['review','review'],
      ['inbox','core-inbox'],['mail','mail']
    ]).get(key)
    const destination=pages.find(p=>p.id===target)
    if(!destination)return
    if(destination.id==='overview'){
      if(!open(destination.href))return
      if(key==='leads'||key==='adu'||key==='visits')showMe('overview',{local:true,result:key})
    }else{
      window.dispatchEvent(new Event(closeMessenger))
      showMe('tools',{section:destination.id})
    }
    event.preventDefault()
  })
  const ownerActions=useEffectEvent(()=>{if(owner){setMenu(false);show('owner')}})
  const handleOpen=useEffectEvent((event:Event)=>{if(open((event as CustomEvent<string>).detail))event.preventDefault()})
  const handlePop=useEffectEvent((event:PopStateEvent)=>{
    const target=readUrl()
    const pageChange=resolvePage(pages,target)?.id!==view
    const remount=pageChange||!['manager','admin'].includes(page.panel)
    if(remount){
      // The previous panel cannot interpret a different panel's history state.
      event.stopImmediatePropagation()
      if(!canNavigate()){history.pushState(scene?{bosScene:scene}:{},'',url);return}
    }
    const selected=event.state?.bosScene??(serverSeat&&target.searchParams.get('companion')==='codex'?'workspace':undefined)
    setDock(selected==='workspace'||selected==='core'?selected:undefined)
    restore(target,remount)
  })
  useEffect(()=>{
    const click=(event:Event)=>handleOpen(event),key=(e:KeyboardEvent)=>handleKey(e)
    const pop=(event:PopStateEvent)=>handlePop(event)
    const section=()=>setUrl(readUrl()),native=(event:Event)=>nativeIntent(event)
    const actions=()=>ownerActions(),compose=(event:Event)=>nativeCompose(event)
    // WebKit can finish navigation behind the company dashboard before
    // useLoad is allowed to fetch this seat. A readiness probe has no data
    // and never dispatches an intent or opens a form.
    const available=(event:Event)=>{if(!document.hidden)event.preventDefault()}
    window.addEventListener('ym:owner-actions',actions)
    window.addEventListener('ym:native-intent',native)
    const editWork=(event:Event)=>nativeDraft(event)
    const focusWork=(event:Event)=>nativeFocus(event)
    window.addEventListener('ym:native-focus',focusWork)
    window.addEventListener('ym:native-draft',editWork)
    window.addEventListener('ym:native-compose',compose)
    window.addEventListener('ym:native-ready',available)
    window.addEventListener('ym:open',click);window.addEventListener('ym:section',section)
    window.addEventListener('popstate',pop,true);window.addEventListener('keydown',key)
    return ()=>{
      window.removeEventListener('ym:owner-actions',actions)
      window.removeEventListener('ym:native-intent',native)
      window.removeEventListener('ym:native-focus',focusWork)
      window.removeEventListener('ym:native-draft',editWork)
      window.removeEventListener('ym:native-compose',compose)
      window.removeEventListener('ym:native-ready',available)
      window.removeEventListener('ym:open',click);window.removeEventListener('ym:section',section)
      window.removeEventListener('popstate',pop,true);window.removeEventListener('keydown',key)
    }
  },[])

  function follow(e:MouseEvent){
    const a=(e.target as Element).closest<HTMLAnchorElement>('a[href]')
    if(!a||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.button!==0||a.hasAttribute('download')||
      a.target==='_blank'||a.origin!==location.origin||a.getAttribute('href')?.startsWith('#'))return
    const dest=new URL(a.href)
    if(!resolvePage(pages,dest)||dest.searchParams.has('staffLogin'))return
    e.preventDefault()
    open(dest.href)
  }
  function nav(p:Page,small=false){
    const Icon=icon(p.id)
    const label=ui(p.id==='finance'&&reports?'Фінанси':p.name)
    return <button type="button" key={p.id} data-work-jump={p.id} data-destination={p.id} onClick={()=>go(p.id)}
      title={label} aria-label={label} aria-current={(shortcuts.some(s=>s.id===view)?view:parent)===p.id?'page':undefined}>
      <Icon size={small?20:17}/><span>{label}</span>{!!badges[p.id]&&<span className="ym-count">{badges[p.id]}</span>}
    </button>
  }
  const layout=prefs?.layout??'list'
  const days=calendarLabel(locale)
  const remotePage=peer?.find(p=>p.id===page.id&&p.panel===page.panel)
  const scoped=recordPage(page)&&away
  const dataSession=scoped&&linkedRecords?linkedRecords.session:session
  const modulePanel=page.panel!=='team'&&<div className="ya-panel" data-panel={page.panel} data-source={recordPage(page)?source:undefined}>
    {scoped&&(!remotePage||records.error)?!records.data&&!records.error?<State query={records}/>:<RecordError retry={records.retry} page={page}/>:
      <StaffPanel personal={scoped&&linkedRecords?linkedRecords.scope.personal:d.personal} session={dataSession} page={page}/>}
  </div>
  const name=!serverSeat&&d.owner?'Founder':d.name
  const position=serverSeat&&d.owner?words(locale)('Власник','Владелец','Owner','בעלים'):d.position==='staff'?ui(roomNames[d.department]):jobLabel(d.position)
  const identity=name.replace(/\s+·\s+.*$/u,'')
  const linked=pins.length
  function customize(){
    setMenu(false);collapse(false);show('pins')
  }
  function quick(id:string){
    if(id==='alerts')return [
      {label:ui('Центр сповіщень'),icon:Bell,run:()=>alerts.current?.reveal('list')},
      {label:ui(quiet(device)?'Відновити сповіщення':'Не турбувати одну годину'),icon:quiet(device)?Bell:BellOff,run:()=>alerts.current?.togglePause()},
      {label:ui('Налаштування сповіщень'),icon:Settings2,run:()=>alerts.current?.reveal('settings')},
    ]
    const target=pages.find(p=>p.id===id)
    if(!target)return []
    const create=actions.find(p=>p.id===id)
    const fixed=pins.includes(id)
    return [
      {label:ui('Відкрити'),icon:icon(id),run:()=>go(id)},
      id==='profile'&&{label:ui('Зовнішні акаунти'),icon:icon('accounts'),run:()=>open('/crm?view=profile&pane=links')},
      id==='chat'&&{label:ui('Гілки розвитку'),icon:icon('journey'),run:()=>open(talkPath+'&pane=tree')},
      id==='chat'&&{label:ui('Місії дня'),icon:icon('journey'),run:()=>open(talkPath+'&pane=missions')},

      create&&{label:ui(create.name),icon:Plus,run:()=>open(create.href)},
      !action.busy&&id!=='overview'&&!permanent.includes(target)&&{label:ui(fixed?'Відкріпити':'Закріпити'),icon:fixed?PinOff:Pin,
        run:()=>!fixed&&pins.length>=6?customize():void save({pins:fixed?pins.filter(p=>p!==id):[id,...pins]})},
      {label:ui('Налаштувати швидкий доступ'),icon:SlidersHorizontal,run:customize},
    ]
  }
  const grouped=allowedGroups.map(({group,items})=>{
    const Icon=icon(group)
    return <details className="ya-group" key={group} open={items.some(p=>p.id===parent)||undefined}>
      <summary><Icon size={17}/><span>{ui(groupLabels[group])}</span><ChevronDown size={15}/></summary>
      <div>{items.map(p=>nav(p))}</div>
    </details>
  })
  const draft={
    text,clear:()=>offer(undefined),
    offer:(prompt:string)=>{
      if(!prompt.trim()||prompt.length>3000)return false
      openMessenger({assistant:true,draft:prompt})
      return true
    },
  }
  return <ServiceFeed.Provider value={canServe?{filters:customerFilters,drafts:caseDrafts,counts:service,open,pilot:companion?.pilot}:null}><PrivateDraft.Provider value={draft}><WorkspacePages.Provider value={pages}><WorkMenu quick={quick}><div ref={viewportRoot} className="ym ya" data-terminal-app={!!terminal||undefined} data-office={serverSeat||undefined} data-space={scene} data-companion-mode={serverSeat&&scene&&url.searchParams.get('companion')==='codex'||undefined} data-docked={scene&&view!=='space'||undefined} data-brand={brand?.brand.tone} data-product={product} data-unread={unread} data-agent-reviews={d.frontierStatus?.count??0} data-pilot-color={companion?.pilot.color} data-pilot-skin={companion?.pilot.skin} data-chat-panel={embeddedChat||undefined} data-motion={device.motion} dir={dir} lang={locale} data-page={view} data-draft-slot={slot} data-draft-kinds={draftKinds.join(" ")} data-active={active} data-compact={compact} onClick={follow}>
    {!terminal&&<aside className="ym-sidebar" data-open={menu} ref={side} aria-label={ui('Головне меню')}>
      <div className="ym-between">
        <Brand home={()=>go('suite')} info={brand}/>
        <button className="ym-icon ym-close-nav" aria-label={ui('Закрити меню')} onClick={()=>setMenu(false)}><X size={20}/></button>
        <button className="ym-icon ya-collapse" aria-label={ui(compact?'Розгорнути меню':'Згорнути меню')} onClick={()=>collapse(v=>!v)}>
          {compact?<PanelLeftOpen size={17}/>:<PanelLeftClose size={17}/>}
        </button>
      </div>
      {serverSeat&&<WorkspacePortal locale={locale} current={scene?'space':undefined}
        pilot={<PilotBadge name="Dot"/>}
        dot={()=>{setMenu(false);showSidecar()}}
        full={()=>{setMenu(false);showSidecar('dot',undefined,true)}}
        cloud={openCloud}
        pair={officeMap&&pages.some(p=>p.id==='plan')?()=>{
          if(open('/crm?view=plan&companion=codex'))setDock(scene??'workspace')
        }:undefined}/>}
      <nav aria-label={ui('Робочий простір')}>
        <div className="ym-nav-title"><span>{ui(linked?'Закріплені':'Швидкий доступ')}</span>
          <button onClick={customize} aria-label={ui('Налаштувати швидкий доступ')}><SlidersHorizontal size={14}/></button>
        </div>
        {rail.filter(p=>!officeMap||p.id!=='space').map(p=>nav(p))}
        {serverSeat?<details className="ya-group ya-more" data-bos="all-sections"
          open={allowedGroups.some(g=>g.items.some(p=>p.id===parent))||undefined}>
          <summary><LayoutGrid size={17}/><span>{ui('Усі розділи')}</span><ChevronDown size={15}/></summary>
          {grouped}
        </details>:<><div className="ym-nav-title ya-secondary">{ui('Усі розділи')}</div>{grouped}</>}
        <button type="button" className="ya-expand" onClick={()=>collapse(false)} aria-label={ui('Усі розділи')} title={ui('Усі розділи')}><Ellipsis size={20}/></button>
      </nav>
      <div className="ym-account">
        <button className="ym-row ax-account" title={ui('Мій профіль')} aria-label={ui('Мій профіль')+' · '+name} data-work-jump="profile" onClick={()=>go('profile')}>
          {serverSeat?<div className="bos-person" aria-hidden>{[...name.trim()][0]?.toLocaleUpperCase()||'·'}</div>:<PilotBadge name={name}/>}
          <div><bdi>{name}</bdi><small>{name===position&&!(serverSeat&&d.owner)?ui(roomNames[d.department]):position}</small></div>
        </button>
        <div className="ym-row">
          <button type="button" className="ym-icon" title={ui('Оформлення')} aria-label={ui('Оформлення')} onClick={()=>settings.current?.showModal()}><Settings2 size={17}/></button>
          <dialog ref={settings} className="ya-appearance" aria-labelledby="ya-theme-title">
            <form method="dialog" className="ym-row">
              <h2 id="ya-theme-title">{ui('Оформлення')}</h2>
              <button className="ym-icon" aria-label={ui('Закрити')}><X size={18}/></button>
            </form>
            <AppearanceSettings platform gestures/>
          </dialog>
          {role==='owner'&&session.replica&&<ReplicaControl home={session.replica} paired={linkedRecords?.session.appRole==='owner'} selected={source??session.replica}/>}
          <SignOut><LogOut size={16}/><span>{ui('Вийти')}</span></SignOut>
        </div>
      </div>
    </aside>}
    {menu&&!terminal&&<button type="button" tabIndex={-1} className="ym-dimmer" aria-label={ui('Згорнути')} onClick={()=>setMenu(false)}/>}
    <div className="ym-main" inert={!terminal&&menu}>
      <header className="ym-top">
        <span>{!terminal&&<><button type="button" className="ya-date bos-top-product" data-bos="suite" onClick={()=>go('suite')} aria-label="bOS Core" title={days.charAt(0).toUpperCase()+days.slice(1)}>
            <LayoutGrid size={16}/><bdi dir="ltr">bOS {product}</bdi><ChevronDown size={13}/>
          </button>
          <button type="button" dir="ltr" data-work-jump="suite" data-bos="phone-suite" aria-label="bOS Core" className="ya-phone-logo" onClick={()=>go('suite')}>{brand?.brand.mark||<>b<em>OS</em></>}</button>
          {openCloud&&!menu&&<CompactSpace locale={locale} cloud={openCloud}/>}</>}
          {['finance','accessMap','processStudio','erp','agentHub'].includes(view)&&companion?.pilot&&<span aria-hidden className="or-ledger-seat"/>}
          {view!=='profile'&&view!=='overview'&&<FocusChip/>}
        </span>
        <button type="button" className="ya-search" aria-label={ui('Пошук і дії')} onClick={()=>show('search')}>
          <Search size={17}/><span>{ui('Пошук і дії')}</span><kbd dir="ltr">{/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ K':'Ctrl K'}</kbd>
        </button>
        {d.frontierStatus&&<FrontierLauncher desk={d} home={session.replica??'crm'} linked={linkedRecords?.session.replica} view={view} open={open}/>}
        {serverSeat&&!terminal&&<Upgrade lang={locale}/>}
        <button className="ym-sync" type="button" onClick={()=>{refresh();window.dispatchEvent(new Event('ym:refresh-panel'))}} aria-label={ui('Оновити дані')} title={ui('Оновити дані')+' · '+(terminal?Intl.DateTimeFormat().resolvedOptions().timeZone:'Europe/Kyiv')}>
          <i data-error={failed}/><span>{failed?ui('Без зв’язку'):terminal?new Intl.DateTimeFormat(localeFormat(locale),{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(at):clockText(at)}</span><RefreshCw size={14}/></button>
        <AlertBell controls={alerts} shield={companion?.focus?.shield} signal={scene?signal:undefined} host={banners} key={[d.key,d.department,role,d.approver,channels].join('/')} desk={d} pages={pages} view={view} open={open}/>
        {chatPage&&<Messenger desk={d} inline={view==='chat'} unread={unread} open={open} offer={prompt=>offer(old=>old??prompt)}/>}
        <Language locale={locale} disabled={action.busy} onChange={language=>void save({language})}/>
        <button type="button" className="ym-btn ym-primary ya-create" onClick={()=>show('add')} aria-label={ui('Створити')}><Plus size={17}/><span>{ui('Створити')}</span></button>
      </header>
      {scene&&<Suspense fallback={<div className="bos-lens-wait" aria-busy="true"/>}>
        <Space key={scene} live={live} alerts={failed||away?[]:signals} readAlert={id=>id?alerts.current?.openItem(id):alerts.current?.reveal('list')} codex={serverSeat&&url.searchParams.get('companion')==='codex'} watch={watch} screen={screen} pages={pages} open={open} desk={d} badges={badges} failed={failed||away} motion={device.motion}
          scene={scene} go={go} exitScene={exitScene} panel={view==='space'?undefined:page}/>
      </Suspense>}
      <div ref={activePanel} className="ym-inner" data-dot-context={page.panel==='team'&&taskContext[view]?'/core?tab='+taskContext[view]:undefined}>
        {view!=='overview'&&view!=='chat'&&view!=='space'&&<GuideBar/>}
        <div key={view} className="ym-page-heading ym-between">
          {visitors&&<span className="or-seat visitor-seat" aria-hidden/>}
          <div>{view!=='overview'&&heading!==ui(groupLabels[page.group])&&<small className="ya-trail">{ui(groupLabels[page.group])}</small>}
            <h1>{heading}</h1>
          </div>
          {source&&remotePage&&recordPage(page)&&<RecordsMenu source={source} page={page}/>}
          {financeDev&&pane!=='development'&&<button type="button" className="ym-btn" data-bos="finance-development"
            onClick={()=>open('/crm?view=finance&show=development')}><Lightbulb size={16}/>
            {words(locale)('Запропонувати зміну','Предложить изменение','Suggest a change','הצעת שינוי')}</button>}
          {view==='overview'&&!serverSeat&&<button type="button" className="ym-btn bc-orbit" data-bos="workspace-3d" aria-label="bOS Workspace 3D" onClick={()=>go('space')}><Box size={16}/>3D</button>}
          {view==='overview'?<div className="ya-identity"><span>{identity}</span>{identity!==position&&<bdi>{position}</bdi>}</div>:page.contextual||permanent.includes(page)?null:
          <button type="button" className="ym-icon" aria-label={ui(pinned?'Відкріпити':'Закріпити')} title={ui(pinned?'Відкріпити':'Закріпити')}
            disabled={action.busy} aria-pressed={pinned} onClick={()=>pinned?void save({pins:pins.filter(id=>id!==view)}):pins.length>=6?customize():void save({pins:[view,...pins]})}>
            {pinned?<PinOff size={17}/>:<Pin size={17}/>}
          </button>}
        </div>
        {garageInbox&&webCall&&!visitors&&<button className="ym-btn ym-primary" onClick={()=>go('visitors')}>
          {inboxWords[locale].inCall}</button>}
        {pane!=='development'&&<Sections ledger={ledger} page={page} pages={pages} pane={pane} monitor={monitor} reports={reports} consultations={d.consultations}/>}
        {action.feedback}
        {failed&&<p role="alert" className="ym-warning">{ui('Не вдалося оновити дані. Перевірте з’єднання.')}</p>}
        {view!=='profile'&&url.searchParams.get('connect')==='denied'&&<p role="alert" className="ym-warning">{ui('Google не підтвердив підключення. Виберіть корпоративну пошту свого профілю й надайте потрібні дозволи.')}</p>}
        {garageInbox&&(visitors||openedInbox)&&<GarageInbox visible={visitors} title={inboxWords[locale].title} appearance={locale} onCall={setWebCall}/>}
        {(view==='aio'||view==='adspower')&&!failed&&!away&&<Suspense fallback={<p className="ym-loading">{ui('Завантаження…')}</p>}>
          <OutsidePanel app={view} open={open}/>
        </Suspense>}
        {!visitors&&view!=='aio'&&view!=='adspower'&&<Suspense key={visit+':'+(page.panel==='buyer'||view==='overview'?channels+':'+d.personal:'')} fallback={<p className="ym-loading">{ui('Завантаження…')}</p>}>
          {owner&&view==='assistant'?<OwnerDesk/>:modulePanel?modulePanel:
          <main>{session.workspaceAssistant&&['crm','traffic','team','projects','cash'].includes(view)?<WorkspaceOverview key={view} view={view}/>:
            session.workspaceAssistant&&view==='development'?<div className="bc-suite"><ServerLab workspace exit={()=>open('/crm')}/></div>:
            view==='agentHub'?<AgentHub key={session.userId} locale={locale} open={open} audience={audience}
              clients={localSeat&&pages.some(p=>p.id==='space')&&!failed?()=>{if(terminal)terminal.close('mcp')
                else if(canNavigate())location.assign('/crm?view=space&mode=cloud&scene=orbit&desk=mcp')}:undefined}/>:
            view==='accessMap'?<AccessMap key={session.userId} locale={locale} open={open} pages={pages}
              install={pages.some(p=>p.id==='agentHub')?target=>{if(open('/crm?view=agentHub'))prepareAgents(target)}:undefined}/>:
            view==='erp'||view==='processStudio'?<Enterprise key={view+':'+session.userId} studio={view==='processStudio'} url={url} locale={locale} open={open} pages={pages}/>:
            view==='overview'?<Overview key={kyivDay()} desk={d} go={go}/>:
            view==='consultations'&&garageInbox?<Consultations/>:view==='studio'?<Studio key={channels+':'+d.personal+':'+owner} channels={d.buying} personal={d.personal} owner={owner} company={companyTitle} mark={brand?.brand.mark}/>:view==='profile'?<Profile desk={d} pane={url.searchParams.get('pane')}/>:pane==='standings'?<Arena full={d.full}/>:pane==='control'?<Control desk={d}/>:
            view==='plan'?<Planner assignments={session.chatgptLinked&&['owner','admin','sales_head','manager','worker','affiliate_manager','affiliate'].includes(role)&&d.position!=='project_manager'} layout={layout} changeLayout={layout=>void save({layout})}/>:
            view==='docs'?<GoogleDocs desk={d}/>:view==='chat'?<Chat key={d.department} desk={d}/>:view==='calendar'?<Calendar desk={d}/>:
            financeReader&&(page.parent==='finance'||view==='finance'&&pane)?
              <FinanceReader key={pane||view} section={pane||view}/>:
            view==='flexcard'?<FlexCard/>:
            pane==='development'?<div className="bc-suite"><ServerLab finance exit={()=>open('/crm?view=finance&show=ledger')}/></div>:
            view==='finance'||view==='wallets'?<Finance delegated={!!financeReader} ledger={pane==='ledger'} view={view} desk={d} reports={pane==='reports'} payables={pane==='payables'}/>:
            view==='review'?<Acceptance key={d.reviewScope}/>:
            (view==='service'||view==='trading')?<Collaboration leadPath={pages.find(p=>p.id==='leads')?.href??'/crm?view=service'} trading={view==='trading'} mode={url.searchParams.get('case')} lang={locale} open={open}/>:
            view==='locker'?failed||away?null:<Locker preferred={url.searchParams.get('app')}/>:
            view==='space'?null:
            view==='suite'?<Suite pages={pages} open={open} go={go} role={d.assistantTier} develop={url.searchParams.get('pane')==='development'} showConnections={showConnections} clearConnections={()=>requestConnections(false)}/>:
            view==='resources'?<Resources pages={pages} owner={owner}/>:
            officeMail&&(view==='mail'||view==='directory')?<CompanyMail key={visit} manage={view==='directory'||url.searchParams.get('pane')==='addresses'} compose={url.searchParams.get('create')==='email'}/>:
            <Communications key={view} view={view as 'mail'|'directory'|'staff'} desk={d} sharedMail={role==='owner'||role==='admin'}/>}</main>}
        </Suspense>}
      </div>
    </div>
    {!terminal&&<nav className="ym-bottom" aria-label={ui('Швидкий доступ')} inert={menu}>
      {mobile.map(p=>nav(p,true))}
      <button ref={more} type="button" aria-expanded={menu} aria-label={ui('Ще')} onClick={()=>setMenu(true)}>
        <Ellipsis size={20}/><span>{ui('Ще')}</span>{!!badges.finance&&!mobile.some(p=>p.id==='finance')&&<span className="ym-count">{badges.finance}</span>}
      </button>
    </nav>}
    <div aria-live="polite" aria-atomic="true" className="yf-banners" ref={mountBanners}/>
    <ServiceRing current={view==='service'?url.searchParams.get('case'):null}/>
    {!terminal&&<RoamingPilot url={url} open={open} rtl={dir==='rtl'} hidden={!!commands||menu||!!scene}/>}
    <Notices/>
    {commands&&<Commands key={[role,channels,d.personal,...pages.map(p=>p.id)].join(':')} mode={commands} pages={commands==='pins'?configurable:pages} clickUpLists={d.clickUpLists} shortcuts={shortcuts} actions={actions} pins={pins}
      onAlerts={mode=>{close();requestAnimationFrame(()=>alerts.current?.reveal(mode))}} onOpen={open} onClose={close} onSave={pins=>{close();void save({pins})}}/>}
    {serverSeat&&!terminal&&<Sidecar open={open}/>}
  </div></WorkMenu></WorkspacePages.Provider></PrivateDraft.Provider></ServiceFeed.Provider>
}
