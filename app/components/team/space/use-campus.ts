import {useEffect,useLayoutEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react'
import {readChunk} from '../../../lib/view-loader'
import type {Shape} from './layout'
import type {Pane} from './orbit/panes'
import type {Target} from './ObjectActions'
import type {Stage} from './stage'

type Source={
  viewer?:string;role?:string;shapes:string;covered:boolean;view:'map'|'classic'|'orbit';motion:boolean
  showMenu:Dispatch<SetStateAction<Target|undefined>>
  display:Dispatch<SetStateAction<Pane|undefined>>
}

// A web list, a narrow thread and the accessible map need no WebGL.
// After the first visit keep the same renderer while a panel covers it.
// The owner of a pending import can disappear before its code arrives.
export function useCampus({covered,view,motion,viewer,role,shapes,showMenu,display}:Source){
  const host=useRef<HTMLDivElement>(null)
  const stage=useRef<Stage|undefined>(undefined)
  const [chasing,setChasing]=useState(false)
  const [hovering,hover]=useState<number>()
  const [status,set]=useState<'opening'|'visible'|'broken'>('opening')
  const [epoch,advance]=useState(0)
  const [awake,start]=useState(!covered)
  const moving=useRef(motion)
  const actions=useRef({piece:(_id:number)=>{},pick:(_id:number)=>{},partner:(_i:number)=>{},
    show:(_id:number,_x:number,_y:number)=>{},chat:()=>{}})
  useLayoutEffect(()=>{if(!covered&&!awake)start(true)},[covered,awake])
  useLayoutEffect(()=>{
    moving.current=motion
    stage.current?.motion(motion)
  },[motion])
  useEffect(()=>{
    const target=host.current
    if(!target||!viewer||!role||!awake||view==='map')return
    let disposed=false
    let renderer:Stage|undefined
    const broken=()=>{
      if(disposed)return
      stage.current=undefined
      setChasing(false);showMenu(undefined)
      // The agent deck also has a keyboard-accessible controller.
      display(current=>current?.kind==='agents'?undefined:current)
      set('broken')
    }
    const activate=(i:number)=>actions.current.pick(i<0?i===-2?0:2:i)
    set('opening')
    setChasing(false)
    void readChunk(()=>import('./mount-campus')).then(module=>{
      if(disposed||target!==host.current||!target.isConnected)return
      if(!module)return broken()
      renderer=module.campus({host:target,scene:'campus',onChase:setChasing,
        piece:i=>actions.current.piece(i),shapes:shapes.split(' ') as Shape[],focus:0,move:moving.current,
        pick:activate,talk:()=>actions.current.chat(),partner:i=>actions.current.partner(i),hover,
        menu:(id,x,y)=>actions.current.show(id,x,y),broken,ready:()=>{if(!disposed)set('visible')}},
      view==='orbit')
      stage.current=renderer
    }).catch(broken)
    return ()=>{
      disposed=true
      renderer?.release(true)
      stage.current=undefined
    }
  },[viewer,role,shapes,epoch,view,awake,display,showMenu])
  const retry=()=>{set('opening');advance(n=>n+1)}
  const map=view==='map'||status==='broken'
  return {stage,host,actions,hovering,hover,chasing,map,status,ready:map||status==='visible',retry}
}
