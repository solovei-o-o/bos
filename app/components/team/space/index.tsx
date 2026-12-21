'use client'
import {useContext,useEffect,useRef,useState,type CSSProperties,type KeyboardEvent} from 'react'
import {ArrowLeft,ArrowRight,History,Radio,Ellipsis,Box,Boxes,Grid2X2,PanelTopClose,ChevronLeft,ChevronRight,Focus,Layers3,List,Maximize2,Minimize2,
  Minus,Move3D,Pause,Play,Plus,View,Rotate3D,RotateCcw,RotateCw,Sparkles,X} from 'lucide-react'
import {serverSeat} from '../../../lib/server-seat'
import {words} from '../../../lib/journey'
import type {Page} from '../../../lib/team-navigation'
import type {Daily} from '../../../lib/daily'
import {useI18n} from '../../i18n'
import {ui} from '../../i18n/interface'
import {team,useLoad,type Desk} from '../tools'
import {useFeedback} from '../feedback'
import {Together} from './Together'
import {openMessenger} from '../messenger-state'
import {places,itinerary,type MapInfo,type Door} from './catalogue'
import {colours,type SceneName,type Shape} from './layout'
import type {Stage,Action} from './stage'
import {Launchpad} from '../private/Launchpad'
import {Playback} from './Playback'
import {Mission,destinations} from './Mission'
import type {AlertSignal} from '../alerts'
import {Presence,useFloor} from './Presence'
import {Shortcuts,shortcuts} from './Shortcuts'
import {WorkMenuContext} from '../../work-menu/context'
import {Directory,seatFor} from './Directory'
import './space.css'
import {Console} from './Console'
import {Signal,useSignal} from './Signal'
import './dock.css'
import './playback.css'

type Props={alerts:AlertSignal[];readAlert:(id?:string)=>void;codex?:boolean;watch:boolean;screen:(value:boolean)=>void;exitScene:()=>void;panel?:Page;scene:SceneName;pages:Page[];go:(id:string)=>void;open:(path:string)=>unknown;desk:Desk;badges:Record<string,number>;motion:boolean;failed:boolean}
const colour=(n:number)=>({'--place':colours[n]}) as CSSProperties
export default function Space(props:Props&{live?:string}){
  const {scene,panel,exitScene,pages,desk,badges,motion,failed,open,go}=props
  const {locale,dir}=useI18n(),w=words(locale)
  const map=useLoad<MapInfo>(scene==='core'?'/api/bos/core?space':null,30000)
  const day=useLoad<Daily>(scene==='workspace'?team+'day?lang='+locale:null,30000)
  const {cue}=useFeedback()
  const [directory,browse]=useState(false),{watch,screen}=props
  const button=useRef<HTMLButtonElement>(null)
  const endWatch=()=>{screen(false);requestAnimationFrame(()=>button.current?.focus({preventScroll:true}))}
  const [current,select]=useState(0)
  const [responding,working]=useState(false)
  const track=useSignal(!!props.codex&&!failed,props.live,!watch&&!failed)
  const thinking=track.phase==='thinking'||responding
  const acting=track.action||track.phase==='acting'
  const pulse=thinking?'thinking':acting?'acting':track.dot!=='ready'?track.dot:track.phase
  const [target,assign]=useState<string>()
  const [guide,setRoute]=useState<string[]>()
  const [expanded,expand]=useState(false),[pocket,together]=useState(false)
  const [stopped,pause]=useState(false),[list,toggle]=useState(false)
  const [status,state]=useState<'opening'|'visible'|'broken'>('opening')
  const view=useRef<HTMLDivElement>(null),sceneRef=useRef<HTMLElement>(null)
  const api=useRef<Stage|undefined>(undefined)
  const records=scene==='core'?map:day
  const disabled=failed||!!records.error
  const crew=useFloor(!disabled&&!watch)
  const stops=places({pages,desk,badges,scene,failed:disabled,
    summary:disabled?undefined:map.data,today:disabled?undefined:day.data,w})
  // Use the desk already in the scene for a module without a permanent
  // seat. Keep the same mesh, camera, hit target and page allowlist.
  const temporary=panel??pages.find(p=>p.id===target)
  if(temporary&&!stops.some(p=>p.id===temporary.id||p.links.some(l=>l.page===temporary.id))){
    const i=stops.findIndex(p=>p.id===(scene==='workspace'?'overview':'workspace'))
    if(i>=0){
      const ledger=temporary.id==='finance'&&(desk.owner||desk.role==='finance')
      const name=ledger?'bOS Finance':ui(temporary.name)
      stops[i]={...stops[i],id:temporary.id,name,note:w('Робоче місце','Рабочее место','My desk','שולחן העבודה'),
        links:[{page:temporary.id,label:name,href:ledger?'/crm?view=finance&show=ledger':undefined}]}
    }
  }
  const signals=disabled?[]:props.alerts??[]
  const {seats}=destinations(signals,pages,stops)
  const shapeKey=stops.map(p=>p.shape).join(' ')
  const moving=!stopped&&motion&&!pocket
  const here=stops[current]??stops[0]
  const menu=useContext(WorkMenuContext)
  const sceneMenu=(i:number,x:number,y:number)=>{
    const selector=i<=-3?'[data-companion="'+(-3-i)+'"]':i===-2?'[data-crew=talk]':'[data-seat="'+i+'"]'
    const trigger=sceneRef.current?.querySelector<HTMLElement>(selector)
    if(trigger)menu?.open(trigger,true,{x,y})
  }
  function ask(area:string){
    expand(false)
    openMessenger({assistant:true,draft:w(`Допоможи з розділом «${area}». `,`Помоги с разделом «${area}». `,`Help me with ${area}. `,`עזרה באזור ${area}. `)})
  }
  const rtl=dir==='rtl'
  const Forward=rtl?ArrowLeft:ArrowRight,Prev=rtl?ChevronRight:ChevronLeft,Next=rtl?ChevronLeft:ChevronRight
  const [reduce,reduceMotion]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
  const talk=()=>{expand(false);openMessenger({assistant:true})}
  function activate(i:number){
    if(stops[i]?.id==='assistant'){pick(i);talk();return}
    pick(i)
    if(panel&&stops[i])run(stops[i].links[0])
  }
  const actions=useRef({moving,current,cue,talk,activate,crew,sceneMenu})
  actions.current={moving,current,cue,talk,activate,crew,sceneMenu}
  useEffect(()=>{
    if(!panel)return
    expand(false)
    together(false)
    setRoute(undefined)
    select(seatFor(panel,stops))
  },[panel?.id,shapeKey])
  const control=(a:Action)=>api.current?.control(a)
  const pick=(i:number)=>{
    if(actions.current.current!==i)actions.current.cue('tap')
    if(stops[i]?.id!==target)assign(undefined)
    setRoute(undefined);select(i)
  }
  const tour=scene==='workspace'&&guide?.length?guide.filter(id=>stops.some(s=>s.id===id)):undefined
  const tourStep=tour?.indexOf(here.id)??-1
  const guided=tour&&tourStep>=0&&!disabled
  function visit(id?:string,route?:string[]){
    const index=stops.findIndex(s=>s.id===id)
    if(index<0){pick(0);api.current?.control('home');return}
    assign(undefined);setRoute(route);select(index);cue('tap');api.current?.control('guide')
  }
  const useList=list||status==='broken'
  useEffect(()=>{
    const media=matchMedia('(prefers-reduced-motion: reduce)')
    const change=()=>reduceMotion(media.matches)
    media.addEventListener('change',change)
    return ()=>media.removeEventListener('change',change)
  },[])
  useEffect(()=>{
    const host=view.current
    if(useList||watch||!host)return
    let active=true
    const broken=()=>{if(active)state('broken')}
    state('opening')
    // Loading the engine and allocating a GPU context are explicit choices.
    // Normal chat, sign-in and the 2D desk never import this chunk.
    import('./stage').then(({mount})=>{
      if(!active)return
      api.current=mount({host,scene,shapes:shapeKey.split(' ') as Shape[],focus:actions.current.current,
        move:actions.current.moving,menu:(i,x,y)=>actions.current.sceneMenu(i,x,y),pick:i=>actions.current.activate(i),talk:()=>actions.current.talk(),partner:i=>actions.current.crew.inspect(i),broken,ready:()=>{if(active)state('visible')}})
    }).catch(broken)
    return ()=>{
      active=false
      // The router remounts a new Space even between adjacent 3D views.
      // Only hand off the GPU when the next 3D host is already on screen.
      api.current?.release(!host.ownerDocument.querySelector('.b3-stage'))
      api.current=undefined
    }
  },[useList,scene,shapeKey,watch])
  useEffect(()=>{if(disabled&&watch)screen(false)},[disabled,watch,screen])
  useEffect(()=>{api.current?.crew(crew.orbits)},[crew.fingerprint,status])
  useEffect(()=>{api.current?.select(current)},[current])
  useEffect(()=>{api.current?.motion(moving)},[moving])
  useEffect(()=>{
    if(!expanded&&!watch)return
    const root=sceneRef.current,outer=root?.closest('.ym')
    if(!root||!outer)return
    const panes=outer.querySelectorAll<HTMLElement>('.ym-sidebar,.ym-bottom,.ym-main>.ym-inner,.ym-main>.ym-top > :not(dialog)')
    const before=Array.from(panes,p=>p.inert)
    for(const p of panes)p.inert=true
    const escape=(e:globalThis.KeyboardEvent)=>{
      if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('dialog[open]'))return
      if(!root.contains(document.activeElement)&&document.activeElement!==document.body)return
      if(watch)endWatch()
      else expand(false)
    }
    root.focus({preventScroll:true})
    window.addEventListener('keydown',escape)
    return ()=>{window.removeEventListener('keydown',escape);panes.forEach((p,i)=>{p.inert=before[i]})}
  },[expanded,watch])
  function run(link:Door){
    if(link.page==='pocket'){cue('menu');together(true);return}
    if(link.page==='guide'){
      const path=itinerary(stops,desk,day.data,disabled)
      visit(path[0],disabled?undefined:path);return
    }
    if(link.page==='copilot'){talk();return}
    if(!pages.some(p=>p.id===link.page))return
    expand(false)
    if(link.href)open(link.href)
    else go(link.page)
  }
  function step(delta:number){
    if(guided)visit(tour[tourStep+delta],tour)
    else pick((current+delta+stops.length)%stops.length)
  }
  function keyboard(e:KeyboardEvent<HTMLDivElement>){
    if(e.altKey||e.ctrlKey||e.metaKey)return
    if(e.key==='['||e.key===']'){step(e.key==='['?-1:1);e.preventDefault();return}
    if(e.target!==e.currentTarget)return
    const act=({ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',
      '+':'in','=':'in','-':'out','0':'home',Home:'home',f:'focus'})[e.key] as Action|undefined
    if(act){control(act);e.preventDefault()}
    else if(e.key==='Enter'){e.preventDefault();run(here.links[0])}
  }
  const left=w('Повернути ліворуч','Повернуть влево','Rotate left','סיבוב שמאלה')
  const right=w('Повернути праворуч','Повернуть вправо','Rotate right','סיבוב ימינה')
  const plus=w('Наблизити','Приблизить','Zoom in','הגדלה')
  const minus=w('Віддалити','Отдалить','Zoom out','הקטנה')
  const tilt=w('Змінити нахил камери','Изменить наклон камеры','Tilt camera','הטיית מצלמה')
  const finish=w('Завершити огляд','Завершить обзор','End tour','סיום הסיור')
  const focus=w('Роздивитися зблизька','Рассмотреть вблизи','Focus on selection','התמקדות בבחירה')
  const home=w('Початковий ракурс','Исходный ракурс','Reset camera','איפוס מצלמה')
  const widen=expanded?w('Повернути панелі','Вернуть панели','Show panels','הצגת לוחות'):
    w('На все вікно','На всё окно','Fill window','מילוי חלון')
  const motionLabel=stopped?w('Продовжити рух','Продолжить движение','Resume motion','המשך תנועה'):w('Зупинити рух','Остановить движение','Pause motion','עצירת תנועה')
  const change=useList?w('Перейти до 3D','Перейти в 3D','Open 3D','פתיחת תלת ממד'):w('Список','Список','List view','רשימה')
  const switchScene=(to:SceneName)=>open('/crm?view=space'+(to==='core'?'&scene=core':''))
  const close=w('Вийти з 3D','Выйти из 3D','Exit 3D','יציאה מתלת ממד')
  const messenger=w('Запитати помічника','Спросить помощника','Ask assistant','שאלה לעוזר')
  const help=w('Перетягуй, щоб оглянути. Щипок або колесо для масштабу.','Тяни для обзора. Щипок или колесо для масштаба.',
    'Drag to orbit. Pinch or scroll to zoom.','גרירה לסיבוב, צביטה או גלילה להגדלה.')
  const keys=w('Стрілки повертають камеру. Плюс і мінус змінюють масштаб. Квадратні дужки перемикають зони. Enter відкриває вибране. 0 повертає початковий вигляд.',
    'Стрелки поворачивают камеру. Плюс и минус меняют масштаб. Квадратные скобки меняют зону. Enter открывает раздел. 0 сбрасывает вид.',
    'Arrow keys rotate. Plus and minus zoom. Square brackets change the selected station. Enter opens it. Zero resets the camera.',
    'חיצים לסיבוב, פלוס ומינוס לזום, סוגריים מרובעים להחלפת תחנה, אנטר לפתיחה ואפס לאיפוס.')
  const playTitle=serverSeat?w('Наживо й повтор','Сейчас и повтор','Live & replay','שידור וחזרה'):w('Повтор','Повтор','Playback','הפעלה חוזרת')
  if(watch&&!disabled)return <section ref={sceneRef} className="b3" data-scene={scene} data-expanded data-theatre tabIndex={-1} aria-label={playTitle}>
    <Playback close={endWatch} scene={scene} motion={motion&&!stopped}/>
  </section>
  return <section ref={sceneRef} className="b3" aria-label="bOS 3D" tabIndex={-1} data-scene={scene}
    data-server={serverSeat||undefined} data-working={thinking||acting||undefined} data-pulse={pulse} data-view={useList?'list':status} data-expanded={expanded||undefined} style={colour(current)}>
    <Shortcuts stops={stops} crew={crew} ask={ask} talk={talk} open={open} all={()=>browse(true)}
      close={()=>expand(false)} choose={(i,d)=>{pick(i);run(d)}} focus={useList?undefined:i=>{
        pick(i);api.current?.select(i);control('focus')
      }}/>
    {directory&&<Directory pages={pages} badges={badges} active={panel?.id} onClose={()=>browse(false)}
      onOpen={p=>{expand(false);select(seatFor(p,stops));go(p.id)}}/>}
    <header className="b3-top">
      <div className="b3-tabs" dir="ltr">
        <button type="button" data-choose="core" aria-pressed={scene==='core'} onClick={()=>switchScene('core')}><Boxes/><span>bOS </span>Core</button>
        <button type="button" data-choose="workspace" aria-pressed={scene==='workspace'} onClick={()=>switchScene('workspace')}><Layers3/><span>bOS </span>Workspace</button>
      </div>
      <div className="b3-tools">
        {panel&&<button type="button" data-cam="return" title={w('Повернутися в простір','Вернуться в пространство','Return to space','חזרה למרחב')} aria-label={w('Повернутися в простір','Вернуться в пространство','Return to space','חזרה למרחב')} onClick={()=>switchScene(scene)}><PanelTopClose/></button>}
        {!disabled&&<button ref={button} type="button" data-cam="playback" title={playTitle} aria-label={playTitle} onClick={()=>{cue('menu');screen(true)}}>{serverSeat?<Radio/>:<History/>}<span>{playTitle}</span></button>}
        <button type="button" data-cam="sections" title={ui('Усі розділи')} aria-label={ui('Усі розділи')} onClick={()=>browse(true)}><Grid2X2/><span>{ui('Усі розділи')}</span></button>
        <button type="button" title={change} aria-label={change} data-cam="list" onClick={()=>{
          if(useList){state('opening');toggle(false)}else toggle(true)
        }}>{useList?<Box/>:<List/>}</button>
        <button type="button" title={widen} aria-label={widen} data-cam="expand" onClick={()=>expand(!expanded)}>{expanded?<Minimize2/>:<Maximize2/>}</button>
        <button type="button" title={close} aria-label={close} data-cam="close" onClick={exitScene}><X/></button>
      </div>
    </header>
    {props.codex&&<Signal source={track} area={panel?ui(panel.name):here.name} task={crew.next?.status} showTasks={()=>go('plan')} busy={responding}/>}
    <Presence state={crew} open={open} talk={talk} shrink={()=>expand(false)}>
      <Mission pages={pages} stops={stops} alerts={signals} read={props.readAlert} api={api} ready={status} busy={thinking||acting}
        levelUp={()=>open('/crm?view=profile&pane=tree')} selected={current} collapse={()=>expand(false)}
        route={i=>{pick(i);api.current?.select(i);control('guide')}}/>
    </Presence>
    {!disabled&&(!panel||expanded||['insights','traffic','campaigns','aio','adspower'].includes(panel.id))&&<Launchpad active={panel?.id} pages={pages} launch={url=>{expand(false);return open(url)}}/>}
    {disabled&&<div role="status" className="b3-warning">{ui('Не вдалося оновити дані. Перевірте з’єднання.')}</div>}
    {useList?<div className="b3-list">
      {status==='broken'&&<p role="status">{w('3D зараз недоступне. Обери зону зі списку.','3D сейчас недоступно. Выбери зону в списке.',
        '3D is unavailable. Select a station from the list.','תלת ממד אינו זמין כעת. ניתן לבחור תחנה מהרשימה.')}</p>}
      {stops.map((s,i)=><button type="button" key={s.id} data-row={s.id} {...shortcuts('place-'+s.id,s.name)} style={colour(i)}
        onClick={()=>{activate(i);control('home')}} aria-pressed={current===i}>
        <s.icon/><span><strong>{s.name}</strong><small>{s.note}</small></span><Next/>
      </button>)}
    </div>:<>
      <div className="b3-lens">
        <div className="b3-stage" ref={view} {...shortcuts('place-'+here.id,here.name)} tabIndex={0} role="group" aria-label={scene==='core'?'bOS Core 3D':'bOS Workspace 3D'}
          aria-describedby="b3-keys" onKeyDown={keyboard}>
          <span id="b3-keys" className="b3-sr">{keys}</span>
          {status==='opening'&&<div className="b3-loader" role="status"><Rotate3D/>{ui('Завантаження…')}</div>}
          {stops.map((s,i)=><button type="button" key={i} data-seat={i} data-beacon={seats[i]||undefined} data-dest={s.id} {...shortcuts('place-'+s.id,s.name)} style={colour(i)}
            onClick={()=>activate(i)} title={s.name} aria-label={s.name} aria-pressed={i===current}>
            <s.icon/><span>{s.name}</span>{!!s.count&&<b>{s.count>99?'99+':s.count}</b>}
          </button>)}
        </div>
      </div>
      <div className="b3-camera">
        {!guided&&<span className="b3-hint"><Move3D/>{help}</span>}
        {guided&&<button className="b3-end" data-end="tour" type="button" onClick={()=>visit()} title={finish} aria-label={finish}><Sparkles/><span>{finish}</span><X/></button>}
        <div dir="ltr">
          {([['left',left,RotateCcw],['right',right,RotateCw],['tilt',tilt,View],['out',minus,Minus],['in',plus,Plus],['focus',focus,Focus],['home',home,Rotate3D]] as const)
            .map(([id,text,Icon])=><button key={id} type="button" data-cam={id} onClick={()=>control(id)} title={text} aria-label={text}><Icon/></button>)}
          {motion&&!reduce&&<button type="button" data-cam="motion" onClick={()=>pause(!stopped)} aria-label={motionLabel} title={motionLabel}>
            {stopped?<Play/>:<Pause/>}</button>}
        </div>
      </div>
    </>}
    <div className="b3-inspector">
      <div className="b3-cycle">
        <button type="button" data-step="-1" onClick={()=>step(-1)} aria-label={w('Попередня зона','Предыдущая зона','Previous station','תחנה קודמת')}><Prev/></button>
        <button type="button" data-cam="quick" aria-haspopup={menu?.compact?'dialog':'menu'} title={menu?.label} aria-label={menu?.label+' · '+here.name}
          {...shortcuts('place-'+here.id,here.name)} onClick={e=>menu?.open(e.currentTarget,true)}><Ellipsis/></button>
        <button type="button" data-step="1" onClick={()=>step(1)} aria-label={w('Наступна зона','Следующая зона','Next station','תחנה הבאה')}><Next/></button>
      </div>
      <div className="b3-description" data-focus={here.id} aria-live="polite" aria-atomic="true"><h2>{here.name}{guided&&<small className="b3-progress" dir="ltr">{tourStep+1} / {tour.length}</small>}</h2><p dir="auto">{here.note}</p></div>
      <div className="b3-actions">
        {here.links.map((door,i)=><button type="button" key={door.page+":"+i} data-action={door.action??door.page} aria-haspopup={door.page==='pocket'?'dialog':undefined} onClick={e=>{
          if(door.page==='pocket')e.currentTarget.focus({preventScroll:true})
          run(door)}}>
          {door.label}{i===0&&<Forward/>}
        </button>)}
        {here.id!=='assistant'&&<button type="button" data-action="ask" title={messenger} aria-label={messenger} onClick={()=>{
          ask(here.name)
        }}><Sparkles/></button>}
      </div>
    </div>
    {(!props.codex||expanded)&&panel?.id!=='chat'&&<Console pages={pages} desk={desk} disabled={disabled} talk={talk} working={working}
      explore={()=>browse(true)} open={path=>{expand(false);return open(path)}} move={page=>{
        const present=stops.findIndex(s=>s.id===page.id||s.links.some(l=>l.page===page.id))
        const desk=stops.findIndex(s=>s.shape===(scene==='workspace'?'focus':'office'))
        const i=present<0&&desk>=0?desk:seatFor(page,stops)
        pick(i);assign(page.id);api.current?.select(i);control('guide')
      }}/>}
    {pocket&&here.links.some(link=>link.page==='pocket')&&<Together desk={desk} place={here.id} failed={disabled}
      open={path=>{expand(false);const done=open(path);if(done)together(false);return done}} close={()=>together(false)}/>}
  </section>
}
