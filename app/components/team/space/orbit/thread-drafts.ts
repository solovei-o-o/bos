// Scoped to a single mounted workspace. Drafts never enter the URL, browser
// storage, snapshots, activity log or the offline write queue.
import type {Subject} from './conversations'
type Slot={packet:string;op:string}
export class ThreadDrafts extends Map<string,string>{
  // One last explicitly opened branch per room. A cleared session, sign-out
  // or seat change discards these alongside the text and retry receipts.
  private readonly topics=new Map<Subject,string>()
  selectTopic(room:Subject,id?:string){
    if(id)this.topics.set(room,id)
    else this.topics.delete(room)
  }
  selectedTopic(room:Subject){return this.topics.get(room)}
  // A task can be previewed from search, a branch, or a spatial dialog.
  // Until its receipt arrives, an identical confirmed packet in this tab
  // must use the same operation across all three entry points.
  private readonly tasks=new Map<string,string>()
  pendingTask(packet:string){return this.tasks.has(packet)}
  confirmTask(packet:string){
    const op=this.tasks.get(packet)??crypto.randomUUID()
    this.tasks.set(packet,op)
    return op
  }
  receivedTask(packet:string,op:string){
    if(this.tasks.get(packet)===op)this.tasks.delete(packet)
  }
  get unsettled(){return this.size>0||this.tasks.size>0}
  private readonly attempts=new Map<string,Slot>()
  attempt(key:string,packet:string){
    const prior=this.attempts.get(key)
    if(prior?.packet===packet)return prior.op
    const op=crypto.randomUUID()
    this.attempts.set(key,{packet,op})
    return op
  }
  unresolved(key:string){return this.attempts.has(key)}
  override set(key:string,value:string){
    if(this.get(key)?.trim()!==value.trim())this.attempts.delete(key)
    return super.set(key,value)
  }
  override delete(key:string){
    this.attempts.delete(key)
    return super.delete(key)
  }
  override clear(){this.topics.clear();this.tasks.clear();this.attempts.clear();super.clear()}
}

const limit=5*60_000
type Identity={id:string;role:string}
// opened() is called only after a complete, verified workspace read. A
// network failure hides the old scene. A definitive access failure drops
// the buffer immediately, even when the next user has the same role.
export function threadBuffer(now=Date.now){
  let key='',until=0,timer:ReturnType<typeof setTimeout>|undefined
  let current=new ThreadDrafts()
  function release(){
    clearTimeout(timer)
    until=0;key=''
    current.clear()
    current=new ThreadDrafts()
  }
  function opened(who:Identity,company?:string){
    const next=JSON.stringify([who.id,who.role,company??''])
    if(next!==key||until&&now()>=until)release()
    clearTimeout(timer)
    until=0;key=next
  }
  function disconnected(temporary:boolean){
    if(!temporary||!key||!current.unsettled||until&&now()>=until){release();return}
    if(until)return
    until=now()+limit
    timer=setTimeout(release,limit)
  }
  return {opened,disconnected,release,get current(){return current}}
}
export type ThreadBuffer=ReturnType<typeof threadBuffer>
