import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,ClipboardCheck,LoaderCircle} from 'lucide-react'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import {personalTask,type Snapshot} from '../cloud'
import type {ThreadProps} from './RoomThread'

// The returned title can differ from Dot's proposal. Link only by the
// server receipt and defer off-page lookup until a person asks to open it.
export function ApprovedTask({s,id,open,locked}:{
  s:Snapshot;id:string;open:NonNullable<ThreadProps['openTask']>;locked:boolean
}){
  const w=words(useI18n().locale)
  const [state,set]=useState<'ready'|'loading'|'retry'|'missing'>('ready')
  const active=useRef<AbortController|null>(null)
  const mine=s.plan.tasks.find(t=>t.id===id)
  const hidden=s.trails.get(id)?.at(-1)?.phase==='done'||(mine?!mine.assignedToMe:!s.plan.truncated)
  useEffect(()=>{
    if(locked||hidden){active.current?.abort();active.current=null;set('ready')}
    return ()=>{active.current?.abort();active.current=null}
  },[locked,hidden])
  if(hidden)return null
  if(!mine&&state==='missing')return <small role="status">{w('Завдання закрите або недоступне.',
    'Задача закрыта или недоступна.','Task closed or unavailable.','המשימה נסגרה או אינה זמינה.')}</small>
  async function visit(){
    if(active.current||locked)return
    if(mine){open(mine);return}
    const request=new AbortController()
    active.current=request
    set('loading')
    try{
      const task=await personalTask(s,id,request.signal)
      if(request.signal.aborted)return
      set(task?'ready':'missing')
      if(task)open(task)
    }catch{if(!request.signal.aborted)set('retry')}
    finally{if(active.current===request)active.current=null}
  }
  const action=state==='retry'?w('Спробувати ще','Попробовать ещё','Retry','ניסיון נוסף'):
    w('Відкрити завдання','Открыть задачу','Open task','פתיחת המשימה')
  return <div className="orb-approved">
    <button type="button" className="orb-action" disabled={locked||state==='loading'} data-applied-task
      onClick={()=>void visit()} title={mine?.title} aria-label={mine?action+' · '+mine.title:action}>
      {state==='loading'?<LoaderCircle className="cw-spin"/>:<ClipboardCheck/>}
      <bdi dir="auto">{mine?.title??action}</bdi><ArrowUpRight/>
    </button>
  </div>
}
