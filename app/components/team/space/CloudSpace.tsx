import {activeRuns,runFor,runLabel} from './orbit/model-run'
import {useThreadExit} from './orbit/use-thread-exit'
import {Upgrade} from '../../upgrade'
import {localSeat} from '../../../lib/server-seat'
import {viewChunk} from './view-chunks'
import {Suspense,useEffect,useLayoutEffect,useRef,useState,type CSSProperties} from 'react'
import {PanelLeftOpen,Boxes,ArrowUp,ArrowLeft,ChartNoAxesCombined,Cloud,CloudOff,LoaderCircle,MessagesSquare,Minus,Plus,RefreshCw,Scan,Sparkles,Unlink,X} from 'lucide-react'
import {levelFor} from '../../../lib/astra'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
import {colours,shelfSize} from './layout'
import {useCampus} from './use-campus'
import {useCloud,conversion,funnel,type Snapshot} from './cloud'
import {activity,arrivals,caption,destination,type Area,type Arrival,type Notice} from './activity'
import type {Artifact} from './artifacts'
import {useSignal,phaseNames} from './Signal'
import {ObjectActions,type Target} from './ObjectActions'
import {DotConsent,FocusCard,useFocusRun} from './FocusRun'
import {useRoom,type Entry} from './room'
import {links,Relations,type Filter} from './Relations'
import {FlowOverlay} from './desk/FlowButton'
import {useCloudTools} from './use-cloud-tools'
import {CommandDock} from './CommandDock'
import {useDotChannel,inProgress,transferFor} from '../../../lib/dot-channel'
import '../dot-channel.css'
import './cloud.css'
import {logPage} from '../../work-activity'
import {WorkLogButton,WorkLogPanel} from '../WorkPulse'
import {zones,activitySlot,onStage,workSignal,useWorkLog,activityVisit} from './work-log'
import {WorldSettings,initialScene,initialSky,rememberScene} from './orbit/WorldSettings'
import {Moments,useMoments} from './orbit/Moments'
import {OrbitControls,PhaseIcon} from './orbit/OrbitControls'
import {Deck} from './orbit/Deck'
import {Bridge,type Button} from './orbit/Bridge'
import {Mastery} from './orbit/Mastery'
import {TaskCard} from './orbit/TaskCard'
import {Beacon,useBeacons} from './orbit/use-beacons'
import {Replay} from './orbit/Replay'
import QuickTask from './desk/QuickTask'
import {SpatialThread} from './orbit/SpatialThread'
import {previous,spatialPanel,shortcutPane,type Pane} from './orbit/panes'
import {AgentAccess} from './desk/AgentAccess'
import {AgentSignal,agentRoom,agentVerb,useAgentReceipt,ReadTime} from './orbit/AgentStatus'
import {clientName} from '../../../lib/frontier'
import {LivePhase} from './orbit/LiveStatus'
import {ApplicationGuard,useOrbitRoute} from './orbit/Navigation'
import {Entrance,Orientation,useOrientation} from './orbit/Orientation'
import type {Reading} from './orbit/arrival-window'
import {useArrivals} from './orbit/use-arrivals'
import {draftKey,stationKey,threadTarget,type Subject} from './orbit/conversations'
import {initialDesk,pageAddress,type Desktop} from './desk/route'
import {Dashboard,type Board,type ProjectionRequest} from './orbit/Dashboard'
import {Milestone,useRoomSound} from './orbit/feedback'
import {script} from './script'
import type {Session} from '../../leadgen/types'
import {localStation,type ShelfTarget,type AppAim} from './orbit/stations'
import {boardArea,boardChoices,boardScope,panoramaBoard,type ProjectionChoice} from './orbit/board-data'
import type {TaskDraft} from './desk/intent'
import {useDeskLayout} from './desk/use-desk-layout'
import {Lens} from './Lens'

const OrbitMap=viewChunk(()=>import('./orbit/OrbitMap'))
const WebDesk=viewChunk(()=>import('./desk/WebDesk'))
const AgentBay=viewChunk(()=>import('./orbit/AgentBay'))
const StationApps=viewChunk(()=>import('./orbit/StationApps'))
const Terminal=viewChunk(()=>import('./orbit/ModuleDeck'))

const fromHash=()=>/^#bos-live=([a-f0-9]{32})$/.exec(location.hash)?.[1]
const desktopLog=()=>matchMedia('(min-width: 650px) and (min-height: 520px)').matches
export default function CloudSpace({session}:{session:Session}){
  const [pane,display]=useState<Pane>()
  const threadAward=useRef<HTMLDivElement>(null)
  const [workflow,previewFlow]=useState<string>()
  const [web,setWeb]=useState<Desktop|undefined>(initialDesk)
  const {mini,collapse,wideThread,canProject,canResume}=useDeskLayout(web?.page==='thread')
  const split=web?.page==='thread'&&!pane
  const covered=!!web&&!pane&&(!split||!wideThread)
  const [view,setView]=useState(initialScene)
  const [sky,setSky]=useState(initialSky)
  const immersive=view==='orbit'
  const [motion,setMotion]=useState(true)
  const [cinema,setCinema]=useState(false)
  const observing=useRef(false)
  const {drafts,signedOut,snapshot,failed,reload,adopt}=useCloud(observing)
  const {locale,dir}=useI18n(),w=words(locale)
  const [folded,fold]=useState(false)
  const [panoramic,panorama]=useState(false)
  const [selected,select]=useState<number>()
  const [partner,address]=useState('')
  const [filterBy,showLinks]=useState<Filter>()
  useThreadExit(drafts,locale)
  // Route state may carry a private query or a branch. Only the coarse
  // public location can survive a revoked or changed workspace identity.
  const previousBook=useRef(drafts.current)
  useLayoutEffect(()=>{
    if(previousBook.current===drafts.current)return
    if(previousBook.current.size||!snapshot||last.current){
      setWeb(active=>active?{page:'thread',room:'dot'}:undefined)
    }
    previousBook.current=drafts.current
  },[snapshot,drafts])
  const [inbox,queueOnly]=useState(false)
  const [busy,working]=useState(false)
  const [proposed,prepare]=useState<TaskDraft>()
  const returnTo=useRef<number|undefined>(undefined)
  const role=snapshot?.user.role
  const personal=useAgentReceipt(localSeat&&!failed&&role?snapshot?.user.id:undefined)
  const sound=useRoomSound(immersive?snapshot?.user.id:undefined)
  const items=zones(role??'assistant',w,snapshot?.user.rooms)
  const areas=items.map(z=>z.id)
  const money=items.findIndex(v=>v.shape==='ledger')
  const workSlot=areas.indexOf('plan'),teamSlot=areas.indexOf('team')
  const routes=links(snapshot,money,w,workSlot,teamSlot)
  const shapes=items.map(z=>z.shape).join(' ')
  const pending=snapshot?.pending??0
  const crewKeys=useRef(new Map<string,{token:symbol;lane:number}>())
  const [menu,showMenu]=useState<Target>()
  const {stage,host,actions,hovering,hover,chasing,map,status,ready,retry}=useCampus({
    viewer:snapshot?.user.id,role,shapes,covered,view,motion,showMenu,display
  })
  const [channel,link]=useState(fromHash)
  const [followLog,follow]=useState(()=>!immersive&&!!channel&&desktopLog())
  // A hash-only navigation can switch the right tab to another conversation.
  // Never reuse the previous trail. No local or session storage of the key.
  useEffect(()=>{
    const change=()=>{
      const next=fromHash()
      if(channel===next)return
      link(next)
      follow(!immersive&&!!next&&desktopLog())
    }
    window.addEventListener('hashchange',change)
    return ()=>window.removeEventListener('hashchange',change)
  },[channel,immersive])
  const live=!localSeat&&role==='owner'?channel:undefined
  const codex=useSignal(!!live,live,false)
  const phases=phaseNames(w)
  const [confirmation,confirm]=useState<Notice>()
  const [updates,enqueue]=useState<Arrival[]>([])

  const [drafting,draft]=useState<Artifact>()
  const last=useRef<Snapshot|undefined>(undefined)
  function receipt(object:Artifact,ok:boolean,ref?:string){
    sound.cue(!ok?'warn':object==='queue'||object==='message'?'send':'stamp')
    if(localSeat&&object==='queue'&&ok){confirm(undefined);return}
    confirm({ref:ok&&object==='queue'?ref:undefined,area:destination(object,role),object,event:!ok?'error':object==='queue'?'queued':'finished',saved:ok&&object!=='queue'})
  }
  useLayoutEffect(()=>{
    const before=last.current
    last.current=snapshot
    if(!snapshot||before?.user.id!==snapshot.user.id||before.user.role!==snapshot.user.role){
      prepare(undefined);display(undefined);showLinks(undefined);confirm(undefined);enqueue([]);select(undefined);address('');queueOnly(false);showMenu(undefined);hover(undefined);return
    }
    enqueue(q=>arrivals(q,before,snapshot,confirmation))
  },[snapshot])
  // Either the signed acknowledgement or the live update can arrive
  // first. Retire only the matching send receipt, even with concurrent jobs.
  useLayoutEffect(()=>{
    if(confirmation?.event!=='queued'||!confirmation.ref)return
    const mark=snapshot?.queue.marks.get(confirmation.ref)
    if(mark&&mark.phase!=='pending')confirm(undefined)
  },[snapshot?.queue,confirmation])
  useEffect(()=>{
    if(!confirmation)return
    const id=window.setTimeout(()=>confirm(undefined),8000)
    return ()=>clearTimeout(id)
  },[confirmation])
  const here=selected===undefined?undefined:items[selected]?.id
  const log=useWorkLog(!!snapshot&&(ready||!!web)&&!failed,snapshot?.user.id,role==='owner',false,snapshot?.people,live,immersive&&!here)
  const previousThread=useRef(channel)
  useLayoutEffect(()=>{
    // A new attached thread begins with the entire map. A history panel
    // opened for the previous conversation must not cover the new canvas.
    if(channel&&channel!==previousThread.current&&immersive)log.display(false)
    previousThread.current=channel
  },[channel,immersive,log.display])
  const dotChannel=useDotChannel(!localSeat&&!!snapshot&&!failed&&(here==='dot'||pending>0||pane?.kind==='thread'||web?.page==='thread'||web?.page==='mcp'||web?.page==='connectors'),snapshot?.user.id??'',snapshot?.briefs??[])
  const room=useRoom(snapshot,here,inbox,partner,filterBy)
  // At overview scale a large team shares one count. When the person
  // picker is paged, draw exactly the colleagues on that page.
  const roster=snapshot?.floor.peers??[]
  const pageKeys=here==='team'&&roster.length>6?new Set(room.rows.map(row=>row.recipient)):undefined
  const ownerId=snapshot?.people.find(p=>p.role==='owner')?.id
  const {reading,picked}=room
  const thread=live&&['thinking','acting','checking','finished','waiting','stopped'].includes(codex.phase)?codex.phase:undefined
  const focus=useFocusRun(snapshot,!!snapshot&&ready,adopt)
  const reviewingSeat=ready&&!!log.selected
  useEffect(()=>{
    observing.current=focus.following||reviewingSeat
    if(observing.current)reload()
  },[focus.following,reviewingSeat])
  const seeLog=log.open&&!here&&!focus.run
  const playing=seeLog?log.replay:undefined
  const movie=!!playing&&immersive&&cinema
  useLayoutEffect(()=>{if(!playing)setCinema(false)},[!!playing])
  const beacons=useBeacons(log.live.data,immersive&&!failed&&!here&&!playing&&!focus.run&&!log.live.unavailable,live)
  const spark=items.map(z=>beacons[z.id]?.event.seq??0)
  const labelFor=(area:Area,title:string)=>{
    const cue=beacons[area]
    if(!cue)return title
    const line=script(w).line(cue.event)
    return [title,line.name,line.message,line.origin].join(' · ')
  }
  const peers=pageKeys?roster.filter(p=>pageKeys.has(p.id==='@owner'?ownerId:p.id)):onStage(roster,p=>p.id,log.scene,playing)
  const peerSignals=peers.map(p=>playing?undefined:workSignal(log.live.data,p.id))
  useEffect(()=>{
    if(snapshot&&ready&&!failed)return logPage('space')
  },[snapshot?.user.id,ready,failed])
  useEffect(()=>{
    if(snapshot&&ready&&!failed&&here&&!folded)return logPage(here==='team'?'staff':here)
  },[snapshot?.user.id,ready,failed,here,folded])
  // The journal belongs to the overview. A room, unsent form, or active
  // check always has priority. Once dismissed, it stays dismissed.
  useLayoutEffect(()=>{
    if(focus.run||here||failed)log.display(false)
    else if(live&&followLog&&status==='visible')log.display(true)
  },[!!focus.run,here,failed,snapshot?.user.id,status,live,followLog,log.display])
  useLayoutEffect(()=>{
    if(role&&role!=='owner'&&channel){
      link(undefined);follow(false);log.display(false)
    }
  },[role,channel,log.display])
  const hasChange=updates.length>0&&focus.run?.end&&!focus.replay
  const step=(here&&here!=='dot')||busy||drafting||hasChange?undefined:focus.flight
  // Keep the 3D pilot with the user's active operation. An incoming batch
  // waits for a visible, free stage. Consuming it never marks a message read.
  // A local answer belongs to its actual thread. An older notice for a
  // different room must not block it or make the pilot leave this room.
  const guide=useOrientation(immersive?snapshot?.user:undefined,live,id=>{
    const station=areas.indexOf(id)
    if(station!==-1)pick(station)
  })
  const attached=immersive&&live&&(thread||codex.phase==='idle')?guide.native:undefined
  const home=attached?.room&&items.find(item=>item.id===attached.room)
  const topic=pane?.kind==='thread'?pane.topic??stationKey(here??home?.id):undefined
  const screen:Reading|undefined=split?{room:web.room??'dot',thread:web.thread,anchor:web.anchor}:
    topic&&pane?.kind==='thread'?{room:topic,thread:drafts.current.selectedTopic(topic),anchor:pane.anchor}:undefined
  const {first,other,showing,just}=useArrivals({
    screen,here,updates,enqueue,confirmation,local:localSeat,connected:!!snapshot&&!failed,
    idle:!playing&&!!snapshot&&ready&&!step&&!busy&&!drafting&&!menu&&!covered&&
      (screen?!split||!web.board:localSeat?!pane:!here||here==='dot'&&updates[0]?.feed==='reply')
  })
  const addressed=!!snapshot?.people.some(p=>p.id===partner)
  const baseVisit=activity({here,role,step,busy,drafting,reading,just,pending:localSeat?0:pending,thread,addressed,home:home?.id})
  const inspecting=here&&picked&&!just&&!busy&&!drafting&&!step&&!addressed&&reading!=='error'&&reading!=='reading'
  const exchange=(picked?.question?transferFor(dotChannel.result,picked.question.seq):inProgress(dotChannel.result))?.phase
  const inFlight=(!here||here==='dot'&&(!picked||picked.question))&&
    !busy&&!drafting&&!step&&!thread&&(!just||just.event==='queued')&&pending&&
    (exchange==='reading'||exchange==='received'||exchange==='saving')?exchange:undefined
  // Briefly lift the chart for a verified plugin read. Never replace
  // an approval, the user's selection or the task that is being executed.
  const glimpse=(seeLog||immersive&&live&&!here)&&log.reading&&!step&&!busy&&!drafting&&!just&&!inFlight&&!menu&&
    (!thread||thread==='checking'||thread==='thinking')?log.reading:undefined
  const signal=personal&&(!here||!picked&&folded)&&!playing&&!step&&!busy&&!drafting&&!just&&!menu&&!focus.run&&
    areas.includes(agentRoom[personal.area])?personal:undefined
  const taskRun=!playing&&!thread&&!step&&!busy&&!drafting&&!signal&&!inFlight&&!glimpse&&!menu&&!focus.run&&
    (!just||just.event==='queued')&&(!here||folded||split)&&!web?.board&&(!pane||pane.kind==='thread')
      ?runFor(activeRuns(snapshot),screen?.room??here,screen?screen.thread??'':undefined):undefined
  const visit:ReturnType<typeof activity>=playing?activityVisit(playing,areas):signal?{
    area:here??agentRoom[signal.area],object:signal.area==='work'?'task':signal.area==='sales'?'lead':'chart',
    mode:signal.review?'review':'report',pulse:signal.review?'waiting':'checking'
  }:glimpse?{
    area:'dot',object:'chart',mode:'report',pulse:thread??'checking'
  }:inFlight?{
    area:'dot',object:inFlight==='reading'?'queue':'reply',pulse:inFlight==='saving'?'acting':'checking',
    mode:inFlight==='reading'?'fetch':inFlight==='saving'?'submit':'inspect'
  }:taskRun?{
    area:taskRun.room,object:taskRun.phase==='processing'?'reply':'queue',
    mode:taskRun.phase==='processing'?'thread':'queued',pulse:taskRun.phase==='processing'?'thinking':'queued'
  }:inspecting?{
    area:here!,object:picked.kind,
    mode:!localSeat&&picked.question?.status==='open'?'queued':picked.question?.proposal&&!picked.question.applied?'review':reading==='ready'?'report':'inspect',
    pulse:!localSeat&&picked.question?.status==='open'?'queued':reading==='ready'?'finished':'ready'
  }:baseVisit
  const moments=useMoments(codex.frames,!!live&&!!thread&&status==='visible'&&immersive&&chasing&&
    visit.mode==='thread'&&!here&&!seeLog&&!failed&&!focus.run&&!menu)
  const phase=moments.preview?.phase??thread??(taskRun?.phase==='processing'?'thinking':undefined)
  const {area:seat,object,mode}=visit
  const sender=mode==='arrived'&&object==='message'?just?.sender:undefined
  const pulse=failed?'error':moments.preview?.phase??visit.pulse
  const verb=moments.preview?w('Повтор','Повтор','Replay','ניגון חוזר'):playing?w('Повтор','Повтор','Replay','ניגון חוזר'):
    taskRun?runLabel(taskRun.phase,w):
    signal?clientName[signal.client]+' · '+agentVerb(signal,w):
    glimpse?(glimpse.source==='codex'?'Codex':'ChatGPT')+' · '+w('Зведення','Сводка','Report','סיכום'):
    inFlight==='reading'?w('Dot забирає запит','Dot забирает запрос','Dot is reading','Dot קורא'):
    inFlight==='received'?w('Запит у Dot','Запрос у Dot','Received by Dot','הבקשה אצל Dot'):
    inFlight==='saving'?w('Зберігаю відповідь','Сохраняю ответ','Saving the reply','שמירת תשובה'):
    visit.mode==='confirmed'&&confirmation?.change==='complete'?w('Завдання виконано','Задача выполнена','Task complete','המשימה הושלמה'):
    visit.mode==='confirmed'&&confirmation?.change==='updated'?w('Стан оновлено','Статус обновлён','Status updated','הסטטוס עודכן'):
    caption(visit,w,!!focus.replay)
  const active=Math.max(0,items.findIndex(i=>i.id===seat))
  const review=snapshot?.queue.stats.review??0
  const queueTitle=localSeat?w('Відкриті','Открытые','Open','פתוחות'):w('У черзі','В очереди','Queued','בתור')
  const dotLabel=queueTitle+' · '+pending
  const reviewLabel=w('На перевірку','На проверку','Review','לבדיקה')+' · '+review
  const totals=snapshot?.plan.totals
  const counts:Partial<Record<Area,number>>={plan:totals?.tasks??snapshot?.plan.tasks.length,team:snapshot?.people.length,
    expenses:totals?.expenses??snapshot?.plan.expenses.length,finance:totals?.expenses??snapshot?.plan.expenses.length}
  const pick=(id:number,contact='',openOnly=false,edge?:Filter,sync=true)=>{
    if(items[id]&&!busy&&snapshot&&(ready||!!web&&status==='opening')){
      if(sync&&split&&!drafting&&web.room!==items[id].id)navigate({page:'thread',room:stationKey(items[id].id)},false)
      if(showing&&first&&(items[id].id===first.area||id===0&&first.feed==='reply'))enqueue(q=>q.filter(a=>a!==first))
      if(here===items[id].id&&!contact&&!openOnly&&!inbox&&filterBy===edge){fold(false);return}
      if(drafting)return
      if(!playing)sound.cue('lift',[0,-.17,.17,.37,.22,-.22,-.37][id])
      log.display(false);focus.dismiss();confirm(undefined);room.clear();showLinks(edge);select(id);address(contact);queueOnly(openOnly);hover(undefined);fold(false)
    }
  }
  const touring=!!guide.current&&guide.current.room===here
  useLayoutEffect(()=>{if(guide.current&&!touring)guide.stop()},[touring,guide.index])
  const chooseEntry=(row:Entry,reveal=false,mate=false)=>{
    if(busy||drafting)return
    sound.cue('snap')
    confirm(undefined);room.select(row.key,mate);fold(false)
    if(split&&row.question&&snapshot){
      const target=threadTarget(row.question,snapshot.user.role)
      if(target){
        navigate({page:'thread',...target})
        return
      }
    }
    if(row.recipient)address(row.recipient)
    if(reveal){
      const index=room.offset+room.rows.indexOf(row)
      requestAnimationFrame(()=>{
        const el=host.current?.parentElement?.querySelector<HTMLElement>('[data-row="'+index+'"]')
        el?.scrollIntoView({block:'nearest',inline:'nearest'})
        el?.focus({preventScroll:true})
      })
    }
  }
  actions.current.piece=i=>{
    const row=room.pieces[i]
    if(row&&here===seat)chooseEntry(room.pair?.[0]??row,true,!!room.pair&&i===1)
  }
  actions.current.pick=pick
  const focusEntry=()=>{
    requestAnimationFrame(()=>{
      if(host.current?.dataset.inside==='plan'||host.current?.dataset.inside==='dot')
        host.current.parentElement?.querySelector<HTMLInputElement>('.cw-lens form:not(.cw-draft) input[placeholder]')?.focus({preventScroll:true})
    })
  }
  actions.current.chat=()=>{
    if(busy||drafting||touring||pane||focus.run||playing)return
    if(split){focusComposer();return}
    if(immersive&&(here||home)){
      showPane({kind:'thread'})
      return
    }
    pick(0)
    if(immersive)focusEntry()
  }
  const nextBook=useRef(false)
  useLayoutEffect(()=>{
    if(!nextBook.current)return
    nextBook.current=false
    if(immersive&&here==='standards'&&room.rows[0])chooseEntry(room.rows[0],true)
  },[room.offset,here,immersive])
  const instrument=()=>{
    if(!immersive||busy||drafting||!here||status!=='visible'||reading==='reading')return
    fold(false)
    if(here==='standards'&&room.rows.length){
      const next=Math.max(0,room.cursor-room.offset+1)
      if(next>=room.rows.length&&room.pages>1){
        nextBook.current=true
        room.turn((room.page+1)%room.pages)
      }else chooseEntry(room.rows[next%room.rows.length],true)
      return
    }
    sound.cue('snap')
    if(here==='plan')focusEntry()
    if(here==='dot'){room.clear();showLinks(undefined);queueOnly(!inbox)}
    if(here==='team'){log.choose('');log.range(60);toggleLog()}
    if(here==='traffic'||here==='leads'||here==='standards'){room.clear();room.refresh()}
  }
  actions.current.partner=i=>{
    const peer=peers[i]
    if(peer&&teamSlot>=0)pick(teamSlot,snapshot?.people.find(p=>(p.role==='owner'?'@owner':p.id)===peer.id)?.id??'')
  }
  actions.current.show=(id,x,y)=>{
    if(busy||!snapshot||here||status!=='visible'||pane||drafting||touring||id<=-10)return
    const peer=id<=-3?peers[-3-id]:undefined
    const index=peer?teamSlot:id===-2?0:id
    if(!items[index])return
    showMenu({index,peer:peer?.id,x,y})
  }
  const peerSlots=peers.map(p=>{
    const location=log.live.data?.positions.get(p.id)
    const slot=playing?playing.person===p.id?active:teamSlot:location?areas.indexOf(activitySlot(location,areas)):
      p.beacon==='focus'||!p.beacon&&p.card?.status==='active'?workSlot:teamSlot
    return Math.max(0,slot)
  })
  const wide=!!here&&immersive&&panoramic&&!touring&&!busy&&!drafting
  useLayoutEffect(()=>{if(!here||!immersive||touring)panorama(false)},[here,immersive,touring])
  const graph=snapshot&&wide&&here?panoramaBoard(snapshot,here,room.report,room.net,log,locale):undefined
  const columns=graph?.columns
  const frameKey=snapshot?JSON.stringify([wide,columns,snapshot.user.id,role,snapshot.plan.progress,pending,review,counts,
    routes.map(r=>[r.key,r.count]),playing?.seq,sky,spark,peerSlots,peerSignals,ownerId,peers.map(p=>[p.id,p.beacon,p.card?.status,p.unread,log.live.data?.positions.has(p.id)]),locale]):undefined
  useLayoutEffect(()=>{
    if(!snapshot){select(undefined);working(false);draft(undefined);fold(false);crewKeys.current.clear();return}
    const api=stage.current
    api?.select(active)
    for(const id of crewKeys.current.keys())if(!peers.some(p=>p.id===id))crewKeys.current.delete(id)
    api?.crew(peers.map((p,i)=>{
      const slot=peerSlots[i]
      const current=crewKeys.current.get(p.id)
      const lane=current?.lane??[0,1,2,3,4,5].find(n=>![...crewKeys.current.values()].some(entry=>entry.lane===n))??i
      const token=current?.token??Symbol()
      crewKeys.current.set(p.id,{token,lane})
      const highlight=playing?p.id===playing.person:here==='team'&&addressed?p.id===(snapshot.people.find(member=>member.id===partner)?.role==='owner'?'@owner':partner):!!p.unread&&p.id===sender
      return {slot,color:colours[lane+1],active:playing?highlight:!!p.beacon||!!p.unread||slot===workSlot||!!log.live.data?.positions.has(p.id),highlight,send:[],signal:peerSignals[i],route:{from:slot,lane,live:token}}
    }))
    const {xp,look}=snapshot.plan.progress
    api?.mission({skin:look.skin,color:look.color,badge:immersive?look.badge:undefined,xp,level:levelFor(xp).level,focus:!!mode&&mode!=='queued',artifact:object,
      detail:selected,wideRoom:wide,columns,readingDesk:immersive&&folded&&here!=='finance'&&here!=='expenses',thread:playing?undefined:phase,history:!!moments.preview,queued:pending,taskCount:counts.plan,beacons:immersive?spark:undefined,sky:immersive?sky:undefined,
      pieces:here&&seat===here&&!step?{seat:active,list:room.pieces.map(p=>p.kind),
        slot:picked&&!busy&&!drafting&&!just?room.slot:-1,pair:!!room.pair}:undefined,
      shortFlight:!!step||!!playing,interaction:mode,camera:step||playing?'follow':here?'desk':undefined,replay:!!focus.replay||!!playing,
      signals:items.map(z=>z.id==='team'?+roster.some(p=>p.unread>0):z.id==='dot'&&review?2:counts[z.id]?1:0)})
  },[active,frameKey,status,view,mode,object,here,folded,step,focus.replay,partner,sender,room.cursor,room.offset,room.slot,!!room.pair,room.pieces.map(p=>p.kind).join(','),phase,!!moments.preview,!!just,busy,drafting])
  const close=w('Закрити','Закрыть','Close','סגירה')
  const reset=w('Відцентрувати','По центру','Reset camera','מרכוז')
  const again=w('Повторити','Повторить','Retry','ניסיון חוזר')
  const focusComposer=()=>requestAnimationFrame(()=>{
    document.querySelector<HTMLTextAreaElement>('.wd-root:not([hidden]) .wd-thread [data-room-ask]')?.focus({preventScroll:true})
  })
  const showPane=(next:Pane)=>{
    sound.cue('glass')
    if(split&&next.kind==='thread'){focusComposer();return}
    display(next)
  }
  const apps=()=>showPane({kind:'apps',start:here})
  const dashboard=()=>showPane({kind:'dashboard',requested:here==='traffic'&&room.net?
    {board:'traffic',channel:room.net,lens:'orbit'}:undefined})
  const tools:Button[]=[{id:'apps',key:'G',Icon:Boxes,
    label:w('Застосунки','Приложения','Apps','יישומים'),open:apps},{id:'thread',key:'T',Icon:MessagesSquare,
    label:w('Гілка Dot','Ветка Dot','Dot thread','שיחת Dot'),open:()=>showPane({kind:'thread'})},{id:'dashboard',key:'D',Icon:ChartNoAxesCombined,
    label:w('Дашборди','Дашборды','Dashboards','לוחות בקרה'),open:dashboard}]
  const terminal=pane?.kind==='terminal'?pane.app:undefined
  const visible=snapshot&&!map&&status==='visible'
  const available=snapshot&&ready
  const sharedRewards=(immersive||map)&&!failed
  // Restore a verified device thread once, only on an unobstructed map.
  // Never steal the camera from a command, a route, or a drafted reply.
  const arrived=useRef<string|undefined>(undefined)
  useEffect(()=>{
    if(web)return
    if(!live||!immersive){arrived.current=undefined;return}
    if(!visible||!attached||arrived.current===live)return
    arrived.current=live
    if(!home||failed||here||pane||busy||drafting||menu||focus.run||chasing||log.open||drafts.current.size||
      new URLSearchParams(location.search).has('room')||history.state?.bosTerminal)return
    pick(areas.indexOf(home.id));fold(true)
  },[visible,!!attached,live,immersive])
  useOrbitRoute({visible:!!visible,orbit:immersive,areas,busy:!!web||!!pane||!!drafting||busy||!!menu||!!focus.run||!!playing||touring,
    resume:resume=>display({kind:'apps',resume}),
    arrive:(index,panel,hall)=>{
      pick(index);fold(true);panorama(!!hall)
      if(panel)display(panel==='apps'?{kind:panel,start:areas[index]}:{kind:panel})
    }})
  // Keep the original desktop mounted under the gallery. The user can
  // inspect any authorised object and go back to precisely the same draft.
  const pointTo=(app:ShelfTarget,lens:AppAim['lens']='front',back?:Subject)=>{
    const i=areas.indexOf(app.area)
    if(i<0||drafting||busy)return
    if(here!==app.area)pick(i,'',false,undefined,false)
    showPane({kind:'apps',start:app.area,back,aim:app.page?{id:app.page.id,lens}:undefined,restore:{area:here,folded}})
  }
  useCloudTools({snapshot,session,page:web,rendered:!!visible,pointTo,workflow:previewFlow,
    display:next=>{display(undefined);navigate(next)},
    // In-place visual tool. Never replace, read or submit the active draft.
    beside:split&&wideThread&&visible&&immersive&&stage.current?.dock?({board,lens,channel})=>
      setWeb(last=>last===web?{...web,board,angle:lens,channel:board==='traffic'?channel:undefined,metric:undefined}:last):undefined,
    active:!!snapshot&&(!!web||!map)&&!failed&&!touring&&(!pane||['thread','dashboard','apps'].includes(pane.kind)),
    busy:busy||!!drafting||!!menu||!!focus.run||!!playing||!!moments.preview,here,ids:items.map(x=>x.id),reload,
    overlay:pane?.kind,immersive,
    open:(i,show,lens)=>{
      if(web)navigate(undefined,false)
      if(items[i].id!==here||!show)pick(i,'',false,undefined,false)
      if(lens){panorama(lens==='panorama');fold(true)}
      if(!show)display(undefined)
      else showPane(show==='apps'?{kind:show,start:items[i].id}:{kind:show})
    },report:requested=>{if(web)navigate(undefined,false);showPane({kind:'dashboard',requested})}})
  const choice=selected===undefined?undefined:items[selected]
  const contact=menu?.peer?snapshot?.people.find(p=>p.id===menu.peer):undefined
  useLayoutEffect(()=>{
    const root=host.current?.parentElement
    const panel=root?.querySelector<HTMLElement>(':scope > .cw-lens, :scope > .cw-run, :scope > .cw-log')
    // A quick open and dismiss can happen between ResizeObserver deliveries.
    // In that case the temporary panel measurement outlives the panel unless
    // we explicitly return to the full frame before the next paint.
    if(!root||!panel){
      if(immersive&&visible)stage.current?.fit()
      return
    }
    const measure=()=>{
      const height=panel.offsetHeight+'px'
      if(root.style.getPropertyValue('--panel-height')===height)return
      root.style.setProperty('--panel-height',height)
      stage.current?.fit()
    }
    // The panel and the stage are siblings. Never resize one during the
    // other's resize delivery: WebKit would defer and lose that frame.
    let frame=0
    const obs=new ResizeObserver(()=>{
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;measure()})
    })
    // A just-received report can replace a spinner with a tall list. Fit
    // before paint, not one ResizeObserver cycle after the report is visible.
    const changes=new MutationObserver(measure)
    changes.observe(panel,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-expanded']})
    measure();obs.observe(panel)
    return ()=>{cancelAnimationFrame(frame);obs.disconnect();changes.disconnect();root.style.removeProperty('--panel-height')}
  },[visible,map,split,here,!!focus.run,seeLog,movie,immersive,touring])
  useEffect(()=>{
    if(selected!==undefined||returnTo.current===undefined)return
    // Restore focus after the camera and its pins have been laid out.
    const frame=requestAnimationFrame(()=>{
      const current=host.current
      const button=map?current?.parentElement?.querySelector<HTMLElement>('[data-map-index="'+returnTo.current+'"]')
        :current?.querySelector<HTMLElement>('[data-seat="'+returnTo.current+'"]')
      returnTo.current=undefined
      if(!current||document.activeElement!==document.body&&document.activeElement!==current)return
      const next=button&&getComputedStyle(button).visibility==='visible'?button:current
      next.focus({preventScroll:true})
    })
    return ()=>cancelAnimationFrame(frame)
  },[selected])
  const dismiss=()=>{
    if(busy||guide.busy)return
    guide.stop()
    if(selected!==undefined)sound.cue('dock')
    returnTo.current=selected
    if(updates.length)confirm(undefined)
    draft(undefined);fold(false);showLinks(undefined);select(undefined);address('');queueOnly(false)
  }
  const closeLog=()=>{
    follow(false);log.display(false)
    requestAnimationFrame(()=>host.current?.parentElement?.querySelector<HTMLButtonElement>('.cw-log-switch')?.focus({preventScroll:true}))
  }
  function toggleLog(){
    if(seeLog)return closeLog()
    showMenu(undefined);focus.dismiss();dismiss();if(live)follow(true);log.display(true)
  }
  const hovered=hovering===undefined||here&&!immersive?undefined:peers[hovering]
  const lastSeen=hovered&&!playing?log.live.data?.positions.get(hovered.id):undefined
  // A retry can unmount the focused control while a room stays open.
  useEffect(()=>{
    if(pane||!here&&!focus.run&&!seeLog)return
    const handle=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&!e.defaultPrevented&&!menu&&e.target===document.body){
        if(seeLog)return closeLog()
        if(!here)focus.dismiss()
        dismiss()
      }
    }
    window.addEventListener('keydown',handle)
    return ()=>window.removeEventListener('keydown',handle)
  })
  useLayoutEffect(()=>{
    // Only track a thread that is actually in view, after a verified read.
    if(split&&snapshot&&!failed&&web?.page==='thread')drafts.current.selectTopic(web.room??'dot',web.thread)
  },[split,web,snapshot,failed,drafts])
  function navigate(next?:Desktop,travel=true){
    if(busy||drafting)return
    if(next?.page==='thread'&&next.room&&!areas.includes(next.room))next={page:'thread',room:'dot'}
    if(next?.page==='thread'&&next.spatial){
      display({kind:'thread',topic:next.room});next=undefined
    }
    if(next?.page==='thread'&&travel&&next.room&&next.room!==here){
      const index=areas.indexOf(next.room)
      if(index>=0){pick(index,'',false,undefined,false);fold(true)}
    }
    setWeb(next)
    if(!history.state?.bosTerminal)history.replaceState(history.state,'',pageAddress(next))
    if(!next&&!pane)requestAnimationFrame(()=>host.current?.focus({preventScroll:true}))
  }
  useLayoutEffect(()=>{
    if(covered)return
    const frame=requestAnimationFrame(()=>stage.current?.fit())
    return ()=>cancelAnimationFrame(frame)
  },[covered,split,mini])
  const fromReport=({board,metric,channel}:ProjectionChoice):Desktop=>({
    page:'dashboards',board,metric,channel:board==='traffic'?channel:undefined
  })
  const discuss=(choice:ProjectionChoice,message:string,app?:string)=>{
    if(!snapshot||busy||drafting||!message)return
    const room=stationKey(boardArea(choice.board))
    if(!areas.includes(room))return
    const thread=crypto.randomUUID()
    drafts.current.set(draftKey(snapshot.user,room,thread),message)
    display(undefined)
    navigate({page:'thread',room,thread,app,origin:fromReport(choice)})
    sound.cue('link')
  }
  const drill=(board:Board,index:number,channel:ProjectionRequest['channel'])=>{
    if(web)navigate(undefined,false)
    display(undefined)
    if(board==='activity')return toggleLog()
    const id=areas.indexOf(boardArea(board))
    const scope=boardScope(board,index,channel)
    if(id>=0){
      pick(id,'',board==='dot'&&index===0,scope,false)
      if(board==='traffic')room.drill(board,conversion[index],channel)
      if(board==='leads')room.drill(board,funnel[index])
    }
  }
  // Keep the search hotkey available in any occupied 3D room. Never
  // displace a modal, a partially composed action, or a playing replay.
  useEffect(()=>{
    if(web||!here&&!map||!available||pane||touring||menu||focus.run||busy||drafting||playing)return
    const keys=(e:KeyboardEvent)=>{
      if(e.defaultPrevented||e.isComposing||e.repeat||e.altKey||e.shiftKey||!(e.metaKey||e.ctrlKey)||e.code!=='KeyK')return
      if(document.querySelector('dialog[open]:not(.cw-lens:not(:modal)),[role="menu"]')||(e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable=true]'))return
      e.preventDefault();e.stopPropagation()
      navigate({page:'search',origin:undefined,room:stationKey(here)})
    }
    window.addEventListener('keydown',keys,true)
    return ()=>window.removeEventListener('keydown',keys,true)
  })
  // A thread borrows the room's existing renderer. When the side view
  // disappears the camera resumes without creating another WebGL context.
  const projected=wideThread&&split&&immersive&&visible&&!failed&&stage.current?.dock
    ?{stage:stage.current,snapshot,areas,log,sound,busy:busy||!!drafting}:undefined
  const chart=projected&&web?.board?boardChoices(projected.snapshot,w).find(([id])=>id===web.board):undefined
  const openDesk=()=>{
    showMenu(undefined)
    if(seeLog)closeLog()
    const room=stationKey(here)
    navigate({page:'thread',room,thread:drafts.current.selectedTopic(room)})
  }
  // Inside a room the shared toolbar sits above the camera, keeping every
  // numbered object reachable even when the thread takes most of the window.
  const dockBridge=!!(split&&here)
  const bridge=visible&&!covered&&immersive&&!pane&&!focus.run&&!playing&&!moments.preview&&!seeLog&&!menu&&!busy&&!drafting&&!touring&&
      <Bridge inside={!!here} wide={wide} setLens={()=>{
        sound.cue(wide?'snap':'lift');panorama(!wide)
        if(!wide)fold(true)
      }} sound={sound} xp={snapshot.plan.progress.xp} mastery={()=>showPane({kind:'level'})} tools={split?tools.filter(item=>item.id!=='thread'):tools}/>
  const deskLabel=w('Робоча панель','Рабочая панель','Workspace panel','לוח עבודה')
  const agents=web?.page==='mcp'||web?.page==='connectors'||pane?.kind==='agents'
  // A new principal never inherits connector state or a pending read.
  return <AgentAccess key={snapshot?JSON.stringify([snapshot.user.id,role]):'offline'} active={!!snapshot&&!failed&&agents}>
    <AgentSignal.Provider value={personal}><LivePhase.Provider value={available&&live&&immersive&&!movie?codex.phase:undefined}><main data-model-run={taskRun?.phase} data-map={map||undefined} data-agent-visit={signal&&signal.client} inert={!!snapshot&&(!!terminal||covered||!!chart||split&&!wideThread)} data-studio={!snapshot?undefined:covered?'hidden':split?mini?'mini':'split':undefined} className="b3 cloud-world" data-overlay={pane?.kind} data-tour-active={touring||undefined} data-edition={view} data-chase={chasing&&!playing&&!focus.run||undefined} data-still={!motion||undefined} dir={dir} data-cloud={failed?'offline':available?'ready':status} data-pulse={pulse} data-object={object} data-desk={seat}
    data-crew-size={peers.length} data-crew-markers={peerSignals.filter(Boolean).length}
    data-replay={moments.preview?'thread':playing?'activity':focus.replay?'focus':undefined} data-exchange={inFlight} data-action={mode} data-visit={step} data-space="campus" data-room={here} data-panorama={wide||undefined} data-folded={folded&&here?'yes':undefined}
    onKeyDown={e=>{
      if(e.key==='Escape'&&!menu){if(moments.preview)return moments.seek();if(seeLog)return closeLog();if(!here)focus.dismiss();dismiss()}
      if(e.target!==host.current)return
      if(e.key==='Enter')pick(0)
      const hotkeys:Record<string,import('./stage').Action>={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',Home:'home','+':'in','-':'out'}
      if(Object.hasOwn(hotkeys,e.key)){e.preventDefault();stage.current?.control(hotkeys[e.key])}
    }}>
    <section key={'scene/'+(role??'inactive')} className="cw-scene" inert={map} data-inside={here} ref={host} tabIndex={0} aria-label={localSeat?'bOS Local 3D':'bOS Cloud 3D'}>
      {immersive&&<Deck zones={items} seat={selected} graph={graph} inbox={inbox} busy={busy||!!drafting||!!pane} visible={!!visible&&!!here&&!touring} apps={apps} dashboard={dashboard} wide={wide} thread={()=>showPane({kind:'thread'})}
        move={index=>{pick(index);if(folded)fold(true)}} interact={instrument} fold={()=>fold(v=>!v)} loading={reading==='reading'}/>}
      {visible&&!here&&!focus.run&&!playing&&!chasing&&!pane&&<Relations edges={routes} open={edge=>pick(edge.open,'',false,edge.key)}/>}
      <svg className="cw-tether" aria-hidden="true">
        <path data-lift=""/><path data-pair-shadow=""/><path data-pair-line=""/>
        <g data-pair-arrow="" visibility="hidden"><circle r="10"/><polygon points="-4,-6 6,0 -4,6 -2,0"/></g>
      </svg>
      {Array.from({length:shelfSize},(_,i)=>{
        const row=here&&here===seat&&!step?room.pieces[i]:undefined
        return <button key={'piece'+i} className="cw-piece" type="button" data-piece-button={i} hidden={!row}
          data-kind={row?.kind} disabled={!row||busy||!!drafting||touring} aria-pressed={!!row&&picked===row}
          title={row?.title} aria-label={row?(room.pair?(i?'B':'A'):String(room.offset+i+1))+' · '+row.title:undefined}
          onClick={()=>actions.current.piece(i)}>{room.pair?(i?'B':'A'):room.offset+i+1}
          {immersive&&row&&here!=='finance'&&here!=='expenses'&&<span className="orbit-tip" dir="auto" aria-hidden>{row.title}</span>}</button>
      })}
      <span data-peer-caption="" dir="auto">{hovered?.label}{lastSeen&&hovered&&' · '+items[peerSlots[hovering!]].name+
        ' · '+new Date(lastSeen.at).toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})}</span>
      {role&&items.map(({id,name,Icon},i)=><button type="button" key={i} style={{'--tone':colours[i]} as CSSProperties}
        title={labelFor(id,name)} data-seat={i} data-area={id} disabled={!visible||busy} aria-pressed={selected===i} data-arrival={!!mode&&active===i||undefined}
        aria-haspopup="dialog"
        onContextMenu={e=>{
          e.preventDefault()
          const box=e.currentTarget.getBoundingClientRect()
          actions.current.show(i,e.clientX||box.left,e.clientY||box.bottom)
        }} onKeyDown={e=>{
          if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'){
            e.preventDefault()
            const box=e.currentTarget.getBoundingClientRect()
            actions.current.show(i,box.left,box.bottom)
          }
        }}
        onClick={()=>pick(i)}><Icon aria-hidden/><span>{name}</span>{!!counts[id]&&<b>{counts[id]}</b>}
        {beacons[id]&&<Beacon cue={beacons[id]}/>}
        {active===i&&verb&&<em dir={dir}>{verb}</em>}
        {!here&&id==='dot'&&<em dir={dir} data-dot-count={pending} aria-live="polite">
          {dotLabel}{!!review&&!(active===0&&verb)&&<span className="cw-review-count">{reviewLabel}</span>}
        </em>}</button>)}
    </section>
    {map&&snapshot&&<Suspense fallback={<div className="cw-error"><LoaderCircle className="cw-spin"/></div>}>
      {!covered&&!pane&&<OrbitMap rooms={items} counts={counts} edges={routes} current={split?web.room??'dot':here} label={labelFor}
        queue={dotLabel} review={review?reviewLabel:''} split={split} disabled={busy||!!drafting}
        event={mode?verb:undefined} highlight={items[active]?.id} retry={view!=='map'?retry:undefined}
        select={i=>{
          if(split){
            if((web.room??'dot')!==items[i].id)navigate({page:'thread',room:stationKey(items[i].id)})
            focusComposer()
          }
          else pick(i)
        }}
        visit={edge=>{
          if(web)navigate(undefined,false)
          pick(edge.open,'',false,edge.key,false)
        }}
        open={page=>{
          if(page==='thread')openDesk()
          else if(page==='dashboards')navigate({page,board:boardChoices(snapshot,w).find(([key])=>key===(split?web.room:here))?.[0],origin:web})
          else navigate({page})
        }}/>}
    </Suspense>}
    {/* Reuse the thread's single award port. It never straddles the seam
        between the conversation and the 3D viewport or takes a click. */}
    {split&&wideThread&&!chart&&<div className="orb-thread-reward" ref={threadAward}/>}
    <div className="cw-hud">
      {snapshot&&!web&&!pane&&!focus.run&&!touring&&!menu&&<button type="button" className="cw-desktop" disabled={busy||!!drafting}
        aria-label={deskLabel} title={deskLabel} onClick={openDesk}><PanelLeftOpen/></button>}
      {available?<WorkLogButton team={role==='owner'} log={log} disabled={busy||!!drafting||!!focus.following} toggle={toggleLog}/>:
        <div className="cw-state" role="status">{failed?<CloudOff/>:<Cloud/>} {localSeat?'bOS Local':'bOS Cloud'} <i/></div>}
      {available&&!web&&!pane&&!choice&&!busy&&!menu&&!touring&&
        <Upgrade lang={locale} manual blocked={!!drafting}/>}
      {dockBridge&&bridge}
      {choice?<button className="cw-back" disabled={busy} onClick={dismiss}><ArrowLeft/>{w('Весь простір','Всё пространство','All areas','כל המרחב')}</button>:
        <button title={close} aria-label={close} disabled={busy} onClick={()=>location.assign('/crm')}><X/></button>}
    </div>
    {visible&&!covered&&immersive&&!pane&&!focus.run&&!playing&&!moments.preview&&!seeLog&&!menu&&!busy&&!drafting&&!here&&!chasing&&<Entrance guide={guide} introduce={!live&&!showing&&!snapshot.plan.progress.xp&&!snapshot.briefs.length&&!confirmation}/>}
    {!dockBridge&&bridge}
    {available&&pane?.kind==='apps'&&<ApplicationGuard back={()=>display(undefined)}><Suspense fallback={<span className="cw-state" role="status"><LoaderCircle className="cw-spin"/></span>}>
      <StationApps key={pane.start??'main'} aim={pane.aim} resume={pane.resume} session={session} s={snapshot} stage={stage} here={here} sound={sound.cue}
        travel={id=>{const index=areas.indexOf(id);if(id!==here&&index>=0){pick(index);fold(true)}}} start={pane.start} initial={pane.initial} close={()=>{
          const before=pane.restore
          if(before&&before.area!==here){
            const index=before.area?areas.indexOf(before.area):-1
            if(index>=0){pick(index,'',false,undefined,false);fold(before.folded)}
            else dismiss()
          }
          display(previous(pane))
        }}
        launch={(app,resume)=>{
          const index=areas.indexOf(app.area)
          if(index>=0&&app.area!==here){pick(index);fold(true)}
          showPane({kind:'terminal',app,resume,back:pane.aim?pane.back:undefined})
        }}/>
    </Suspense></ApplicationGuard>}
    {available&&pane?.kind==='thread'&&<SpatialThread key={stationKey(here)+'/'+(pane.anchor??'')} s={snapshot}
      anchor={pane.anchor} onSelect={id=>display({kind:'thread',topic:id})}
      replies={other} openReply={target=>{
        const i=areas.indexOf(target.room)
        if(i<0||drafting||busy)return
        drafts.current.selectTopic(target.room,target.thread)
        if(here!==target.room)pick(i,'',false,undefined,false)
        display({kind:'thread',topic:target.room,anchor:target.anchor})
      }} initial={pane.topic??stationKey(here??home?.id)} channel={dotChannel} native={attached}
      session={session} log={log} flat={!visible} created={pane.created} awardSlot={threadAward}
      show={dest=>{
        const target=spatialPanel(dest,!!visible)
        if(target)showPane(target)
        else {display(undefined);navigate(dest)}
      }}
      scene={immersive&&!map?(room,kind,client)=>showPane(shortcutPane(kind,client,room)):undefined}
      pointTo={(app,back)=>pointTo(app,'front',back)}
      launch={(app,back)=>showPane({kind:'terminal',app,back})}
      task={(task,back)=>showPane({kind:'task',task,back})}
      rewards={immersive&&!map?(back,created)=>showPane({kind:'level',album:true,back,created}):undefined}
      level={immersive&&!map?back=>showPane({kind:'level',back}):undefined}
      close={()=>display(undefined)} visit={id=>{const i=areas.indexOf(id);display(undefined);if(i>=0)pick(i)}}
      busy={busy} working={working} drafting={draft} completed={receipt} reload={reload} drafts={drafts.current} sound={sound.cue}/>}
    {available&&pane?.kind==='dashboard'&&<Dashboard snapshot={snapshot} stage={stage} area={here} requested={pane.requested} log={log} sound={sound.cue} discuss={discuss}
      close={choice=>{
        display(previous(pane))
        if(web?.page==='dashboards')navigate({...fromReport(choice),origin:web.origin},false)
      }} jump={drill}/>}
    {available&&pane?.kind==='agents'&&<ApplicationGuard back={()=>display(previous(pane))}><Suspense fallback={<div className="cw-state" role="status"><LoaderCircle className="cw-spin"/></div>}>
      <AgentBay stage={stage} initial={pane.client??web?.client} sound={sound.cue} close={()=>display(previous(pane))}
        open={client=>{display(undefined);navigate({page:'mcp',client})}}/>
    </Suspense></ApplicationGuard>}
    {available&&pane?.kind==='level'&&<Mastery albumFirst={pane.album} stage={stage} viewer={snapshot} xp={snapshot.plan.progress.xp} sound={sound.cue} close={()=>display(previous(pane))}/>}
    {snapshot&&(pane?.kind==='settings'||!here&&!focus.run&&!seeLog&&!menu&&!busy&&!drafting)&&<WorldSettings
      onClose={pane?.kind==='settings'?()=>display(previous(pane)):undefined} view={view} motion={motion} setMotion={setMotion} xp={snapshot.plan.progress.xp} sound={sound} sky={sky} onSky={setSky}
      onChange={next=>{
        rememberScene(next)
        follow(next==='classic'&&!!live&&desktopLog())
        retry();setView(next)
      }}/>}
    {visible&&signal&&here&&!web&&!pane&&!movie&&<div className="cw-feed">
      <button onClick={()=>navigate({page:'mcp'})} data-agent-review disabled={busy||!!drafting}><PhaseIcon phase={signal.review?'waiting':'checking'}/>
        <span><bdi>{clientName[signal.client]}</bdi> · {agentVerb(signal,w)} · <ReadTime at={signal.at}/></span></button>
    </div>}
    {visible&&live&&!movie&&<div className="cw-feed" data-signal={codex.phase}>
      <button type="button" className="cw-dot" disabled={busy||!!drafting||!!focus.following} aria-expanded={seeLog}
        title={w('Активність цього треду','Активность этого треда','Activity in this thread','פעילות השרשור הזה')}
        onClick={toggleLog}>{immersive?<PhaseIcon phase={codex.phase}/>:<Sparkles/>}<span role="status">Codex · {phases[codex.phase]}</span></button>
      {home&&<button type="button" data-anchored={home.id} title={home.name+' · Codex'} aria-label={home.name+' · Codex'} disabled={busy||!!drafting||!!focus.following}
        onClick={()=>{if(home.id!==here){pick(areas.indexOf(home.id));fold(true)}else showPane({kind:'thread'})}}><home.Icon/></button>}
      <button type="button" data-unlink aria-label={w('Від’єднати тред','Отключить тред','Disconnect thread','ניתוק השרשור')}
        title={w('Від’єднати тред','Отключить тред','Disconnect thread','ניתוק השרשור')}
        onClick={()=>{void codex.pick?.();link(undefined);follow(false)}}><Unlink/></button>
    </div>}
    {!available&&<div className="cw-error" role="status">
      {failed&&signedOut?w('Термін входу закінчився. Увійди знову.','Сеанс завершён. Войди снова.','Your session has ended. Sign in again.','ההפעלה הסתיימה. יש להיכנס שוב.'):
      failed?w('Зв’язок із сервером втрачено. Дії призупинено.','Связь с сервером потеряна. Действия приостановлены.','Server disconnected. Actions paused.','אין חיבור לשרת. הפעולות הושהו.'):
      <LoaderCircle className="cw-spin"/>}
      {failed&&drafts.current.size>0&&<small data-draft-paused>{w('Чернетки залишаються у вкладці до 5 хвилин. Нічого не надсилається.',
        'Черновики остаются во вкладке до 5 минут. Отправка остановлена.',
        'Drafts stay in this tab for up to 5 minutes. Nothing is being sent.',
        'הטיוטות נשארות בלשונית עד 5 דקות. דבר אינו נשלח.')}</small>}
      {failed&&signedOut?<button data-desk-signin onClick={()=>location.replace('/crm')}>
        {w('До входу','Войти','Sign in','כניסה')}</button>:failed&&<button onClick={reload}><RefreshCw/>{again}</button>}
    </div>}
    {visible&&moments.frames&&<Moments moments={moments}/>}
    {visible&&<nav aria-label="3D" className="cw-camera">
      <button title={reset} aria-label={reset} onClick={()=>stage.current?.control('home')}><Scan/></button>
      {immersive&&!pane&&!choice&&!focus.run&&<OrbitControls active={chasing} change={on=>stage.current?.chase(on)}/>}
      <button aria-label="−" onClick={()=>stage.current?.control('out')}><Minus/></button>
      <button aria-label="+" onClick={()=>stage.current?.control('in')}><Plus/></button>
      {!web&&!pane&&!choice&&!here&&!seeLog&&!focus.run&&!menu&&!busy&&!drafting&&<CommandDock items={items} counts={counts} snapshot={snapshot} session={session}
        events={{log,go:navigate,prepare,pointTo:immersive||map?app=>pointTo(app):undefined,
          chart:immersive&&!map?requested=>showPane({kind:'dashboard',requested}):undefined,
          scene:immersive?(kind,client)=>showPane(shortcutPane(kind,client)):undefined,select:id=>pick(areas.indexOf(id)),launch:app=>showPane({kind:'terminal',app}),
          task:task=>showPane({kind:'task',task}),contact:id=>pick(areas.indexOf('team'),id)}}
        pending={pending} log={toggleLog} select={(i,only)=>{
          pick(i,'',only)
          if(i===0&&!only)requestAnimationFrame(()=>{
            host.current?.parentElement?.querySelector<HTMLInputElement>('.cw-lens input[placeholder]')?.focus({preventScroll:true})
          })
        }}/>}
    </nav>}
    {snapshot&&<DotConsent key={'consent/'+snapshot.user.id}/>}
    {visible&&menu&&items[menu.index]&&(!menu.peer||contact)&&<ObjectActions at={menu} area={items[menu.index].id}
      title={contact?.name??items[menu.index].name} close={()=>showMenu(undefined)}
      zoom={()=>stage.current?.frame(menu.index)} open={()=>pick(menu.index,contact?.id)}
      visit={immersive?target=>{
        const area=items[menu.index].id
        pick(menu.index);fold(true)
        if(target==='panorama')panorama(true)
        else showPane(target==='apps'?{kind:target,start:area}:{kind:target})
      }:undefined}
      ask={()=>{
        if(!immersive||contact){pick(0);return}
        pick(menu.index);fold(true);showPane({kind:'thread'})
      }} inbox={()=>pick(0,'',true)} check={focus.start}/>}
    {visible&&!choice&&<FocusCard focus={focus} visit={stop=>pick(stop==='plan'?workSlot:stop==='expenses'?money:0,'',stop==='queue')}/>}
    {available&&movie?<Replay log={log} expand={()=>setCinema(false)} close={closeLog}/>:available&&seeLog&&
      <WorkLogPanel watch={immersive&&!map?()=>setCinema(true):undefined} pulse={live?codex:undefined} auto={!!live&&followLog}
        team={role==='owner'} log={log} close={closeLog} areas={areas} openRoom={area=>pick(areas.indexOf(area))}/>}
    {snapshot&&pane?.kind==='task'&&<TaskCard key={snapshot.user.id+'/'+role+'/'+pane.task.id} task={pane.task}
      stage={visible&&immersive&&canProject?stage:undefined} progress={snapshot.plan.progress} sound={sound.cue} close={()=>display(previous(pane))}
      reload={reload} saved={step=>{
        pane.onStep?.(step)
        const done=step==='done'
        display(previous(pane,step));if(done)room.clear()
        if(!done)sound.cue('stamp')
        confirm({area:'plan',object:'task',event:'finished',saved:true,change:done?'complete':'updated'})
      }}/>}
    {visible&&touring&&<Orientation guide={guide} user={snapshot.user} open={(action,app)=>{
      showPane(action==='apps'?{kind:action,start:here,initial:app}:{kind:action})
    }}/>}
    {available&&choice&&(!touring||map)&&!(map&&split)&&<Lens sideThread={web?.page==='thread'} editTask={task=>showPane({kind:'task',task})} onActivity={minutes=>{log.choose('');log.range(minutes);toggleLog()}} focus={focus} dotChannel={dotChannel} key={snapshot.user.id+role+choice.id} area={choice.id} name={choice.name} snapshot={snapshot}
      to={partner} inbox={inbox} filter={value=>{room.clear();showLinks(undefined);queueOnly(value)}} pulse={live?codex:undefined}
      drafts={drafts.current} unfilter={()=>{showLinks(undefined);room.clear()}} folded={folded} fold={fold} room={room} pick={(row,mate)=>chooseEntry(row,false,mate)}
      immersive={(map||immersive)&&choice.shape!=='ledger'}
      drafting={draft}
      completed={receipt}
      dismiss={dismiss} busy={busy} working={working} reload={reload}/>}
  </main>
    {snapshot&&web&&<div className="wd-root" hidden={!!pane} inert={!!pane}>
      <ApplicationGuard back={()=>navigate(undefined,false)}><Suspense fallback={<div className="cw-state" role="status"><LoaderCircle className="cw-spin"/></div>}>
        <WebDesk canResume={canResume&&immersive&&!!visible&&!failed} key={snapshot.user.id+'/'+role} session={session} active={web} go={navigate} collapsed={mini} collapse={collapse}
          projector={projected?{scope:projected,board:chart,change:part=>{
            setWeb(last=>last?.page==='thread'?{...last,...part}:last)
            if(!part.board)requestAnimationFrame(()=>document.querySelector<HTMLTextAreaElement>('.wd-root:not([hidden]) [data-room-ask]')?.focus({preventScroll:true}))
          }}:undefined}
          log={log} prepare={prepare} offline={failed} spatial={!map}
          scene={immersive&&!map?(kind,client)=>showPane(shortcutPane(kind,client)):undefined}
          openReport={requested=>showPane({kind:'dashboard',requested})} drill={drill} discuss={discuss}
          task={task=>showPane({kind:'task',task})}
          contact={id=>{const i=areas.indexOf('team');if(i>=0){navigate(undefined,false);pick(i,id,false,undefined,false)}}}
          pointTo={immersive||map?app=>pointTo(app):undefined}
          launch={app=>showPane({kind:'terminal',app})}
          thread={{s:snapshot,initial:stationKey(here),channel:dotChannel,native:attached,close:()=>navigate(),
            replies:other,openReply:target=>navigate({page:'thread',...target}),
            rewards:immersive&&!map?()=>showPane({kind:'level',album:true}):undefined,
            openTask:(task,onStep)=>showPane({kind:'task',task,onStep}),
            visit:id=>{const i=areas.indexOf(id);navigate(undefined,false);if(i>=0)pick(i,'',false,undefined,false)},
            busy,working,drafting:draft,completed:receipt,reload,drafts:drafts.current,sound:sound.cue}}/>
      </Suspense></ApplicationGuard>
    </div>}
    {snapshot&&workflow&&!failed&&<FlowOverlay initial={workflow} log={log} session={session} areas={areas} updated={reload}
      launch={app=>showPane({kind:'terminal',app})} close={()=>previewFlow(undefined)}/>}
    {snapshot&&proposed&&<ApplicationGuard back={()=>prepare(undefined)}><Suspense>
      <QuickTask s={snapshot} attempts={drafts.current} {...proposed} busy={busy} offline={failed} working={working} close={name=>{
        prepare(undefined)
        if(!name)return
        receipt('task',true);reload()
        if(web)navigate({page:'dashboards',board:'plan',metric:0})
        else if(areas.includes('plan'))pick(areas.indexOf('plan'))
      }}/>
    </Suspense></ApplicationGuard>}
    {snapshot&&terminal&&<ApplicationGuard back={()=>display(undefined)}><Suspense fallback={<span className="cw-state" role="status"><LoaderCircle className="cw-spin"/></span>}>
      <Terminal key={terminal.page.id+'/'+(pane?.kind==='terminal'?pane.visit??0:0)} areas={areas} sharedRewards={sharedRewards} session={session} app={terminal} resume={pane?.kind==='terminal'&&pane.resume} room={items.find(z=>z.id===terminal.area)?.name??'Orbit'}
        scope={immersive&&visible&&!failed&&stage.current?{snapshot,stage:stage.current,areas,log,sound,busy:busy||!!drafting}:undefined}
        back={(next,page)=>{
          reload();room.refresh();sound.cue('dock')
          if(typeof next==='object'){
            if('launch' in next){
              showPane({kind:'terminal',app:next.launch,back:pane?.kind==='terminal'?pane.back:undefined,
                visit:pane?.kind==='terminal'?(pane.visit??0)+1:1})
              return
            }
            display(undefined)
            discuss(next.choice,next.draft,page.id)
            return
          }
          if(next==='mcp'){
            display(undefined)
            navigate({page:'mcp'})
            return
          }
          if(next==='thread'){
            display(undefined)
            const subject=stationKey(localStation(page,areas))
            const old=web?.page==='search'?web.origin:web
            navigate({page:'thread',room:subject,app:page.id,thread:old?.page==='thread'&&old.room===subject?old.thread:undefined})
            return
          }
          if(web){
            display(undefined)
            if(next==='apps')navigate({page:'apps'})
            return
          }
          display(next==='apps'?{kind:'apps',start:here}:next==='room'||!pane?undefined:previous(pane))
          if(next==='room')requestAnimationFrame(()=>host.current?.focus({preventScroll:true}))
        }}/>
    </Suspense></ApplicationGuard>}
    {snapshot&&sharedRewards&&<Milestone key={'experience/'+snapshot.user.id+'/'+role} slot={threadAward} xp={snapshot.plan.progress.xp} sound={sound}
      playing={!!playing||!!focus.replay||!!moments.preview} inApp={!!terminal} motion={motion} direction={dir}/>}
  </LivePhase.Provider></AgentSignal.Provider></AgentAccess>
}
