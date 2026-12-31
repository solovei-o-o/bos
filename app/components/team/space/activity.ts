import {threadTarget} from './orbit/conversations.ts'
import type {words} from '../../../lib/journey'
import type {Artifact,Interaction} from './artifacts'
import type {Member,ReadView,Snapshot} from './cloud'
import type {Phase} from './Signal'

export type Area='focus'|'dot'|'plan'|'team'|'expenses'|'answers'|ReadView
type Visit={area:Area;object?:Artifact;mode?:Interaction;pulse:string}
export type Notice={ref?:string;area:Area;object:Artifact;event:'answered'|'finished'|'waiting'|'checking'|'queued'|'error';saved?:boolean;change?:'updated'|'complete';sender?:string}
export type ReadState='idle'|'reading'|'ready'|'error'
const objects:Partial<Record<Area,Artifact>>={plan:'task',focus:'task',team:'message',finance:'cost',expenses:'cost',traffic:'chart',leads:'lead',standards:'book',answers:'reply'}
export function destination(object:Artifact,role?:Member['role']):Area{
  if(object==='task')return 'plan'
  if(object==='message')return 'team'
  if(object==='cost')return role==='owner'||role==='finance'?'finance':'expenses'
  return 'dot'
}

// Room notices group by kind. Private replies keep one handle per response
// on the current authorized page. They can arrive out of order or in a batch.
// No bodies, titles, people names or amounts enter this animation queue.
export type AnswerTarget=NonNullable<ReturnType<typeof threadTarget>>
export type Arrival=Notice&{feed:'reply'|'plan'|'team'|'expenses';target?:AnswerTarget;presented?:boolean}
export function arrivals(pending:Arrival[],before:Snapshot,next:Snapshot,receipt?:Notice):Arrival[]{
  const {user,floor,briefs,plan}=next
  if(before.user.id!==user.id||before.user.role!==user.role)return []
  const queue=pending.filter(a=>{
    if(a.feed==='team')return floor.peers.some(p=>p.unread&&(!a.sender||p.id===a.sender))
    if(a.feed==='reply')return briefs.some(b=>b.id===a.ref&&b.status==='answered'&&!!b.applied===!!a.saved&&
      (!a.target||b.seq===a.target.anchor))
    if(a.feed==='plan')return floor.mine.some(t=>t.id===a.ref)
    return !!plan.expenses.length
  })
  const add=(a:Arrival)=>{
    const index=queue.findIndex(b=>b.feed===a.feed&&b.object===a.object&&!!b.saved===!!a.saved&&
      (a.feed!=='reply'||a.ref===b.ref))
    if(index<0)queue.push(a)
    else if(!receipt?.ref||queue[index].ref!==receipt.ref)queue[index]=a
  }
  const confirmed=(object:Artifact)=>receipt?.saved&&receipt.object===object||
    queue.some(a=>a.saved&&a.object===object)
  // Deliver earlier questions first, unless a specific receipt is in view.
  for(const q of [...briefs].reverse()){
    if(q.status!=='answered')continue
    const prior=before.briefs.find(p=>p.id===q.id)
    if(prior?.status==='answered'&&!!prior.applied===!!q.applied)continue
    const object=q.proposal?.type??'reply'
    if(q.applied&&receipt?.saved&&receipt.object===object)continue
    const target=threadTarget(q,user.role)
    if(!target)continue
    const area=object==='reply'&&q.via==='local'?target.room:destination(object,user.role)
    add({feed:'reply',ref:q.id,target,area,object,
      event:q.applied?'finished':q.proposal?'waiting':'answered',saved:!!q.applied})
  }
  const change=floor.mine.find(t=>!before.floor.mine.some(p=>p.id===t.id&&p.status===t.status))
  if(change&&!(change.status==='planned'&&confirmed('task'))){
    add({feed:'plan',ref:change.id,area:'plan',object:'task',
      event:change.status==='done'?'finished':change.status==='blocked'?'waiting':'checking'})
  }
  // Only identify the sender if exactly one already visible contact gained
  // unread messages. Never infer one from a change of position in the room.
  const unread=new Map(before.floor.peers.map(p=>[p.id,p.unread]))
  const incoming=floor.peers.filter(p=>p.unread>(unread.get(p.id)??0))
  if(incoming.length){
    const sender=incoming.length===1&&unread.has(incoming[0].id)?incoming[0].id:undefined
    add({feed:'team',area:'team',object:'message',event:'checking',sender})
  }
  if(plan.expenses.length>before.plan.expenses.length&&!confirmed('cost')){
    add({feed:'expenses',area:destination('cost',user.role),object:'cost',event:'checking'})
  }
  // A response to the question just sent takes precedence over unrelated
  // arrivals. Don't delay it by cycling through older notifications first.
  if(receipt?.event==='queued'&&receipt.ref){
    const i=queue.findIndex(a=>a.feed==='reply'&&a.ref===receipt.ref)
    if(i>0)queue.unshift(...queue.splice(i,1))
  }
  return queue.length===pending.length&&queue.every((a,i)=>a===pending[i])?pending:queue
}
type Inputs={
  here?:Area;home?:Area;role?:Member['role'];drafting?:Artifact;busy:boolean;reading:ReadState;just?:Notice;pending:number
  step?:'plan'|'expenses'|'queue'|'verified'|'failed';thread?:Phase;addressed:boolean
}
// Pick exactly one object owner. A background refresh or a Codex status
// must never route a message, receipt or finance review to the wrong desk.
export function activity({here,home,role,drafting,busy,reading,just,pending,step,thread,addressed}:Inputs):Visit{
  if(busy||drafting){
    const object=drafting??(here&&objects[here])??'queue'
    const area=drafting?destination(drafting,role):here??'dot'
    if(!busy&&just?.event==='error'&&just.object===object)return {area,object,mode:'error',pulse:'error'}
    return {area,object,mode:busy?'submit':'review',pulse:busy?'acting':'waiting'}
  }
  if(step==='failed')return {area:'dot',mode:'error',pulse:'error'}
  if(step==='verified')return {area:'dot',object:'reply',mode:'verified',pulse:'finished'}
  if(step){
    const object=step==='plan'?'task':step==='expenses'?'cost':'queue'
    return {area:destination(object,role),object,mode:'inspect',pulse:'checking'}
  }
  if(just&&(!here||here==='dot'||here==='answers'||here===just.area)){
    const {area,object,event:pulse}=just
    const mode=just.saved?'confirmed':pulse==='waiting'?'review':pulse==='queued'?'queued':pulse==='error'?'error':'arrived'
    return {area,object,mode,pulse}
  }
  if(here&&here!=='dot'){
    const object=objects[here]
    if(here==='team'&&addressed)return {area:here,object,mode:'compose',pulse:'ready'}
    if(reading==='error')return {area:here,object,mode:'error',pulse:'error'}
    if(reading==='reading')return {area:here,object,mode:'fetch',pulse:'checking'}
    if(thread&&here===home)return {area:here,mode:'thread',pulse:thread}
    if(reading==='ready')return {area:here,object,mode:'report',pulse:'finished'}
    return {area:here,object,mode:'inspect',pulse:'ready'}
  }
  if(thread)return {area:here??home??'dot',mode:'thread',pulse:thread}
  if(pending)return {area:'dot',object:'queue',mode:'queued',pulse:'queued'}
  return {area:'dot',pulse:'ready'}
}

export function caption({mode,object,pulse}:Visit,w:ReturnType<typeof words>,replay:boolean){
  if(mode==='compose')return w('Чернетка повідомлення','Черновик сообщения','Message draft','טיוטת הודעה')
  if(mode==='error')return w('Без підтвердження','Без подтверждения','Unconfirmed','ללא אישור')
  if(mode==='submit')return w('Надсилаю','Отправляю','Sending','בשליחה')
  if(mode==='fetch')return w('Завантажую звіт','Загружаю отчёт','Loading report','טוען דוח')
  if(mode==='report')return w('Звіт отримано','Отчёт получен','Report received','הדוח התקבל')
  if(mode==='review')return w('На перевірку','На проверку','For review','לבדיקה')
  if(mode==='verified')return replay?w('Підсумок повтору','Итог повтора','Replay summary','סיכום חוזר'):
    w('Підсумок готовий','Итог готов','Summary ready','הסיכום מוכן')
  if(mode==='confirmed'){
    if(object==='task')return w('Завдання створено','Задача создана','Task created','משימה נוצרה')
    if(object==='cost')return w('Запит подано','Заявка подана','Request filed','הבקשה הוגשה')
    return w('Надіслано','Отправлено','Sent','נשלח')
  }
  if(mode==='arrived'){
    if(object==='message')return w('Нове повідомлення','Новое сообщение','New message','הודעה חדשה')
    if(object==='cost')return w('Оновлено запити','Запросы обновлены','Requests updated','הבקשות עודכנו')
    if(object==='task')return pulse==='finished'?w('Завершено','Завершено','Completed','הושלם'):
      w('Завдання оновлено','Задача обновлена','Task updated','המשימה עודכנה')
    return w('Є відповідь','Есть ответ','Reply received','התקבלה תשובה')
  }
  if(mode!=='inspect')return ''
  switch(object){
    case 'task':return w('Список завдань','Список задач','Task list','רשימת משימות')
    case 'message':return w('Вибір одержувача','Выбор получателя','Choose recipient','בחירת נמען')
    case 'cost':return w('Запити на витрати','Заявки на расходы','Expense requests','בקשות הוצאה')
    case 'queue':return w('Черга запитів','Очередь запросов','Request queue','תור בקשות')
    case 'reply':return w('Останні відповіді','Последние ответы','Latest replies','תשובות אחרונות')
    default:return ''
  }
}
