import {Component,useCallback,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import {ArrowLeft,Box,Grid2X2,LoaderCircle,Maximize2,Minimize2,X} from 'lucide-react'
import type {Session} from '../../../leadgen/types'
import {DisplayProvider} from '../../../display/provider'
import {officeStyles} from '../../../auth/office-styles'
import {useI18n} from '../../../i18n'
import {words} from '../../../../lib/journey'
import {canNavigate} from '../../tools'
import {ui} from '../../../i18n/interface'
import {localStation,type Instrument} from './stations'
import type {ProjectionChoice} from './board-data'
import type {Area} from '../activity'
import {FlowButton} from '../desk/FlowButton'
import type {Page} from '../../../../lib/team-navigation'
import AppBench,{type Observatory} from './AppBench'
import TeamWorkspace from '../../workspace'
import {LiveStatus} from './LiveStatus'
import './terminal.css'

type Exit='room'|'apps'|'thread'|'mcp'|{launch:Instrument}|{choice:ProjectionChoice;draft:string}
class Isolation extends Component<{children:ReactNode;failed:ReactNode},{error:boolean}>{
  state={error:false}
  static getDerivedStateFromError(){return {error:true}}
  render(){return this.state.error?this.props.failed:this.props.children}
}

// An explicitly opened application borrows the existing module router for
// its filters and deeplinks. Only a constant marker goes in history.state.
// The real cloud scene stays mounted; never pass its live hash to the app.
export default function Terminal({session,app,back,room,areas,resume=false,scope,sharedRewards}:{
  areas:Area[];resume?:boolean
  session:Session;app:Instrument;room:string;scope?:Observatory;sharedRewards:boolean;back:(target:Exit,page:Page)=>void
}){
  const {locale,dir}=useI18n(),w=words(locale)
  const [guide,follow]=useState(app.workflow)
  const [big,expand]=useState(false)
  const [pin,toggle]=useState<boolean>()
  const [panoramic,zoom]=useState(false)
  const [broken,breakdown]=useState(false)
  const failed=useCallback(()=>{zoom(false);breakdown(true)},[])
  const [wide,fit]=useState(()=>matchMedia('(min-width: 1370px) and (min-height: 695px)').matches)
  const [page,show]=useState<Page>(app.page)
  const current=useRef(app.page)
  const display=useCallback((text:string,value:Page)=>{
    name(text)
    if(current.current.id===value.id)return
    current.current=value;show(value);follow(undefined)
  },[])
  useEffect(()=>{
    const mq=matchMedia('(min-width: 1370px) and (min-height: 695px)')
    const moved=()=>fit(mq.matches)
    mq.addEventListener('change',moved)
    return ()=>mq.removeEventListener('change',moved)
  },[])
  const [state,set]=useState<'wait'|'failed'|'ready'>('wait')
  const [attempt,retry]=useState(0)
  const [title,name]=useState(()=>ui(app.page.name))
  const exit=useRef<HTMLButtonElement>(null)
  const request=useRef<Exit|undefined>(undefined)
  const callback=useRef(back)
  callback.current=back
  const exitTo=useRef<(target:Exit)=>void>(()=>{})
  useLayoutEffect(()=>{
    const origin=new URL(location.href),state=history.state,heading=document.title
    const address=new URL(app.page.href,origin.origin)
    let opened=false,disposed=false,leaving=false,timer=0
    const frame={bosTerminal:true}
    const finish=(target:Exit,replace=true)=>{
      if(disposed||leaving)return
      leaving=true
      if(replace)history.replaceState(state,'',origin)
      callback.current(target,current.current)
    }
    const pop=(e:PopStateEvent)=>{
      const q=new URLSearchParams(location.search)
      if(location.pathname!==origin.pathname||q.get('view')!=='space'||q.get('mode')!=='cloud')return
      e.stopImmediatePropagation()
      if(!request.current&&!canNavigate()){
        history.pushState(frame,'',address)
        return
      }
      finish(request.current??'room',false)
    }
    exitTo.current=next=>{
      if(disposed||request.current||!canNavigate())return
      request.current=next
      if(opened&&history.state?.bosTerminal===true){
        history.back()
        timer=window.setTimeout(()=>finish(next),400)
      }else finish(next)
    }
    if(address.origin!==origin.origin||address.username||address.password||address.hash)throw Error('Station route')
    window.addEventListener('popstate',pop,true)
    exit.current?.focus({preventScroll:true})
    request.current=undefined
    set('wait')
    officeStyles(true).then(()=>{
      if(disposed||leaving)return
      // Forward already occupies a history entry. Reuse it to keep a
      // forward/back loop from accumulating empty history entries.
      if(resume)history.replaceState(frame,'',address)
      else history.pushState(frame,'',address)
      opened=true
      set('ready')
    }).catch(()=>{if(!disposed&&!leaving)set('failed')})
    return ()=>{
      disposed=true
      window.removeEventListener('popstate',pop,true)
      window.clearTimeout(timer)
      if(opened&&!leaving&&history.state?.bosTerminal===true)history.replaceState(state,'',origin)
      document.title=heading
    }
  },[app,attempt,resume])
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.repeat||document.querySelector('dialog:modal,[role=menu],.ym-modal,.ym-commands'))return
      if(e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,[contenteditable=true],[aria-expanded=true]'))return
      e.preventDefault()
      if(panoramic){zoom(false);return}
      if(pin&&!wide){toggle(false);return}
      if(big)expand(false)
      else exitTo.current('room')
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[big,panoramic,pin,wide])
  const switcher=useRef<HTMLButtonElement>(null)
  const canShow=!!scope?.stage.dock&&state==='ready'&&!broken
  // Keep the native width of ledger screens. Their scene is always opt-in.
  const scene=canShow&&(panoramic||(!big&&(pin??(wide&&page.group!=='money'))))
  const previous=useRef(false)
  useLayoutEffect(()=>{
    if(previous.current&&!scene) switcher.current?.focus({preventScroll:true})
    previous.current=scene
  },[scene])
  const stageLabel=scene?w('Сховати 3D','Скрыть 3D','Hide 3D','הסתרת תלת ממד'):w('Показати 3D','Показать 3D','Show 3D','הצגת תלת ממד')
  const close=w('Повернутися в кімнату','Вернуться в комнату','Return to room','חזרה לחדר')
  const apps=w('Застосунки','Приложения','Apps','יישומים')
  const size=big?w('Зменшити','Уменьшить','Restore','שחזור'):w('Розгорнути','Развернуть','Expand','הרחבה')
  const error=<div role="alert" className="orb-retry">
    <strong>{w('Не вдалося відкрити застосунок','Не удалось открыть приложение','Could not open this app','לא ניתן לפתוח את היישום')}</strong>
    <button type="button" onClick={()=>retry(i=>i+1)}>{w('Повторити','Повторить','Try again','ניסיון חוזר')}</button>
  </div>
  return <section className="orb-terminal" data-terminal={app.page.id} data-expanded={big} data-stage={scene?panoramic?'full':wide?'side':'over':undefined} dir={dir} aria-label={title}>
    <header className="orb-rim">
      <button ref={exit} type="button" onClick={()=>exitTo.current('room')} title={close} aria-label={close} data-return-room>
        <ArrowLeft/><bdi>{room}</bdi>
      </button>
      <strong>{room!==title&&<bdi>{title}</bdi>}</strong><LiveStatus/>
      {state==='ready'&&<FlowButton log={scope?.log} session={session} areas={areas} current={page.id} initial={guide}
        launch={target=>{if(page.id!==target.page.id)exitTo.current({launch:target});else follow(target.workflow)}}
        thread={()=>exitTo.current('thread')}/>}
      {canShow&&<button type="button" ref={switcher} aria-label={stageLabel} title={stageLabel} aria-pressed={scene} data-stage-toggle
        onClick={()=>{zoom(false);toggle(!scene);if(big)expand(false);scope?.sound.cue('glass')}}><Box/><bdi>3D</bdi></button>}
      <button type="button" onClick={()=>exitTo.current('apps')} title={apps} aria-label={apps} data-return-apps><Grid2X2/></button>
      <button type="button" onClick={()=>{zoom(false);expand(!big)}} aria-pressed={big} title={size} aria-label={size} data-terminal-size>
        {big?<Minimize2/>:<Maximize2/>}
      </button>
      <button type="button" onClick={()=>exitTo.current('room')} title={close} aria-label={close} data-terminal-close><X/></button>
    </header>
    <div className="orb-native" inert={!!scene&&panoramic}>
      {state==='failed'?error:state==='wait'?<LoaderCircle className="cw-spin"/>:
        <Isolation key={attempt} failed={error}>
          <DisplayProvider session={session}><TeamWorkspace session={session}
            terminal={{sharedRewards,close:to=>exitTo.current(to),label:display,alerts:app.alerts}}/></DisplayProvider>
        </Isolation>}
    </div>
    {scene&&scope&&<Isolation failed={null}><AppBench key={scope.snapshot.user.id+'/'+page.id} scope={scope} app={page.id} title={title}
      area={page.group==='money'?undefined:localStation(page,scope.areas)} discuss={(choice,draft)=>exitTo.current({choice,draft})}
      large={panoramic} expand={zoom} fail={failed} close={()=>{zoom(false);toggle(false)}}
      thread={()=>exitTo.current('thread')}/></Isolation>}
  </section>
}
