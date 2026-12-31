import {Component,useLayoutEffect,useRef,type ReactNode} from 'react'
import {BackToSpace} from '../view-chunks'
import {CloudOff} from 'lucide-react'
import {useI18n} from '../../../i18n'
import {words} from '../../../../lib/journey'
import type {Area} from '../activity'

type Panel='apps'|'dashboard'|'thread'
export type ReturnFrame={path:string}
type Handoff={
  visible:boolean
  orbit:boolean
  busy:boolean
  areas:Area[]
  resume:(frame:ReturnFrame)=>void
  arrive:(i:number,panel?:Panel,hall?:boolean)=>void
}

// Every member resolves a room link against their own seat. A deep link
// never carries a message, thread token, person, work item or write request.
const route='/crm?view=space&mode=cloud'
const panels=new Set(['apps','dashboard','thread'])
export function roomPath(id:Area,panel?:Panel){
  return route+'&scene=orbit&room='+encodeURIComponent(id)+(panel?'&panel='+panel:'')
}

// Back returns to the exact cloud surface. Forward or Reload rechecks the
// application inventory before restoring the permitted *page*, never a
// previous modal or create action. Do not copy the Codex fragment to apps.
export function useOrbitRoute(step:Handoff){
  const first=useRef(true)
  const last=useRef(step)
  last.current=step
  const address=useRef<string>(route)
  useLayoutEffect(()=>{
    const canonical=()=>{
      const u=new URL(location.href)
      if(u.pathname==='/crm'&&u.searchParams.get('view')==='space'&&u.searchParams.get('mode')==='cloud')address.current=u.href
    }
    const resume=()=>{
      const now=last.current
      const path=location.pathname+location.search
      history.replaceState(null,'',address.current)
      if(now.orbit&&now.visible&&!now.busy)now.resume({path})
    }
    const pop=(e:PopStateEvent)=>{
      if(e.state?.bosTerminal===true){resume();return}
      canonical()
    }
    window.addEventListener('popstate',pop)
    window.addEventListener('hashchange',canonical)
    if(!history.state?.bosTerminal)canonical()
    return ()=>{
      window.removeEventListener('popstate',pop)
      window.removeEventListener('hashchange',canonical)
    }
  },[])
  useLayoutEffect(()=>{
    if(!first.current||!step.visible)return
    first.current=false
    const params=new URLSearchParams(location.search)
    if(history.state?.bosTerminal===true){
      const path=location.pathname+location.search
      history.replaceState(null,'',route)
      if(step.orbit&&!step.busy)step.resume({path})
      return
    }
    if(!step.orbit||step.busy)return
    const index=step.areas.findIndex(id=>id===params.get('room'))
    if(index<0)return
    const panel=params.get('panel')
    step.arrive(index,panel&&panels.has(panel)?panel as Panel:undefined,params.get('lens')==='panorama')
  },[step.visible])
}

class Boundary extends Component<{children:ReactNode;fallback:ReactNode},{error:boolean}>{
  state={error:false}
  static getDerivedStateFromError(){return {error:true}}
  render(){return this.state.error?this.props.fallback:this.props.children}
}
export function ApplicationGuard({children,back}:{children:ReactNode;back:()=>void}){
  const w=words(useI18n().locale)
  return <Boundary fallback={<div className="orb-stalled" role="alert">
    <CloudOff aria-hidden/>
    <span>{w('Не вдалося завантажити застосунок','Не удалось загрузить приложение','Couldn’t load the app','טעינת היישום נכשלה')}</span>
    <button type="button" onClick={back}>{w('До простору','В пространство','Return to space','חזרה למרחב')}</button>
  </div>}><BackToSpace.Provider value={back}>{children}</BackToSpace.Provider></Boundary>
}
