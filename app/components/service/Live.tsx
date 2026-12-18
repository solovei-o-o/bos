import {useCallback,useEffect,useRef,useState} from 'react'
import {Hand,Mic,MicOff,MousePointer2,Phone,PhoneIncoming,PhoneOff,Video,VideoOff} from 'lucide-react'
import {errorMessage,useTerms} from './common'
import {buttonName,GuideView,locate,visibleLayout} from './Guidance'
import type {Channel,GuideTopic,Input,Pulse,Route,Send,Signal} from './types'

function bind(el:HTMLMediaElement|null,stream:MediaStream|null){
  if(el&&el.srcObject!==stream){
    el.srcObject=stream
    if(stream)void el.play().catch(()=>{})
  }
}
function waitForIce(pc:RTCPeerConnection){
  if(pc.iceGatheringState==='complete')return Promise.resolve()
  return new Promise<void>(done=>{
    const finish=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);done()}
    const check=()=>{if(pc.iceGatheringState==='complete')finish()}
    const timer=setTimeout(finish,5500)
    pc.addEventListener('icegatheringstatechange',check);check()
  })
}
type Params={send:Send;guest:boolean;trade:boolean;route:Route;disabled:boolean;warn:(s:string)=>void;refresh:()=>void}
type Call={id:string;pc:RTCPeerConnection;working:boolean;sent:boolean;remote:boolean;announced:boolean}
const blank:Pulse={call:null,guide:null,transport:'off'}
export function useLive({send,guest,trade,route,disabled,warn,refresh}:Params){
  const {w}=useTerms(),[tab]=useState(()=>crypto.randomUUID())
  const here=useRef(route),context=useRef({w,refresh,warn})
  const followed=useRef<string|undefined>(undefined),market=useRef(trade)
  market.current=trade
  here.current=route;context.current={w,refresh,warn}
  const [view,set]=useState<Pulse>(blank),now=useRef<Pulse>(blank)
  const media=useRef<MediaStream|null>(null),pc=useRef<Call|null>(null),pending=useRef(false)
  const [local,mine]=useState<MediaStream|null>(null),[remote,peer]=useState<MediaStream|null>(null)
  const [busy,wait]=useState(false),[muted,mute]=useState(false),[camera,video]=useState(false)
  const lifetime=useRef(0),queue=useRef<Promise<unknown>>(Promise.resolve()),lastOk=useRef(Date.now())
  const release=useCallback(()=>{
    const old=pc.current
    pc.current=null
    if(old){old.pc.ontrack=null;old.pc.onconnectionstatechange=null;old.pc.close()}
    media.current?.getTracks().forEach(t=>t.stop());media.current=null
    mine(null);peer(null);mute(false);video(false)
  },[])
  const message=useCallback((action:string,values:Input={})=>{
    const epoch=lifetime.current
    const job=queue.current.catch(()=>{}).then(async()=>{
      if(lifetime.current!==epoch)return
      const data=await send<Pulse>(action,{...values,tab},AbortSignal.timeout(9000))
      if(lifetime.current!==epoch)return
      lastOk.current=Date.now()
      const old=now.current
      now.current=data
      if(JSON.stringify(old)!==JSON.stringify(data))set(data)
      if(old.call&&!old.call.busy&&(!data.call||old.call.id!==data.call.id||data.call.busy))release()
      if(old.call?.phase!==data.call?.phase||old.guide?.phase!==data.guide?.phase)context.current.refresh()
      return data
    })
    queue.current=job
    return job
  },[send,tab,release])
  const end=useCallback(async(channel:Channel,x:Signal)=>{
    if(channel==='call')release()
    try{await message('endLive',{id:x.id,channel})}catch(e){
      if((e as {status?:number}).status!==404)context.current.warn(errorMessage(context.current.w,e))
    }
  },[release,message])
  const onError=useCallback((x:Signal)=>{
    if(now.current.call?.id!==x.id)return
    context.current.warn(context.current.w('Не вдалося з’єднатись. Спробуйте ще раз або напишіть у чат.','Не удалось соединиться. Попробуйте ещё раз или напишите в чат.','Could not connect. Try again or use chat.','החיבור נכשל. אפשר לנסות שוב או לכתוב בצ׳אט.'))
    void end('call',x)
  },[end])
  const advance=useCallback(async (x:Signal)=>{
    if(x.busy||x.phase==='request'||!media.current)return
    if(!pc.current){
      if(!x.rtc||x.phase==='live')return
      const wire=new RTCPeerConnection({...x.rtc,bundlePolicy:'max-bundle'})
      pc.current={id:x.id,pc:wire,working:false,sent:false,remote:false,announced:false}
      const stream=new MediaStream()
      wire.ontrack=e=>{
        if(pc.current?.pc!==wire)return
        if(!stream.getTrackById(e.track.id))stream.addTrack(e.track)
        peer(stream)
      }
      wire.onconnectionstatechange=()=>{if(wire.connectionState==='failed')onError(x)}
      for(const track of media.current.getTracks())wire.addTrack(track,media.current)
    }
    const cur=pc.current
    if(!cur||cur.id!==x.id||cur.working)return
    const wire=cur.pc
    cur.working=true
    try{
      if(x.sdp&&!cur.remote){
        await wire.setRemoteDescription(x.sdp)
        cur.remote=true
      }
      if(!cur.sent&&(x.outgoing||cur.remote)){
        await wire.setLocalDescription(x.outgoing?await wire.createOffer():await wire.createAnswer())
        await waitForIce(wire)
        if(pc.current!==cur)return
        const local=wire.localDescription
        if(!local)throw Error('media')
        await message('signal',{id:x.id,channel:'call',type:local.type,sdp:local.sdp})
        cur.sent=true
      }
      if(cur.sent&&cur.remote&&!cur.announced&&pc.current===cur&&
        (wire.connectionState==='connected'||['completed','connected'].includes(wire.iceConnectionState))){
        await message('connected',{id:x.id,channel:'call'})
        cur.announced=true
      }
    }finally{cur.working=false}
  },[message,onError])
  useEffect(()=>{
    if(disabled){set(blank);now.current=blank;return}
    let active=true,running=false,timer=0
    const poll=async()=>{
      if(!active||running)return
      clearTimeout(timer);running=true
      try{
        const active=guest&&!document.hidden&&now.current.guide?.phase==='live'&&!now.current.guide?.busy
        const publicView=active&&!['assistant','tools','device','team'].includes(here.current)
        const data=await message('pulse',{visible:!document.hidden,...(publicView?{
          surface:here.current,preview:visibleLayout(market.current),followed:followed.current
        }:{})})
        if(data?.call)void advance(data.call).catch(()=>{if(pc.current?.id===data.call?.id)onError(data.call!)})
      }catch(e){
        const status=(e as {status?:number}).status
        if([401,403,404,409].includes(status??0)||Date.now()-lastOk.current>13000){
          release();set(blank);now.current=blank;context.current.refresh()
        }
      }finally{
        running=false
        if(active)timer=window.setTimeout(poll,now.current.call?.phase==='connecting'?520:now.current.call||now.current.guide?1150:document.hidden?14000:3000)
      }
    }
    void poll()
    const hidden=()=>{void poll()}
    const leave=()=>{
      const v=now.current
      for(const channel of ['guide','call'] as const){
        const x=v[channel]
        if(x&&!x.busy&&!x.incoming)void send('endLive',{tab,id:x.id,channel}).catch(()=>{})
      }
      release()
    }
    window.addEventListener('pagehide',leave)
    document.addEventListener('visibilitychange',hidden)
    return ()=>{
      active=false;lifetime.current++
      clearTimeout(timer);window.removeEventListener('pagehide',leave)
      document.removeEventListener('visibilitychange',hidden);leave();now.current=blank
    }
  },[send,tab,message,disabled,advance,onError,release])
  const open=async(channel:Channel,kind:'audio'|'video'|null,x?:Signal)=>{
    if(pending.current)return
    const life=lifetime.current
    pending.current=true;wait(true);warn('')
    try{
      if(channel==='call'){
        if(!navigator.mediaDevices?.getUserMedia)throw new DOMException('Unsupported','NotAllowedError')
        const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:kind==='video'?{width:{ideal:720},height:{ideal:480},facingMode:'user'}:false})
        if(life!==lifetime.current||x&&x.id!==now.current.call?.id){
          stream.getTracks().forEach(t=>t.stop());return
        }
        media.current=stream;mine(stream);video(kind==='video')
      }
      await message(x?'acceptLive':'requestLive',{channel,media:kind,consent:true,id:x?.id})
    }catch(e){
      if(channel==='call')release()
      if(e instanceof DOMException){
        warn(w('Потрібен доступ до мікрофона або камери. Можна продовжити текстом.','Проверь доступ к микрофону или камере. Можно продолжить в чате.','Check microphone or camera access. You can continue by text.','יש לבדוק את הגישה למיקרופון או למצלמה. אפשר להמשיך בכתב.'))
      }else warn(errorMessage(w,e))
    }finally{pending.current=false;wait(false)}
  }
  const toggle=()=>{
    const next=!muted
    media.current?.getAudioTracks().forEach(t=>t.enabled=!next)
    mute(next)
    void message('mute',{id:now.current.call?.id,channel:'call',muted:next}).catch(()=>{})
  }
  const toggleVideo=()=>{media.current?.getVideoTracks().forEach(t=>t.enabled=!camera);video(!camera)}
  const focus=(target:GuideTopic,anchor?:string)=>message('focus',{channel:'guide',target,anchor,id:view.guide?.id}).catch(e=>warn(errorMessage(w,e)))
  const glow=view.guide?.focus
  useEffect(()=>{
    if(!guest||!glow||view.guide?.phase!=='live')return
    const el=locate(glow.target,glow.anchor)
    if(!el)return
    el.classList.add('bs-highlight')
    el.scrollIntoView({behavior:'smooth',block:'nearest',inline:'nearest'})
    return ()=>el.classList.remove('bs-highlight')
  },[glow?.id,guest,route,view.guide?.phase])
  const follow=(show:(v:Route)=>void)=>{
    if(!glow||!guest||view.guide?.phase!=='live')return
    if(glow.anchor){
      const el=locate(glow.target,glow.anchor)
      if(!el)return
      el.scrollIntoView({block:'center',inline:'center',behavior:'smooth'})
    }else show(glow.target)
    followed.current=glow.id
  }
  return {view,local,remote,busy,open,end,toggle,muted,toggleVideo,camera,focus,follow}
}
type Line=ReturnType<typeof useLive>
export function Controls({line,guest,off}:{line:Line;guest:boolean;off:boolean}){
  const {w}=useTerms(),{view,busy,open}=line
  const disabled=off||busy||!!view.call
  const unavailable=w('Компанії потрібно підключити TURN','Нужно подключить TURN','Company TURN relay required','נדרש שרת TURN')
  const call=off?unavailable:w('Голосовий дзвінок','Позвонить','Voice call','שיחה קולית'),video=off?unavailable:w('Відеодзвінок','Видеозвонок','Video call','שיחת וידאו')
  const guide=w('Показати крок','Показать шаг','Guide client','הדרכת הלקוח')
  return <div className="bs-row bs-call-actions">
    <button type="button" className="bs-icon" disabled={disabled} title={call} aria-label={call} data-bs="audio" onClick={()=>void open('call','audio')}><Phone size={17}/></button>
    <button type="button" className="bs-icon" disabled={disabled} title={video} aria-label={video} data-bs="video" onClick={()=>void open('call','video')}><Video size={18}/></button>
    {!guest&&<button type="button" className="bs-text" title={guide} aria-label={guide} data-bs="guide" disabled={!!view.guide||busy} onClick={()=>void open('guide',null)}><MousePointer2 size={16}/><span>{guide}</span></button>}
  </div>
}
function Clock({at}:{at:number}){
  const [n,tick]=useState(Date.now())
  useEffect(()=>{const id=setInterval(()=>tick(Date.now()),1000);return ()=>clearInterval(id)},[])
  const delta=Math.max(0,Math.floor((n-at)/1000))
  return <span dir="ltr">{Math.floor(delta/60)}:{String(delta%60).padStart(2,'0')}</span>
}
export function Connected({line,guest,trade,show}:{line:Line;guest:boolean;trade:boolean;show:(v:Route)=>void}){
  const {c,w,title}=useTerms()
  const targets:GuideTopic[]=['home','messages','decisions','documents','care',...(trade?['terminal','portfolio','orders','ledger','alerts','payments','activity','bonds','accounts','watchlist','lab'] as const:[])]
  return <>{(['call','guide'] as const).map(channel=>{
    const x=line.view[channel],voice=channel==='call'
    if(!x)return null
    if(x.busy)return <small key={channel}>{w('Відкрито в іншому сеансі','Открыто в другом сеансе','Active in another session','פעיל במכשיר אחר')}</small>
    const isVideo=x.media==='video'
    const label=voice?(isVideo?w('Відеодзвінок','Видеозвонок','Video call','שיחת וידאו'):w('Виклик','Вызов','Voice call','שיחה')):w('Супровід','Сопровождение','Guidance','הדרכה')
    const target=x.focus?.target
    return <div key={channel} data-bs={'live-'+channel} data-phase={x.phase} className="bs-inset bs-connection bs-compact">
      <div className="bs-between">
        <div className="bs-row">{voice?<PhoneIncoming size={16}/>:<Hand size={16}/>}
          <strong>{label}</strong><span>{x.phase==='request'?(x.incoming?x.caller:w('Очікуємо відповіді…','Ждём ответа…','Waiting for an answer…','ממתין למענה…')):
            x.phase==='connecting'?w('З’єднуємо…','Соединяем…','Connecting…','מתחבר…'):x.live?<Clock at={x.live}/>:null}</span>
          {x.peerMuted&&<MicOff size={15}/>}</div>
        <div className="bs-row">
          {voice&&!x.incoming&&<button type="button" data-bs="mic" aria-label={w('Мікрофон','Микрофон','Microphone','מיקרופון')} aria-pressed={line.muted} onClick={line.toggle}>{line.muted?<MicOff size={15}/>:<Mic size={15}/>}</button>}
          {isVideo&&!x.incoming&&<button type="button" data-bs="camera" aria-label={w('Камера','Камера','Camera','מצלמה')} aria-pressed={!line.camera} onClick={line.toggleVideo}>{line.camera?<Video size={15}/>:<VideoOff size={15}/>}</button>}
          {x.incoming&&<button type="button" data-bs={'accept-'+channel} className="bs-primary" disabled={line.busy} onClick={()=>void line.open(channel,x.media,x)}>{c.accept}</button>}
          <button type="button" data-bs={'end-'+channel} className="bs-alert" onClick={()=>void line.end(channel,x)}>{voice&&<PhoneOff size={14}/>}{x.incoming?c.decline:c.stop}</button>
        </div>
      </div>
      {x.incoming&&<small>{voice?w('Прийняття вмикає мікрофон. Для відео також потрібна камера.','При ответе включится микрофон. Для видео нужна камера.','Accepting turns on your microphone. Video calls also use your camera.','אישור מפעיל את המיקרופון. בווידאו מופעלת גם המצלמה.'):
        w('До 5 хвилин фахівець бачитиме назву розділу і схему кнопок. Текст, файли та поля приховані. Тільки ви можете натискати.','До 5 минут специалист видит название раздела и схему кнопок. Текст, файлы и поля скрыты. Нажимаете только вы.','For up to five minutes, staff see your current section and a button map. Text, files and fields stay hidden. Only you can click.','למשך חמש דקות לכל היותר הנציג יראה את שם האזור ומפת כפתורים. הטקסט, הקבצים והשדות מוסתרים. רק לכם יש שליטה בלחיצות.')}</small>}
      {!voice&&x.phase==='live'&&(guest?<div className="bs-row">
        <small>{w('Ти керуєш діями','Ты управляешь действиями','You stay in control','השליטה אצלך')}</small>
        {target&&<button className="bs-primary" data-bs="follow" type="button" onClick={()=>line.follow(show)}><MousePointer2 size={14}/>{x.focus?.anchor?buttonName(w,x.focus.anchor):title[target]}</button>}
      </div>:<div className="bs-row">
        {x.surface&&<small>{w('У клієнта','У клиента','Viewing','תצוגת הלקוח')} · {title[x.surface]}</small>}
        <GuideView x={x} focus={line.focus}/>
        <div className="bs-tabs">{targets.map(to=><button type="button" className="bs-text" data-bs={'point-'+to} key={to} aria-pressed={target===to} onClick={()=>void line.focus(to)}>{title[to]}</button>)}</div>
      </div>)}
      {voice&&isVideo&&<div className="bs-videos"><video ref={v=>bind(v,line.remote)} data-bs="remote" autoPlay playsInline/><video ref={v=>bind(v,line.local)} muted autoPlay playsInline/></div>}
      {voice&&!isVideo&&<audio ref={v=>bind(v,line.remote)} data-bs="remote" autoPlay playsInline/>}
    </div>
  })}</>
}
