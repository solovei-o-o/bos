'use client'
import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from 'react'
import {z} from 'zod'
import {CheckCircle2,Info,TriangleAlert,X} from 'lucide-react'
import {alertTopics} from '../../lib/team-alerts'
import {useSettings} from '../display/device-store'
import {ui} from '../i18n/interface'

const device=z.object({
  motion:z.boolean(),sound:z.boolean(),volume:z.number().int().min(1).max(100),haptic:z.boolean(),
  banner:z.boolean(),system:z.boolean(),push:z.boolean().default(false),topics:z.array(z.enum(alertTopics)).max(alertTopics.length),
  quietUntil:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
})
export type Device=z.infer<typeof device>
const defaults:Device={motion:true,sound:false,volume:35,haptic:false,banner:true,system:false,push:false,topics:[...alertTopics],quietUntil:0}
const get=(value:string|null)=>{
  try{return device.parse(JSON.parse(value||'null'))}
  catch{return defaults}
}
type Cue='menu'|'tap'|'sent'|'done'|'saved'|'incoming'|'error'
// Frequencies, offset and duration in seconds. A short attack and a smooth
// release avoid discontinuities when the user switches quickly between actions.
const tones:Record<Cue,[number,number,number][]>={
  menu:[[659,0,.058]],tap:[[523,0,.045]],sent:[[523,0,.08],[784,.04,.11]],
  done:[[523,0,.15],[659,.06,.16],[784,.12,.25]],saved:[[659,0,.1],[880,.065,.16]],
  incoming:[[784,0,.19],[1046,.12,.27]],error:[[330,0,.13],[247,.085,.18]],
}
const vibration:Record<Cue,VibratePattern>={menu:13,tap:8,sent:10,done:[12,40,18],saved:16,incoming:[14,50,14],error:[24,45,24]}
export const audioAvailable=()=>typeof window!=='undefined'&&typeof window.AudioContext==='function'
export const hapticAvailable=()=>typeof navigator!=='undefined'&&typeof navigator.vibrate==='function'
export function quiet(d:Device){return d.quietUntil>Date.now()}
export const calling=()=>!!document.querySelector('.cd-signal')

export function playTone(sound:AudioContext,cue:Cue,volume:number){
  for(const [frequency,delay,length] of tones[cue]){
    const osc=sound.createOscillator(),gain=sound.createGain()
    const at=sound.currentTime+delay
    osc.type='sine'
    osc.frequency.setValueAtTime(frequency,at)
    gain.gain.setValueAtTime(.00001,at)
    gain.gain.linearRampToValueAtTime(.12*(Math.max(1,Math.min(100,volume))/100)**1.35,at+.009)
    gain.gain.exponentialRampToValueAtTime(.00001,at+length)
    osc.connect(gain).connect(sound.destination)
    osc.onended=()=>{osc.disconnect();gain.disconnect()}
    osc.start(at)
    osc.stop(at+length+.01)
  }
}
type FeedbackValue={
  device:Device
  change:(patch:Partial<Device>)=>void
  cue:(cue:Cue)=>void
  sample:(item:'sound'|'haptic',volume?:number)=>Promise<boolean>
  notify:(text:string,cue?:Cue)=>void
  reward:(text:string)=>void
  stored:boolean
}
const FeedbackContext=createContext<FeedbackValue>({
  device:defaults,change:()=>{},cue:()=>{},sample:async()=>false,notify:()=>{},reward:()=>{},stored:true,
})
export const useFeedback=()=>useContext(FeedbackContext)
type Note={text:string;cue:Cue;reward?:string}
const Notes=createContext<{note?:Note;clear:()=>void}>({clear:()=>{}})
export function Notices(){
  const {note,clear}=useContext(Notes)
  const Icon=note?.cue==='error'?TriangleAlert:note?.cue==='tap'?Info:CheckCircle2
  return <div className="yf-notice" aria-live="polite" aria-atomic="true">{note&&<div data-cue={note.cue}>
    <Icon size={17}/><div><span>{note.text}</span>{note.reward&&<small className="ax-earned">{note.reward}</small>}</div>
    <button type="button" aria-label={ui('Приховати сповіщення')} onClick={clear}><X size={16}/></button>
  </div>}</div>
}

export function DeviceFeedback({children}:{children:ReactNode}){
  const settings=useSettings()
  const [prefs,save]=useState(()=>get(settings.get('feedback')))
  const latest=useRef(prefs)
  const [stored,setStored]=useState(true)
  const [note,setNote]=useState<Note>()
  const sound=useRef<AudioContext|null>(null),last=useRef(-1000)
  const change=useCallback((patch:Partial<Device>)=>{
    const next={...latest.current,...patch}
    latest.current=next
    save(next)
    void settings.save('feedback',JSON.stringify(next)).then(ok=>{if(next===latest.current)setStored(ok)})
  },[settings])
  useEffect(()=>settings.watch('feedback',()=>{
    latest.current=get(settings.get('feedback'))
    save(latest.current)
  }),[settings])
  useEffect(()=>{
    if(!note)return
    const timer=setTimeout(()=>setNote(undefined),3500)
    return ()=>clearTimeout(timer)
  },[note])
  useEffect(()=>{
    if(!prefs.quietUntil)return
    const timeout=setTimeout(()=>change({quietUntil:0}),Math.min(2147483647,Math.max(0,prefs.quietUntil-Date.now())))
    return ()=>clearTimeout(timeout)
  },[prefs.quietUntil,change])

  const prepare=useCallback(()=>{
    if(!audioAvailable())return null
    if(!sound.current||sound.current.state==='closed')sound.current=new AudioContext({latencyHint:'interactive'})
    return sound.current
  },[])
  useEffect(()=>{
    if(!prefs.sound||quiet(prefs))return
    function unlock(){
      if(calling())return
      try{
        const audio=prepare()
        if(audio&&audio.state==='suspended')void audio.resume().catch(()=>{})
      }catch{/* A browser can decline audio. Visual feedback still works. */}
    }
    window.addEventListener('pointerdown',unlock,true)
    window.addEventListener('keydown',unlock,true)
    return ()=>{window.removeEventListener('pointerdown',unlock,true);window.removeEventListener('keydown',unlock,true)}
  },[prepare,prefs])
  useEffect(()=>()=>{if(sound.current){void sound.current.close().catch(()=>{});sound.current=null}},[])

  const sample=useCallback(async(kind:'sound'|'haptic',volume=prefs.volume)=>{
    if(document.hidden||calling())return false
    try{
      if(kind==='haptic')return hapticAvailable()&&navigator.vibrate(vibration.done)
      const audio=prepare()
      if(!audio)return false
      if(audio.state!=='running')await Promise.race([audio.resume(),new Promise(resolve=>setTimeout(resolve,900))])
      if(audio.state!=='running')return false
      playTone(audio,'done',volume)
      return true
    }catch{return false}
  },[prefs.volume,prepare])
  const cue=useCallback((value:Cue)=>{
    if((!prefs.sound&&!prefs.haptic)||quiet(prefs)||document.hidden||calling())return
    const tick=performance.now()
    if(tick-last.current<70&&['menu','tap','incoming'].includes(value))return
    last.current=tick
    try{
      if(prefs.haptic&&hapticAvailable())navigator.vibrate(vibration[value])
    }catch{/* Haptics are optional. */}
    if(prefs.sound&&sound.current?.state==='running'){
      try{playTone(sound.current,value,prefs.volume)}catch{/* Never interrupt the action. */}
    }
  },[prefs])
  const acknowledged=useRef(-3000)
  const notify=useCallback((text:string,value:Cue='saved')=>{
    if(value==='done')acknowledged.current=performance.now()
    setNote({text,cue:value});cue(value)
  },[cue])
  const reward=useCallback((text:string)=>{
    const combine=performance.now()-acknowledged.current<2200
    setNote(prev=>prev?.cue==='error'?prev:combine&&prev?.cue==='done'?{...prev,reward:text}:{text,cue:'done'})
    if(!combine)cue('done')
  },[cue])
  const ctx=useMemo(()=>({device:prefs,change,cue,notify,reward,sample,stored}),[prefs,change,cue,notify,reward,sample,stored])
  return <FeedbackContext.Provider value={ctx}><Notes.Provider value={{note,clear:()=>setNote(undefined)}}>{children}</Notes.Provider></FeedbackContext.Provider>
}

export function useCopyText(){
  const {notify}=useFeedback()
  return async(text:string,afterCopy?:()=>void)=>{
    try{await navigator.clipboard.writeText(text);afterCopy?.();notify(ui('Скопійовано'))}
    catch{notify(ui('Браузер не дозволив копіювання.'),'error')}
  }
}
