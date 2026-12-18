import {Boxes,KeyRound,Layers3} from 'lucide-react'
import type {Page} from '../../../lib/team-navigation'
import {ui} from '../../i18n/interface'
import type {Outside} from '../../work-activity'
import './launchpad.css'

type Request={name:Outside;at:number}
let pending:Request|undefined
export const panelNative=()=>typeof window!=='undefined'&&!window.dispatchEvent(new Event('bos:outside-capable',{cancelable:true}))
export function take(name:Outside){
  const launch=pending
  pending=undefined
  return launch?.name===name&&performance.now()-launch.at<4500
}
export function Tile({id}:{id:Outside|'locker'}){
  const Icon={aio:Boxes,adspower:Layers3,locker:KeyRound}[id]
  return <i className="bo-tile" data-kind={id}><Icon/></i>
}
export function openApp(id:Outside,launch:(url:string)=>unknown,trusted:boolean){
  if(panelNative()&&trusted)return
  pending=trusted?{name:id,at:performance.now()}:undefined
  if(!launch('/crm?view='+id))pending=undefined
}
export function Launchpad({pages,launch,active}:{pages:Page[];launch:(url:string)=>unknown;active?:string}){
  const apps=pages.filter(p=>p.id==='aio'||p.id==='adspower')
  const pass=pages.some(p=>p.id==='locker')
  return <nav className="bo-pad" aria-label="bOS Apps">
    {apps.map(p=>{
      const id=p.id as Outside,name=p.name
      return <button key={id} type="button" data-app={id} data-bos-outside={id} data-work-jump={id} aria-current={active===id?'page':undefined} title={name} aria-label={name}
        onClick={e=>openApp(id,launch,e.nativeEvent.isTrusted)}><Tile id={id}/><span>{name}</span></button>
    })}
    {pass&&<button data-app="locker" type="button" data-work-jump="locker" title={ui('Робочі паролі')} aria-label={ui('Робочі паролі')}
      onClick={()=>launch('/crm?view=locker')}><Tile id="locker"/><span>{ui('Робочі паролі')}</span></button>}
  </nav>
}
