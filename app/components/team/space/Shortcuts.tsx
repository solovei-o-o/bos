import {useContext} from 'react'
import {ArrowUpRight,Bot,ClipboardCheck,Focus,Grid2X2,MessagesSquare,Sparkles,Users} from 'lucide-react'
import {WorkMenuContext,type Items} from '../../work-menu/context'
import {openMessenger} from '../messenger-state'
import {taskPath} from '../companion'
import {words} from '../../../lib/journey'
import {ui} from '../../i18n/interface'
import {useI18n} from '../../i18n'
import type {useFloor} from './Presence'
import type {Place,Door} from './catalogue'
import type {SpatialCard} from '../../../lib/spatial'

export const shortcuts=(key:string,label:string)=>({
  'data-spatial-target':key,'data-work-record':'','data-work-menu-type':'record',
  'data-custom-items':'true','data-work-record-label':label,
})
type Props={stops:Place[];crew:ReturnType<typeof useFloor>;choose:(i:number,d:Door)=>void;
  focus?:(i:number)=>void;ask:(area:string)=>void;close:()=>void;open:(path:string)=>unknown;
  all:()=>void;talk:()=>void}

export function Shortcuts({stops,crew,choose,focus,ask,close,open,all,talk}:Props){
  const w=words(useI18n().locale),menu=useContext(WorkMenuContext)
  const target=menu?.activeTrigger?.dataset.spatialTarget
  if(!menu||!target)return null
  const items:Items=[]
  const station=stops.findIndex(s=>target==='place-'+s.id)
  const peer=crew.peers.find(p=>target==='peer-'+p.id)
  const addCard=(t?:SpatialCard,mine=false)=>{
    if(t)items.push({icon:ClipboardCheck,label:t.title,run:()=>{close();if(open(taskPath(t))&&mine)crew.seen()}})
  }
  const roster={icon:Users,label:w('Команда','Команда','Team','צוות'),run:()=>crew.show(true)}
  if(peer){
    items.push({icon:MessagesSquare,label:ui('Чат'),run:()=>{
      close();openMessenger({recipient:peer.id,revision:peer.revision})
    }})
    addCard(peer.card)
    items.push({icon:Bot,label:w('Виділити в 3D','Выделить в 3D','Highlight in 3D','הדגשה בתלת ממד'),run:()=>crew.highlight(peer.id)},roster)
  }else if(target==='my-task'||target==='copilot'||target==='team'){
    if(target==='team')items.push(roster)
    if(target==='my-task')addCard(crew.next,true)
    items.push({icon:Sparkles,label:w('Чат з помічником','Чат с помощником','Chat with assistant','שיחה עם העוזר'),run:talk})
    if(target!=='my-task')addCard(crew.next,true)
    if(target==='copilot'){
      const guide=stops.find(s=>s.id==='assistant')?.links.find(l=>l.page==='guide')
      if(guide)items.push({icon:ArrowUpRight,label:guide.label,run:()=>choose(stops.findIndex(s=>s.id==='assistant'),guide)})
    }
    if(target!=='team')items.push(roster)
  }else if(station>=0){
    const place=stops[station]
    for(const door of place.links)items.push({icon:door.page==='copilot'?Sparkles:ArrowUpRight,label:door.label,run:()=>choose(station,door)})
    if(place.id==='assistant')addCard(crew.next,true)
    else items.push({icon:Sparkles,label:w('Запитати помічника','Спросить помощника','Ask assistant','שאלה לעוזר'),run:()=>ask(place.name)})
    if(focus)items.push({icon:Focus,label:w('Роздивитися зблизька','Рассмотреть вблизи','Focus on selection','התמקדות בבחירה'),run:()=>focus(station)})
  }
  items.push({icon:Grid2X2,label:ui('Усі розділи'),run:all})
  return menu.render(items)
}
