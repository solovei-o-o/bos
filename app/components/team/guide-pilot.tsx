'use client'
import {useEffect,useState,type ReactNode} from 'react'
import {Heart,Sparkles} from 'lucide-react'
import {type Guide} from '../../lib/guide'
import {dayOffset} from '../../lib/team'
import {hoursText} from '../../lib/workday'
import {useAstra} from './companion'
import {useFeedback} from './feedback'
import {useGuide} from './guide-context'
import {Pilot} from './pilot'
import {t} from './astra-text'
import {dateText} from './tools'

export function Together({g}:{g:Guide}){
  const {together,next}=g.rhythm
  return <small className="ag-together" data-open={together}>
    <span><i/>{t(together?'gdTogether':'gdLater')}</span>
    {next?<span>{!together&&t('gdNextHours')+' · '}{next.offset?dateText(dayOffset(g.day,next.offset))+' · ':''}
      <bdi dir="ltr">{hoursText(next.range)}</bdi> · {t('kyivTime')}</span>:t('gdNoHours')}
  </small>
}

export function Buddy({g,sad=false,joy=false,children}:{g:Guide;sad?:boolean;joy?:boolean;children?:ReactNode}){
  const {query:{data}}=useAstra()
  const {celebrate}=useGuide()
  const {cue}=useFeedback()
  const [touch,tap]=useState(0)
  const [hope,lift]=useState(false)
  useEffect(()=>{
    if(!touch)return
    const end=window.setTimeout(()=>tap(0),2300)
    return ()=>window.clearTimeout(end)
  },[touch])
  useEffect(()=>{
    const end=window.setTimeout(()=>lift(sad),sad?4300:0)
    return ()=>window.clearTimeout(end)
  },[sad])
  const happy=!!touch||celebrate||joy
  return <div className="ag-buddy" data-celebrate={happy} data-low={sad&&!happy}>
    {data&&<button className="ag-friend" type="button" onClick={()=>{tap(n=>n+1);cue('done')}}
      aria-label={t('gdPet')+' · '+data.pilot.name} title={t('gdPet')}>
      <Pilot pilot={data.pilot} badge={data.badge} level={data.progress.level} alive joy={happy} sad={sad&&!hope}/>
      <span className="ag-heart"><Heart size={13} fill="currentColor"/></span>
      {happy&&<><Sparkles className="ag-star" size={19}/><Sparkles className="ag-star" size={15}/></>}
    </button>}
    <div className="ag-bubble" aria-live="polite" aria-atomic="true">
      <b><bdi>{g.pilotName}</bdi></b>
      <div>{touch?t('gdPetReply'):celebrate?t('gdDance'):children}</div>
    </div>
  </div>
}

export function greet(g:Guide,text:string){
  return <>{g.preferences.alias&&<><bdi>{g.preferences.alias}</bdi> · </>}{text}</>
}
export const stageLabel=(g:Guide)=>t(({
  welcome:'gdMeet',updates:'gdNews',impact:'gdImpact',plan:'gdPlan',preview:'gdPreview',live:'gdPlan',
} as const)[g.state.stage])
export function Path({g}:{g:Guide}){
  const stage=g.state.stage
  const index=stage==='updates'?0:stage==='impact'?1:2
  return <ol className="ag-path">{(['gdNews','gdImpact','gdPlan'] as const).map((key,i)=>
    <li key={key} aria-current={index===i?'step':undefined} data-done={index>i}><span>{index>i?'✓':i+1}</span>{t(key)}</li>)}</ol>
}
