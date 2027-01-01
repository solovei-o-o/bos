import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Activity,ArrowUpRight,CheckCircle2,ChevronLeft,ChevronRight,Clock3,History,Maximize2,Minimize2,Pause,Play,Plus,Radio,Scan,UsersRound,X} from 'lucide-react'
import {levelFor} from '../lib/astra'
import {inProgress} from '../lib/dot-channel.ts'
import {words} from '../lib/journey'
import {script} from '../components/team/space/script'
import {ActivitySelector,HistoryPages} from '../components/team/space/HistoryPages'
import {zones,activitySlot,onStage,workSignal,activityVisit} from '../components/team/space/work-log'
import {activity,caption} from '../components/team/space/activity'
import {Face,Row,Avatar,useDesk,sum,Timeline,IconButton,useMedia} from './shared'
const tone={owner:'#c2adff',buyer:'#91d8ff',finance:'#83f1c8',assistant:'#ffbb8d'}
const rooms={dot:'dot',plan:'tasks',team:'chat',traffic:'tracker',finance:'costs',expenses:'costs',standards:'resources',leads:'leads'}
const actor=m=>m.role==='owner'?'@owner':m.id

// One real pilot and at most six visible teammates. Prefer the people in the
// current recording. Roster membership is not evidence that someone is online.
function Scene({items,visit,log,open,people,wide,toggle}){
 const {s,w,l,t,reading,dotCount,go,changeRoom}=useDesk()
 const host=useRef(null),stage=useRef(null),keys=useRef(new Map()),callbacks=useRef({})
 const [broken,fail]=useState(false),[on,ready]=useState(false)
 const [epoch,restart]=useState(0),[over,hover]=useState()
 const reduced=useMedia('(prefers-reduced-motion: reduce)')
 const motion=s.prefs.motion!==false&&!reduced
 const areas=items.map(x=>x.id),shapes=items.map(x=>x.shape).join(' ')
 const current=Math.max(0,areas.indexOf(visit.area))
 const active=items[current]
 const positions=log.scene?.positions,playing=log.replay
 const located=m=>positions?.get(actor(m))
 const crew=onStage(people.filter(p=>p.id!==s.me.id),actor,log.scene,playing)
 const signals=crew.map(p=>playing?undefined:workSignal(log.scene,actor(p)))
 const meet=i=>{const p=crew[i];if(p)changeRoom(p.id)}
 const select=i=>{if(items[i])open(items[i].id)}
 callbacks.current={select,meet,talk:()=>open('dot'),
   menu:i=>i<=-3?meet(-3-i):i===-2?open('dot'):select(i)}
 const {xp}=s
 const tasks=s.tasks.filter(a=>!['done','cancelled'].includes(a.status)).length
 const cost=s.costs.length
 const places=crew.map(m=>{
   if(playing)return playing.person===actor(m)?current:2
   const location=located(m)
   return location?Math.max(0,areas.indexOf(activitySlot(location,areas))):2
 })
 const pattern=JSON.stringify(crew.map((m,i)=>[m.id,places[i],!!located(m),signals[i]]))
 const hint=playing?t('Повтор','Replay','Повтор','ניגון חוזר'):
   visit.pulse==='pickup'?t('Запит отримано','Question received','Запрос получен','הבקשה התקבלה'):
   visit.pulse==='reading'?t('Передаю запит','Sharing question','Передаю запрос','מסירת שאלה'):
   caption(visit,words(l),false)
 const colour=s.look?.color??s.prefs.color,skin=s.look?.skin??s.prefs.skin
 const offer=dotCount??0
 useLayoutEffect(()=>{
   let stop=false
   ready(false);fail(false)
   import('__STAGE__').then(({mount})=>{
     if(stop||!host.current)return
     stage.current=mount({host:host.current,scene:'campus',shapes:shapes.split(' '),focus:current,move:motion,
       pick:i=>callbacks.current.select(i),talk:()=>callbacks.current.talk(),hover,
       partner:i=>callbacks.current.meet(i),menu:i=>callbacks.current.menu(i),
       broken:()=>{if(!stop)fail(true)},ready:()=>{if(!stop)ready(true)}})
   }).catch(()=>{if(!stop)fail(true)})
   return ()=>{stop=true;stage.current?.release();stage.current=null;keys.current.clear()}
 },[shapes,s.me.id,epoch])
 useEffect(()=>{
   const gpu=stage.current
   if(!gpu||!on||broken)return
   const mode=visit.mode
   gpu.motion(motion)
   gpu.select(current)
   gpu.mission({skin,color:colour,xp,level:levelFor(xp).level,queued:offer,taskCount:tasks,
     signals:areas.map(a=>a==='dot'&&offer||a==='plan'&&tasks||['finance','expenses'].includes(a)&&cost?1:0),
     focus:!!mode&&mode!=='queued',interaction:mode,artifact:visit.object,shortFlight:!!reading.flight||!!playing,
     replay:!!playing})
   for(const id of keys.current.keys())if(!crew.some(p=>p.id===id))keys.current.delete(id)
   gpu.crew(crew.map((p,i)=>{
     let row=keys.current.get(p.id)
     if(!row){
       const lane=[0,1,2,3,4,5].find(n=>![...keys.current.values()].some(entry=>entry.lane===n))??i
       row={lane,token:Symbol()};keys.current.set(p.id,row)
     }
     const slot=places[i]
     const highlight=playing?.person===actor(p)
     return {slot,color:tone[p.role],active:playing?highlight:!!located(p),highlight,send:[],signal:signals[i],
       route:{from:slot,lane:row.lane,live:row.token}}
   }))
 },[on,broken,motion,shapes,current,offer,visit.mode,visit.object,playing,pattern,tasks,cost,xp,colour,skin,reading.flight])
 const scale=wide?t('Зменшити сцену','Reduce scene','Уменьшить сцену','הקטנת התצוגה'):
   t('Збільшити сцену','Enlarge scene','Увеличить сцену','הגדלת התצוגה')
 const reset=t('Відцентрувати','Reset camera','По центру','מרכוז')
 const who=crew[over]
 return <div className="peek" data-wide={wide}>
   <div data-crew-size={crew.length} data-crew-markers={signals.filter(Boolean).length} data-operation={visit.mode} data-pulse={visit.pulse} data-room={active.id} className={'b3 scene mini'+(broken?' alternative':'')}>
     <div key={shapes} className="floor" ref={host} role="group" aria-label={w('space')}>
       {(!on||broken)&&<div className="scene-rest">{broken?
         <button className="btn" onClick={()=>restart(n=>n+1)}>{w('retry')}</button>:<Face size={62} lit/>}</div>}
       {items.map(({id,name,Icon},i)=><button type="button" className="station" key={id}
         data-seat={i} data-place={id} title={name} aria-label={name} aria-pressed={i===current}
         disabled={!on||broken} onClick={()=>open(id)}
         onContextMenu={e=>{e.preventDefault();open(id)}}><Icon size={15}/></button>)}
       <span data-peer-caption="" dir="auto">{who?.name}{who&&located(who)&&!playing?' · '+items[places[over]].name+' · '+
         new Date(located(who).at).toLocaleTimeString(l,{hourCycle:'h23'}):''}</span>
     </div>
   </div>
   <div className="mini-tools">
     <IconButton label={reset} onClick={()=>stage.current?.control('home')}><Scan size={16}/></IconButton>
     <IconButton className="zoom-cover" label={scale} aria-pressed={wide} onClick={toggle}>{wide?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</IconButton>
   </div>
   <button className="office-caption" onClick={()=>go('space')} title={w('space')}>
     <active.Icon size={15}/><span>{active.name}{hint?' · '+hint:''}</span><ArrowUpRight size={14}/></button>
 </div>
}

// Activity and replay are derived from the same authorized frame as Cloud
// 3D. A row is a camera instruction only. It never repeats a business action.
function Recent({log,owner}){
 const {w,t,l,s,go}=useDesk()
 const {scene,live,jump,playing,resume,period,range}=log
 const {totals:report,recent:rows}=scene||{}
 const line=script(words(l)).line
 const scope=owner?t('Дії команди','Team activity','Действия команды','פעילות הצוות'):
   t('Мої дії','My activity','Мои действия','הפעילות שלי')
 const play=t('Відтворити','Replay','Повторить','ניגון חוזר')
 const pause=t('Пауза','Pause','Пауза','השהיה')
 const when=new Intl.DateTimeFormat(l,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
 const controls=playing?.playing?pause:play
 const click=()=>{
   if(playing?.playing)jump(playing.index)
   else jump(playing&&scene.offset?playing.index:playing?.index||rows.length-1,true)
 }
 const view=useRef(null)
 useLayoutEffect(()=>{
   if(!playing||!view.current)return
   const field=view.current,row=field.querySelector('[aria-pressed=true]')
   if(!row)return
   const {top,bottom}=row.getBoundingClientRect(),box=field.getBoundingClientRect()
   if(bottom>box.bottom)field.scrollTop+=bottom-box.bottom
   if(top<box.top)field.scrollTop-=box.top-top
 },[playing?.index,scene?.offset])
 return <section className="instant" data-mode={playing?'replay':report?'live':live.unavailable?'retry':'loading'}>
   <div className="line">
     <h4><ActivitySelector log={log} locale={l} label={scope}/></h4>
     <label className="interval">
       <select value={period} aria-label={t('Період','Period','Период','טווח')} onChange={e=>{resume();range(+e.target.value)}}>
         {[15,60,480,1440].map(m=><option key={m} value={m}>{m===15?t('15 хв','15m','15 мин','15 דק׳'):(m/60)+t(' год','h',' ч',' שע׳')}</option>)}
       </select>
     </label>
     <IconButton label={w('timeline')} onClick={()=>go('activity')}><History size={17}/></IconButton>
   </div>
   {!report?<div className="clear" role="status">{live.unavailable?<button type="button" className="subtle" onClick={live.retry}>{w('retry')}</button>:
     <><Clock3 size={16}/>{t('Звіряю журнал…','Checking activity…','Сверяю журнал…','בדיקת פעילות…')}</>}</div>:
     <>
       <div className="log-figures">
         <span data-total={report.total}><Activity/>{t('Події','Events','События','אירועים')} <b>{report.total}</b></span>
         {owner&&<span><UsersRound/>{w('members')} <b>{report.participants}</b></span>}
         <span>Dot <b>{report.kinds.agent}</b></span>
       </div>
       {rows.length>0?<><div className="replay-controls">
         <button type="button" className="back-live" onClick={resume} disabled={!playing}>
           <Radio size={14}/>{w('live')}{playing&&log.live.data?.totals.total!==report.total?' · '+log.live.data.totals.total:''}
         </button>
         <small>{playing?report.total-scene.offset-playing.index+' / '+report.total:
           rows.length<report.total?t('Останні ','Last ','Последние ','אחרונים ')+rows.length:''}</small>
         {report.total>1&&<>
           <IconButton label={t('Раніше','Earlier','Раньше','מוקדם יותר')} disabled={log.waiting||playing?.index===report.total-scene.offset-1}
             onClick={()=>playing?.index===rows.length-1?log.turn('earlier'):jump(Math.min(rows.length-1,(playing?.index??0)+1))}><ChevronLeft/></IconButton>
           <IconButton data-play label={controls} onClick={click}>{playing?.playing?<Pause/>:<Play/>}</IconButton>
           <IconButton label={t('Пізніше','Later','Позже','מאוחר יותר')} disabled={log.waiting||(!playing?.index&&!scene.offset)} onClick={()=>playing?.index?jump(playing.index-1):log.turn('later')}><ChevronRight/></IconButton>
         </>}
       </div>
       <div ref={view} className="recent-list">
         {rows.map((event,i)=>{
           const {name,Icon,message,origin}=line(event)
           const byAgent=event.event.startsWith('agent.')
           return <button type="button" className="moment" key={event.seq} data-step={event.event}
             aria-pressed={playing?.index===i} onClick={()=>jump(i)}>
             {byAgent?<Face size={30} lit={playing?.index===i}/>:<span className="symbol"><Icon size={16}/></span>}
             <span><b>{message}</b><small><bdi>{owner?name:s.me.name}</bdi> · {origin}</small></span>
             <time dateTime={new Date(event.at).toISOString()} dir="ltr">{when.format(event.at)}</time>
           </button>
         })}
       </div><HistoryPages log={log} locale={l}/></>:<p className="clear">{t('За цей час дій ще не було.','No activity in this period.','За это время событий не было.','אין פעילות בטווח זה.')}</p>}
       <small className="visibility-note">{owner?t('Записано тип і час дії. Тексти чатів приватні.','Only action types and times are logged. Chats stay private.','Записаны тип и время действия. Текст чатов приватный.','נרשמים סוג הפעולה והשעה. השיחות פרטיות.'):
         t('Власник бачить тип і час твоїх дій.','The owner sees action types and times.','Владелец видит тип и время действий.','הבעלים רואה את סוג הפעולה ואת השעה.')}</small>
     </>}
 </section>
}

function Station({place,close}){
 const {s,w,t,go,show,reading,prepare,dotCount,workError,workLoading}=useDesk()
 const Item=place.Icon,id=place.id
 const ask=()=>prepare(t('Допоможи перевірити цей розділ. ','Help me review this area. ','Помоги проверить этот раздел. ','עזרה בבדיקת אזור זה. ')+place.name)
 const finance=['finance','expenses'].includes(id)
 const relevant=id==='plan'||finance?sum(s).filter(a=>!!a.currency===finance):[]
 return <section className="quick-station" data-station={id}>
   <div className="line">
     <Item size={17}/><h4>{place.name}</h4>
     <IconButton label={w('close')} onClick={close}><X size={15}/></IconButton>
   </div>
   {id==='dot'&&<small>{t('У черзі','In queue','В очереди','בתור')} · {dotCount??'—'}</small>}
   {(id==='plan'||finance)&&!workError&&!workLoading&&<small>{w('needs')} · {relevant.length}</small>}
   {relevant.slice(0,2).map(row=><Row key={row.id} small item={row}/>)}
   <div className="chips">
     {id==='dot'?<>
       <button className="highlight" onClick={()=>{go('dot');close()}}>{t('Написати','Write','Написать','כתיבה')}</button>
       <button disabled={!!reading.following} onClick={()=>{reading.start();close()}}>{t('Звірити чергу','Check queue','Проверить очередь','בדיקת התור')}</button>
     </>:<>
       <button className="highlight" onClick={()=>go(rooms[id])}>{w('open')} <ArrowUpRight size={14}/></button>
       {id==='plan'&&<button onClick={()=>show('task')}><Plus/>{w('task')}</button>}
       {finance&&<button onClick={()=>show('cost')}><Plus/>{w('newExpense')}</button>}
       {id==='team'&&<button onClick={()=>go('team')}>{w('members')}</button>}
       {id==='traffic'&&<><button onClick={()=>go('aio')}>AIO</button><button onClick={()=>go('adspower')}>AdsPower</button></>}
       <button onClick={ask}>{t('Запитати Dot','Ask Dot','Спросить Dot','לשאול את Dot')}</button>
     </>}
   </div>
 </section>
}

export function Today(){
 const {s,w,l,t,go,show,reading,dotCount,workLoading,workError,dotChannel,composer}=useDesk()
 const shelf=useRef(null)
 const list=sum(s),people=s.people.filter(p=>p.active)
 const [inspect,detail]=useState(),[wide,zoom]=useState(false)
 const owner=s.me.role==='owner'
 const {journal:log}=useDesk()
 const places=zones(s.me.role,words(l)),areas=places.map(item=>item.id)
 const place=places.find(z=>z.id===inspect)
 const exchange=inProgress(dotChannel?.result)?.phase
 const first=s.briefs.find(q=>q.status==='answered')
 const [arrival,setArrival]=useState(false)
 const prev=useRef(first?.seq)
 useEffect(()=>{
   if(prev.current===first?.seq)return
   prev.current=first?.seq
   setArrival(true)
   const id=setTimeout(()=>setArrival(false),3500)
   return ()=>clearTimeout(id)
 },[first?.seq])
 const moved=arrival&&first?{area:'dot',object:'reply',event:'answered'}:undefined
 const live=activity({here:place?.id,role:s.me.role,busy:false,reading:'idle',just:moved,pending:dotCount,step:reading.flight})
 const exchangeVisit=reading.flight||place||!exchange?null:
   exchange==='reading'?{area:'dot',object:'queue',mode:'fetch',pulse:'reading'}:
   exchange==='received'?{area:'dot',object:'reply',mode:'inspect',pulse:'pickup'}:
   exchange==='saving'?{area:'dot',object:'reply',mode:'submit',pulse:'acting'}:null
 const visit=log.replay?activityVisit(log.replay,areas):exchangeVisit||live
 const open=key=>{
   log.resume()
   detail(key)
   shelf.current?.scrollTo({top:0})
   if(key==='dot')composer.current?.focus({preventScroll:true})
 }
 useEffect(()=>{if(log.playing)detail(undefined)},[!!log.playing])
 useEffect(()=>{
   if(!place&&!wide&&!log.playing)return
   const cancel=e=>{
     if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('dialog[open],.bos-channel[open]'))return
     if(place)detail(undefined)
     else if(log.playing)log.resume()
     else zoom(false)
   }
   window.addEventListener('keydown',cancel)
   return ()=>window.removeEventListener('keydown',cancel)
 },[!!place,!!log.playing,wide])
 const full=t('Увесь простір','Full workspace','Всё пространство','כל המרחב')
 return <aside ref={shelf} className="today scroller" data-wide={wide} aria-label={w('space')}>
   <div className="line">
     <h3><button className="open-day" onClick={()=>go('space')} title={full}>{w('space')}<ArrowUpRight size={15}/></button></h3>
     <button aria-label={w('team')} className="people" onClick={()=>go('team')}>{people.slice(0,3).map(m=><Avatar key={m.id} m={m} size={24}/>)}<b>{people.length}</b></button>
   </div>
   <Scene people={people} log={log} items={places} visit={visit} open={open} wide={wide} toggle={()=>zoom(v=>!v)}/>
   {place&&<Station place={place} close={()=>detail(undefined)}/>}
   {s.suite?<Recent log={log} owner={owner}/>:<Timeline events={s.events.slice(0,4)}/>}
   {!log.playing&&!place&&<section className="decisions">
     <div className="line">
       <h4><button className="open-day" onClick={()=>show('daily')}>{t('На черзі','Up next','На очереди','הבאים בתור')} · {workLoading||workError?'—':list.length}<ChevronRight size={14}/></button></h4>
       <IconButton label={w('new')} onClick={()=>show('commands')}><Plus size={16}/></IconButton>
     </div>
     {workLoading||workError?<button className="subtle" onClick={()=>show('daily')}>{w('session')}</button>:!list.length?
       <p className="clear"><CheckCircle2 size={17}/>{t('Немає термінових дій','You’re all caught up','Срочных действий нет','אין פעולות דחופות')}</p>:
       list.slice(0,3).map(x=><Row key={x.id} small item={x}/>)}
   </section>}
 </aside>
}
