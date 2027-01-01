import type {Area} from '../activity'
import type {Brief,Order} from '../cloud'

// An explicit private subject works with the current encrypted Sites store
// and older gateways. It organizes this member's own questions only. It never
// grants visibility, implies consent, or routes an action on another seat.
const rooms=['dot','team','plan','traffic','leads','finance','expenses','standards'] as const
export type Subject=typeof rooms[number]
export function stationKey(area?:Area):Subject{
  return rooms.find(id=>area===id)??'dot'
}
export function subject(area:Subject){return '#bOS/'+area}
// The opaque branch lives inside the existing private message. Older
// clients continue to see one history per room. It never grants access.
const branch=/^#thread\/([0-9a-f]{8}-[0-9a-f]{4}-4[a-f0-9]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\n/
export function fork(item:Pick<Brief,'text'>,key:Subject){
  const prefix=subject(key)+'\n'
  return item.text.startsWith(prefix)?branch.exec(item.text.slice(prefix.length))?.[1]:undefined
}
export function question(area:Subject,text:string,context=false,id?:string):Extract<Order,{action:'ask'}>{
  const prefix=id?'#thread/'+id+'\n':''
  if(prefix&&!branch.test(prefix))throw Error('invalid thread')
  return {action:'ask',text:subject(area)+'\n'+prefix+text.trim(),context}
}
export function inRoom(item:Pick<Brief,'text'>,key:Subject){
  const first=item.text.split('\n',1)[0]
  return first===subject(key)||key==='dot'&&!rooms.some(r=>first===subject(r))
}
export function body(item:Pick<Brief,'text'>,key:Subject){
  const start=subject(key)+'\n'
  return item.text.startsWith(start)?item.text.slice(start.length).replace(branch,''):item.text
}
export function threadOf(item:Pick<Brief,'text'>){
  const room=rooms.find(id=>inRoom(item,id))??'dot'
  return {room,thread:fork(item,room),text:body(item,room)}
}
// The queue can contain older private questions from a different role.
// A stored tag is never a grant to open that room.
export function threadTarget(item:Brief,role:string){
  const {room,thread}=threadOf(item)
  return permit(room,role)?{room,thread,anchor:item.seq}:undefined
}
export function permit(room:Subject,role:string){
  return room==='traffic'?role==='owner'||role==='buyer':room==='leads'?role==='owner':
    room==='finance'?role==='owner'||role==='finance':room==='expenses'?role==='assistant'||role==='buyer':
    ['dot','plan','standards','team'].includes(room)
}

type Seat=Pick<import('../cloud').Snapshot['user'],'id'|'role'>
export function draftKey(s:Seat,room:Subject,branch?:string){
  return 'thread@'+s.id+'@'+s.role+'@'+room+(branch?'@'+branch:'')
}
// Never serialize prompt text or branch ids into storage or the address.
// Only drafts belonging to this user and still permitted rooms are listed.
export function privateDrafts(s:Seat,drafts:Map<string,string>){
  const result:{room:Subject;thread:string;title:string}[]=[]
  const prefix='thread@'+s.id+'@'+s.role+'@'
  for(const [key,value] of drafts){
    if(!value.trim()||!key.startsWith(prefix))continue
    const [area,thread,more]=key.slice(prefix.length).split('@')
    const room=rooms.find(id=>id===area)
    if(room&&more===undefined&&thread&&branch.test('#thread/'+thread+'\n')&&permit(room,s.role))
      result.push({room,thread,title:value.trim().split('\n',1)[0].slice(0,90)})
  }
  return result.reverse()
}
