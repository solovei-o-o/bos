import type {Area} from '../activity'
import type {Task} from '../cloud'
import type {SceneShortcut} from '../desk/scene-intent'
import type {Desktop,LocalClient} from '../desk/route'
import type {AppAim,Instrument} from './stations'
import type {ReturnFrame} from './Navigation'
import type {Step} from './TaskCard'
import type {Creation} from './RoomThread'
import type {Subject} from './conversations'
import type {ProjectionRequest} from './board-data'

export type Pane=
  | {kind:'apps';start?:Area;aim?:AppAim;restore?:{area?:Area;folded:boolean};initial?:string;resume?:ReturnFrame;back?:Subject}
  | {kind:'terminal';app:Instrument;resume?:boolean;back?:Subject;visit?:number}
  | {kind:'level';back?:Subject;album?:boolean;created?:Creation}
  | {kind:'settings';back?:Subject}
  | {kind:'agents';client?:LocalClient;back?:Subject}
  | {kind:'thread';topic?:Subject;anchor?:number;created?:Creation}
  | {kind:'dashboard';requested?:ProjectionRequest;back?:Subject}
  | {kind:'task';task:Task;onStep?:(step:Step)=>void;back?:Subject}

// A dialog opened from an active conversation returns to that conversation.
// Opening a concrete object or drilling through a chart is a new destination.
export function previous(pane:Pane,step?:Step):Pane|undefined{
  if(!('back' in pane)||!pane.back)return
  const created=pane.kind==='task'&&step?{title:pane.task.title,task:pane.task,step}:pane.kind==='level'?pane.created:undefined
  return {kind:'thread',topic:pane.back,created}
}

export function shortcutPane(kind:SceneShortcut,client?:LocalClient,back?:Subject):Pane{
  if(kind==='agents')return {kind,client,back}
  return kind==='rewards'?{kind:'level',album:true,back}:{kind,back}
}

export function spatialPanel(next:Desktop,ready:boolean):Pane|undefined{
  const back=next.origin?.room
  if(next.page==='apps')return {kind:'apps',start:back,back}
  if(next.page!=='dashboards'||next.overview||!ready)return
  const board=next.board??back
  return {kind:'dashboard',back,requested:board?{
    board,metric:next.metric,channel:next.channel??'meta',lens:next.angle??'orbit'
  }:undefined}
}
