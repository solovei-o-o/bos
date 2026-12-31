import {useEffect,useRef,useState} from 'react'
import {portion,privatePage,type Snapshot,type Task,type Brief} from '../cloud'
import {permit,threadOf} from '../orbit/conversations'

type Stamp={seq:number;user:string;role:string;total:number}
type Scan=Stamp&{offset:number;rows:Task[]}
type Earlier=Stamp&{before:number;rows:Brief[];more:boolean}
function fresh(v:Stamp|undefined,s:Snapshot){
  return v?.seq===s.seq&&v.user===s.user.id&&v.role===s.user.role&&v.total===s.plan.totals?.tasks
}
// Scan authorized metadata only, in bounded pages. The term never leaves this
// component. Throw away intermediate rows on a revision, identity or role change.
export function useSearchData(s:Snapshot,term:string,scanTasks:boolean){
  const [book,save]=useState<Scan>(),[history,store]=useState<Earlier>()
  const [limit,extend]=useState(3)
  const [error,warn]=useState(''),[load,read]=useState(false)
  const [pending,set]=useState(false)
  const tail=useRef<AbortController|null>(null)
  const page=fresh(book,s)?book:undefined
  const older=fresh(history,s)?history:undefined
  const {seq,user,plan}=s,total=plan.totals?.tasks??plan.tasks.length
  const stamp={seq,user:user.id,role:user.role,total}
  const scan=!!term&&scanTasks&&total>plan.tasks.length&&(!page||page.rows.length<total)
  const extendable=scan&&(page?.offset??0)>=limit
  const delay=scan&&!extendable
  useEffect(()=>{
    warn('');read(false)
    if(!delay)return
    const ac=new AbortController()
    const timer=setTimeout(async()=>{
      read(true)
      try{
        const batch=page?.offset??0
        const part=await portion(s,'tasks',batch,ac.signal,true)
        if(ac.signal.aborted)return
        const items=part.rows as Task[]
        if(part.total!==total||items.length!==Math.min(total-90*batch,90))throw Error('changed')
        const rows=(page?.rows??[]).concat(items)
        if(new Set(rows.map(t=>t.id)).size!==rows.length)throw Error('changed')
        save({...stamp,offset:batch+1,rows})
      }catch{if(!ac.signal.aborted)warn('tasks')}
      finally{if(!ac.signal.aborted)read(false)}
    },page?20:230)
    return ()=>{clearTimeout(timer);ac.abort()}
  },[seq,user.id,user.role,total,term,delay,page,limit])
  useEffect(()=>{
    set(false)
    return ()=>{tail.current?.abort();tail.current=null}
  },[seq,user.id,user.role,total])
  // A separate deliberate gesture is required to read older private text.
  // Never use coworkers' messages, file contents or unsubmitted drafts.
  const earlier=async()=>{
    if(tail.current)return
    const ac=new AbortController();tail.current=ac
    set(true);warn('')
    try{
      const before=older?.before??s.briefs.at(-1)?.seq??seq+1
      const part=await privatePage(s,before,ac.signal)
      if(!ac.signal.aborted)store({...stamp,before:part.before,more:part.more,
        rows:[...older?.rows??[],...part.rows.filter(q=>permit(threadOf(q).room,s.user.role))]})
    }catch{if(!ac.signal.aborted)warn('history')}
    finally{if(!ac.signal.aborted){tail.current=null;set(false)}}
  }
  return {tasks:page?.rows??s.plan.tasks,older:older?.rows??[],pending:pending||load,error,
    earlier,hasHistory:older?.more??s.queue.all.length>s.briefs.length,extendable,more:()=>extend(n=>n+3)}
}
