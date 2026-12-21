import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {levelFor} from '../lib/astra'
import {Boxes,ChevronRight,History,Maximize2,Plus,CheckCircle2} from 'lucide-react'
import {Face,Row,Avatar,useDesk,sum,Timeline,day,today,IconButton,external,useMedia} from './shared'
const places=['dot','tasks','costs','chat','team','aio','adspower']
const shapes=['agent','tasks','ledger','notes','team','traffic','links']
const tone={owner:'#c2adff',buyer:'#91d8ff',finance:'#83f1c8',assistant:'#ffbb8d'}
function locationFor(e){
 if(!e)return 0
 if(e.action==='launch')return e.detail==='aio'?5:6
 if(['join','issue','cancelInvite','revoke','enroll'].includes(e.action))return 4
 if(['message','react','pin','remove','edit'].includes(e.action))return 3
 if(['cost','approve','budget','reject','check','withdraw','settle'].includes(e.action))return 2
 return 1
}
function Scene(){
 const {s,w,t,show,go,changeRoom,launch}=useDesk()
 const host=useRef(null),stage=useRef(null),events=s.events
 const [broken,fail]=useState(false),[on,ready]=useState(false)
 const crew=s.people.filter(m=>m.active)
 const callbacks=useRef({})
 const reduced=useMedia('(prefers-reduced-motion: reduce)')
 const motion=s.prefs.motion??!reduced
 function choose(i){
   const k=places[i]
   if(external[k])launch(k);else go(k)
 }
 callbacks.current={choose,partner:i=>{const p=crew[i];if(p?.id===s.me.id)go('dot');else if(p)changeRoom(p.id)},go,show}
 const current=locationFor(events.find(e=>e.actor===s.me.id))
 useLayoutEffect(()=>{
   let stop=false
   fail(false);ready(false)
   import('__STAGE__').then(({mount})=>{
     if(stop||!host.current)return
     const gpu=mount({host:host.current,shapes,scene:'workspace',focus:current,move:motion,
       pick:i=>callbacks.current.choose(i),talk:()=>callbacks.current.go('dot'),
       menu:i=>callbacks.current.choose(i),partner:i=>callbacks.current.partner(i),
       broken:()=>{if(!stop)fail(true)},ready:()=>{}})
     stage.current=gpu
     gpu.control('home')
     ready(true)
   }).catch(()=>{if(!stop)fail(true)})
   return ()=>{stop=true;stage.current?.release();stage.current=null}
 },[])
 useEffect(()=>{
   if(!stage.current||broken)return
   const gpu=stage.current
   gpu.motion(motion)
   gpu.mission({skin:s.look?.skin??s.prefs.skin,color:s.look?.color??s.prefs.color,level:levelFor(s.xp).level,xp:s.xp,signals:[],focus:false})
   gpu.select(current)
   gpu.crew(crew.map(m=>{
     const history=events.filter(e=>e.actor===m.id)
     return {slot:locationFor(history[0]),color:tone[m.role],active:!!history[0]&&Date.now()-history[0].at<120000,
       highlight:m.id===s.me.id,send:[]}
   }))
   gpu.progress(1)
 },[on,broken,motion,s.seq,current,s.xp,s.look?.skin,s.look?.color,s.prefs.skin,s.prefs.color])
 return <div className={'scene mini'+(broken?' alternative':'')}>
    <div className="floor" ref={host} aria-hidden="true">
      {(!on||broken)&&<div className="scene-rest"><Face size={68} lit/></div>}
    </div>
    <button className="zoom-cover" aria-label={w('space')} onClick={()=>go('space')}><Maximize2 size={17}/></button>
 </div>
}
export function Today(){
 const {s,w,t,l,show,go}=useDesk()
 const list=sum(s),members=s.people.filter(p=>p.active)
 const stamp=new Intl.DateTimeFormat(l,{weekday:'short',day:'numeric',month:'short'}).format(new Date())
 return <aside className="today scroller">
   <div className="line"><h3><button className="open-day" onClick={()=>show('daily')}>{w('session')}<ChevronRight size={17}/></button></h3><span className="minor">{stamp}</span></div>
   <div className="peek"><Scene/>
    <button className="office-caption" onClick={()=>go('space')}><Boxes size={16}/>{w('space')}</button>
    <button aria-label={w('team')} className="office-team" onClick={()=>go('team')}>{members.map(m=><Avatar key={m.id} m={m} size={26}/>)}</button>
   </div>
   <section><div className="line"><h4>{w('needs')} · {list.length}</h4><IconButton label={w('new')} onClick={()=>show('commands')}><Plus size={18}/></IconButton></div>
    {!list.length?<p className="clear"><CheckCircle2 size={18}/>{t('Немає термінових дій','You’re all caught up','Срочных действий нет','אין פעולות דחופות')}</p>:
      list.slice(0,4).map(x=><Row key={x.id} small item={x}/>)}
   </section>
   <section><div className="line"><h4>{w('activity')}</h4><IconButton label={w('timeline')} onClick={()=>go('team')}><History size={17}/></IconButton></div>
    <Timeline events={s.events.slice(0,4)}/>
   </section>
 </aside>
}
