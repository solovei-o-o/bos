'use client'
import {t} from './astra-text'
import {createPortal} from 'react-dom'
import {useEffect,useEffectEvent,useId,useImperativeHandle,useMemo,useRef,useState,type ReactNode,type Ref} from 'react'
import {ArrowLeft,Bell,BellOff,CalendarClock,Check,CheckCheck,CheckCircle2,
  CircleDashed,ClockAlert,Inbox,LockKeyhole,Mail,MessageCircle,MessagesSquare,
  PhoneForwarded,ReceiptText,RefreshCw,Settings2,UserCheck,X,XCircle,type LucideIcon} from 'lucide-react'
import {arrivals,rememberAlerts,type AlertFeed,type AlertKind,type WorkAlert} from '../../lib/team-alerts'
import {roomLabel} from '../../lib/team'
import {resolvePage,type Page} from '../../lib/team-navigation'
import {ui} from '../i18n/interface'
import {useI18n} from '../i18n'
import {SheetGrabber} from '../ios-kit/sheet'
import {FeedbackSettings} from './alert-preferences'
import {noteForeground,signalOnce,permission,watchNotifications,updatePush,stopPush,refreshWorker} from './delivery'
import {calling,quiet,useFeedback} from './feedback'
import {stageNames} from './payables/copy'
import {clockText,dateText,send,stamp,team,useLoad,type Desk} from './tools'

const events:Record<AlertKind,[LucideIcon,string]>={
  room:[MessagesSquare,'Нові повідомлення'],message:[MessageCircle,'Особисте повідомлення'],mail:[Mail,'Новий лист'],
  task:[CircleDashed,'Ваше завдання'],due:[ClockAlert,'Дедлайн сьогодні'],late:[ClockAlert,'Пропущено дедлайн'],
  invite:[CalendarClock,'Запрошення на зустріч'],meeting:[CalendarClock,'Час зустрічі'],
  review:[ReceiptText,'Очікує вашого рішення'],approved:[CheckCircle2,'Запит погоджено'],declined:[XCircle,'Запит відхилено'],
  clarify:[ReceiptText,'Уточнення'],settle:[ReceiptText,'Потрібна звірка'],matched:[UserCheck,'Переказ звірено'],callback:[PhoneForwarded,'Час передзвонити'],
}
const eventName=(item:WorkAlert)=>item.kind==='clarify'?stageNames().hold:item.attention?t('imCalled'):ui(events[item.kind][1])
function AlertLabel({item:a}:{item:WorkAlert}){
  const Icon=a.room&&a.room!=='general'?LockKeyhole:events[a.kind][0]
  const detail=a.room?a.title??ui(roomLabel(a.room)):a.title==='@owner'?ui('Власник'):a.title
  return <>
    <i data-topic={a.topic} data-urgent={a.kind==='late'||a.kind==='declined'}><Icon size={17} aria-hidden="true"/></i>
    <span><b>{eventName(a)}{a.count&&a.count>1?' · '+a.count:''}</b>
      {detail&&<bdi dir="auto">{detail}</bdi>}
      <small>{a.day?dateText(a.day,true):stamp(a.at)}</small>
    </span>
  </>
}

export function AlertDialog({title,close,children,head}:{title:string;close:()=>void;children:ReactNode;head?:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null),id=useId()
  useEffect(()=>{
    const el=ref.current!
    el.showModal()
    const prev=document.body.style.overflow
    document.body.style.overflow='hidden'
    return ()=>{document.body.style.overflow=prev;el.close()}
  },[])
  return <dialog className="yf-dialog" ref={ref} aria-labelledby={id} onCancel={e=>{e.preventDefault();close()}}
    onClick={e=>{
      if(e.target!==e.currentTarget)return
      const r=e.currentTarget.getBoundingClientRect()
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()
    }}>
    <SheetGrabber onDismiss={close}/>
    <header className="ym-row"><h2 id={id}>{title}</h2>{head}
      <button type="button" aria-label={ui('Закрити')} className="ym-icon" onClick={close}><X size={17}/></button>
    </header>
    {children}
  </dialog>
}

function Banner({item,go,dismiss}:{item:WorkAlert;go:()=>void;dismiss:()=>void}){
  const [inside,stay]=useState(false)
  const clear=useEffectEvent(dismiss)
  useEffect(()=>{
    if(inside)return
    const id=setTimeout(()=>clear(),6400)
    return ()=>clearTimeout(id)
  },[inside])
  return <div className="yf-banner" onPointerMove={e=>{if(e.pointerType==='mouse'&&(e.movementX||e.movementY))stay(true)}} onPointerLeave={()=>stay(false)}
    onFocus={()=>stay(true)} onBlur={()=>stay(false)}>
    <button className="yf-body" type="button" onClick={go}><AlertLabel item={item}/></button>
    <button type="button" className="ym-icon" aria-label={ui('Приховати сповіщення')} onClick={dismiss}><X size={16}/></button>
  </div>
}

// The scene gets routing hints and aggregate counts only. The existing feed
// remains the authority for visibility, navigation and acknowledgement.
export type AlertSignal={id:string;page:string;label:string;urgent:boolean}
export type AlertControls={openItem:(id:string)=>void;reveal:(mode:'list'|'settings')=>void;togglePause:()=>void}
type BellProps={shield?:boolean;signal?:(rows:AlertSignal[])=>void;controls:Ref<AlertControls>;host:HTMLElement|null;desk:Desk;pages:Page[];view:string;open:(href:string)=>boolean|undefined}
const endpoint=team+'alerts'
export function AlertBell({controls,host,desk,pages,view,open,signal,shield}:BellProps){
  const {device:d,change,cue,notify}=useFeedback()
  const {locale}=useI18n()
  const query=useLoad<AlertFeed>(endpoint,15000,d.system&&!d.push)
  const feed=query.error?undefined:query.data,identity=feed?.identity
  const [panel,show]=useState<'list'|'settings'|null>(null)
  const [onlyNew,filter]=useState(false),[saving,working]=useState(false)
  const [banner,announce]=useState<string>(),[warning,warn]=useState('')
  const [seen,remember]=useState<string[]>([])
  const previous=useRef<Set<string>|null>(null),channel=useRef<BroadcastChannel|null>(null)
  const countId=useId()
  const control=useRef<HTMLButtonElement>(null)
  const pending=useRef<ReturnType<typeof setTimeout>|null>(null)
  const retry=query.retry
  const rows=useMemo(()=>(feed?.rows??[]).filter(a=>{
    if(a.room&&!desk.rooms.some(r=>r.id===a.room))return false
    if(a.kind==='review'&&!desk.approver||a.kind==='settle'&&!desk.wallets)return false
    return !!resolvePage(pages,new URL(a.href,location.origin))
  }).map(a=>seen.includes(a.id)?{...a,read:true}:a),[feed,desk,pages,seen])
  const unread=rows.filter(a=>!a.read)
  const count=unread.length,items=onlyNew?unread:rows
  const current=unread.find(a=>a.id===banner)
  const quietMode=quiet(d)
  const previousSignals=useRef('')
  useEffect(()=>{
    if(!signal){previousSignals.current='';return}
    const next=unread.flatMap(item=>{
      const page=resolvePage(pages,new URL(item.href,location.origin))
      if(!page)return []
      return [{id:item.id,page:page.id,label:eventName(item),urgent:!!item.attention||item.kind==='late'||item.kind==='declined'}]
    })
    const key=JSON.stringify(next)
    if(key!==previousSignals.current){previousSignals.current=key;signal(next)}
  },[rows,signal,locale,pages])
  function reveal(mode:'list'|'settings'='list'){
    if(document.querySelector('dialog[open],[aria-modal="true"]')){control.current?.focus();return}
    announce(undefined);show(mode);filter(false);retry()
  }
  function close(){
    show(null);warn('');control.current?.focus({preventScroll:true})
  }
  async function acknowledge(list:WorkAlert[]){
    if(!list.length||saving)return
    working(true);warn('')
    try{
      const result=await send<AlertFeed>(endpoint,{ids:list.map(a=>a.id)})
      if(result.identity!==identity)throw new Error('changed')
      const done=result.rows.filter(a=>a.read).map(a=>a.id)
      remember(prev=>Array.from(new Set([...prev,...done])).slice(-128))
      if(panel)cue('tap')
      channel.current?.postMessage('read');retry()
    }catch{
      const text=ui('Не вдалося позначити як прочитане.')
      warn(text);notify(text,'error');retry()
    }finally{working(false)}
  }
  function jump(item:WorkAlert){
    if(!open(item.href))return
    announce(undefined);close()
    if(!item.read)void acknowledge([item])
  }
  useImperativeHandle(controls,()=>({
    reveal,
    openItem(id){
      const item=rows.find(a=>!a.read&&a.id===id)
      if(item)jump(item)
      else reveal()
    },
    async togglePause(){
      const quietUntil=quiet(d)?0:Date.now()+3600000
      try{
        if(d.push){
          if(!identity)throw Error('offline')
          const valid=await updatePush(identity,{...d,quietUntil})
          change({quietUntil,push:valid})
        }else change({quietUntil})
        announce(undefined)
        notify(quietUntil?ui('Тиша до {0}',clockText(quietUntil)):ui('Сповіщення відновлено'),'tap')
      }catch{notify(ui('Не вдалося оновити пристрій. Спробуйте ще раз.'),'error')}
    },
  }))
  const showPanel=useEffectEvent(reveal)
  useEffect(()=>{
    if(!identity)return
    const listen=watchNotifications(identity,()=>showPanel())
    const bus=typeof BroadcastChannel==='function'?new BroadcastChannel('ym:alerts:'+identity):null
    channel.current=bus
    if(bus)bus.onmessage=e=>{
      if(e.data==='read')retry()
      if(e.data==='present?'&&!document.hidden&&document.hasFocus())bus.postMessage('present')
      if(e.data==='present'&&pending.current){clearTimeout(pending.current);pending.current=null}
    }
    function check(){retry()}
    window.addEventListener('office:comms-updated',check)
    return ()=>{if(pending.current)clearTimeout(pending.current);bus?.close();channel.current=null;listen?.();window.removeEventListener('office:comms-updated',check)}
  },[identity,retry])
  useEffect(()=>{
    if(!identity)return
    const url=new URL(location.href)
    const target=url.searchParams.get('alerts')
    if(target){
      const frame=requestAnimationFrame(()=>{
        if(location.href!==url.href)return
        url.searchParams.delete('alerts');history.replaceState(history.state,'',url)
        if(target===identity)showPanel()
        window.dispatchEvent(new Event('ym:section'))
      })
      return ()=>cancelAnimationFrame(frame)
    }
  },[identity])
  const subscription=useEffectEvent(async(id:string)=>{
    if(!d.push||!d.system||permission()!=='granted')return
    try{
      if(!feed?.publicKey||!(await updatePush(id,d)))change({push:false})
    }catch{notify(ui('Перевірте підключення фонових сповіщень.'),'error')}
  })
  const canSignal=useEffectEvent((id:string,first:WorkAlert)=>
    id===identity&&d.system&&!d.push&&permission()==='granted'&&!quiet(d)&&!calling()&&d.topics.includes(first.topic)
      &&(document.hidden||!document.hasFocus())&&unread.some(a=>a.id===first.id))
  const background=useEffectEvent((id:string,first:WorkAlert)=>{
    // Recheck after waiting for another tab, storage or the service worker.
    if(canSignal(id,first))void signalOnce(id,first.id,d,()=>showPanel(),()=>canSignal(id,first))
  })
  const receive=useEffectEvent((snapshot:WorkAlert[],id:string)=>{
    const fresh=arrivals(snapshot,previous.current,d.topics)
    previous.current=rememberAlerts(previous.current,snapshot)
    if(!fresh.length||quiet(d))return
    const focused=!document.hidden&&document.hasFocus()
    // Advance this device's push cursor when feedback was already delivered
    // here, including an active room or a call. This does not mark items read.
    if(d.push&&(focused||calling()))void subscription(id)
    if(focused||calling()){
      if(pending.current){clearTimeout(pending.current);pending.current=null}
      if(d.system&&!d.push)noteForeground(id,fresh[0].id)
      channel.current?.postMessage('present')
    }
    if(calling())return
    const first=focused&&shield?fresh.find(a=>a.attention||['late','due','meeting','callback'].includes(a.kind)):fresh[0]
    if(!first)return
    if(!focused){
      if(d.system&&!d.push&&permission()==='granted'){
        if(pending.current)clearTimeout(pending.current)
        pending.current=setTimeout(()=>{pending.current=null;background(id,first)},360)
        channel.current?.postMessage('present?')
      }
      return
    }
    if(panel||document.querySelector('dialog[open],[aria-modal="true"]'))return
    if(first.room&&view==='chat'&&document.querySelector('.ym-chat')?.getAttribute('data-room')===first.room)return
    cue('incoming')
    if(d.banner)announce(first.id)
  })
  useEffect(()=>{if(feed)receive(rows,feed.identity)},[feed,rows])

  const refreshRegistration=useEffectEvent((id:string)=>{
    if(!d.system)return
    if(permission()!=='granted'){
      change({system:false,push:false})
      void stopPush(id,d,true).catch(()=>{})
    }else void refreshWorker(id,d).catch(()=>notify(ui('Не вдалося оновити пристрій. Спробуйте ще раз.'),'error'))
  })
  useEffect(()=>{
    if(!identity||!d.system)return
    function check(){refreshRegistration(identity!)}
    check()
    window.addEventListener('focus',check)
    return ()=>window.removeEventListener('focus',check)
  },[identity,d.system,d.sound,locale])
  useEffect(()=>{
    if(!identity||!d.push)return
    void subscription(identity)
    const timer=setInterval(()=>void subscription(identity),12*3600000)
    return ()=>clearInterval(timer)
  },[identity,d.push])
  const unsubscribe=useEffectEvent((id:string|undefined)=>{
    change({system:false,push:false})
    return id?stopPush(id,d,true):Promise.resolve()
  })
  const registrationId=query.data?.identity
  useEffect(()=>{
    if(!d.system&&!d.push)return
    const disconnect=(e:Event)=>{
      const event=e as CustomEvent<Promise<unknown>[]>
      event.detail.push(unsubscribe(registrationId))
    }
    window.addEventListener('ym:logout',disconnect)
    return ()=>window.removeEventListener('ym:logout',disconnect)
  },[registrationId,d.push,d.system])
  const BellIcon=quietMode?BellOff:Bell
  return <>
    <button type="button" className="yf-bell" ref={control} data-work-jump="alerts" aria-haspopup="dialog" aria-expanded={!!panel}
      aria-label={ui('Центр сповіщень')} aria-describedby={countId} title={ui('Центр сповіщень')} onClick={()=>{cue('menu');reveal()}}>
      <BellIcon aria-hidden="true" size={19}/>
      {count>0&&<bdi key={count} aria-hidden="true">{count>99?'99+':count}</bdi>}
    </button>
    <span hidden id={countId}>{ui('Непрочитані')+' '+count}</span>
    {host&&current&&!panel&&d.banner&&!quietMode&&d.topics.includes(current.topic)&&
      createPortal(<Banner key={current.id} item={current} go={()=>jump(current)} dismiss={()=>announce(undefined)}/>,host)}
    {panel&&<AlertDialog title={ui(panel==='settings'?'Сповіщення й відгук':'Сповіщення')} close={close} head={
      panel==='settings'?<button className="ym-icon" type="button" aria-label={ui('До сповіщень')} onClick={()=>show('list')}><ArrowLeft size={17}/></button>:
        <button className="ym-icon" type="button" title={ui('Налаштування сповіщень')} aria-label={ui('Налаштування сповіщень')}
          onClick={()=>show('settings')}><Settings2 size={18}/></button>
    }>
      {panel==='settings'?<FeedbackSettings feed={feed} hasCalls={desk.role==='manager'} open={reveal}/>:<>
        <div className="yf-controls">
          <div className="yf-choice">
            <button type="button" aria-pressed={!onlyNew} onClick={()=>filter(false)}>{ui('Усі')}</button>
            <button type="button" aria-pressed={onlyNew} onClick={()=>filter(true)}>{ui('Непрочитані')} <bdi>{count}</bdi></button>
          </div>
          <button type="button" className="ym-link" title={ui('Позначити всі як прочитані')} aria-label={ui('Позначити всі як прочитані')}
            disabled={saving||!count} onClick={()=>void acknowledge(unread)}><CheckCheck size={17}/><span>{ui('Прочитати всі')}</span></button>
        </div>
        {quietMode&&<button className="yf-paused" type="button" onClick={()=>show('settings')}><BellOff size={14}/>{ui('Тиша до {0}',clockText(d.quietUntil))}</button>}
        {warning&&<p className="ym-warning" role="alert">{warning}</p>}
        <div className="yf-feed">
          {query.error?<button type="button" className="ym-btn" onClick={retry}><RefreshCw size={15}/>{ui('Повторити')}</button>:
            !feed?<p className="ym-empty" role="status">{ui('Завантаження…')}</p>:
            !items.length?<div className="yf-empty"><Inbox size={27}/><b>{ui('Ви все переглянули')}</b>
              <small>{ui('Нові події з’являться тут.')}</small></div>:
            items.map(item=><div className="yf-row" data-read={item.read} key={item.id}>
              <button type="button" className="yf-body" onClick={()=>jump(item)}><AlertLabel item={item}/></button>
              {!item.read&&<button type="button" className="ym-icon" aria-label={ui('Позначити як прочитане')} title={ui('Позначити як прочитане')}
                onClick={()=>void acknowledge([item])} disabled={saving}><Check size={16}/></button>}
            </div>)}
        </div>
      </>}
    </AlertDialog>}
  </>
}
