import {useState} from 'react'
import type {Task} from '../cloud'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import type {Session} from '../../../leadgen/types'
import {useCatalog} from '../desk/directory'
import {FlowOverlay} from '../desk/FlowButton'
import {ThreadStart} from '../desk/ThreadStart'
import {threadControls} from '../desk/thread-controls'
import type {Visit} from '../desk/scene-intent'
import type {Desktop} from '../desk/route'
import {zones} from '../work-log'
import type {Instrument,ShelfTarget} from './stations'
import type {Log} from './board-data'
import {RoomThread,type ThreadProps} from './RoomThread'
import type {Subject} from './conversations'

type SpatialProps=ThreadProps&{
  session:Session;log:Log;flat:boolean
  show:(point:Desktop)=>void
  scene?:(room:Subject,...target:Parameters<Visit>)=>void
  level?:(source:Subject)=>void
  task:(task:Task,source:Subject)=>void
  pointTo:(app:ShelfTarget,source:Subject)=>void
  launch:(app:Instrument,source:Subject)=>void
}

// Changing room, closing a chart, or following a receipt should bring the
// operator back to their own draft, including a named branch in that room.
export function SpatialThread({session,log,flat,show,launch,pointTo,task,level,scene,...props}:SpatialProps){
  const {s,drafts,initial}=props
  const w=words(useI18n().locale)
  const rooms=zones(s.user.role,w,s.user.rooms)
  const [selected,select]=useState(initial)
  const room=rooms.some(r=>r.id===selected)?selected:'dot'
  const {apps}=useCatalog(session,rooms.map(r=>r.id),s.user.packageTag)
  const [topic,choose]=useState(()=>drafts.selectedTopic(initial))
  const [receipt,clearReceipt]=useState(props.created)
  const thread=selected===room?topic:undefined
  const active:Desktop={page:'thread',spatial:true,room,thread}
  const [query,workflow]=useState<string>()
  const actions=threadControls({active,open:show,apps,workflow,scene:scene?(kind,client)=>scene(room,kind,client):undefined,pointTo:a=>pointTo(a,room),launch:a=>launch(a,room),s,log,w})
  return <>{query!==undefined&&<FlowOverlay log={log} session={session} filter={query}
    launch={a=>launch(a,room)} areas={rooms.map(r=>r.id)} updated={props.reload} close={()=>workflow(undefined)}/>}
    <RoomThread {...props} {...actions} initial={room} branch={thread??''}
    start={steps=><ThreadStart {...steps} snapshot={s} room={room}
      setup={s.host&&s.user.role==='owner'?()=>show({page:'connectors',service:'local-model',origin:active}):undefined}
      level={level?()=>level(room):undefined} find={()=>actions.search('')}
      graph={board=>show({page:'dashboards',board,origin:active})}/>}
    flatReport={flat} created={receipt}
    onSelect={id=>{select(id);choose(drafts.selectedTopic(id));clearReceipt(undefined);props.onSelect?.(id)}} openTask={job=>task(job,room)}
    mcp={()=>actions.command('/mcp')}
    mainTopic={thread?()=>{drafts.selectTopic(room);choose(undefined);clearReceipt(undefined);props.onSelect?.(room)}:undefined}/></>
}
