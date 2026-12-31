import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import type {RefObject} from 'react'
import {ChevronsUp,Sparkles} from 'lucide-react'
import {audioAvailable,calling} from '../../feedback'
import {words} from '../../../../lib/journey'
import {earned} from '../earned'
import {mixer,type Sound} from './acoustics'
import {levelFor} from '../../../../lib/astra'
import {useI18n} from '../../../i18n'

// The standalone cloud scene deliberately has no device store. Sound is an
// opt-in for this visit only. Respect the same call guard as the office.
export function useRoomSound(owner?:string){
  const [on,set]=useState(false),[unavailable,fail]=useState(false)
  const audio=useRef<AudioContext|null>(null),last=useRef(-1000)
  const effects=useRef<ReturnType<typeof mixer>|undefined>(undefined)
  const [volume,setVolume]=useState(37)
  const change=(value:number)=>{effects.current?.volume(value);setVolume(value)}
  const stop=useCallback(()=>{
    const sound=audio.current
    effects.current?.quiet();effects.current=undefined
    audio.current=null;last.current=-1000
    if(sound)void sound.close().catch(()=>{})
  },[])
  useEffect(()=>{
    set(false);fail(false)
    return stop
  },[owner,stop])
  useEffect(()=>{
    if(!on)return
    const silent=()=>{if(document.hidden||calling())effects.current?.quiet()}
    const calls=new MutationObserver(silent)
    calls.observe(document.body,{childList:true,subtree:true})
    document.addEventListener('visibilitychange',silent)
    return ()=>{document.removeEventListener('visibilitychange',silent);calls.disconnect()}
  },[on])
  const cue=useCallback((name:Sound,pan=0)=>{
    const a=audio.current
    if(!a||a.state!=='running'||document.hidden||calling())return
    const t=performance.now()
    const important=name==='rank'||name==='award'||name==='unlock'||name==='warn'
    if(!important&&t-last.current<69)return
    last.current=t+(important?216:0)
    try{
      if(important)effects.current?.quiet()
      effects.current?.play(name,pan)
    }catch{stop();set(false);fail(true)}
  },[stop])
  async function toggle(){
    if(audio.current){stop();set(false);return}
    if(document.hidden||calling())return
    let a:AudioContext|undefined
    try{
      a=new AudioContext({latencyHint:'interactive'})
      audio.current=a
      if(a.state!=='running')await Promise.race([a.resume(),new Promise(resolve=>window.setTimeout(resolve,950))])
      if(a!==audio.current)return
      if(a.state!=='running')throw Error()
      effects.current=mixer(a,volume)
      set(true);fail(false);cue('engage')
    }catch{if(a===audio.current||!a){stop();set(false);fail(true)}}
  }
  return {on,cue,toggle,volume,change,available:audioAvailable()&&!unavailable}
}

// Only the difference between two snapshots of the same active profile is
// rewardable. Replays, an initial download and reconnects never issue XP.
export function Milestone({xp,sound,playing,inApp,motion,direction,slot}:{
  slot:RefObject<HTMLDivElement|null>
  xp:number;sound:ReturnType<typeof useRoomSound>;playing:boolean;inApp:boolean;motion:boolean;direction:string
}){
  const w=words(useI18n().locale)
  const baseline=useRef(xp)
  const [award,reveal]=useState<{xp:number;level?:number;host:HTMLDivElement|null}>()
  useLayoutEffect(()=>{
    const from=baseline.current
    baseline.current=xp
    const gain=earned(from,xp,!playing&&!document.hidden)
    if(gain===null){reveal(undefined);return}
    if(!gain)return
    // A native dialog sits in the browser's top layer. Choose its port
    // once, so leaving the thread never replays an earned animation.
    reveal({...gain,host:slot.current})
    sound.cue(gain.level?'rank':'award')
  },[xp,playing,sound.cue,slot])
  useEffect(()=>{
    if(!award)return
    const timer=window.setTimeout(()=>reveal(undefined),3500)
    return ()=>window.clearTimeout(timer)
  },[award])
  useEffect(()=>{
    const silence=()=>{if(document.hidden)reveal(undefined)}
    document.addEventListener('visibilitychange',silence)
    return ()=>document.removeEventListener('visibilitychange',silence)
  },[])
  if(!award||playing)return null
  const {level,percent,left}=levelFor(xp)
  const name=w('Рівень','Уровень','Level','רמה')
  const badge=<div key={xp} dir={direction} className="orbit-award" data-application={inApp||undefined}
    data-motion={motion||undefined} data-rank={award.level} role="status" aria-atomic="true">
    <i aria-hidden="true">
      <svg viewBox="0 0 42 42" className="orbit-arc"><circle cx="21" cy="21" r="19"/><circle cx="21" cy="21" r="19"
        pathLength="100" strokeDasharray={percent+' 100'}/></svg>
      {award.level?<ChevronsUp/>:<Sparkles/>}
      {motion&&award.level&&<svg className="orbit-crown" viewBox="-50 -50 100 100">
        {Array.from({length:7},(_,i)=><g key={i} transform={'rotate('+((180+i*30)*(direction==='rtl'?-1:1))+')'}>
          <path d="M0 -7 Q.5 -1 4 0 Q.5 1 0 7 Q-.5 1 -4 0 Q-.5 -1 0 -7" style={{animationDelay:.14+(i*7%10)*.027+'s'}}/>
        </g>)}
      </svg>}
    </i>
    <div><strong>{name} {level}<bdi dir="ltr">+{award.xp} XP</bdi></strong>
      <small>{w('Ще','Ещё','Only','עוד')} <bdi dir="ltr">{left} XP</bdi>{' '}
        {w('до рівня','до уровня','to level','לרמה')} {level+1}</small></div>
  </div>
  return award.host?createPortal(badge,award.host):badge
}
