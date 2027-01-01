import {useEffect,useState} from 'react'
import {CheckCheck,ChevronRight,Clock3,Monitor} from 'lucide-react'
import {words} from '../../../lib/journey'
import type {Check} from '../../../lib/work-pulse'
import {phaseNames} from './Signal'
import type {Pulse} from './Thread'
import {useI18n} from '../../i18n'

// These are two independent receipts. A desktop phase is never a recorded
// team action. A plugin read is account-scoped, not proof of chat delivery.
export function ThreadLine({pulse,check,clock,asOf,onPeriod}:{
  pulse?:Pulse;check?:Check;clock:(at:number)=>string;asOf?:number;onPeriod:(value:Check['minutes'])=>void
}){
  const w=words(useI18n().locale),names=phaseNames(w)
  const [expired,expire]=useState(0)
  const checkedAt=check?.at
  useEffect(()=>{
    if(checkedAt===undefined||!asOf)return
    const id=window.setTimeout(()=>expire(checkedAt),Math.max(0,90000-(asOf-checkedAt)))
    return ()=>window.clearTimeout(id)
  },[checkedAt,asOf])
  const receipt=check&&check.at!==expired?check:undefined
  if(!pulse&&!receipt)return null
  const frames=pulse?.frames?.slice(receipt?-1:-3)??[]
  const minutes=receipt?.minutes
  const period=minutes===15?w('15 хв','15 мин','15m','15 דק׳'):minutes?minutes/60+w(' год',' ч','h',' שע׳'):''
  const source=receipt?.source==='codex'?'Codex':'ChatGPT'
  const title=w('Поточний тред','Текущий тред','Current thread','השרשור הנוכחי')
  const heard=receipt&&[source,w('Зведення прочитано','Сводка получена','Report read','סיכום נקרא'),clock(receipt.at),
    period,w('Події','События','Events','אירועים')+' '+receipt.total,
    w('Учасники','Участники','People','משתתפים')+' '+receipt.participants].join(' · ')
  return <div className="cw-sync-line" data-thread-view={pulse?'attached':'workspace'}>
    {pulse&&<div className="cw-sync-trail" aria-label={title} role="group">
      <b title={title}><Monitor aria-hidden="true"/>Codex</b>
      {frames.length?frames.map((f,i)=><span key={f.at} data-stage={f.phase} aria-current={i===frames.length-1?'step':undefined}>
        {i!==0&&<ChevronRight aria-hidden="true"/>}<time dir="ltr">{clock(f.at)}</time><span>{names[f.phase]}</span>
      </span>):<span data-stage={pulse.phase}><Clock3 aria-hidden="true"/><span>{names[pulse.phase]}</span></span>}
    </div>}
    {receipt&&<button type="button" className="cw-read-check" title={heard} aria-label={heard}
      data-read={receipt.source} onClick={()=>onPeriod(receipt.minutes)}>
      <CheckCheck aria-hidden="true"/><bdi>{source}</bdi>
      <time dir="ltr">{clock(receipt.at)}</time>
      <bdi>{period} · {w('Події','События','Events','אירועים')} {receipt.total}</bdi>
    </button>}
  </div>
}
