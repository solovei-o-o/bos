'use client'
import {createContext,useCallback,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {GripHorizontal,Headphones,Maximize2,Mic,MicOff,Minus,NotebookPen,Pause,PhoneOff,Play,Volume2,X} from 'lucide-react'
import {useI18n} from '../i18n'
import {PrivateDock,importDesk} from './private-dock'
import {api,jsonBody} from '../api'
import {BrowserCallError,BrowserLine,captureCallMicrophone,type PhoneRoute} from './browser-line'
import {TelnyxPhone} from './telnyx-phone'
import {browserCallCopy} from './browser-call-copy'
import {prepareCallMicrophoneLevel,type CallMicrophoneLevel} from './call-microphone-level'
import {callCopy} from './call-copy'
import {deskLine,echoUri,type LineState} from './desk-line'
import './call-window.css'

type Call={id:string;party:string;leadId?:string;uri?:string;kind:'lead'|'echo'|'practice';mode:'practice'|'request'|'choose'|'desk'|'external'|'browser'|'login';phase:LineState['phase']|'canceled';started:number|null;finished?:number;muted:boolean;held:boolean;draft:string;noteId:string;mini:boolean;shiftCallId?:string}
type Permit = (mode:'auto'|'browser'|'softphone',attemptId?:string)=>Promise<PhoneRoute>
type Attempt = {id:string;route:PhoneRoute;permit:Permit;controller:AbortController;started:boolean;connecting:boolean}
type SetupStep = 'microphone'|'connecting'|'authorizing'|'dialing'
function statusSuffix(protocol:'HTTP'|'SIP',status:unknown) {
 return typeof status==='number'&&Number.isInteger(status)&&status>=100&&status<=699?' ('+protocol+' '+status+')':''
}
type Actions={busy:boolean;practice:(id:string,party:string)=>void;dial:(id:string,party:string,permit:Permit,claim?:()=>Promise<void>)=>void;paired:boolean;echo:(permit:Permit)=>void;reserveWebCall:()=>null|(()=>void)}
const Context=createContext<Actions>({busy:false,paired:false,practice:()=>{},dial:()=>{},echo:()=>{},reserveWebCall:()=>null})
export const usePhoneDock=()=>useContext(Context)
const fresh=(party:string,kind:Call['kind'],leadId?:string):Call=>({id:crypto.randomUUID(),party,kind,leadId,mode:kind==='echo'?'choose':'request',phase:'dialing',started:null,muted:false,held:false,draft:'',noteId:crypto.randomUUID(),mini:false})
const active=(c:Call)=>c.phase==='dialing'||c.phase==='live'
const read=(key:string)=>{try{return sessionStorage.getItem(key)||''}catch{return ''}}
function write(key:string,value:string){try{if(value)sessionStorage.setItem(key,value);else sessionStorage.removeItem(key)}catch{/* storage unavailable */}}
function readLevel(key: string) {
 const value = read(key)
 const level = Number(value)
 return value && Number.isInteger(level) && level >= 0 && level <= 100 ? level : 100
}
function setSpeakerVolume(element: HTMLAudioElement, level: number) {
 try {
  element.volume = level / 100
  return Math.abs(element.volume - level / 100) < .001
 } catch { return false }
}
function announceCallAttempt(leadId:string){window.dispatchEvent(new CustomEvent('crm:call-attempt',{detail:leadId}))}
function announceShiftChange(){window.dispatchEvent(new Event('crm:shift-changed'))}
const finishTrackedCall=(callId:string)=>api<{ended:boolean}>('/api/leadgen/shifts/outbound-sync',
 {method:'POST',keepalive:true,...jsonBody({callId,action:'finish'})})
function bounds(x:number,y:number,el:HTMLElement){const r=el.getBoundingClientRect();return {x:Math.max(6,Math.min(x,innerWidth-r.width-6)),y:Math.max(6,Math.min(y,innerHeight-r.height-6))}}

function restoredCall(call?:Call): Call | null {
 try {
  if (!call?.id || !call.noteId || !['lead', 'echo', 'practice'].includes(call.kind)) return null
  if (active(call) && ['request', 'login', 'browser'].includes(call.mode)) {
   return { ...call, phase: 'failed', finished: Date.now() }
  }
  return call
 } catch { return null }
}

type CallDeskProps = { scope: string; children: ReactNode; sharedNotes?: boolean; telnyxEnabled?:boolean; telnyxDial?:boolean }

export function CallDesk(props: CallDeskProps) {
 return <ScopedCallDesk key={props.scope} {...props}/>
}

function ScopedCallDesk({scope, children, sharedNotes=false,telnyxEnabled=false,telnyxDial=false}: CallDeskProps){
 const {locale,dir}=useI18n(),w=callCopy[locale],web=browserCallCopy[locale],key='bos.audio.v1'
 const [secure]=useState(()=>new PrivateDock(scope))
 const [restored,ready]=useState(false)
 const [call,set]=useState<Call|null>(null),[notes,showNotes]=useState(false),[msg,message]=useState(''),[pair,setPair]=useState(''),[pairing,showPair]=useState(false)
 const [busy,setBusy]=useState(false),[saving,setSaving]=useState(false),[tick,clock]=useState(Date.now),[host,setHost]=useState<HTMLElement|null>(null),[pos,position]=useState<{x:number;y:number}|null>(null)
 const ref=useRef<HTMLElement>(null),drag=useRef<{dx:number;dy:number}|null>(null),current=useRef<Call|null>(null),lock=useRef(false),saveLock=useRef(false),ticket=useRef(0)
 const webCall=useRef(false),[webCallActive,setWebCallActive]=useState(false)
 const reserveWebCall=useCallback(()=>{
  if(webCall.current||lock.current||current.current&&active(current.current))return null
  webCall.current=true;setWebCallActive(true)
  return ()=>{webCall.current=false;setWebCallActive(false)}
 },[])
 const [line]=useState(()=>new BrowserLine())
 const audio=useRef<HTMLAudioElement>(null)
 const pending=useRef<Attempt|null>(null)
 const closeBeforeDial=useRef<string|null>(null)
 const microphone=useRef<CallMicrophoneLevel|null>(null)
 const [micLevel,setMicLevel]=useState(()=>readLevel(key+'.microphone'))
 const [outputLevel,setOutputLevel]=useState(()=>readLevel(key+'.output'))
 const [micAdjustable,setMicAdjustable]=useState(false)
 const [outputAdjustable,setOutputAdjustable]=useState(true)
 const external=useRef<{id:string;permit:Permit}|null>(null)
 const [signingIn,setSigningIn]=useState(false),[needsAudio,setNeedsAudio]=useState(false)
 const [setupStep,setSetupStep]=useState<SetupStep>('authorizing')
 const [loginExtensions, setLoginExtensions] = useState<string[] | null>(null)
 const clearPending=useCallback(()=>{const attempt=pending.current;pending.current=null;microphone.current=null;attempt?.controller.abort()},[])
 const attachAudio = useCallback((element: HTMLAudioElement | null) => {
  audio.current = element
  if (element && (!setSpeakerVolume(element, 99) || !setSpeakerVolume(element, readLevel(key+'.output')))) {
   setOutputAdjustable(false)
  }
 }, [key])
 useEffect(()=>()=>{current.current=null;clearPending();line.disconnect()},[line,clearPending])
 useLayoutEffect(() => { current.current = call }, [call])
 const update=useCallback((id:string,patch:Partial<Call>)=>set(old=>old?.id===id?{...old,...patch}:old),[])
 useEffect(()=>{
  const legacy=importDesk(scope)
  if(legacy?.echo)void secure.write('echo',legacy.echo)
  if(legacy?.draft&&!current.current){
   const restored=fresh(legacy.party,legacy.lead?'lead':'echo',legacy.lead)
   set({...restored,draft:legacy.draft,phase:'ended',finished:Date.now()})
  }
  let disposed=false
  const logout=()=>secure.lock()
  window.addEventListener('ym:logout',logout)
  void secure.read<{call?:Call;pair?:string}>('call').then(saved=>{
   if(disposed)return
   if(!current.current&&saved){
    set(restoredCall(saved.call))
    if(typeof saved.pair==='string')setPair(saved.pair)
   }
   ready(true)
  })
  return ()=>{disposed=true;window.removeEventListener('ym:logout',logout)}
 },[secure,scope])
 useEffect(()=>{if(restored)void secure.write('call',call||pair?{call,pair}:null)},[secure,restored,call,pair])
 const id = call?.id
 const finishedShiftCallId = call && !active(call) ? call.shiftCallId : undefined
 useEffect(()=>{
  if(!id||!finishedShiftCallId)return
  void finishTrackedCall(finishedShiftCallId).then(result=>{
   if(!result.ended)return
   if(closeBeforeDial.current===finishedShiftCallId)closeBeforeDial.current=null
   update(id,{shiftCallId:undefined})
   announceShiftChange()
  }).catch(()=>{}) // The next dial or My shift can retry a failed finish request.
 },[id,finishedShiftCallId,update])
 useLayoutEffect(()=>{if(!id)return;const top=()=>{const dialogs=Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).filter(d=>d.matches(':modal'));setHost(dialogs.at(-1)||document.body)};top()
  const observer=new MutationObserver(top);observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});return()=>observer.disconnect()},[id])
 const runningClock = call?.started != null && call.finished == null && active(call)
 useEffect(() => {
  if (!runningClock) return
  const timer = setInterval(() => clock(Date.now()), 1000)
  return () => clearInterval(timer)
 }, [runningClock])
 useLayoutEffect(()=>{if(!ref.current)return;const clamp=()=>{if(ref.current)position(p=>{if(!p)return p;const v=bounds(p.x,p.y,ref.current!);return v.x===p.x&&v.y===p.y?p:v})};const ro=new ResizeObserver(clamp);ro.observe(ref.current);window.addEventListener('resize',clamp);return()=>{ro.disconnect();window.removeEventListener('resize',clamp)}},[host,id])
 const deskCallId = call?.mode === 'desk' && active(call) ? call.id : null
 useEffect(()=>{
  if(!deskCallId||!pair)return
  let stop=false,running=false;const poll=async()=>{if(stop||running||lock.current)return;running=true;const rev=ticket.current
   try{const s=await deskLine(pair,deskCallId,'status');if(!stop&&rev===ticket.current){update(deskCallId,{...s,...(s.phase==='ended'?{finished:Date.now()}:{})});message(m=>m===w.lost?'':m)}}
   catch{if(!stop&&rev===ticket.current)message(w.lost)}finally{running=false}}
  void poll();const timer=setInterval(poll,850);return()=>{stop=true;clearInterval(timer)}
 },[deskCallId,pair,w.lost,update])
 function open(c:Call){if(webCall.current)return false;if(current.current&&(active(current.current)||current.current.draft.trim()||saveLock.current)){update(current.current.id,{mini:false});return false}message('');showNotes(false);showPair(false);setMicAdjustable(false);current.current=c;set(c);return true}
 function showFailure(id:string,error:unknown,step:SetupStep) {
  clearPending();line.releaseManaged();setSigningIn(false)
  update(id,{phase:'failed',mode:'request',finished:Date.now()})
  if(error instanceof BrowserCallError){message(web[error.issue]+statusSuffix('SIP',error.sipStatus));return}
  const code=(error as {code?:string}|null)?.code
  if(code==='shift_finish_call'){message(web.finishPrevious);announceShiftChange();return}
  if(code==='telnyx_limit'||code==='telnyx_pinned_line'){message(web.limit);return}
  const status=(error as {status?:number}|null)?.status
  const text=step==='authorizing'?web.accessFailure:step==='connecting'?web.lineNetwork:step==='microphone'?web.micUnavailable:web.dialFailure
  message(text+statusSuffix('HTTP',status))
 }
 async function startBrowser(attempt:Attempt,login?:{extension:string;password:string}){
  if(attempt.started)return
  attempt.started=true
  const {id,route,controller}=attempt
  let step:SetupStep='microphone'
  setSetupStep(step);setSigningIn(true);update(id,{mode:'login'})
  try{
   const stream=await captureCallMicrophone(controller.signal)
   if(pending.current!==attempt)return
   if(!line.ready(route)){
    step='connecting';setSetupStep(step)
    if(!login)throw Error('line login required')
    attempt.connecting=true
    try{await line.connect(route,login.extension,login.password)}finally{attempt.connecting=false}
    if(pending.current!==attempt)return
   }
   if(!line.ready(route))throw new BrowserCallError('lineNetwork')
   if(!stream.getAudioTracks().some(track=>track.readyState==='live'))throw new BrowserCallError('micMissing')
   if(!audio.current)throw Error('audio unavailable')
   step='authorizing';setSetupStep(step)
   const adjustableMic=await prepareCallMicrophoneLevel(stream,controller.signal)
   if(pending.current!==attempt)return
   const leadId=current.current?.kind==='lead'&&current.current.id===id?current.current.leadId:undefined
   const latest=await attempt.permit('browser',leadId?id:undefined)
   if(leadId)announceCallAttempt(leadId)
   if(latest.shiftCallId){
    update(id,{shiftCallId:latest.shiftCallId});announceShiftChange()
    if(pending.current!==attempt)void finishTrackedCall(latest.shiftCallId).then(announceShiftChange).catch(()=>{})
   }
   if(pending.current!==attempt)return
   if(latest.sipUri!==route.sipUri)throw Error('route changed')
   step='dialing';setSetupStep(step)
   if(!line.ready(latest))throw new BrowserCallError('lineNetwork')
   if(!stream.getAudioTracks().some(track=>track.readyState==='live'))throw new BrowserCallError('micMissing')
   if(!audio.current)throw Error('audio unavailable')
   microphone.current=adjustableMic
   adjustableMic?.setLevel(micLevel/100)
   setMicAdjustable(Boolean(adjustableMic))
   setSigningIn(false);update(id,{mode:'browser'})
   line.dial(latest,audio.current,adjustableMic?.stream||stream,{
    live:()=>update(id,{phase:'live',started:Date.now()}),
    finish:(phase,status)=>{
     if(pending.current!==attempt)return
     clearPending();setNeedsAudio(false)
     update(id,{phase,finished:Date.now(),held:false,muted:false,mini:false})
     if(phase==='failed')message(web.dialFailure+statusSuffix('SIP',status))
    },
    audioBlocked:()=>{if(pending.current===attempt)setNeedsAudio(true)},
   })
  }catch(error){if(pending.current===attempt)showFailure(id,error,step)}
 }
 async function routeCall(c:Call,permit:Permit,claim?:()=>Promise<void>){
  const previous=current.current
  if(!open(c))return
  if(previous?.shiftCallId)closeBeforeDial.current=previous.shiftCallId
  setNeedsAudio(false);setSigningIn(false);setLoginExtensions(null);setSetupStep('authorizing')
  try{
   const previousCallId=closeBeforeDial.current
   if(previousCallId){
    // The old call panel may close before its finish request runs.
    try{
     const previousCall=await finishTrackedCall(previousCallId)
     if(!previousCall.ended)throw Error('Previous call is still open')
    }catch(error){if((error as {status?:number})?.status!==404)throw error}
    if(closeBeforeDial.current===previousCallId)closeBeforeDial.current=null
    announceShiftChange()
   }
   if(current.current?.id!==c.id)return
   if(claim)await claim()
   if(current.current?.id!==c.id)return
   const route=await permit('auto')
   if(current.current?.id!==c.id)return
   if(c.kind==='echo'?route.sipUri!==echoUri:!/^sip:\+?[0-9]{7,15}@[a-zA-Z0-9.:-]+$/.test(route.sipUri))throw Error('invalid SIP route')
   if(!route.wss){
    if(c.kind==='echo'){update(c.id,{mode:'choose'});if(pair)void command(c,'start',pair)}
    else {external.current={id:c.id,permit};update(c.id,{mode:'external',uri:route.sipUri})}
    return
   }
   const attempt:Attempt={id:c.id,route,permit,controller:new AbortController(),started:false,connecting:false}
   pending.current=attempt
   if(!route.browserLogin&&!line.ready(route)){
    setLoginExtensions(route.extensions ?? [])
    update(c.id,{mode:'login'})
    return
   }
   await startBrowser(attempt,route.browserLogin)
  }catch(error){if(current.current?.id===c.id)showFailure(c.id,error,'authorizing')}
 }
 function dial(leadId:string,party:string,permit:Permit,claim?:()=>Promise<void>){
  void routeCall(fresh(party,'lead',leadId),permit,claim)
 }
 function dialVoiceMomFallback(leadId:string,party:string){
  dial(leadId,party,(mode,attemptId)=>api<PhoneRoute>('/api/leadgen/leads/'+encodeURIComponent(leadId)+'/phone',
   {method:'POST',keepalive:mode==='softphone',...jsonBody({mode,attemptId})}))
 }
 function recordExternalCall(c:Call){
  if(!c.leadId)return
  const leadId=c.leadId
  const permit=external.current?.id===c.id?external.current.permit:
   (mode:'softphone',attemptId:string)=>api<PhoneRoute>('/api/leadgen/leads/'+encodeURIComponent(leadId)+'/phone',
    {method:'POST',keepalive:true,...jsonBody({mode,attemptId})})
  void permit('softphone',c.id).then(route=>{
   announceCallAttempt(leadId)
   if(route.shiftCallId){update(c.id,{shiftCallId:route.shiftCallId});announceShiftChange()}
  }).catch(()=>message(web.accessFailure))
 }
 async function connect(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault()
  const attempt=pending.current
  if(!attempt||attempt.started)return
  const fields=new FormData(event.currentTarget);event.currentTarget.reset()
  await startBrowser(attempt,{extension:String(fields.get('extension')),password:String(fields.get('password'))})
 }
 function practice(id:string,party:string){
  const c=fresh(party,'practice',id)
  if(!id.startsWith('sales-practice/'))return
  c.mode='practice';c.phase='live';c.started=Date.now();open(c)
 }
 function echo(permit:Permit){const c=fresh('VoiceMOM · 333','echo');c.mode='request';void routeCall(c,permit)}
 async function command(c:Call,a:Parameters<typeof deskLine>[2],code=pair){if(lock.current)return;lock.current=true;++ticket.current;setBusy(true);message('')
  try{const data=await deskLine(code.trim(),c.id,a);update(c.id,{...data,mode:'desk',...(data.phase==='ended'?{finished:Date.now()}:{})});setPair(code.trim());showPair(false)}
  catch{message(a==='start'?w.failedBridge:w.actionFailed);if(a==='start'){showPair(true)}}finally{lock.current=false;setBusy(false)}}
 async function saveNote(){if(!call||saveLock.current||!call.draft.trim())return;const c=call;saveLock.current=true;setSaving(true);message('')
  try{if(c.leadId)await api('/api/leadgen/leads/'+encodeURIComponent(c.leadId)+'/comments',{method:'POST',...jsonBody({requestId:c.noteId,body:c.draft.trim(),audience:sharedNotes?'shared':'internal'})})
   else if(!await secure.write('echo',c.draft.trim()))throw Error('storage')
   update(c.id,{draft:'',noteId:crypto.randomUUID()});message(w.saved);if(c.leadId)window.dispatchEvent(new CustomEvent('crm:call-note',{detail:c.leadId}))
  }catch{message(w.failedSave)}finally{saveLock.current=false;setSaving(false)}}
 function end(c:Call){if(c.mode==='browser'){line.end();return}if(c.mode==='desk')void command(c,'end');else update(c.id,{phase:'ended',finished:Date.now(),held:false,muted:false})}
 function close(){if(saveLock.current)return;if(call?.draft.trim()&&!window.confirm(w.discard+'?'))return;if(call?.shiftCallId)closeBeforeDial.current=call.shiftCallId;const attempt=pending.current;if(attempt&&attempt.id===call?.id){clearPending();if(attempt.connecting)line.disconnect();else line.releaseManaged()}current.current=null;set(null)}
 const controllable=call?.mode==='desk'||call?.mode==='browser'||call?.mode==='practice',inCall=!!call&&active(call)
 const seconds=call?.started?Math.max(0,Math.floor(((call.finished??tick)-call.started)/1000)):0
 const timer=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
 const state=!call?'':call.mode==='login'?(signingIn?web[setupStep]:web.signIn):call.mode==='request'&&call.phase==='dialing'?web.authorizing:call.mode==='choose'?w.ready:call.mode==='external'?w.external:call.held&&call.phase==='live'?w.held:w[call.phase]
 return <Context.Provider value={{busy:webCallActive||!!call&&(inCall||!!call.draft.trim()||saving),paired:!!pair,dial,echo,practice,reserveWebCall}}>
 <TelnyxPhone scope={scope} enabled={telnyxEnabled} canDial={telnyxDial} reserve={reserveWebCall} onFallback={dialVoiceMomFallback}>{children}</TelnyxPhone><audio ref={attachAudio} autoPlay/>{call&&host&&createPortal(<aside ref={ref} role="region" aria-label={call.kind==='practice'?w.demo:call.kind==='lead'?w.dial:w.echo} dir={dir} className={'crm-dock'+(call.mini?' cd-mini':'')} style={pos?{left:pos.x,top:pos.y,bottom:'auto',right:'auto'}:undefined}>
 <div className="cd-head">
 <button type="button" className="cd-grip" aria-label={w.move} title={w.move}
  onPointerDown={e=>{if(e.button!==0||!ref.current)return;const box=ref.current.getBoundingClientRect();drag.current={dx:e.clientX-box.left,dy:e.clientY-box.top};e.currentTarget.setPointerCapture(e.pointerId)}}
  onPointerMove={e=>{if(drag.current&&ref.current)position(bounds(e.clientX-drag.current.dx,e.clientY-drag.current.dy,ref.current))}}
  onPointerUp={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}}
  onKeyDown={e=>{if(!ref.current)return;const b=ref.current.getBoundingClientRect(),step=e.shiftKey?48:12,delta:{[k:string]:number[]}={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowDown:[0,step],ArrowUp:[0,-step]};if(e.key==='Home'){e.preventDefault();position(null)}else if(delta[e.key]){e.preventDefault();position(bounds(b.left+delta[e.key][0],b.top+delta[e.key][1],ref.current))}}}><GripHorizontal size={19}/></button>
 <div className="cd-id"><small>{call.kind==='practice'?w.demo:call.kind==='lead'?w.dial:w.echo}</small><strong>{call.party}</strong></div>
 <DockButton label={call.mini?w.expand:w.mini} onClick={()=>update(call.id,{mini:!call.mini})}>{call.mini?<Maximize2 size={17}/>:<Minus size={19}/>}</DockButton>
 {(!inCall||!call.shiftCallId&&(call.mode==='login'||call.mode==='choose'||call.mode==='external'))&&<DockButton label={w.close} onClick={close}><X size={17}/></DockButton>}</div>
 <div className="cd-line"><span className={'cd-signal '+(call.phase==='live'?'connected':'')} aria-hidden="true"/><span role="status">{state}</span>{call.started&&<time dir="ltr">{timer}</time>}
 {call.mini&&controllable&&inCall&&<DockButton label={w.end} onClick={()=>end(call)} className="cd-red"><PhoneOff size={17}/></DockButton>}</div>
 {!call.mini&&<>
 {call.mode==='practice'&&<small>{w.training}</small>}
 {call.mode==='login'&&call.phase!=='failed'&&loginExtensions&&<form className="cd-setup" onSubmit={connect}>
 <label>{web.extension}{loginExtensions.length?<select name="extension" disabled={signingIn}>{loginExtensions.map(ext=><option key={ext}>{ext}</option>)}</select>:<input name="extension" inputMode="numeric" required pattern="[0-9]{1,12}" disabled={signingIn}/>}</label>
 <label>{web.password}<input type="password" name="password" required autoComplete="off" disabled={signingIn}/></label>
 <button type="submit" disabled={signingIn}>{signingIn?web[setupStep]:web.start}</button></form>}
 {needsAudio&&inCall&&<button type="button" onClick={()=>{void audio.current?.play().then(()=>setNeedsAudio(false)).catch(()=>message(web.audio))}}>{web.audio}</button>}
 {call.mode==='choose'&&<div className="cd-setup"><button type="button" disabled={busy} onClick={()=>{if(pair)void command(call,'start');else showPair(!pairing)}}><Headphones size={15}/>{busy?w.wait:w.connect}</button>{pairing&&<form onSubmit={e=>{e.preventDefault();const code=String(new FormData(e.currentTarget).get('code')||'');void command(call,'start',code)}}><small>{w.pairHelp}</small><input name="code" type="password" required autoComplete="off" aria-label={w.code} placeholder={w.code}/><button disabled={busy}>{w.test}</button></form>}
 <a href={echoUri} onClick={()=>update(call.id,{mode:'external'})}>{w.launch}</a></div>}
 {call.mode==='external'&&inCall&&<div className="cd-setup"><small>{web.missing} {w.externalHint}</small>{call.kind==='lead'&&call.uri&&!call.shiftCallId&&<a href={call.uri} onClick={()=>recordExternalCall(call)}>{w.launch}</a>}{call.kind==='echo'&&<button onClick={async()=>{try{await navigator.clipboard.writeText('333');message(w.copied)}catch{message(w.copyFail)}}}>{w.copy}</button>}</div>}
 <div className="cd-tools">
 {controllable&&inCall&&<><button type="button" disabled={busy||call.phase!=='live'} aria-pressed={call.muted} onClick={()=>call.mode==='browser'?(line.mute(!call.muted)&&update(call.id,{muted:!call.muted})):call.mode==='practice'?update(call.id,{muted:!call.muted}):void command(call,call.muted?'unmute':'mute')}>{call.muted?<MicOff/>:<Mic/>}<span>{call.muted?w.unmute:w.mute}</span></button>
 <button type="button" disabled={busy||call.phase!=='live'} aria-pressed={call.held} onClick={()=>call.mode==='browser'?line.hold(!call.held,()=>update(call.id,{held:!call.held})):call.mode==='practice'?update(call.id,{held:!call.held}):void command(call,call.held?'resume':'hold')}>{call.held?<Play/>:<Pause/>}<span>{call.held?w.resume:w.hold}</span></button></>}
 <button type="button" aria-expanded={notes} onClick={()=>showNotes(!notes)}><NotebookPen/><span>{w.notes}</span></button>
 {controllable&&inCall&&<button type="button" className="cd-red" disabled={busy} aria-label={w.end} title={w.end} onClick={()=>end(call)}><PhoneOff/><span>{w.end}</span></button>}</div>
 {call.mode==='browser'&&inCall&&<div className="cd-audio" role="group" aria-label={web.audioLevels}>
  <AudioLevel icon={<Mic size={15}/>} label={web.micLevel} value={micLevel} locale={locale} disabled={!micAdjustable} onChange={level=>{
   microphone.current?.setLevel(level/100);setMicLevel(level);write(key+'.microphone',String(level))
  }}/>
  {!micAdjustable&&<small>{web.micLevelUnavailable}</small>}
  <AudioLevel icon={<Volume2 size={15}/>} label={web.outputLevel} value={outputLevel} locale={locale} disabled={!outputAdjustable} onChange={level=>{
   const element=audio.current
   if(!element)return
   if(!setSpeakerVolume(element,level)){setOutputAdjustable(false);return}
   setOutputLevel(level);write(key+'.output',String(level))
  }}/>
  {!outputAdjustable&&<small>{web.outputLevelUnavailable}</small>}
 </div>}
 {call.mode==='external'&&inCall&&call.shiftCallId&&<button type="button" onClick={()=>end(call)}>{w.end}</button>}
 {notes&&<form className="cd-note" onSubmit={e=>{e.preventDefault();void saveNote()}}><label>{call.leadId?w.leadNote:call.kind==='echo'?w.echoNote:w.notes}<textarea rows={2} maxLength={1800} value={call.draft} disabled={saving} onChange={e=>{message('');update(call.id,{draft:e.target.value,noteId:crypto.randomUUID()})}}/></label><button disabled={saving||!call.draft.trim()}>{w.save}</button>{!call.leadId&&read(key+'.echoNote')&&<small>{read(key+'.echoNote')}</small>}</form>}
 {msg&&<p role="status" className="cd-notice">{msg}</p>}
 </>}</aside>,host)}</Context.Provider>
}

function AudioLevel({icon,label,value,locale,disabled,onChange}: {
 icon:ReactNode;label:string;value:number;locale:string;disabled:boolean;onChange:(level:number)=>void
}) {
 const formatted = new Intl.NumberFormat(locale, {style:'percent'}).format(value/100)
 return <label className="cd-audio-level">
  <span className="cd-audio-label">{icon}{label}</span>
  <input type="range" min={0} max={100} value={value} aria-label={label} aria-valuetext={formatted}
   disabled={disabled} onChange={event=>onChange(event.currentTarget.valueAsNumber)}/>
  <span className="cd-audio-value" aria-hidden="true">{formatted}</span>
 </label>
}

function DockButton({ label, onClick, children, className = '' }: { label: string; onClick: () => void; children: ReactNode; className?: string }) {
 return <button type="button" className={'cd-icon '+className} onClick={onClick} aria-label={label} title={label}>{children}</button>
}
