import {useDraftField} from '../../../useDraftField'
import {lazy,Suspense,useEffect,useLayoutEffect,useRef,useState,type FormEvent,type ReactNode,type RefObject} from 'react'
import {Box,MailCheck,Search,ArrowRight,ArrowUp,ArrowUpRight,CornerUpLeft,Grid2X2,Plug,ListTodo,ChartNoAxesColumn,ChevronDown,ChevronUp,LoaderCircle,LockKeyhole,MessagesSquare,Pin,PinOff,Sparkles,Reply,ListPlus,X} from 'lucide-react'
import type {NativeLink} from './Orientation'
import {nativeRoom,type NativeRoom} from '../../../../lib/orbit-rooms'
import {words} from '../../../../lib/journey'
import {offerDot} from '../../../../lib/dot-exchange'
import type {ChannelState} from '../../../../lib/dot-channel'
import {useI18n} from '../../../i18n'
import {DotChannel,channelTitle,useDotProbe} from '../../DotChannel'
import {Draft} from '../Draft'
import {ApprovedTask} from './ApprovedTask'
import {Receipt} from '../Thread'
import {execute,privatePage,verifySender,type Brief,type Snapshot,type Task} from '../cloud'
import type {Artifact} from '../artifacts'
import type {AnswerTarget} from '../activity'
import {zones} from '../work-log'
import {OrbitWindow} from './window'
import {useCompute} from './Compute'
import {runCounts,processorName} from './model-run'
import {LocalDelivery} from './LocalDelivery'
import {AgentStatus} from './AgentStatus'
import type {Step} from './TaskCard'
import {createPortal} from 'react-dom'
import QuickTask from '../desk/QuickTask'
import {selectedAnswer,replyTask} from '../desk/reply-task'
import {taskIntent,type TaskDraft} from '../desk/intent'
import {kyivDay} from '../../../../lib/team'
import {body,draftKey,fork,inRoom,permit,question,stationKey,subject,type Subject} from './conversations'
import {firstMine,nextRequest,type ThreadTarget} from '../desk/direct'
import type {StartActions} from '../desk/ThreadStart'
import type {TextRange} from '../desk/thread-matches'
import type {ThreadLink} from '../desk/reports'
import type {Sound} from './acoustics'
import './conversation.css'

export type Creation={title:string;task?:Task;step?:Step}
const CoreConversation=lazy(()=>import('../../agents/Conversation'))
export type ThreadProps={
  agentHub?:()=>void
  span?:TextRange
  replies?:readonly AnswerTarget[]
  loadingApps?:boolean
  openReply?:(target:AnswerTarget)=>void
  rewards?:(room:Subject,created:Creation)=>void;awardSlot?:RefObject<HTMLDivElement|null>;mainTopic?:()=>void;created?:Creation;reportHint?:ThreadLink['hint'];flatReport?:boolean;start?:(actions:StartActions)=>ReactNode;jump?:(line:string)=>ThreadTarget|undefined;projection?:ThreadLink;search?:(line:string)=>void;openTask?:(task:Task,onStep?:(step:Step)=>void)=>void;mcp?:()=>void;source?:{title:string;open:()=>void};embedded?:boolean;tools?:ReactNode;subtitle?:string;anchor?:number;branch?:string;command?:(cmd:string)=>boolean;onSelect?:(room:Subject)=>void;s:Snapshot;native?:NativeLink;channel:ChannelState;close:()=>void;initial:Subject;reload:()=>void;visit:(id:Subject)=>void;
  drafts:import('./thread-drafts').ThreadDrafts;busy:boolean;working:(value:boolean)=>void;completed:(kind:Artifact,ok:boolean,ref?:string)=>void;
  drafting:(kind?:Artifact)=>void;sound:(effect:Sound)=>void}
type Props=ThreadProps
type Page={seq:number;rows:Brief[];before:number;more:boolean}
function fragment(text:string,anchor:number|undefined,seq:number,kind:TextRange['source'],span?:TextRange){
  if(seq!==anchor||kind!==span?.source||span.from<0||span.to>text.length||span.to<=span.from)return text
  return <>{text.slice(0,span.from)}<mark data-found-text>{text.slice(span.from,span.to)}</mark>{text.slice(span.to)}</>
}
function usePrevious(s:Snapshot,room:Subject,branch?:string,anchor?:number,span?:TextRange){
  const included=(q:Brief)=>inRoom(q,room)&&(branch===undefined||(fork(q,room)??'')===branch)
  const [book,set]=useState<Page>()
  const [busy,reading]=useState(false),[error,fail]=useState(false)
  const pending=useRef<AbortController|null>(null)
  const stamp=useRef({top:0,height:0})
  const stream=useRef<HTMLDivElement>(null)
  const prior=book?.seq===s.seq?book:undefined
  const head=s.briefs.filter(included)
  const rows=[...head,...prior?.rows??[]].sort((a,b)=>a.at-b.at||a.seq-b.seq)
  const more=prior?.more??s.queue.all.length>s.briefs.length
  const requested=useRef(false)
  const bottom=useRef(true)
  const last=rows.at(-1)?.seq
  const located=useRef(false)
  useLayoutEffect(()=>{
    // Two objects can point into the same mounted conversation. Keep
    // the composer intact and position the selected message each time.
    located.current=false;requested.current=false
  },[anchor,span])
  useLayoutEffect(()=>{
    const list=stream.current
    if(!list)return
    if(anchor&&!located.current){
      const row=list.querySelector<HTMLElement>('[data-match]')
      const word=row?.querySelector<HTMLElement>('[data-found-text]')
      const target=word??(span?.source==='answer'?row?.querySelector<HTMLElement>('[data-reply-text]'):undefined)??row
      if(target){
        const inset=word?Math.min(list.clientHeight*.31,94):18
        list.scrollTop+=target.getBoundingClientRect().top-list.getBoundingClientRect().top-inset
        located.current=true;bottom.current=false;stamp.current.height=0
        return
      }
    }
    if(stamp.current.height&&prior){
      list.scrollTop=list.scrollHeight-stamp.current.height+stamp.current.top
      stamp.current.height=0
    }else if(bottom.current)list.scrollTop=list.scrollHeight
  },[last,prior,anchor,span])
  const scroll=()=>{
    const list=stream.current
    if(list)bottom.current=list.scrollHeight-list.scrollTop-list.clientHeight<54
  }
  async function load(){
    if(pending.current||!more)return
    const ac=new AbortController()
    pending.current=ac;reading(true);fail(false)
    try{
      const history=prior?.rows.slice()??[]
      let before=prior?.before??s.briefs.at(-1)?.seq??s.seq+1
      let again=true
      // Only open a handful of older pages per interaction. Never cache
      // unrelated conversations, even if they precede the requested room.
      for(let i=0;i<3&&again;i++){
        const next=await privatePage(s,before,ac.signal)
        if(ac.signal.aborted)return
        before=next.before;again=next.more
        const hits=next.rows.filter(included)
        if(hits.length){history.push(...hits);if(!anchor||before<=anchor)break}
      }
      const list=stream.current
      if(list&&rows.length)stamp.current={top:list.scrollTop,height:list.scrollHeight}
      set({seq:s.seq,rows:history,before,more:again})
    }catch{if(!ac.signal.aborted)fail(true)}
    finally{if(!ac.signal.aborted){pending.current=null;reading(false)}}
  }
  useEffect(()=>{
    set(undefined);reading(false);fail(false);stamp.current.height=0
    if((!head.length||anchor&&!head.some(m=>m.seq===anchor))&&more&&!requested.current){requested.current=true;void load()}
    return ()=>{pending.current?.abort();pending.current=null}
  },[s.seq,anchor])
  useEffect(()=>{
    if(anchor&&!located.current&&prior&&prior.before>anchor&&!busy&&!error&&more)void load()
  },[prior,anchor,busy,error,more])
  return {stream,scroll,rows,more,load,error,busy,bottom}
}

export function RoomThread(props:Props){
  const {s,initial,close,visit,busy,sound}=props
  const {locale}=useI18n(),w=words(locale)
  const rooms=zones(s.user.role,w,s.user.rooms)
  const [current,move]=useState(initial)
  const [editor,setEditor]=useState('')
  const [linking,block]=useState(false)
  const locked=busy||!!editor||linking
  const room=rooms.find(x=>x.id===current)??rooms[0]
  const id=stationKey(room.id)
  const station=nativeRoom(id)
  const title=w('Гілка Dot','Ветка Dot','Dot thread','שיחת Dot')
  const fresh=props.replies?.[0]
  const waiting=props.replies?.length??0
  const label=w('Нові відповіді в інших тредах','Новые ответы в других ветках','New replies in other threads','תשובות חדשות בשיחות אחרות')+
    ' · '+waiting+' · '+(rooms.find(r=>r.id===fresh?.room)?.name??'Dot')
  const content=<>
    <div className={props.embedded?'orb-switch wd-conversation':'orb-switch'}>
      <label><room.Icon/><bdi>{room.name}</bdi><ChevronDown/>
        <select data-topic value={id} disabled={locked} aria-label={w('Кімната','Комната','Room','חדר')}
          onChange={e=>{const next=stationKey(e.target.value as Subject);move(next);props.onSelect?.(next);sound('link')}}>
          {rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </label>
      {fresh&&props.openReply&&<button type="button" className="orb-switch-reply" disabled={locked}
        title={label} aria-label={label} data-ready-replies={waiting}
        onClick={()=>{props.openReply!(fresh);sound('link')}}>
        <MailCheck aria-hidden/><span aria-hidden>{waiting}</span><span className="orb-switch-sr" role="status">{label}</span>
      </button>}
      {props.tools??<button type="button" className="orb-action" disabled={locked} onClick={()=>visit(id)} data-go-topic>
        {w('До кімнати','В комнату','Enter room','כניסה לחדר')}<ArrowUpRight/></button>}
    </div>
    {props.mainTopic&&<div className="orb-topic-back">
      <button type="button" disabled={locked} data-main-topic onClick={props.mainTopic}>
        <CornerUpLeft/>{w('До основного треду','К основной ветке','Back to main thread','חזרה לשיחה הראשית')}
      </button>
    </div>}
    {props.subtitle&&<strong className="wd-subject" dir="auto">{props.subtitle}</strong>}
    <AgentStatus open={props.mcp} busy={locked}/>
    {props.native&&station&&<Bookmark key={'pin/'+id} s={s} native={props.native} seat={station} title={room.name}
      working={block} busy={locked} signal={()=>sound('link')}/>}
    <Conversation key={'conversation/'+id+'/'+(props.branch??'')} {...props} busy={busy||linking} room={id} editor={editor} edit={setEditor}/>
  </>
  if(props.embedded)return <section className="orb-window wd-thread" aria-label={title} data-window="thread">{content}</section>
  return <OrbitWindow name="thread" icon={MessagesSquare} title={title} close={close} locked={locked}>
    <div className="orb-thread-reward" ref={props.awardSlot}/>{content}
  </OrbitWindow>
}

function Bookmark({s,native,seat,title,working,busy,signal}:{s:Snapshot;native:NonNullable<NativeLink>;seat:NativeRoom;title:string;
    working:(b:boolean)=>void;busy:boolean;signal:()=>void}){
  const w=words(useI18n().locale)
  const [asking,show]=useState(false),[error,warn]=useState(false)
  const pending=useRef<AbortController|null>(null)
  useEffect(()=>()=>{pending.current?.abort();working(false)},[])
  const active=native.room===seat,replace=native.occupied(seat)||native.room&&!active
  const label=active?w('Відкріпити','Открепить','Unpin','ביטול הצמדה'):
    w('Закріпити','Закрепить','Pin room','הצמדה')
  const explanation=active?w('Прибрати прив’язку цієї кімнати до треду Codex?','Отвязать эту комнату от треда Codex?',
    'Remove this room from the current Codex thread?','לבטל את הצמדת החדר לשרשור הזה?'):
    w('Відкривати «'+title+'» із цим тредом Codex?','Открывать «'+title+'» с этим тредом Codex?',
      'Open “'+title+'” with this Codex thread?','לפתוח את '+title+' עם השרשור הזה?')
  const Icon=active?PinOff:Pin
  async function commit(){
    if(busy||pending.current)return
    const ac=pending.current=new AbortController()
    working(true);warn(false)
    try{
      await verifySender(s,ac.signal)
      await native.change(active?null:seat,ac.signal)
      if(!ac.signal.aborted)signal()
    }catch{if(!ac.signal.aborted)warn(true)}
    finally{if(!ac.signal.aborted){working(false);show(false);pending.current=null}}
  }
  return <section className="orb-pin" data-pinned={active} aria-label="Codex">
    <div role="status">{error?w('Прив’язку не підтверджено. Перевір і повтори.','Привязка не подтверждена. Проверь и повтори.',
      'Link not confirmed. Check and try again.','ההצמדה לא אושרה. כדאי לבדוק ולנסות שוב.'):
      asking?<>{explanation}{!active&&replace&&<b>{' '+w('Буде замінено попередню прив’язку.','Предыдущая привязка будет заменена.',
        'This replaces the previous link.','הפעולה תחליף את ההצמדה הקודמת.')}</b>}
        <small>{w('Видно тільки етап роботи. Повідомлення залишаються у своїх чатах.','Виден только этап работы. Сообщения остаются в своих чатах.',
        'Only the work phase is shown. Messages stay in their own chats.','רק שלב העבודה מוצג. ההודעות נשארות בשיחות שלהן.')}</small></>:
      active?w('Ця кімната закріплена в Codex','Комната закреплена в Codex','Pinned to this Codex thread','מוצמד לשרשור הזה ב-Codex'):
        w('Відкривати з тредом Codex','Открывать с тредом Codex','Open with this Codex thread','פתיחה עם שרשור Codex')}
    </div>
    {asking&&<button type="button" disabled={busy} onClick={()=>show(false)}>{w('Скасувати','Отмена','Cancel','ביטול')}</button>}
    <button type="button" className="orb-action" disabled={busy} data-pin-native={asking?'confirm':'open'}
      onClick={()=>{if(asking)void commit();else{warn(false);show(true)}}}><Icon/>{label}</button>
  </section>
}

function Conversation({s,start,loadingApps,agentHub,rewards,source,projection,reportHint,flatReport,created:initialReceipt,search,openTask,jump,branch,anchor,span,command,channel,busy,working,room,drafts,completed,drafting,reload,sound,editor,edit}:Props&
  {room:Subject;editor:string;edit:(id:string)=>void}){
  const {locale}=useI18n(),w=words(locale)
  const compute=useCompute(s)
  const key=draftKey(s.user,room,branch)
  const [core,showCore]=useState(false)
  const [text,change]=useState(drafts.get(key)??'')
  const history=usePrevious(s,room,branch,anchor,span)
  const local=!!s.host
  const [context,share]=useState(false),[assist,forward]=useState(true)
  const [preview,reviewTask]=useState<TaskDraft&{keep?:true}>()
  const [attachment,quote]=useState<Brief>()
  const quoted=attachment&&s.queue.marks.get(attachment.id)?.seq===attachment.seq?attachment:undefined
  useEffect(()=>{if(attachment&&!quoted)quote(undefined)},[attachment,quoted])
  const [created,receipt]=useState<Creation|undefined>(initialReceipt)
  const hint=projection?.hint??reportHint
  const finished=created?.step==='done'?created.task?.id:undefined
  const nearest=firstMine(s.plan.tasks,finished)
  const next=nearest&&openTask?()=>{
    const task=nearest
    openTask(task,step=>receipt({title:task.title,task,step}))
  }:undefined
  // A step receipt can arrive before the refreshed plan. Wait for the
  // completed row to leave that plan before offering another assignment.
  const after=!!finished&&!s.plan.tasks.some(t=>t.id===finished)
  const nextInReceipt=after&&(!start||history.more||!!history.rows.length||room!=='dot'&&room!=='plan')
  const [pointer,choose]=useState(0)
  const tasks=s.user.rooms?.includes('plan')??true
  const quick=command&&text.startsWith('/')&&/^\/[a-z]*$/.test(text)?
    [['/task',w('Завдання для себе','Задача для себя','Task for myself','משימה לעצמי')],
    ['/dashboards',w('Дашборди','Дашборды','Dashboards','לוחות בקרה')],
    ['/overview',w('Огляд роботи','Обзор работы','Workspace overview','סקירה כללית')],
    ...(hint?[['/report',projection?w('Дашборд поруч','Дашборд рядом','Chart alongside','לוח לצד השיחה'):
      w('Показати звіт','Показать отчёт','Show a report','הצגת דוח')]]:[]),
    ['/flow',w('Робочі процеси','Рабочие процессы','Workflows','תהליכי עבודה')],
    ['/apps',w('Застосунки','Приложения','Apps','יישומים')],
    ...(agentHub?[['/core',w('Агенти Core','Агенты Core','Core agents','סוכני Core')]]:[]),
    ['/connectors',w('Конектори','Коннекторы','Connectors','מחברים')],['/mcp','MCP'],
    ['/search',w('Пошук','Поиск','Search','חיפוש')],['/new',w('Новий тред','Новый тред','New thread','שיחה חדשה')]]
    .filter(([id])=>id.startsWith(text)&&(tasks||!['/task','/flow'].includes(id))):[]
  const report=/^\/report(?:\s+|$)/i.test(text.trimStart())
  const term=text.trim().replace(/^\/report\s*/i,'')
  const plain=!!term&&!text.trimStart().startsWith('/')&&!taskIntent(text,kyivDay())
  const target=plain&&jump?next&&nearest&&nextRequest(term)
    ?{label:nearest.title,kind:'task',open:next} as const:jump(term):undefined
  const chart=!target&&hint&&term&&(plain||report)?hint(term):undefined
  const suggestion=target??chart
  const SuggestIcon=target?.kind==='guide'||target?.kind==='scene'?Box:target?.kind==='search'?Search:target?.kind==='task'?ListTodo:target?.kind==='agent'?Plug:target?.kind==='app'?Grid2X2:ChartNoAxesColumn
  const [error,warn]=useState(()=>drafts.unresolved(key)),[probeSent,ping]=useState(false)
  const probe=useDotProbe(text,!local,context,channel,locale)
  const pending=useRef<AbortController|null>(null)
  const input=useDraftField<HTMLTextAreaElement>(text)
  useLayoutEffect(()=>{
    // Show an editable report without hiding the question below the fold.
    const node=input.current
    if(!node||CSS.supports('field-sizing','content'))return
    const fit=()=>{
      const top=node.scrollTop
      node.style.height='auto'
      node.style.height=(node.scrollHeight+node.offsetHeight-node.clientHeight)+'px'
      node.scrollTop=top
    }
    fit()
    let width=node.clientWidth
    const resize=new ResizeObserver(()=>{
      if(node.clientWidth!==width){width=node.clientWidth;fit()}
    })
    resize.observe(node)
    return ()=>resize.disconnect()
  },[text])
  const [awaitingApp,waitForApp]=useState(false)
  const update=(value:string)=>{
    waitForApp(false)
    if(value)drafts.set(key,value)
    else drafts.delete(key)
    change(value);choose(0);warn(false);ping(false)
  }
  const channelLabel=channelTitle(channel,locale)
  useEffect(()=>()=>{pending.current?.abort()},[])
  useEffect(()=>{
    if(editor&&!history.rows.some(q=>q.id===editor&&q.proposal&&!q.applied))edit('')
  },[editor,s.seq])
  const locked=busy||!!editor
  // Return keyboard control in the same commit, before a fresh text
  // selection or click can be displaced by a delayed animation frame.
  const resumeTyping=useRef(false)
  useLayoutEffect(()=>{
    if(locked||preview||!resumeTyping.current)return
    resumeTyping.current=false
    const box=input.current
    if(!box)return
    const doc=box.ownerDocument
    if(doc.getSelection()?.isCollapsed===false)return
    if(doc.activeElement===doc.body||box.form?.contains(doc.activeElement))box.focus({preventScroll:true})
  })
  // The slot belongs to the mounted conversation, not the workspace or a
  // document event. A board can add a visible excerpt but cannot post it.
  useLayoutEffect(()=>{
    if(!projection||locked||preview)return
    projection.insert.current=message=>{
      if(!input.current||pending.current)return false
      if(!text.includes(message)){
        const next=text.trim()?text+'\n\n'+message:message
        if(next.length>input.current.maxLength)return false
        update(next)
      }
      input.current.focus({preventScroll:true})
      return true
    }
    return ()=>{projection.insert.current=null}
  })
  // Returning from a board remounts this conversation before the private
  // directory has necessarily arrived. Resolve the same slash command only
  // if it is still visible and unedited. Never queue a post or a launch.
  useLayoutEffect(()=>{
    if(!awaitingApp||loadingApps)return
    waitForApp(false)
    if(locked||preview||document.hidden||!input.current?.isConnected||input.current.value!==text||
      input.current.closest('[inert],[hidden]')||!/^\/apps\s+/i.test(text.trim()))return
    if(command?.(text.trim()))update('')
  },[loadingApps,awaitingApp,locked,preview,command,text])
  function shortcut(value:string){
    // Reserved even when the package was removed. Never fall through to Dot
    // or the usual model with someone's Core prompt.
    if(/^\/core(?:\s|$)/i.test(value)){
      if(value==='/core'&&text.startsWith('/'))update('')
      showCore(true);return true
    }
    if(!command)return false
    if(loadingApps&&/^\/apps\s+/i.test(value)){waitForApp(true);return true}
    const task=taskIntent(value,kyivDay())
    if(task&&!tasks)return command('/apps')
    if(task){reviewTask(task);return true}
    if(/^\/report(?:\s+|$)/i.test(value)){
      const term=value.replace(/^\/report\s*/i,'').trim()
      const request=hint?.(term)
      if(request){request.open();update('')}
      else if(term)search?.(term)
      else if(command('/dashboards'))update('')
      return true
    }
    if(/^\/search\s+/i.test(value)&&search){
      search(value.slice(7).trim())
      return true
    }
    const prior=drafts.get(key)
    if(!command(value))return false
    if(prior?.startsWith('/'))update('')
    return true
  }
  async function post(e:FormEvent){
    e.preventDefault()
    if(locked||input.current?.value!==text||!text.trim()||pending.current||!permit(room,s.user.role))return
    if(shortcut(quick[pointer]?.[0]??text.trim()))return
    receipt(undefined)
    if(probe.check){channel.refresh();update('');ping(true);return}
    const order=question(room,text,context,branch)
    if(quoted&&s.host?.model)order.replyTo=quoted.id
    if(s.host?.route){
      const mode=await compute.review({text:text.trim(),turn:!!order.replyTo,context})
      if(mode==='cancel'||input.current?.value!==text||pending.current)return
      order.route=s.host.route
      if(mode==='draft'){order.mode='draft';order.context=false}
    }
    const packet=JSON.stringify(order)
    const ac=new AbortController()
    pending.current=ac;working(true);warn(false)
    try{
      await verifySender(s,ac.signal)
      if(ac.signal.aborted)return
      const ack=await execute(order,drafts.attempt(key,packet),ac.signal)
      if(ac.signal.aborted)return
      if(assist&&channel.result?.assist)offerDot(s.user,ack)
      update('');quote(undefined);share(false)
      history.bottom.current=true
      resumeTyping.current=true
      completed('queue',true,ack.id);reload()
    }catch{
      if(!ac.signal.aborted){warn(true);completed('queue',false)}
    }finally{if(!ac.signal.aborted){working(false);pending.current=null}}
  }
  if(core){
    const leave=()=>{showCore(false);resumeTyping.current=true}
    return <>
      <div className="orb-origin">
        <button type="button" className="orb-action" data-core-back onClick={leave}>
          <CornerUpLeft/>{w('До треду','К треду','Back to thread','חזרה לשיחה')}</button>
        <LockKeyhole/>Core<bdi dir="ltr">{subject(room)}</bdi>
      </div>
      <div className="orb-discussion" onKeyDown={e=>{
        if(e.key==='Escape'&&!e.nativeEvent.isComposing&&!e.defaultPrevented&&!(e.target instanceof HTMLSelectElement)){
          e.stopPropagation();leave()
        }
      }}>
        {agentHub?<Suspense fallback={<LoaderCircle className="cw-spin"/>}>
          <CoreConversation locale={locale} room={room} branch={branch??''} hub={agentHub}
            task={tasks?title=>{update('');showCore(false);reviewTask({title,keep:true})}:undefined}
            text={text.trimStart().replace(/^\/core\s*/i,'')}
            edit={s=>update(s?'/core '+s:'')}/>
        </Suspense>:loadingApps?<LoaderCircle className="cw-spin"/>:<p role="status">{
          w('Агенти Core недоступні. Запит залишився у вас.','Агенты Core недоступны. Запрос остался у вас.',
            'Core agents unavailable. Your draft was not sent.','סוכני Core אינם זמינים. הטיוטה נשארה אצלך.')}</p>}
      </div>
    </>
  }
  return <>
    {compute.dialog}
    <div className="orb-origin"><LockKeyhole/>{local?w('Приватний тред','Приватный тред','Private thread','שיחה פרטית'):w('Лише ти й Dot','Только ты и Dot','Private with Dot','שיחה פרטית עם Dot')}
      <bdi dir="ltr">{subject(room)}</bdi>
      {s.host?<small data-model-jobs={s.host.jobs?.length} role="status">{runCounts(s,w)}</small>:
        <DotChannel state={channel} locale={locale} counter={s.pending} peek={0} compact/>}
    </div>
    {source&&<div className="wd-source">
      <button type="button" onClick={source.open} data-return-app disabled={locked} title={source.title}><ArrowUpRight/><bdi>{source.title}</bdi></button>
      <button type="button" disabled={locked||text.length+source.title.length+3>3200||text.startsWith('/')||text.startsWith(source.title+' · ')}
        data-mention onClick={()=>{update(source.title+' · '+text);input.current?.focus()}}>
        {w('Згадати','Упомянуть','Mention','אזכור')}
      </button>
    </div>}
    <div className="orb-discussion" ref={history.stream} onScroll={history.scroll}>
      {history.more&&<button type="button" data-older className="orb-action" onClick={()=>void history.load()}
        disabled={locked||history.busy}>
        {history.busy?<LoaderCircle className="cw-spin"/>:<ChevronUp/>}
        {history.error?w('Спробувати ще','Попробовать ещё','Retry','ניסיון נוסף'):w('Попередні запити','Прошлые запросы','Earlier requests','בקשות קודמות')}
      </button>}
      {!history.rows.length&&<div className="orb-hello">
        {start&&!history.more?start({locked,next,after,nearest:created&&!after?undefined:nearest,add:()=>reviewTask({title:'',keep:true})}):<>
          <Sparkles aria-hidden/>
          <p>{history.more?w('У цій частині історії немає запитів.','В этой части истории нет запросов.','No requests in this part of the history.','אין בקשות בחלק הזה.'):
            local&&!s.host?.model?w('Локальна модель не підключена. Можна зберегти приватну чернетку.',
              'Локальная модель не подключена. Можно сохранить личный черновик.',
              'No local model connected. You can save a private draft.',
              'אין מודל מקומי מחובר. ניתן לשמור טיוטה פרטית.'):
              w('Почни розмову про цю кімнату.','Начни разговор об этой комнате.','Start a conversation about this room.','אפשר להתחיל שיחה על החדר.')}</p>
        </>}
      </div>}
      {history.rows.map(q=><article key={q.id} data-station-msg data-match={anchor===q.seq||undefined} data-state={q.status}>
        <p dir="auto">{fragment(body(q,room),anchor,q.seq,'prompt',span)}</p>
        {!local?<Receipt q={q} trail={q.proposal?.type==='task'&&q.applied?.id?s.trails.get(q.applied.id):undefined}/>:
          <LocalDelivery q={q} s={s} locked={locked} pending={pending} working={working} reload={reload}
            changed={id=>{if(quoted?.id===id)quote(undefined);sound('stamp')}}/>}
        {q.answer&&<div className="orb-response">
          <strong><Sparkles/>{q.via==='local'?processorName(q.processor,w):q.via==='manual'?w('Вручну','Вручную','Manual reply','תשובה ידנית'):'Dot'}</strong>
          <p data-reply-text dir="auto">{fragment(q.answer,anchor,q.seq,'answer',span)}</p>
          {(local||!q.proposal&&!!command)&&<div className="orb-next">
            {s.host?.model&&q.via==='local'&&(fork(q,room)??'')===(branch??'')&&
              <button type="button" disabled={locked} data-continue-ask aria-pressed={quoted?.id===q.id} onClick={()=>{
                quote(quoted?.id===q.id?undefined:q);warn(false);input.current?.focus({preventScroll:true})
              }}><Reply/>{w('Уточнити','Уточнить','Follow up','שאלת המשך')}</button>}
            {tasks&&<button type="button" disabled={locked} data-response-task
              onMouseDown={e=>{if(e.button===0&&selectedAnswer(e.currentTarget))e.preventDefault()}}
              onClick={e=>reviewTask(replyTask(q.answer!,selectedAnswer(e.currentTarget)))}><ListPlus/>{w('У завдання','В задачу','Create task','יצירת משימה')}</button>}
          </div>}
        </div>}
        {q.proposal?.type==='task'&&q.applied?.id&&openTask
          ?<ApprovedTask id={q.applied.id} s={s} locked={locked} open={openTask}/>
          :q.proposal&&<Draft editor={editor} edit={edit} q={q} s={s} busy={busy} working={working} drafting={drafting}
          reload={reload} completed={completed}/>}
      </article>)}
    </div>
    {tasks&&preview!==undefined&&createPortal(<QuickTask s={s} attempts={drafts} busy={busy} working={working} title={preview.title} lines={preview.lines} due={preview.due} priority={preview.priority} close={(name,task)=>{
      reviewTask(undefined)
      if(name){
        if(!preview.keep){update('');quote(undefined)}
        receipt({title:name,task});completed('task',true);reload()
      }
      resumeTyping.current=!!name||!preview.keep
    }}/>,document.body)}
    {created&&<div className="wd-created" data-receipt={created.step??'created'} role="status">
      <span title={created.title}>✓ {created.step==='done'?w('Завершено','Завершено','Completed','הושלם'):
        created.step==='active'?w('У роботі','В работе','In progress','בתהליך'):
        created.step==='blocked'?w('Заблоковано','Заблокировано','Blocked','חסום'):
        w('Створено','Создано','Created','נוצר')} · <bdi>{created.title}</bdi></span>
      {created.task&&openTask&&created.step!=='done'&&<button type="button" disabled={locked} data-show-task
        onClick={()=>openTask(created.task!,step=>receipt(old=>old?.task===created.task?{...created,step}:old))}>
        {w('Відкрити','Открыть','Open task','פתיחת משימה')}</button>}
      {created.step==='done'&&rewards&&<button type="button" disabled={locked} data-show-rewards
        onClick={()=>rewards(room,created)}>{w('Місії дня','Миссии дня','Daily missions','משימות יומיות')}</button>}
      {nextInReceipt&&next&&nearest
        ?<button type="button" data-open-next title={nearest.title} disabled={locked} onClick={next}
          aria-label={w('Наступне завдання','Следующая задача','Next task','המשימה הבאה')+' · '+nearest.title}>
          {w('Далі','Далее','Next','הבא')}<ArrowRight/></button>
        :<button type="button" data-view-plan disabled={locked} onClick={()=>command?.('/plan')}>{w('До плану','К плану','View plan','לתוכנית')}<ArrowUpRight/></button>}
    </div>}
    {s.host?.model&&quoted&&<div className="orb-quoted">
      <details>
        <summary>{w('Додам вибране питання й відповідь','Добавлю выбранный вопрос и ответ','Include this question and answer','צירוף השאלה והתשובה שבחרת')}</summary>
        <p dir="auto">{body(quoted,room)}</p><p dir="auto">{quoted.answer}</p>
      </details>
      <button type="button" aria-label={w('Вилучити контекст','Убрать контекст','Remove context','הסרת הקשר')} disabled={locked}
        onClick={()=>{quote(undefined);warn(false);input.current?.focus()}}><X/></button>
    </div>}
    <form className="orb-compose" onSubmit={post}>
      {suggestion&&!chart?.showing&&!quick.length&&<button type="button" className="wd-show-figures" data-suggest-report={!!chart||undefined} data-suggest-open={target?.kind}
        aria-keyshortcuts="Meta+Enter Control+Enter" disabled={locked} onClick={()=>{
          suggestion.open()
          if(report)update('')
        }}>
        <SuggestIcon/><bdi dir="auto">{suggestion.label}</bdi>
        <span>{target?target.kind==='scene'?'3D':target.kind==='guide'?w('У кімнаті','В комнате','In room','בחדר'):target.kind==='agent'?'MCP':w('Відкрити','Открыть','Open','פתיחה'):
          flatReport?w('Показати звіт','Показать отчёт','Show report','הצגת דוח'):w('Показати в 3D','Показать в 3D','View in 3D','הצגה בתלת ממד')}</span>
        {!report&&<kbd dir="ltr">{/Mac/.test(navigator.platform)?'⌘':'Ctrl'} ↵</kbd>}
      </button>}
      {!!quick.length&&<section className="wd-quick" aria-label={w('Команди','Команды','Commands','פקודות')}>{quick.map(([id,label],i)=>
        <button key={id} type="button" disabled={locked} data-quick={id} data-highlight={pointer===i||undefined} onClick={()=>shortcut(id)}>
          <bdi dir="ltr">{id}</bdi><span>{label}</span>
        </button>)}</section>}
      <div>
        <textarea ref={input} rows={2} autoComplete="off" maxLength={3200} disabled={locked} data-room-ask={room}
          placeholder={local?s.host?.model?w('Запит до моделі','Вопрос модели','Ask the model','שאלה למודל'):w('Приватна чернетка','Личный черновик','Private draft','טיוטה פרטית'):w('Запит до Dot','Запрос к Dot','Ask Dot','בקשה ל־Dot')}
          aria-label={local?w('Повідомлення','Сообщение','Message','הודעה'):w('Запит до Dot','Запрос к Dot','Ask Dot','בקשה ל־Dot')}
          onKeyDown={e=>{
            if(e.key==='Enter'&&!e.nativeEvent.isComposing&&e.currentTarget.value!==text){e.preventDefault();return}
            if(search&&e.code==='KeyK'&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&!e.nativeEvent.isComposing&&!e.repeat){
              e.preventDefault();e.stopPropagation()
              if(!locked&&!preview)search('')
              return
            }
            if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&!e.nativeEvent.isComposing&&!e.repeat&&(projection||jump)&&term&&!text.trimStart().startsWith('/')){
              e.preventDefault()
              if(suggestion)suggestion.open()
              else if(term.length<=128)search?.(term)
              return
            }
            if(quoted&&e.key==='Escape'&&!quick.length&&!e.nativeEvent.isComposing){
              e.preventDefault();e.stopPropagation();quote(undefined);warn(false);return
            }
            if(quick.length&&!e.nativeEvent.isComposing){
              if(e.key==='ArrowDown'||e.key==='ArrowUp'){
                e.preventDefault();const n=(pointer+(e.key==='ArrowDown'?1:-1)+quick.length)%quick.length;choose(n)
                e.currentTarget.form?.querySelectorAll('[data-quick]')[n]?.scrollIntoView({block:'nearest'});return
              }
              if(e.key==='Escape'){e.preventDefault();e.stopPropagation();update('');return}
            }
            if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&!e.repeat){e.preventDefault();e.currentTarget.form?.requestSubmit()}}}
          onChange={e=>update(e.target.value)}/>
        <button type="submit" className="orb-action" data-primary disabled={!text.trim()||locked} aria-label={local&&!s.host?.model?w('Зберегти чернетку','Сохранить черновик','Save draft','שמירת טיוטה'):probe.check?probe.label:w('Надіслати','Отправить','Send','שליחה')}>
          {busy||awaitingApp?<LoaderCircle className="cw-spin"/>:<ArrowUp/>}
        </button>
      </div>
      <aside>
        {channel.result?.assist&&<label><input type="checkbox" checked={assist} disabled={locked} onChange={e=>forward(e.target.checked)}/>{w('Відповідь Dot','Ответ Dot','Dot reply','תשובת Dot')}</label>}
        {(!local||s.host?.model)&&<label><input type="checkbox" checked={context} disabled={locked} onChange={e=>share(e.target.checked)}/>
          {local?w('Додати мої показники','Добавить мои показатели','Include my counts','צירוף נתונים שלי'):w('Додати мої пріоритети','Добавить мои приоритеты','Share my priorities','שיתוף העדיפויות שלי')}</label>}
        {agentHub&&<button type="button" className="wd-command" disabled={locked} data-core-open
          title={w('Агенти Core','Агенты Core','Core agents','סוכני Core')} onClick={()=>showCore(true)}>Core</button>}
        {command&&<button type="button" className="wd-command" disabled={locked} onClick={()=>{if(!text||text==='/'){update(text?'':'/');input.current?.focus()}else command('/search')}}>{text&&text!=='/'?w('Пошук','Поиск','Search','חיפוש'):'/ '+w('Команди','Команды','Commands','פקודות')}</button>}
      </aside>
      {probe.hint??(probe.check&&<span>{probe.label}</span>)}
      {awaitingApp&&<p data-directory-lookup role="status">{w('Шукаю застосунок…','Ищу приложение…','Finding the app…','מחפש את היישום…')}</p>}
      {probeSent&&<p role="status">{channelLabel}</p>}
      {error&&<p role="alert">{quoted?w('Перевір зв’язок і чи ще доступна вибрана відповідь.','Проверь соединение и доступность ответа.','Check your connection and that the selected reply is still available.','בדקו את החיבור ואת זמינות התשובה.'):w('Немає підтвердження. Перевір чергу перед повтором.','Нет подтверждения. Проверь очередь.','Unconfirmed. Check the queue before retrying.','לא התקבל אישור. יש לבדוק את התור.')}</p>}
    </form>
  </>
}
