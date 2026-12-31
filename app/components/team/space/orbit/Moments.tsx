import {useLayoutEffect,useState,type KeyboardEvent} from 'react'
import {Radio,RotateCcw} from 'lucide-react'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import {phaseNames,type Frame} from '../Signal'
import {PhaseIcon} from './OrbitControls'

// Use only the already verified per-thread trail. Never store another copy of
// the history or forward a preview to the adapter, queue, sound bus or journal.
export function useMoments(source:Frame[]|undefined,enabled:boolean){
  const [picked,select]=useState<{at:number;latest:number}>()
  const frames=enabled&&source&&source.length>1?source:undefined
  const head=frames?.at(-1)
  const preview=picked&&head?.at===picked.latest?frames?.find(f=>f.at===picked.at):undefined
  function seek(frame?:Frame){
    select(frame&&head&&frame.at!==head.at?{at:frame.at,latest:head.at}:undefined)
  }
  useLayoutEffect(()=>{
    if(!picked)return
    if(!preview){select(undefined);return}
    const clear=()=>select(undefined)
    document.addEventListener('visibilitychange',clear)
    const timer=window.setTimeout(clear,9000)
    return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',clear)}
  },[picked,preview])
  return {frames,preview,seek}
}

export function Moments({moments}:{moments:ReturnType<typeof useMoments>}){
  const {locale}=useI18n()
  const w=words(locale),phases=phaseNames(w)
  const {frames,preview,seek}=moments
  if(!frames)return null
  const live=w('Наживо','В эфире','Live','עכשיו')
  const replay=w('Повтор','Повтор','Replay','ניגון חוזר')
  const title=w('Етапи цього треду','Этапы этого треда','Steps in this thread','שלבי השרשור')
  const clock=new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
  const selected=preview??frames[frames.length-1]
  function key(e:KeyboardEvent<HTMLElement>){
    if(!frames||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return
    const index=frames.indexOf(selected)
    const target=e.key==='Home'?0:e.key==='End'||e.key==='Escape'?frames.length-1:
      e.key==='ArrowLeft'?Math.max(0,index-1):e.key==='ArrowRight'?Math.min(frames.length-1,index+1):-1
    if(target<0)return
    e.preventDefault();e.stopPropagation()
    seek(frames[target])
    e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-moment]')[target]?.focus({preventScroll:true})
  }
  return <section className="orbit-moments" aria-label={title} onKeyDown={key} data-readback={!!preview}>
    <div className="om-ticks" dir="ltr">
      {frames.map(f=>{
        const text=clock.format(f.at)+' · '+phases[f.phase]
        const current=f===selected
        return <button type="button" key={f.at} data-moment={f.phase} aria-label={text} title={text}
          onClick={()=>seek(f)} aria-pressed={current} tabIndex={current?0:-1}><PhaseIcon phase={f.phase}/></button>
      })}
    </div>
    <div className="om-caption">
      {preview&&<span><RotateCcw/>{replay}</span>}
      <time dir="ltr">{clock.format(selected.at)}</time>
      <bdi>{phases[selected.phase]}</bdi>
      {preview?<button type="button" data-return onClick={()=>seek()}><Radio/>{live}</button>:<i><Radio/>{live}</i>}
    </div>
  </section>
}
