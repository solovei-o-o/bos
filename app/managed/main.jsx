import {WorkspacePortal} from '../components/team/WorkspacePortal'
import {watchReads} from '../lib/refresh-loop.ts'
import {offerDot,stopOffer,closeOffers,hasOpenOffer,useOpenOffer} from '../lib/dot-exchange.ts'
import {privateNotice,workNotice,followWorkspace,queueChanged} from '../lib/workspace-sync.ts'
import {serialRead} from '../lib/serial-read.ts'
import {useState,useRef,useEffect,useCallback,Component} from 'react'
import {createRoot} from 'react-dom/client'
import {Boxes,House,CheckCheck,Ellipsis,Search,PanelLeft,Plus,Focus,Lock,WifiOff,Minimize2,Settings} from 'lucide-react'
import {handlesTraffic} from '../../engine/managed/seats.mjs'
import {newer} from '../lib/release-window'
import {Upgrade} from '../components/upgrade'
import {levelFor} from '../lib/astra'
import {workspaceVersion} from '../lib/workspace-version.mjs'
import {Desk,Sheet,Face,Avatar,useMedia,IconButton,logos,external,tasksFor,dueFor} from './shared'
import {Team,Preferences,QuickMenu,Utility} from './team'
import {Form} from './work'
import {Conversation,EditText} from './conversation'
import {Today} from './space'
import {useInboxCount} from './use-inbox-count'
import {useWorkLog} from '../components/team/space/work-log'
import {useFocusRun} from '../components/team/space/focus-session.ts'
import {useDotChannel} from '../lib/dot-channel.ts'
import {expose,chime,viewport} from './browser-tools.mjs'
import {api,me,managedSubmission,local,lang,language,rolePath,seatRoute,company} from './client.mjs'
import {labels} from './labels.mjs'
const params=new URLSearchParams(location.search)
const embedded=window.parent!==window&&params.get('overlay')==='1'
import {officeRoutes as office,officeDestination} from '../lib/server-seat'
const links=['dot','chat','tasks','costs','space','team']
const findRoute=()=>{const current=seatRoute();return links.includes(current)?current:undefined}
const stamp=()=>typeof crypto.randomUUID==='function'?crypto.randomUUID():Date.now()
function Overlay({modal}){
 const {type,o}=modal
 switch(type){
   case 'cost':case 'task':return <Form finance={type==='cost'} options={o}/>
   case 'share':case 'paste':return <EditText type={type} o={o}/>
   case 'leave':return <LeaveChat {...o}/>
   case 'settings':return <Preferences/>
   case 'search':case 'commands':case 'more':return <QuickMenu mode={type}/>
   default:return <Utility type={type} o={o}/>
 }
}
function LeaveChat({draft,transfer,keep,proceed,t}){
 return <Sheet title={t('Залишити цей чат?','Leave this chat?','Покинуть этот чат?','לעזוב את השיחה?')} cls="leaving-chat">
   {draft&&<p>{t('Чернетка залишиться в цьому вікні, доки ти тут. Якщо перейти, вона зникне.','Your draft is only in this window. Leaving will discard it.','Черновик хранится только в этом окне. При переходе он исчезнет.','הטיוטה נמצאת רק בחלון הזה ותימחק במעבר.')}</p>}
   {transfer&&<p>{t('Dot ще чекає на відповідь. Перехід перерве зв’язок із ChatGPT для вибраних запитів.','Dot is waiting for a reply. Leaving will stop the exchange with ChatGPT for the selected requests.','Dot ждёт ответ. Переход прервёт обмен с ChatGPT для выбранных запросов.','התשובה עדיין לא התקבלה. המעבר יעצור את השיתוף עם ChatGPT עבור הבקשות שנבחרו.')}</p>}
   <div className="line wrap">
    <button className="subtle" type="button" data-bos="leave" onClick={proceed}>{t('Все одно перейти','Leave anyway','Всё равно перейти','מעבר בכל זאת')}</button>
    <button className="cta" type="button" data-bos="stay" data-initial onClick={keep}>{t('Залишитися','Stay here','Остаться','להישאר')}</button>
   </div>
 </Sheet>
}
function Workspace({data}){
 const [state,set]=useState(data)
 // A hidden iframe inherits its parent tab's visibility. Pause the reads
 // explicitly while keeping this editor and its draft mounted.
 const [visible,activate]=useState(!embedded)
 const panel=useRef({active:!embedded,started:false})
 const priorities=useRef(null)
 const [work,syncWork]=useState(null),[workError,failWork]=useState(false)
 const initial=findRoute()||data.prefs.start||'dot'
 const [route,move]=useState(initial)
 useEffect(()=>{
   if(embedded&&route==='dot')window.parent.postMessage({type:'bos:signal'},location.origin)
 },[route,state.briefs[0]?.seq,state.briefs[0]?.status])
 const s=!work?{...state,tasks:[],costs:[],wins:0,xp:0}:{...state,xp:work.progress.xp,wins:work.progress.done,look:work.progress.look,
   tasks:work.tasks.map(x=>({...x,assignee:x.assignedToMe?state.me.id:'',status:({planned:'todo',active:'doing'})[x.status]||x.status})),
   costs:work.expenses.map(x=>({...x,creator:x.requestedByMe?state.me.id:'',status:x.status==='pending'?(x.needsReview?'reviewed':'submitted'):x.status}))}
 useEffect(()=>{
   if(visible&&state.suite)return followWorkspace()
 },[state.suite,visible])
 useEffect(()=>{
   if(!state.suite){syncWork(null);failWork(true);return}
   if(!visible)return
   const loop=watchReads(async signal=>{
     try{
       const r=await fetch('/api/bos/priorities',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(13000)])})
       if(!r.ok)throw Error('unavailable')
       const payload=await r.json()
       if(!signal.aborted){syncWork(payload);failWork(false)}
     }catch{if(!signal.aborted){syncWork(null);failWork(true)}}
   },30000,{online:true,refreshEvent:workNotice,trailingDelay:120})
   priorities.current=loop
   return ()=>{priorities.current=null;loop.stop()}
 },[visible,state.suite,state.me.id])
 const [drafts,write]=useState({}),[context,toggleContext]=useState(false)
 const [modal,setModal]=useState(null),[problem,setProblem]=useState(''),[busy,setBusy]=useState(false)
 const [available,offer]=useState('')
 const [status,connection]=useState('ready'),[toast,flash]=useState(''),[joy,shine]=useState(false)
 const [summary,report]=useState(0)
 const [focusMode,focus]=useState(false),[mini,collapse]=useState(false)
 const [read,seen]=useState(data.read||{}),session=useRef(data.read?.session||0)
 const remember=useCallback(fresh=>seen(old=>{
    let next=old
    for(const [room,seq] of Object.entries(fresh||{})){
      if(seq>(next[room]||0))next={...next,[room]:seq}
    }
    return next
 }),[])
 const mark=useCallback((room,seq)=>{
   if(!seq||!panel.current.active||document.hidden)return
   void api('read',{room,seq}).then(()=>remember({[room]:seq})).catch(()=>{})
 },[remember])
 const media=useMedia('(max-width: 760px)'),extra=useMedia('(min-width: 804px)')
 const current=useRef({}),composer=useRef(null),timers=useRef({}),pending=useRef(false)
 const [submission]=useState(managedSubmission)
 const [requested,displayLanguage]=useState(embedded&&['uk','ru','he','en'].includes(params.get('lang'))?params.get('lang'):'')
 const l=requested||s.prefs.language||language(),t=local(l),w=labels(l)
 const dot=route==='dot',draftId='dot'
 const canPreview=extra&&!focusMode
 const showingHistory=!!(visible&&s.suite&&dot&&(canPreview||summary))
 const journal=useWorkLog(showingHistory,s.me.id,s.me.role==='owner',true,s.people)
 // A previous Sites gateway does not push membership revocations. While a
 // person is selected, keep one short conditional account read in flight at
 // most. Idle, hidden and aggregate views stay on their original cadence.
 const reviewingSeat=showingHistory&&!!journal.selected
 function showActivity(minutes=60,subject){
   if(!dot)go('dot')
   if(subject!==undefined)journal.choose(subject)
   else journal.resume()
   journal.range(minutes);report(n=>n+1)
 }
 function hideActivity(){
   report(0)
   requestAnimationFrame(()=>composer.current?.focus())
 }
 const text=drafts[draftId]||''
 const transferring=useOpenOffer(s.me.id),exiting=useRef(false)
 const dirty=!!text.trim()
 useEffect(()=>{
   if(!dirty&&!transferring&&!busy)return
   const guard=e=>{
     if(exiting.current)return
     e.preventDefault()
     e.returnValue=true
   }
   window.addEventListener('beforeunload',guard)
   return ()=>window.removeEventListener('beforeunload',guard)
 },[dirty,transferring,busy])
 const setText=v=>write(a=>({...a,[draftId]:typeof v==='function'?v(a[draftId]||''):v}))
 const notice=msg=>{flash(msg);clearTimeout(timers.current.toast);timers.current.toast=setTimeout(()=>flash(''),2600)}
 const notifyError=e=>{
   const key=e?.message,txt=key==='amount'?w('moneyError'):w(key)||w('error')
   if(current.current.modal)setProblem(txt);else notice(txt)
 }
 const copy=async(str,message=w('copied'))=>{
   try{await navigator.clipboard.writeText(str);notice(message);return true}
   catch{return false}
 }
 const [refresh]=useState(()=>serialRead(async(force,signal)=>{
   const old=current.current.s
   const fresh=await me(force?{}:{seq:old.seq,user:old.me.id},signal)
   if(signal?.aborted||!panel.current.active)return
   if(fresh.status!=='same'&&(fresh.status!=='ready'||fresh.me.id!==old.me.id||fresh.me.role!==old.me.role)){
     exiting.current=true
     closeOffers()
     document.getElementById('root')?.replaceChildren()
     location.replace('/')
     return
   }
   connection('ready')
   remember(fresh.read)
   offer(newer(fresh.version)?fresh.version:'')
   if(fresh.status==='same')return
   if(fresh.seq<current.current.s.seq)return
   set(prev=>fresh.seq<prev.seq?prev:fresh)
   if(fresh.seq>old.seq&&!force)priorities.current?.refresh()
   if(fresh.seq>old.seq&&!fresh.prefs.quiet&&!pending.current){
     const relevant=fresh.briefs.find(q=>(q.answeredSeq||q.seq)>old.seq&&q.status==='answered')
     if(relevant){
       if(fresh.prefs.sound)chime()
       if(fresh.prefs.vibrate)navigator.vibrate?.(10)
       notice(current.current.t('Є оновлення','New update','Есть обновление','יש עדכון'))
     }
   }
 }))
 async function save(kind,fields={},ack,withDot=false){
   if(pending.current)return false
   pending.current=true;setBusy(true);setProblem('')
   let applied=false
   try{
     const receipt=await submission.submit(kind,fields)
     applied=true
     if(s.suite&&kind==='ask'&&withDot)offerDot(s.me,receipt)
     if(['closeBrief','forget','paste'].includes(kind))stopOffer(fields.id)
     if(s.suite&&['ask','closeBrief','paste','forget','rate','message','task','cost'].includes(kind))queueChanged(receipt.seq,kind==='ask'&&!receipt.repeated&&!receipt.notified)
     await refresh(false,true)
     if(ack)notice(ack)
     if(['task','message','cost'].includes(kind)){
       shine(true);clearTimeout(timers.current.joy);timers.current.joy=setTimeout(()=>shine(false),1650)
       if(!s.prefs.quiet){if(s.prefs.sound)chime();if(s.prefs.vibrate)navigator.vibrate?.([9,36,9])}
     }
     return true
   }catch(e){
     if(applied){connection('trying');notice(w('trying'));return true}
     if(['signin','membership'].includes(e?.message)){location.replace('/');return false}
     if(['stale','denied','missing','expired','occupied'].includes(e?.message))await refresh(true,true).catch(()=>connection('trying'))
     notifyError(e)
     return false
   }finally{pending.current=false;setBusy(false)}
 }
 const loadMore=async kind=>{
   const attr=kind==='brief'?'briefs':'events'
   const before=s[attr].length?Math.min(...s[attr].map(r=>r.seq)):s.seq+1
   try{
     const part=await api('history',{kind,before})
     set(prev=>prev.seq!==s.seq?prev:{
       ...prev,[attr]:[...prev[attr],...part.list.filter(x=>!prev[attr].some(y=>y.seq===x.seq))],
       more:{...prev.more,[kind]:part.more}
     })
     return true
   }catch(e){notifyError(e);return false}
 }
 const show=(type,o={})=>{
   if(type==='job'||type==='bill'){
     const task=type==='job'
     full(task?'tasks':'costs',(task?s.tasks:s.costs).find(x=>x.id===o.id))
     return
   }
   setProblem('');setModal({type,o,token:stamp()})
 }
 const close=()=>{setProblem('');setModal(null)}
 function full(key,record,confirmed=false,command=false){
   if(!Object.hasOwn(office,key))return
   if(!handlesTraffic(s.me.role)&&['aio','adspower','tracker','studio'].includes(key))return
   if(pending.current)return
   const transfer=hasOpenOffer(s.me.id)
   const leavingDraft=dirty&&!command
   if(!embedded&&!confirmed&&(leavingDraft||transfer)){
     show('leave',{t,draft:leavingDraft,transfer,keep:()=>{close();if(dot)requestAnimationFrame(()=>composer.current?.focus())},
       proceed:()=>full(key,record,true)})
     return
   }
   close()
   const detail=record&&['tasks','costs'].includes(key)?{id:record.id,due:record.due}:undefined
   if(embedded)window.parent.postMessage({type:'bos:office',route:key,detail},location.origin)
   else {
     exiting.current=true
     location.assign(officeDestination(key,detail))
     setTimeout(()=>{exiting.current=false},1600)
   }
 }
 function go(next,record=true,command=false){
   if(Object.hasOwn(office,next)){full(next,undefined,false,command);return}
   if(next==='settings'){show('settings');return}
   if(!['dot','team'].includes(next))return
   close()
   if(next!==route)focus(false)
   if(!embedded&&record&&next!==route)history.pushState({route:next},'',rolePath[next]||'/')
   move(next)
   if(next===route&&dot)requestAnimationFrame(()=>composer.current?.focus())
 }
 const changeRoom=id=>show('share',{to:id})
 const launch=app=>{if(external[app])full(app)}
 const prepare=(value,ctx=false)=>{
   if(!dot)go('dot')
   write(a=>({...a,dot:a.dot||value}))
   if(ctx&&!drafts.dot)show('context')
   else requestAnimationFrame(()=>composer.current?.focus())
 }
 current.current={s,modal,busy,go,refresh,show,t,route,prepare,visible}
 useEffect(()=>{
   if(!embedded)return
   function handle(e){
     if(e.source!==window.parent||e.origin!==location.origin)return
     if(e.data?.type==='bos:suspend'){
       panel.current.active=false
       activate(false)
       return
     }
     if((e.data?.type==='bos:locale'||e.data?.type==='bos:prepare')&&['uk','ru','he','en'].includes(e.data.locale))displayLanguage(e.data.locale)
     if(e.data?.type!=='bos:prepare')return
     const next=['dot','team'].includes(e.data.pane)?e.data.pane:current.current.route
     if(next!==current.current.route)current.current.go(next,false)
     panel.current.active=true
     activate(true)
     if(next==='dot'&&typeof e.data.draft==='string'&&e.data.draft.length<=3000)current.current.prepare(e.data.draft)
     else if(next==='dot')requestAnimationFrame(()=>composer.current?.focus({preventScroll:true}))
     window.parent.postMessage({type:'bos:prepared'},location.origin)
   }
   window.addEventListener('message',handle)
   window.parent.postMessage({type:'bos:ready'},location.origin)
   return ()=>window.removeEventListener('message',handle)
 },[])
 useEffect(()=>{lang(l)},[l])
 useEffect(()=>{
   if(!visible||!s.events.length||!s.events.some(e=>e.action!=='enroll')||s.seq<=(read.session||0))return
   const timer=setTimeout(()=>{if(!document.hidden)mark('session',s.seq)},4000)
   return ()=>clearTimeout(timer)
 },[visible,s.seq,read.session,mark])
 useEffect(()=>{
   const c=new AbortController(),stop=viewport()
   const opt={signal:c.signal}
   const pop=e=>current.current.go(e.state?.route||findRoute()||'dot',false)
   const key=e=>{
     if(e.defaultPrevented||e.isComposing||current.current.modal)return
     if(e.key==='Escape'){if(embedded&&!document.querySelector('.quick-station,.today[data-wide=true],.instant[data-mode=replay]'))window.parent.postMessage({type:'bos:close'},location.origin);focus(false);return}
     if(e.metaKey||e.ctrlKey){
       if(e.key.toLowerCase()==='k'){e.preventDefault();current.current.show('search')}
       if(e.key.toLowerCase()==='j'){
          e.preventDefault()
          if(embedded&&current.current.route==='dot'){window.parent.postMessage({type:'bos:close'},location.origin);return}
          current.current.go('dot');requestAnimationFrame(()=>composer.current?.focus())
        }
     }else if(!e.altKey&&!e.target.closest('input,textarea,[contenteditable],select')){
       if(e.key==='/'){e.preventDefault();current.current.show('commands')}
     }
   }
   window.addEventListener('popstate',pop,opt)
   window.addEventListener('keydown',key,opt)
   window.addEventListener('offline',()=>connection('trying'),opt)
   expose(current,c.signal)
   if(location.pathname==='/settings')current.current.show('settings')
   if(!embedded)history.replaceState({route:current.current.route},'',rolePath[current.current.route]||'/')
   return ()=>{c.abort();Object.values(timers.current).forEach(clearTimeout);stop()}
 },[refresh])
 useEffect(()=>{
   if(!visible)return
   let backoff=0,reopening=embedded&&panel.current.started
   panel.current.started=true
   return watchReads(async signal=>{
     if(pending.current)return
     try{
       await refresh(reopening,false,signal)
       if(!signal.aborted){backoff=0;reopening=false}
     }catch{
       if(!signal.aborted){connection('trying');backoff=Math.min(5,backoff+1)}
     }
   },()=>backoff?Math.min(30000,1500*2**backoff):reviewingSeat?1400:current.current.s.briefs.some(q=>q.status==='open')?1750:12000,
     {delay:reopening||reviewingSeat?undefined:state.briefs.some(q=>q.status==='open')?1150:5200,online:true,refreshEvent:privateNotice,trailingDelay:80}).stop
 },[visible,refresh,reviewingSeat])
 const counts={tasks:tasksFor(s).length,costs:s.costs.filter(c=>dueFor(s,c)).length,
   dot:s.briefs.filter(q=>q.status==='answered'&&(q.answeredSeq||q.seq)>(read.dot||0)).length}
 const label=w(route)
 const nav=(k,mobile=false)=>{
   const Icon=logos[k]||Ellipsis,title=external[k]||w(k),link=external[k]
   return <button type="button" key={k} className={'nav-item n-'+k} aria-current={k===route?'page':undefined} data-nav={k} aria-label={title} title={title}
     onContextMenu={e=>{if(!link){e.preventDefault();show('commands')}}}
     onClick={()=>link?launch(k):k==='more'?show('more'):go(k)}>
     {k==='dot'?<Face size={mobile?30:31} joy={joy} lit/>:<span className="nav-symbol"><Icon size={mobile?22:19}/></span>}
     <span className="nav-label">{title}</span>
     {!!counts[k]&&<span className="nav-count">{counts[k]}</span>}
   </button>
 }
 const dotChannel=useDotChannel(state.suite&&visible&&dot,s.me.id,s.briefs)
 const dotCount=useInboxCount(s,visible&&dot)
 const reading=useFocusRun(s.suite?{seq:s.seq,user:s.me}:undefined,
   visible&&dot&&document.documentElement.dataset.bosSeat==='office',read=>{
     if(read.account.seq>s.seq&&!pending.current)void refresh(false,false).catch(()=>connection('trying'))
     priorities.current?.refresh()
   })
 const ui={s,t,summary,journal,showActivity,hideActivity,canPreview,w,l,go,full,visible,reading,dotChannel,dotCount,workError,workLoading:!work&&!workError,embedded,show,close,mark,read,since:session.current,busy,status,focusMode,focus,copy,save,notifyError,notice,problem,testSound:chime,changeRoom,composer,context,toggleContext,text,setText,prepare,loadMore,launch,joy,refresh}
 return <Desk.Provider value={ui}>
  <div className="desk" data-embedded={embedded} data-paused={!visible} data-route={route} data-compact={!!s.prefs.compact} data-motion={s.prefs.motion!==false} data-focus={focusMode} data-contrast={!!s.prefs.contrast} data-slim={mini}>
   <aside className="side">
    <div className="brand">
     <button type="button" className="open-brand" data-office="suite" aria-label="bOS Core" title={company+' · bOS Core'} onClick={()=>full('suite')}>
       <i aria-hidden>{[...company][0]?.toLocaleUpperCase()}</i>
       <span className="grow"><b dir="auto">{company}</b><small dir="ltr">bOS Cloud · {workspaceVersion}</small></span>
     </button>
     <IconButton label={w('hide')} onClick={()=>collapse(true)}><PanelLeft size={17}/></IconButton>
    </div>
     <WorkspacePortal locale={l} pilot={<Face size={31} joy={joy} lit/>} count={counts.dot}
       current={dot?'dot':undefined} dot={()=>go('dot')} cloud={()=>full('space')}/>
    <nav>
     <h4>{t('Робота','Work','Работа','עבודה')}</h4>
     <button type="button" className="nav-item" data-office="day" aria-label={w('session')} title={w('session')} onClick={()=>full('day')}>
       <span className="nav-symbol"><House size={18}/></span><span className="nav-label">{w('session')}</span>
     </button>
     {['chat','tasks','costs'].map(k=>{
       const Icon=logos[k]
       return <button key={k} type="button" className="nav-item" data-office={k} aria-label={w(k)} title={w(k)} onClick={()=>full(k)}>
         <span className="nav-symbol"><Icon size={18}/></span><span className="nav-label">{w(k)}</span>
         {!!counts[k]&&<span className="nav-count">{counts[k]}</span>}
       </button>
     })}
     {nav('team')}
     {(handlesTraffic(s.me.role))&&<><h4>{w('apps')}</h4>{Object.keys(external).map(k=>nav(k))}</>}
    </nav>
    <button className="my-account" onClick={()=>show('settings')} title={w('settings')} aria-label={w('profile')}><Avatar m={s.me} size={36}/><span className="grow"><b dir="auto">{s.me.name}</b><small>{w(s.me.role)}{work&&!workError&&<> · {w('level')} {levelFor(s.xp).level}</>}</small></span><Settings size={18}/></button>
   </aside>
   <main className="desk-body">
    <header className="top">
     {mini&&<IconButton label={w('open')} className="expand-nav" onClick={()=>collapse(false)}><PanelLeft/></IconButton>}
     <button className="mobile-me" aria-label={w('profile')} onClick={()=>show('settings')}><Avatar m={s.me} size={31}/></button>
     <div className="top-name"><h1>{label}</h1>{dot&&<span><Lock size={13}/>{w('private')}</span>}</div>
     <div className="spacer"/>
     {media&&<button type="button" className="icon" data-office="suite" aria-label="bOS Core" onClick={()=>full('suite')}><Boxes size={19}/></button>}
     {media&&(handlesTraffic(s.me.role))&&<div className="app-pair">{Object.keys(external).map(k=>nav(k,true))}</div>}
     <button className="search" aria-label={w('search')} onClick={()=>show('search')}><Search size={17}/><span>{w('search')}</span><kbd>⌘ K</kbd></button>
     <Upgrade lang={l} available={available} blocked={!!modal||busy||Object.values(drafts).some(Boolean)} embedded={embedded}/>
     <IconButton label={w(status)} className={'sync '+status} onClick={async()=>{try{await refresh(true);priorities.current?.refresh();notice(w('ready'))}catch{notice(w('trying'))}}}>{status==='ready'?<CheckCheck size={18}/>:<WifiOff size={19}/>}</IconButton>
     {dot&&<IconButton label={w(focusMode?'endFocus':'startFocus')} className="focus" onClick={()=>focus(x=>!x)}>{focusMode?<Minimize2/>:<Focus size={18}/>}</IconButton>}
     <IconButton label={w('new')} className="create" onClick={()=>show('commands')}><Plus size={20}/></IconButton>
    </header>
    {status==='trying'&&<div className="offline" role="status">{w('trying')}</div>}
    <div className="view">
     {dot?<Conversation/>:<Team/>}
     {visible&&canPreview&&dot&&<Today/>}
    </div>
    {!dot&&!media&&<button className="floating" aria-label="Dot" title="Dot · ⌘ J" onClick={()=>go('dot')}><Face size={55} joy={joy} lit/></button>}
   </main>
   <nav className="bottom">{['dot','chat','tasks','costs','more'].map(k=>nav(k,true))}</nav>
   {modal&&<Overlay key={modal.token} modal={modal}/>}
   {toast&&<div role="status" className="toast">{toast}</div>}
  </div>
 </Desk.Provider>
}
class Guard extends Component{
 state={broken:false}
 static getDerivedStateFromError(){return {broken:true}}
 render(){
   if(!this.state.broken)return this.props.children
   return <main className="gate"><section className="welcome"><h1>{company}</h1><button className="cta" onClick={()=>location.reload()}>{labels(language())('retry')}</button></section></main>
 }
}
export function run(data,root){createRoot(root).render(<Guard><Workspace data={data}/></Guard>)}
