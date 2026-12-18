import {messageId,roomPathAt} from './messenger'
import {isSpace,roomNames,type Room} from './team'

// Never accept arbitrary URLs or query values from native clients. These
// identifiers only open an existing, permission-checked detail page.
export function sessionTarget(input:unknown){
  if(!input||typeof input!=='object')return
  const {kind,id,room,day}=input as Record<string,unknown>
  if(kind==='direction')return '/crm?view=overview'
  if(typeof id!=='string'||!/^[a-zA-Z0-9_:-]{1,160}$/.test(id))return
  if(kind==='chat'){
    if(typeof room!=='string'||!messageId(id)||!Object.hasOwn(roomNames,room)&&!isSpace(room))return
    return roomPathAt(room as Room,id)
  }
  if(typeof day!=='string'||!/^(?:19|20)\d{2}-\d\d-\d\d$/.test(day)||!Number.isFinite(Date.parse(day))||
     new Date(day).toISOString().slice(0,10)!==day)return
  const key=encodeURIComponent(id)
  if(kind==='task')return '/crm?view=plan&day='+day+'&entry='+key
  if(kind==='meeting')return '/crm?view=calendar&day='+day+'&meeting='+key
}
