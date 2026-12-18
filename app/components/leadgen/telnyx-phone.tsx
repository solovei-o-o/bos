'use client'
import {registerLanguages,ukText} from '../i18n/uk.ts'

import { createContext,useCallback,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode } from 'react'
import {createPortal} from 'react-dom'
import { Check,Delete,Grid3X3,Mic,MicOff,Phone,PhoneIncoming,PhoneMissed,PhoneOff,RefreshCw,X } from 'lucide-react'
import { usesDeskRotation,telnyxPhonePath,isTelnyxMissed,type TelnyxCall,type TelnyxLine,type TelnyxOutboundPause } from '../../lib/telnyx'
import { tabResource } from '../../lib/tab-session'
import { api,jsonBody } from '../api'
import { useI18n } from '../i18n'
import { BrowserCallError,BrowserLine,captureCallMicrophone,type IncomingBrowserCall,type PhoneRoute } from './browser-line'
import { browserCallCopy } from './browser-call-copy'
import { CallTimes } from './call-times'
import {attemptSignal} from './attempt-signal'
import {shouldRenewLine} from './line-recovery'
import {appendCallPage,currentCalls,receiverOnly,usableCallPage,usablePhoneStatus,type CallPage,type PhoneSnapshot as Snapshot} from './phone-status'
import {useRingtone} from './use-ringtone'
import './telnyx-phone.css'

type Connection = {started:number;lostAt?:number;waiting?:boolean;line:BrowserLine;route?:PhoneRoute;abort:AbortController}
type LiveCall = {line:TelnyxLine;label:string;phase:'ringing'|'dialing'|'live';incoming?:IncomingBrowserCall;leadName?:string;muted:boolean}
type HeldCall = LiveCall & {controller:AbortController;release:()=>void;connection:Connection;dispatched?:boolean}
type OpenDialer = {number:string;leadId?:string;projectId?:string;missed?:Pick<TelnyxCall,'id'|'lineNumber'>}
function returnDraft(call:TelnyxCall):OpenDialer {
  return {number:call.remoteNumber!,projectId:call.projectId,missed:{id:call.id,lineNumber:call.lineNumber}}
}
const callbackText={
  uk:{to:'Клієнт телефонував на',same:'Вибрано той самий номер',other:'Вибрано інший вихідний номер',edit:'Змінити номер клієнта'},
  ru:{to:'Клиент звонил на',same:'Выбран тот же номер',other:'Выбран другой исходящий номер',edit:'Изменить номер клиента'},
  en:{to:'Customer called',same:'Same number selected',other:'Different outbound number selected',edit:'Edit customer number'},
  he:{to:'הלקוח התקשר אל',same:'נבחר אותו מספר',other:'נבחר מספר יוצא אחר',edit:'עריכת מספר הלקוח'},
}
type Preview = {retryReserve?:boolean;renewed?:boolean;extension?:string;pinned?:boolean;fallback?:'voicemom';issue?:string;blocked?:boolean;blockCode?:string}
type PrimaryRoute = PhoneRoute | {fallback:'voicemom';leadId:string}
type TelnyxDesk = {snapshot:Snapshot|null;canDial:boolean;syncDelayed?:boolean;open:(draft?:OpenDialer)=>void;refresh:()=>void;incoming?:{phone:string;projectId:string};watchHistory?:()=>()=>void}
const context=createContext<TelnyxDesk>({snapshot:null,canDial:false,open:()=>{},refresh:()=>{}})
export const useTelnyxPhone=()=>useContext(context)
export function useTelnyxHistory(){
  const phone=useTelnyxPhone()
  const {watchHistory}=phone
  useEffect(()=>watchHistory?.(),[watchHistory])
  return phone
}
export function usePrimaryLeadPhone(projectId:string|undefined){
  const telnyx=useTelnyxPhone()
  return {...telnyx,loading:telnyx.canDial&&(!telnyx.snapshot||!!telnyx.snapshot.releasePaused),
    primary:telnyx.canDial&&Boolean(telnyx.snapshot?.lines.some(line=>line.projectId===projectId))}
}

const lineListTitle={uk:'Ваші номери Telnyx',en:'Your Telnyx numbers',ru:'Ваши номера Telnyx',he:'מספרי Telnyx שלך'}
const pausedUntil={uk:'Вихідні на паузі до',en:'Outbound paused until',ru:'Исходящие на паузе до',he:'שיחות יוצאות מושהות עד'}
const inboundOnly={uk:'Лише вхідні',en:'Incoming only',ru:'Только входящие',he:'שיחות נכנסות בלבד'}
const delayedTitle={uk:'Оновлення стану телефонії затримується',en:'Phone status delayed',ru:'Статус телефонии устарел',he:'יש עיכוב בעדכון מצב הטלפון'}
const retryTitle={uk:'Оновити стан телефонії',en:'Refresh phone status',ru:'Обновить статус телефонии',he:'רענון מצב הטלפון'}
const routeUnavailable={
  uk:'Не вдалося підтвердити лінію. Перевірте з’єднання й спробуйте знову.',
  en:'Call not started. Could not confirm a line. Check your connection and try again.',
  ru:'Звонок не начался. Не удалось подтвердить линию. Проверьте соединение и попробуйте ещё раз.',
  he:'השיחה לא התחילה. לא ניתן לאשר קו. בדקו את החיבור ונסו שוב.'
}

export function TelnyxInboundOnly() {
  return <small>{inboundOnly[useI18n().locale]}</small>
}

export function TelnyxPauseLabel({pause}:{pause:TelnyxOutboundPause}) {
  const {locale}=useI18n()
  const until=new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(new Date(pause.until))
  return <small>{pausedUntil[locale]} <time dateTime={pause.until}>{until}</time> · {pause.reason}</small>
}

const digits='123456789*0#'.split('')
const phoneText = registerLanguages({
  he:{fresh:'חדשה',seen:'נצפתה',loadingMissed:'טעינת שיחות שלא נענו…',noMissed:'אין שיחות שלא נענו.',stats:'סטטיסטיקה',dialpad:'לוח חיוג',line:'קו',number:'מספר טלפון',remaining:'שיחות נותרו בקו היום',unavailable:'לא נותרו שיחות יוצאות',call:'חיוג',
    checking:'בדיקת הקו…',pinned:'קו קבוע',confirm:'אישור שיחה',confirmed:'השיחה אושרה',
    voiceMomFallback:'אין קו Telnyx זמין. השיחה תתבצע דרך VoiceMOM.',
    inbound:'שיחה נכנסת',dialing:'מחייג',live:'בשיחה',answer:'מענה',decline:'דחייה',hangup:'ניתוק',close:'סגירה',mute:'השתקה',
    audio:'הפעלת שמע',history:'היסטוריית שיחות Telnyx',missed:'שיחות שלא נענו',all:'כל השיחות',open:'חיוג חוזר',ack:'סימון כנצפתה',
    empty:'עדיין אין שיחות.',earlier:'שיחות קודמות',recording:'הקלטה',download:'הורדת WAV',withheld:'מספר חסוי',
    ended:'השיחה הסתיימה',connect:'מתחבר לקו…',ready:'הקו זמין',notReady:'הקו אינו זמין',in:'נכנסת',out:'יוצאת',
    voicemail:'תא קולי',markVoicemail:'סימון כתא קולי',
    statuses:{ringing:'מצלצל',answered:'נענתה',completed:'הסתיימה',missed:'לא נענתה',declined:'נדחתה',busy:'תפוס',unavailable:'לא זמין',failed:'נכשלה',canceled:'בוטלה'}},

  en:{fresh:'New',seen:'Seen',loadingMissed:'Loading missed calls…',noMissed:'No missed calls.',stats:'Statistics',dialpad:'Dialpad',line:'Line',number:'Phone number',remaining:'calls left on this line today',unavailable:'No outgoing calls left',call:'Call',
    checking:'Checking the line…',pinned:'Saved line',confirm:'Confirm conversation',confirmed:'Conversation confirmed',
    voiceMomFallback:'No eligible Telnyx line. This call will use VoiceMOM.',
    inbound:'Incoming call',dialing:'Calling',live:'In call',answer:'Answer',decline:'Decline',hangup:'Hang up',close:'Close',mute:'Mute',
    audio:'Enable sound',history:'Telnyx call history',missed:'Missed calls',all:'All calls',open:'Call back',ack:'Mark seen',
    empty:'No calls yet.',earlier:'Earlier calls',recording:'Recording',download:'Download WAV',withheld:'Private number',
    ended:'Call ended',connect:'Connecting line…',ready:'Ready for calls',notReady:'Line unavailable',in:'Incoming',out:'Outgoing',
    voicemail:'Voicemail',markVoicemail:'Mark voicemail',
    statuses:{ringing:'Ringing',answered:'Answered',completed:'Completed',missed:'Missed',declined:'Declined',busy:'Busy',unavailable:'Unavailable',failed:'Failed',canceled:'Canceled'}},
  ru:{checking:'Проверяем линию…',pinned:'Закреплённая линия',confirm:'Подтвердить разговор',confirmed:'Разговор подтверждён',fresh:'Новый',seen:'Просмотрен',loadingMissed:'Загружаем пропущенные…',noMissed:'Пропущенных звонков нет.',stats:'Статистика',dialpad:'Набор номера',line:'Линия',number:'Телефон',remaining:'исходящих осталось на линии сегодня',unavailable:'Лимит исчерпан',call:'Позвонить',
    voiceMomFallback:'Сейчас нет подходящей линии Telnyx. Звонок пойдёт через VoiceMOM.',
    inbound:'Входящий звонок',dialing:'Звоним',live:'Разговор',answer:'Ответить',decline:'Отклонить',hangup:'Завершить',close:'Закрыть',mute:'Микрофон',
    audio:'Включить звук',history:'Звонки Telnyx',missed:'Пропущенные',all:'Все звонки',open:'Перезвонить',ack:'Отметить прочитанным',
    empty:'Звонков пока нет.',earlier:'Ранние звонки',recording:'Запись',download:'Скачать WAV',withheld:'Скрытый номер',
    ended:'Звонок завершён',connect:'Подключаем линию…',ready:'Линия готова',notReady:'Линия недоступна',in:'Входящий',out:'Исходящий',
    voicemail:'Автоответчик',markVoicemail:'Отметить автоответчик',
    statuses:{ringing:'Звонит',answered:'Ответили',completed:'Завершён',missed:'Пропущен',declined:'Отклонён',busy:'Занято',unavailable:'Недоступен',failed:'Ошибка',canceled:'Отменён'}},
})
const errorText=(error:unknown)=>error instanceof Error ? error.message : 'Phone unavailable.'

export function TelnyxPhone({scope,enabled,canDial,reserve,onFallback,children}:{
  scope:string;enabled:boolean;canDial:boolean;reserve:()=>null|(()=>void);
  onFallback?:(leadId:string,label:string)=>void;children:ReactNode
}) {
  const {locale}=useI18n()
  const t=phoneText[locale]
  const [panel,setPanel]=useState(false)
  const [host,setHost]=useState<HTMLElement|null>(null)
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null)
  const [syncDelayed,setSyncDelayed]=useState(false)
  // Keep the receiver live across every manager screen. A read-only viewer
  // needs refreshes only while a call log or missed-call counter is visible.
  const [viewers,setViewers]=useState(0)
  const watchHistory=useCallback(()=>{
    setViewers(n=>n+1)
    return ()=>setViewers(n=>n-1)
  },[])
  const polling=enabled&&(canDial||viewers>0)
  const [draft,setDraft]=useState<OpenDialer>()
  const [routing,setRouting]=useState(false)
  const [active,setActive]=useState<LiveCall|null>(null)
  const [notice,setToast]=useState('')
  const visible=canDial&&Boolean(panel||draft||active||notice)
  const [audioBlocked,setAudioBlocked]=useState(false)
  const [keypad,setKeypad]=useState(false)
  const [registrations,setRegistrations]=useState<Record<string,boolean>>({})
  const calls=useRef<HeldCall|null>(null), audio=useRef<HTMLAudioElement>(null), reserveRef=useRef(reserve)
  const [otherTab,setOtherTab]=useState<Record<string,boolean>>({})
  const connections=useRef(new Map<string,Connection>())
  const fetchController=useRef<AbortController|null>(null)
  const dialRequest=useRef<AbortController|null>(null)
  const audible=canDial&&Boolean(snapshot?.lines.length)
  const ringtone=useRingtone(audible,active?.phase==='ringing')
  useLayoutEffect(()=>{
    if(!visible)return
    const updateHost=()=>{
      const dialogs=Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).filter(dialog=>dialog.matches(':modal'))
      setHost(dialogs.at(-1)??document.body)
    }
    updateHost()
    const observer=new MutationObserver(updateHost)
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']})
    return ()=>observer.disconnect()
  },[visible])

  const refresh=useCallback(()=>{
    if(!enabled||fetchController.current)return
    const ctl=new AbortController();fetchController.current=ctl
    // Never let one stalled status read block the next poll. The receiver
    // stays registered during transient CRM errors. Only a valid snapshot
    // or an explicit authorization denial may revoke existing lines.
    const timer=window.setTimeout(()=>{
      if(fetchController.current!==ctl)return
      fetchController.current=null
      ctl.abort()
      setSyncDelayed(true)
    },10_000)
    void api<Snapshot>(telnyxPhonePath,{signal:ctl.signal}).then(value=>{
      if(ctl.signal.aborted)return
      if(!usablePhoneStatus(value)){
        setSnapshot(previous=>previous??receiverOnly(value))
        setSyncDelayed(true)
        return
      }
      setSnapshot(value)
      setSyncDelayed(false)
    }).catch(error=>{
      if(ctl.signal.aborted)return
      if([401,403].includes((error as {status?:number}).status??0)){
        setSnapshot(null)
        setSyncDelayed(false)
      }else setSyncDelayed(true)
    }).finally(()=>{
      window.clearTimeout(timer)
      if(fetchController.current===ctl)fetchController.current=null
    })
  },[enabled])
  useEffect(()=>{
    if(!polling)return
    const update=()=>{if(canDial||!document.hidden)refresh()}
    update()
    const timer=window.setInterval(update,12000)
    window.addEventListener('focus',update)
    window.addEventListener('online',update)
    document.addEventListener('visibilitychange',update)
    return ()=>{
      clearInterval(timer)
      window.removeEventListener('focus',update)
      window.removeEventListener('online',update)
      document.removeEventListener('visibilitychange',update)
      fetchController.current?.abort()
      fetchController.current=null
    }
  },[polling,canDial,refresh])
  const finish=useCallback((held:HeldCall,notice?:string)=>{
    if(calls.current!==held)return
    calls.current=null;held.controller.abort();held.release();setActive(null);setKeypad(false);setAudioBlocked(false)
    if(notice)setToast(notice)
    refresh()
    window.setTimeout(refresh,2500)
  },[refresh])
  const cancelRouting=useCallback(()=>{
    dialRequest.current?.abort()
    dialRequest.current=null
    setRouting(false)
  },[])
  const receive=useRef<(line:TelnyxLine,connection:Connection,incoming:IncomingBrowserCall)=>void>(()=>{})
  useEffect(()=>{
    reserveRef.current=reserve
    receive.current=(line,connection,incoming)=>{
      if(!incoming.active())return
      const release=reserveRef.current()
      if(!release){incoming.reject(486);return}
      // If the inbound ends before a slow route is returned, the original
      // button press must never start a second call on either carrier.
      if(dialRequest.current)cancelRouting()
      const label=/^\+?\d{7,16}$/.test(incoming.number)?incoming.number:t.withheld
      const held:HeldCall={line,label,phase:'ringing',incoming,muted:false,controller:new AbortController(),release,connection}
      calls.current=held;setActive({...held});setToast('')
      incoming.onEnd(()=>finish(held,t.ended))
    }
  },[reserve,t.withheld,t.ended,finish,cancelRouting])
  const assigned=JSON.stringify(canDial?(snapshot?.lines??[]).map(({extension,number,projectId,project})=>({extension,number,projectId,project})):[])
  useEffect(()=>{
    const descriptor=JSON.parse(assigned) as Omit<TelnyxLine,'remaining'|'resetAt'|'limit'>[]
    const available=new Set(descriptor.map(line=>line.extension))
    const registry=connections.current
    for(const [ext,entry] of registry)if(!available.has(ext)){
      if(calls.current?.connection===entry)finish(calls.current)
      entry.abort.abort();entry.line.disconnect();registry.delete(ext)
    }
    const register=async()=>{
      for(const row of descriptor){
        const line={...row,remaining:0,resetAt:null,limit:0}
        const existing=registry.get(line.extension)
        if(existing){
          const registered=!!existing.route&&existing.line.ready(existing.route)
          setRegistrations(previous=>previous[line.extension]===registered?previous:{...previous,[line.extension]:registered})
          if(!shouldRenewLine(existing,Date.now(),!!existing.route,registered,calls.current?.connection===existing))continue
          existing.abort.abort()
          existing.line.disconnect()
          registry.delete(line.extension)
        }
        const entry:Connection={started:Date.now(),line:new BrowserLine(),abort:new AbortController()}
        registry.set(line.extension,entry)
        const start=async()=>{
          const route=await api<PhoneRoute>(telnyxPhonePath,{method:'POST',...jsonBody({action:'connect',extension:line.extension}),signal:entry.abort.signal})
          if(entry.abort.signal.aborted||!route.browserLogin)return
          await entry.line.connect(route,route.browserLogin.extension,route.browserLogin.password,incoming=>receive.current(line,entry,incoming))
          if(entry.abort.signal.aborted){entry.line.disconnect();return}
          entry.route=route
          setRegistrations(previous=>({...previous,[line.extension]:true}))
        }
        const drive=async()=>{
          try {
            if(!navigator.locks){await start();return}
            const name='crm.telnyx.'+scope+'.'+line.extension
            const {signal}=entry.abort
            const ownLine=async()=>{
              if(signal.aborted)return
              entry.waiting=false
              entry.started=Date.now()
              setOtherTab(previous=>previous[line.extension]?{...previous,[line.extension]:false}:previous)
              await start()
              if(signal.aborted||!entry.route)return
              await new Promise<void>(resolve=>signal.addEventListener('abort',()=>resolve(),{once:true}))
            }
            await navigator.locks.request(name,{ifAvailable:true},async lock=>{
              if(entry.abort.signal.aborted)return
              if(lock)return ownLine()
              entry.waiting=true
              setOtherTab(previous=>previous[line.extension]?previous:{...previous,[line.extension]:true})
            })
            // A second tab should not have to wait for its next eight-second
            // poll after the registered tab closes. Queue a single abortable
            // request. Losing the assignment or signing out cancels the wait.
            if(entry.waiting&&!signal.aborted)await navigator.locks.request(name,{signal},ownLine)
          } catch {
            // Registration is retried on the next cycle. Other lines stay registered.
          } finally {
            if(!entry.route&&registry.get(line.extension)===entry){entry.line.disconnect();registry.delete(line.extension)}
          }
        }
        void drive()
      }
    }
    void register()
    const timer=window.setInterval(register,8000)
    const resume=()=>{if(!document.hidden)void register()}
    window.addEventListener('online',resume)
    document.addEventListener('visibilitychange',resume)
    return ()=>{
      clearInterval(timer)
      window.removeEventListener('online',resume)
      document.removeEventListener('visibilitychange',resume)
    }
  },[assigned,scope,finish])
  useEffect(()=>()=>{
    dialRequest.current?.abort()
    const held=calls.current;if(held){held.controller.abort();held.release()}
    for(const entry of connections.current.values()){entry.abort.abort();entry.line.disconnect()}
    connections.current.clear()
  },[])
  const choices=(snapshot?.lines??[]).filter(line=>!draft?.projectId||line.projectId===draft.projectId)
  const primary=choices.find(line=>line.nextOutbound)
  const project=draft?.projectId??choices[0]?.projectId
  const manual=!!draft&&!draft.leadId&&!draft.missed
  // The leading 1 is a country code, not the first digit of the area code.
  // The server still validates the number and checks the caller's permissions.
  const incomplete=manual&&!/^(?:\+?1)?[2-9]\d{2}[2-9]\d{6}$/.test(draft.number.replace(/[ ().-]/g,''))
  const previewKey=draft&&project&&usesDeskRotation(project)&&
    !incomplete&&(draft.leadId||draft.number.replace(/\D/g,'').length>=10)
    ? JSON.stringify({action:'preview',projectId:project,missedId:draft.missed?.id,...(draft.leadId?{leadId:draft.leadId}:{number:draft.number})}) : ''
  const [previewVersion,recheck]=useState(0)
  const [preview,setPreview]=useState<{key:string;result:Preview}>()
  useEffect(()=>{
    if(!previewKey||!canDial||active)return
    const ctl=new AbortController()
    // A stalled preview must not leave Call in a permanent loading state.
    const timeout=window.setTimeout(()=>{
      ctl.abort()
      setPreview({key:previewKey,result:{blocked:true,blockCode:'local_guard',issue:locale==='uk'?ukText('Сервер не ответил. Проверьте соединение и повторите проверку линии.'):locale==='ru'
        ?'Сервер не ответил. Проверьте соединение и повторите проверку линии.'
        :locale==='he'?'אין תשובה מהשרת. בדקו את החיבור ונסו שוב.':'The server did not respond. Check your connection and retry the line check.'}})
    },8000)
    // Use the same server decision as dial-primary. Never create a ticket for a preview.
    const timer=window.setTimeout(()=>{
      void api<Preview>(telnyxPhonePath,{method:'POST',signal:ctl.signal,headers:{'Accept-Language':locale},body:previewKey})
        .then(result=>{
          if(ctl.signal.aborted)return
          if(!result || !(result.extension || result.fallback==='voicemom' || result.blocked)){
            setPreview({key:previewKey,result:{blocked:true,blockCode:'local_guard',issue:routeUnavailable[locale]}})
            return
          }
          setPreview({key:previewKey,result})
        })
        .catch(error=>{
          if(!ctl.signal.aborted)setPreview({key:previewKey,result:{
            issue:errorText(error),blockCode:error?.code,blocked:!!draft?.missed||error?.code==='voice_release'||error?.code?.startsWith('telnyx_pinned_')||error?.code==='telnyx_outbound_paused'||
              ['telnyx_limit','telnyx_contact_blocked','telnyx_backup_unassigned'].includes(error?.code)
          }})
        }).finally(()=>window.clearTimeout(timeout))
    },draft?.leadId?0:250)
    return ()=>{window.clearTimeout(timer);window.clearTimeout(timeout);ctl.abort()}
  },[previewKey,previewVersion,locale,draft?.leadId,draft?.missed,snapshot,canDial,active])
  const routePreview=canDial&&!active&&preview?.key===previewKey?preview.result:undefined
  const outbound=previewKey?choices.find(line=>line.extension===routePreview?.extension):primary
  const picked=outbound??choices[0]
  const outgoingReady=!!outbound&&registrations[outbound.extension]
  const toast=routePreview?.blocked||outgoingReady&&notice===t.notReady?'':notice
  const checking=!!previewKey&&!routePreview
  // A disabled button cannot report a press. Report a persistent obstacle once
  // per open panel and only while a manager has a real lead in focus.
  const reportedBlock=useRef(false)
  const blockReason=routePreview?.blocked?routePreview.blockCode??'local_guard'
    :outbound&&!outgoingReady?'line_not_ready':undefined
  useEffect(()=>{
    if(!draft?.leadId||!blockReason||!canDial||routing||active||!project||reportedBlock.current)return
    const timer=window.setTimeout(()=>{
      if(document.visibilityState!=='visible'||reportedBlock.current)return
      reportedBlock.current=true
      attemptSignal(project,crypto.randomUUID().replaceAll('-',''),'blocked',blockReason)
    },5000)
    return ()=>window.clearTimeout(timer)
  },[draft?.leadId,project,blockReason,canDial,routing,active])
  function open(next?:OpenDialer){
    setPreview(undefined)
    // Reopening the same lead must fetch a new decision even when its ID
    // hasn't changed. Otherwise the button waits for the next phone poll.
    recheck(n=>n+1)
    reportedBlock.current=false
    cancelRouting();setToast('');setPanel(true);setDraft(next)
  }
  function editNumber(input:string){
    if(!manual)return
    // Pasted phone numbers often contain non-breaking separators and RTL
    // direction marks. Keep the digits intact and never strip an extension.
    const number=input.replace(/[\u061c\u200e\u200f\u2066-\u2069]/g,'')
      .replace(/[\u00a0\u2007\u2009\u202f]/g,' ').replace(/[\u2010-\u2015\u2212]/g,'-')
    if(number===draft.number)return
    // A pending dial belongs to the exact number shown on the last press.
    // A correction cancels it, including a late VoiceMOM fallback.
    open({...draft,number})
  }
  const dialpad=!!draft&&!draft.leadId

  const errors=browserCallCopy[locale]
  function events(held:HeldCall){
    return {
      live:()=>{if(calls.current===held){held.phase='live';setActive({...held})}},
      finish:()=>finish(held,t.ended),
      audioBlocked:()=>setAudioBlocked(true),
    }
  }
  async function answer(){
    const held=calls.current
    if(!held?.incoming||!held.incoming.active()||!audio.current||held.phase!=='ringing')return
    held.phase='dialing';setActive({...held})
    try{
      const stream=await captureCallMicrophone(held.controller.signal)
      if(calls.current===held&&audio.current)held.incoming.answer(audio.current,stream,events(held))
    }catch(error){
      if(calls.current!==held)return
      // JsSIP rejects synchronously. Keep the specific permission/device error
      // instead of letting the generic end callback overwrite it.
      finish(held,error instanceof BrowserCallError?errors[error.issue]:errorText(error))
      held.incoming.reject()
    }
  }
  async function dial(){
    const attemptId=crypto.randomUUID().replaceAll('-','')
    const signal=(stage:'pressed'|'blocked'|'fallback'|'sip_sent',reason?:string)=>
      attemptSignal(project,attemptId,stage,reason)
    signal('pressed')
    if(!picked||!draft||!audio.current||dialRequest.current||calls.current||checking||incomplete||routePreview?.blocked||
      !draft.leadId&&draft.number.trim()==='333'){
      signal('blocked','local_guard');return
    }
    const current=draft,controller=new AbortController()
    dialRequest.current=controller;setRouting(true);setToast('')
    const timer=window.setTimeout(()=>{
      if(dialRequest.current!==controller)return
      cancelRouting()
      setToast(routeUnavailable[locale])
      refresh()
    },10_000)
    let held:HeldCall|undefined
    try{
      const route=await api<PrimaryRoute>(telnyxPhonePath,{method:'POST',signal:controller.signal,
        headers:{'Accept-Language':locale},body:JSON.stringify({action:'dial-primary',missedId:current.missed?.id,projectId:current.projectId??picked.projectId,attemptId,
          ...(current.leadId?{leadId:current.leadId}:{number:current.number})})})
      if(controller.signal.aborted||calls.current||!audio.current){
        signal('blocked','routing_interrupted');return
      }
      if(!route || typeof route!=='object'){
        signal('blocked','routing_interrupted');setToast(routeUnavailable[locale]);return
      }
      if('fallback' in route){
        if(route.fallback!=='voicemom'||!route.leadId||(current.leadId&&current.leadId!==route.leadId)||current.missed){
          signal('blocked','routing_interrupted');setToast(routeUnavailable[locale]);return
        }
        signal('fallback')
        if(!onFallback){setToast(t.unavailable);return}
        setDraft(undefined);setPanel(false)
        onFallback(route.leadId,current.number)
        return
      }
      const line=choices.find(choice=>choice.extension===route.browserLogin?.extension)
      const connection=line&&connections.current.get(line.extension)
      if(!line||!connection?.route||!connection.line.ready(connection.route)){
        signal('blocked','line_not_ready');setToast(t.notReady)
        if(line)setRegistrations(previous=>({...previous,[line.extension]:false}))
        refresh();return
      }
      const release=reserveRef.current()
      if(!release){signal('blocked','phone_busy');return}
      dialRequest.current=null;setRouting(false)
      held={line,label:current.number||t.call,phase:'dialing',muted:false,controller,release,connection}
      calls.current=held;setActive({...held})
      const stream=await captureCallMicrophone(controller.signal)
      if(calls.current!==held||!audio.current){signal('blocked','dial_interrupted');return}
      held.dispatched=true
      connection.line.dial(route,audio.current,stream,events(held))
      signal('sip_sent')
      setDraft(undefined);setPanel(false)
      if(current.missed)void api(telnyxPhonePath,{method:'POST',...jsonBody({action:'seen',id:current.missed.id})}).then(refresh).catch(()=>{})
    }catch(error){
      const failure=error instanceof BrowserCallError?error.issue:(error as {code?:string}|null)?.code
      signal('blocked',controller.signal.aborted?'aborted':failure??'browser_error')
      const message=error instanceof BrowserCallError?errors[error.issue]:errorText(error)
      if(held&&calls.current===held)finish(held,message)
      else if(!controller.signal.aborted){setToast(message);refresh()}
    }finally{
      window.clearTimeout(timer)
      if(dialRequest.current===controller){dialRequest.current=null;setRouting(false)}
    }
  }
  function stop(){
    const held=calls.current
    if(!held)return
    if(held.phase==='ringing'){held.incoming?.reject();finish(held);return}
    if(held.incoming?.active()||held.dispatched||held.phase==='live')held.connection.line.end()
    else {held.connection.line.end();finish(held)}
  }

  const incoming=active?.incoming?{phone:/^\+?\d{7,16}$/.test(active.incoming.number)?active.incoming.number:'',projectId:active.line.projectId}:undefined
  return <context.Provider value={{snapshot,canDial,open,refresh,incoming,watchHistory,syncDelayed}}>
    {canDial&&snapshot?.releasePaused&&<div role="status" style={{position:'fixed',top:8,left:'50%',transform:'translateX(-50%)',zIndex:9999,pointerEvents:'none',padding:'8px 14px',background:'#252529',color:'#fff',borderRadius:10}}>
      {locale==='uk'?ukText('Обновляем CRM. Исходящие временно приостановлены.'):locale==='ru'?'Обновляем CRM. Исходящие временно приостановлены.':locale==='he'?'עדכון מערכת. שיחות יוצאות מושהות זמנית.':'Updating CRM. Outbound calls are temporarily paused.'}
    </div>}
    {children}<audio ref={audio} autoPlay/>
    {visible&&host&&createPortal(<aside className="telnyx-dock" data-ringing={active?.phase==='ringing'||undefined} aria-label="Telnyx">
      <header>{active?.phase==='ringing'?<strong className="telnyx-ring-title"><PhoneIncoming aria-hidden="true" size={20}/>{t.inbound}</strong>:<strong>{active?'Telnyx · '+(active.phase==='live'?t.live:active.incoming?t.connect:t.dialing):dialpad?'Telnyx · '+(draft.missed?t.open:t.dialpad):'Telnyx'}</strong>}
        {!active&&<button type="button" aria-label={t.close} onClick={()=>{cancelRouting();setPanel(false);setDraft(undefined);setToast('')}}><X size={17}/></button>}</header>
      {active?<div className="telnyx-current">
        <div role={active.phase==='ringing'?'alert':'status'} aria-atomic="true"><bdi>{active.label}</bdi>
          <small>{t.line} <bdi dir="ltr">{active.line.number}</bdi> · {active.line.project}</small></div>
        {active.phase==='ringing'&&!ringtone.ready&&<button type="button" onClick={ringtone.arm}>{t.audio}</button>}
        <div className="telnyx-actions">
          {active.phase==='ringing'&&<button type="button" className="telnyx-primary" onClick={()=>void answer()}><PhoneIncoming size={17}/>{t.answer}</button>}
          {active.phase==='live'&&<><button type="button" aria-pressed={active.muted} onClick={()=>{
            const held=calls.current
            if(held&&held.connection.line.mute(!held.muted)){held.muted=!held.muted;setActive({...held})}
          }}>{active.muted?<MicOff size={17}/>:<Mic size={17}/>} {t.mute}</button>
            <button type="button" aria-pressed={keypad} onClick={()=>setKeypad(prev=>!prev)}><Grid3X3 size={17}/>{t.dialpad}</button></>}
          <button type="button" className="telnyx-end" onClick={stop}><PhoneOff size={17}/>{active.phase==='ringing'?t.decline:t.hangup}</button>
          {audioBlocked&&<button type="button" onClick={()=>void audio.current?.play().then(()=>setAudioBlocked(false)).catch(()=>{})}>{t.audio}</button>}
        </div>
        {keypad&&<div className="telnyx-keys">{digits.map(key=><button type="button" key={key} onClick={()=>calls.current?.connection.line.tone(key)}>{key}</button>)}</div>}
      </div>:draft?<form onSubmit={event=>{event.preventDefault();void dial()}}>
        {draft.missed&&<div className="telnyx-return">
          <span>{callbackText[locale].to} <bdi dir="ltr">{draft.missed.lineNumber}</bdi></span>
          {outbound&&<strong>{draft.missed.lineNumber===outbound.number?callbackText[locale].same:callbackText[locale].other}</strong>}
        </div>}
        {(checking||routing)&&<small role="status">{t.checking}</small>}
        {routePreview?.issue&&!routePreview.blocked&&!toast&&<small role="status">{routePreview.issue}</small>}
        {outbound&&<div>
          <strong>{routePreview?.pinned?t.pinned:t.line} · <bdi>{outbound.number}</bdi></strong>
          <br/><small>{routePreview?.renewed?(locale==='uk'?ukText('Перезвон по пропущенному'):locale==='ru'?'Перезвон по пропущенному':locale==='he'?'חזרה לשיחה שלא נענתה':'Missed call return'):<>{outbound.remaining} {t.remaining}</>} · {outgoingReady?t.ready:otherTab[outbound.extension]
            ?(locale==='uk'?ukText('Закройте другую вкладку CRM с телефонией. Подключение повторится автоматически.'):locale==='ru'?'Закройте другую вкладку CRM с телефонией. Подключение повторится автоматически.':locale==='he'?'סגרו את לשונית הטלפון האחרת. החיבור יתחדש אוטומטית.':'Close the other CRM phone tab. This line will reconnect automatically.')
            :t.connect}</small>
        </div>}
        {(previewKey?routePreview?.fallback==='voicemom':picked&&!outbound&&draft.leadId)&&<small role="status">{routePreview?.retryReserve
          ?(locale==='uk'?'Використано 6 із 6 спроб Telnyx. Дзвінок через VoiceMOM.':locale==='ru'?'Telnyx 6/6. Звонок через VoiceMOM.':locale==='he'?'Telnyx 6/6 · השיחה תתבצע דרך VoiceMOM':'Telnyx 6/6 · This call will use VoiceMOM.')
          :t.voiceMomFallback}</small>}
        {draft.missed?<div className="telnyx-return-to"><strong><bdi dir="ltr">{draft.number}</bdi></strong>
          <button type="button" disabled={routing} onClick={()=>open({number:draft.number,projectId:draft.projectId})}>
            {callbackText[locale].edit}
          </button>
        </div>:draft.leadId?<strong dir="auto">{draft.number}</strong>:<label>{t.number}<input type="tel" required value={draft.number}
          dir="ltr" autoComplete="off" maxLength={35} onChange={event=>editNumber(event.target.value)}/></label>}
        {incomplete&&draft.number.trim()!=='333'&&<small role="status">{locale==='uk'?ukText('Введите 10 цифр номера США. Можно начать с +1.'):locale==='ru'
          ?'Введите 10 цифр номера США. Можно начать с +1.'
          :locale==='he'?'יש להזין 10 ספרות של מספר אמריקאי. אפשר להוסיף קידומת ‎+1.':'Enter a 10-digit US number. The +1 prefix is optional.'}</small>}
        {dialpad&&draft.number.trim()==='333'&&<small role="status">{locale==='uk'?ukText('333 доступен только в VoiceMOM.'):locale==='ru'?'333 доступен только в VoiceMOM.':locale==='he'?'333 זמין רק ב־VoiceMOM.':'333 is available on VoiceMOM only.'}</small>}
        {!draft.leadId&&!draft.missed&&<div className="telnyx-keys">{digits.filter(key=>key!=='*'&&key!=='#').map(key=><button type="button" key={key}
          onClick={()=>editNumber((draft.number+key).slice(0,35))}>{key}</button>)}
          <button type="button" onClick={()=>editNumber(draft.number.slice(0,-1))} aria-label="Backspace"><Delete size={16}/></button>
          <button type="button" onClick={()=>editNumber(draft.number.startsWith('+')?draft.number.slice(1):'+'+draft.number)}>+</button>
        </div>}
        {routePreview?.blocked&&<div className="telnyx-restriction">
          <span role="status" dir="auto">{routePreview.issue}</span>
          <button type="button" disabled={routing} onClick={()=>{setToast('');setPreview(undefined);recheck(n=>n+1)}}>
            {locale==='uk'?ukText('Проверить ещё раз'):locale==='ru'?'Проверить ещё раз':locale==='he'?'בדיקה חוזרת':'Check again'}
          </button>
        </div>}
        <button className="telnyx-primary" type="submit" disabled={snapshot?.releasePaused||!picked||routing||incomplete||checking||routePreview?.blocked||
          Boolean(outbound&&!registrations[outbound.extension])||dialpad&&draft.number.trim()==='333'}><Phone size={16}/>{t.call}</button>
      </form>:panel&&<section className="telnyx-lines">
        <strong>{lineListTitle[locale]}</strong>
        {syncDelayed&&<div className="telnyx-restriction">
          <span role="status">{delayedTitle[locale]}</span>
          <button type="button" onClick={refresh}>{retryTitle[locale]}</button>
        </div>}
        <ul>{choices.map(line=><li key={line.extension}>
          <div className="telnyx-line-heading"><bdi dir="ltr">{line.number}</bdi>
            {!line.outboundPause&&!line.inboundOnly&&line.reviewAt&&<strong>
              {(line.used??0)>=line.limit
                ? (locale==='uk'?ukText('Лимит на день'):locale==='ru'?'Лимит на день':locale==='he'?'מגבלה יומית':'Daily limit')
                : (locale==='uk'?ukText('Лимит на час'):locale==='ru'?'Лимит на час':locale==='he'?'מגבלה שעתית':'Hourly limit')}
            </strong>}
          </div>
          <small>{line.project} · {registrations[line.extension]?
            (line.outboundPause||line.inboundOnly||line.reviewAt
              ?(locale==='uk'?ukText('Входящие доступны'):locale==='ru'?'Входящие доступны':locale==='he'?'אפשר לקבל שיחות':'Ready for incoming calls')
              :t.ready):otherTab[line.extension]
          ?(locale==='uk'?ukText('Подключена в другой вкладке'):locale==='ru'?'Подключена в другой вкладке':locale==='he'?'מחובר בכרטיסייה אחרת':'Connected in another tab'):t.connect}</small>
          {line.outboundPause?<TelnyxPauseLabel pause={line.outboundPause}/>:line.inboundOnly?<TelnyxInboundOnly/>:
            line.used!==undefined&&line.hourlyUsed!==undefined&&<small>
              {locale==='uk'?ukText('Сегодня'):locale==='ru'?'Сегодня':locale==='he'?'היום':'Today'} LA <bdi>{line.used}{!line.rotationOnly&&<>/{line.limit}</>}</bdi> · {locale==='uk'?ukText('За 60 мин'):locale==='ru'?'За 60 мин':locale==='he'?'60 דקות אחרונות':'Last 60 min'} <bdi>{line.hourlyUsed}{!line.rotationOnly&&<>/{line.hourlyLimit}</>}</bdi>{line.rotationOnly&&(locale==='uk'?ukText(' · Без лимита CRM'):locale==='ru'?' · Без лимита CRM':locale==='he'?' · ללא הגבלת CRM':' · No CRM limit')}
            </small>}
          {!line.outboundPause&&!line.inboundOnly&&line.reviewAt&&<small className="telnyx-quota-time">
            {locale==='uk'?ukText('Проверить обычные исходящие с'):locale==='ru'?'Проверить обычные исходящие с':locale==='he'?'בדיקת שיחות רגילות מחדש החל מ־':'Check regular calls again from'}
            <CallTimes at={line.reviewAt}/>
          </small>}</li>)}</ul>
        <div className="telnyx-actions">
          <button type="button" className="telnyx-primary" onClick={()=>open({number:''})}><Grid3X3 size={17}/>{t.dialpad}</button>
          <button type="button" onClick={ringtone.preview}>{locale==='uk'?ukText('Проверить звонок'):locale==='ru'?'Проверить звонок':locale==='he'?'בדיקת צלצול':'Test ringtone'}</button>
        </div>
        {!ringtone.ready&&<small role="status">{locale==='uk'?ukText('Для мелодии входящих разрешите звук в браузере.'):locale==='ru'?'Для мелодии входящих разрешите звук в браузере.':locale==='he'?'יש לאפשר צליל בדפדפן כדי לשמוע את הצלצול.':'Allow sound in this browser to hear incoming calls.'}</small>}
      </section>}
      {toast&&<p role="status">{toast}</p>}
    </aside>,host)}
  </context.Provider>
}

export function TelnyxPhoneButton() {
  const {snapshot,canDial,open,syncDelayed,refresh}=useTelnyxPhone()
  const locale=useI18n().locale
  const title={uk:'Телефонія',en:'Phone',ru:'Телефония',he:'טלפון'}[locale]
  if(canDial&&syncDelayed&&!snapshot?.lines.length)return <button className="ma-icon telnyx-header-button" type="button"
    data-delayed="true" onClick={refresh} title={delayedTitle[locale]} aria-label={retryTitle[locale]}>
    <RefreshCw size={17}/><bdi>{title}</bdi>
  </button>
  if(!canDial||!snapshot?.lines.length)return null
  const label=snapshot.lines.length===1?snapshot.lines[0].number:title
  return <button className="ma-icon telnyx-header-button" type="button" onClick={()=>open()} data-delayed={syncDelayed||undefined}
    title={syncDelayed?delayedTitle[locale]:title} aria-label={label===title?title:title+' · '+label}>
    <Phone size={17}/><bdi>{label}</bdi>
  </button>
}

export function TelnyxMissedCallsButton({onlyMissed,onChange,hideWhenEmpty=false}:{onlyMissed:boolean;onChange:(value:boolean)=>void;hideWhenEmpty?:boolean}) {
  const {snapshot}=useTelnyxPhone()
  const label=phoneText[useI18n().locale]
  if(!snapshot?.available||hideWhenEmpty&&!snapshot.unseen)return null
  return <button type="button" className="ma-secondary telnyx-missed-button" data-unseen={snapshot.unseen>0&&!onlyMissed||undefined} aria-pressed={onlyMissed}
    onClick={()=>onChange(!onlyMissed)}>
    <PhoneMissed size={16} aria-hidden="true"/><span className="telnyx-missed-button-label">{onlyMissed?label.all:label.missed}</span>{!onlyMissed&&snapshot.unseen>0&&<b>{snapshot.unseen}</b>}
  </button>
}

function MissedHistory({snapshot}:{snapshot:Snapshot}){
  const {canDial,open,refresh}=useTelnyxPhone()
  const {locale}=useI18n(),t=phoneText[locale]
  const [first,setFirst]=useState<CallPage|null>(null)
  const [loaded,setLoaded]=useState<CallPage|null>(null)
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(false)
  const [seen,setSeen]=useState<Set<string>>(()=>new Set())
  const url=telnyxPhonePath+'?view=missed'
  useEffect(()=>{
    const controller=new AbortController()
    api<CallPage>(url,{signal:controller.signal}).then(page=>{
      if(!usableCallPage(page))throw Error(delayedTitle[locale])
      if(!controller.signal.aborted){setFirst(page);setError('')}
    }).catch(e=>{if(!controller.signal.aborted)setError(errorText(e))})
    return ()=>controller.abort()
  },[snapshot,url,locale])
  const page=currentCalls(first??{calls:[]},loaded)
  const {calls:rows,nextBefore:next}=page
  async function earlier(){
    if(!next||loading)return
    setLoading(true)
    try{
      const more=await api<CallPage>(url+'&before='+encodeURIComponent(next))
      if(!usableCallPage(more))throw Error(delayedTitle[locale])
      setLoaded(appendCallPage(page,more))
      setError('')
    }catch(e){setError(errorText(e))}finally{setLoading(false)}
  }
  async function mark(id:string){
    try{
      await api(telnyxPhonePath,{method:'POST',...jsonBody({action:'seen',id})})
      setSeen(previous=>new Set([...previous,id]));refresh()
    }catch(e){setError(errorText(e))}
  }
  return <>
    {rows.length>0&&<ul className="telnyx-missed-list">{rows.filter(isTelnyxMissed).map(call=>{
      const fresh=!call.seen&&!seen.has(call.id)
      return <li key={call.id} data-unseen={fresh||undefined}>
        <PhoneMissed className="telnyx-missed-icon" size={19} aria-hidden="true"/>
        <div className="telnyx-missed-person"><strong><bdi>{call.remoteNumber??t.withheld}</bdi></strong>
          <small><CallTimes at={call.offeredAt}/></small>
          <small>{t.line} <bdi>{call.lineNumber}</bdi></small></div>
        <span className="telnyx-read-state">{fresh?t.fresh:t.seen}</span>
        {canDial&&<div className="telnyx-missed-actions">
          {call.remoteNumber&&<button type="button" disabled={snapshot.releasePaused} className="telnyx-callback" onClick={()=>open(returnDraft(call))}><Phone size={15}/>{t.open}</button>}
          {fresh&&<button type="button" aria-label={t.ack+' · '+(call.remoteNumber??t.withheld)} title={t.ack} onClick={()=>void mark(call.id)}><Check size={16}/></button>}
        </div>}
      </li>
    })}</ul>}
    {!error&&!rows.length&&<p role="status">{first?t.noMissed:t.loadingMissed}</p>}
    {error&&<p role="alert">{error}</p>}
    {next&&<button type="button" disabled={loading} onClick={()=>void earlier()}>{t.earlier}</button>}
  </>
}

export function TelnyxCallHistory({missedOnly}:{missedOnly?:boolean}={}) {
  const {snapshot,canDial}=useContext(context)
  if(!snapshot?.available||canDial&&!snapshot.lines.length)return null
  const scope=snapshot.lines.map(l=>l.extension+'-'+l.projectId).sort().join('/')
  return <CallHistory key={scope} snapshot={snapshot} missedOnly={missedOnly}/>
}

function CallHistory({snapshot,missedOnly}:{snapshot:Snapshot;missedOnly?:boolean}){
  const {canDial,open,refresh}=useContext(context)
  const {locale}=useI18n(),t=phoneText[locale]
  const [localMissed,setMissed]=useState(false)
  const onlyMissed=missedOnly??localMissed
  const [loaded,setLoaded]=useState<CallPage|null>(null)
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(false)
  async function classify(id:string,action:'voicemail'|'conversation'){
    setError('')
    try {
      await api(telnyxPhonePath,{method:'POST',...jsonBody({action,id})})
      setLoaded(rows=>rows&&{...rows,calls:rows.calls.map(row=>row.id===id?{...row,voicemail:+(action==='voicemail'),humanConfirmed:+(action==='conversation')}:row)})
      refresh()
    }catch(error){setError(errorText(error))}
  }
  const [stats,setStats]=useState<Pick<Snapshot,'stats'|'statsDay'>>()
  async function selectDay(day:string){
    if(!day){setStats(undefined);return}
    const data=await api<Snapshot>(telnyxPhonePath+'?day='+encodeURIComponent(day))
    setStats({stats:data.stats,statsDay:data.statsDay})
  }
  const page=currentCalls(snapshot,loaded)
  const {calls:selected,nextBefore:next}=page
  const seconds=(call:TelnyxCall)=>call.answeredAt&&call.endedAt?Math.max(0,Math.floor((Date.parse(call.endedAt)-Date.parse(call.answeredAt))/1000)):null
  async function earlier(){
    if(!next||loading)return
    setError('');setLoading(true)
    try{
      const data=await api<CallPage>(telnyxPhonePath+'?view=earlier&before='+encodeURIComponent(next))
      if(!usableCallPage(data))throw Error(delayedTitle[locale])
      setLoaded(previous=>appendCallPage(currentCalls(snapshot,previous),data))
    }catch(error){setError(errorText(error))}finally{setLoading(false)}
  }
  return <section className="telnyx-history" id="telnyx-call-history">
    <header><h2>{onlyMissed?t.missed:t.history}</h2>
      {missedOnly===undefined&&<>
        <button type="button" aria-pressed={!onlyMissed} onClick={()=>setMissed(false)}>{t.all}</button>
        <button type="button" aria-pressed={onlyMissed} onClick={()=>setMissed(true)}><PhoneMissed size={15}/>{t.missed} · {snapshot.unseen}</button>
      </>}</header>
    {onlyMissed?<MissedHistory snapshot={snapshot}/>:<>
    <details className="telnyx-stats">
      <summary>{t.history} · {t.stats} · LA</summary>
      <input type="date" aria-label="Los Angeles date" value={stats?.statsDay??snapshot.statsDay??''}
        max={snapshot.statsDay} onChange={event=>void selectDay(event.target.value).catch(error=>setError(errorText(error)))}/>
      <div className="telnyx-table"><table><thead><tr><th>{t.line}</th><th>{t.in}</th><th>{t.out}</th><th>{t.statuses.answered}</th><th>{t.missed}</th><th>{t.live}</th></tr></thead>
        <tbody>{(stats?.stats??snapshot.stats??[]).map((row,index)=><tr key={row.number+row.projectId+index}>
          <th>{row.number}<small>{row.manager??row.project}</small></th><td>{row.inbound}</td><td>{row.outbound}</td>
          <td>{row.answered}</td><td>{row.missed}</td><td>{Math.floor(row.talkSeconds/60)}:{String(row.talkSeconds%60).padStart(2,'0')}</td>
        </tr>)}</tbody></table></div>
    </details>
    <div className="telnyx-table"><table><thead><tr><th>{t.number}</th><th>{t.line}</th><th></th><th>{t.recording}</th></tr></thead>
      <tbody>{selected.map(call=>{
        const playable=tabResource(telnyxPhonePath+'/recordings/'+call.id)
        const duration=seconds(call)
        return <tr key={call.id} className={isTelnyxMissed(call)&&!call.seen?'telnyx-unseen-row':undefined}>
          <th><bdi>{call.remoteNumber??t.withheld}</bdi><small><CallTimes at={call.offeredAt}/></small></th>
          <td><bdi>{call.lineNumber}</bdi><small>{call.manager??call.project}</small></td>
          <td>{isTelnyxMissed(call)&&!call.seen&&<span className="telnyx-table-new">{t.fresh}</span>}{call.direction==='inbound'?t.in:t.out} · {call.voicemail?t.voicemail:t.statuses[call.outcome]} {duration!==null&&' · '+Math.floor(duration/60)+':'+String(duration%60).padStart(2,'0')}
            {canDial&&call.direction==='outbound'&&call.outcome==='completed'&&<>
              {call.leadId&&usesDeskRotation(call.projectId)&&!!duration&&
                (call.humanConfirmed?<small>{t.confirmed}</small>:<button type="button" onClick={()=>void classify(call.id,'conversation')}>{t.confirm}</button>)}
              {!call.voicemail&&<button type="button" onClick={()=>void classify(call.id,'voicemail')}>{t.markVoicemail}</button>}
            </>}
            {canDial&&isTelnyxMissed(call)&&!call.seen&&<button type="button" onClick={()=>void api(telnyxPhonePath,{
              method:'POST',...jsonBody({action:'seen',id:call.id})}).then(refresh).catch(error=>setError(errorText(error)))}>{t.ack}</button>}
            {canDial&&isTelnyxMissed(call)&&call.remoteNumber&&<button type="button" disabled={snapshot.releasePaused} onClick={()=>open(returnDraft(call))}>{t.open}</button>}</td>
          <td>{Boolean(call.recording)&&<><audio controls preload="none" src={playable}/><a href={tabResource(telnyxPhonePath+'/recordings/'+call.id+'?download=1')}>{t.download}</a></>}</td>
        </tr>
      })}</tbody></table></div>
    {!selected.length&&<p>{t.empty}</p>}
    {error&&<p role="alert">{error}</p>}
    {next&&<button type="button" disabled={loading} onClick={()=>void earlier()}>{t.earlier}</button>}
    </>}
  </section>
}
