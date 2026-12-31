'use client'
import {useState} from 'react'
import {ArrowUpRight,ChartNoAxesCombined,ChevronDown,Info,PhoneCall,Pin,PinOff,Sparkles,X} from 'lucide-react'
import type {LeadUpdate,Business} from '../../server/team/leads'
import {assistantPath} from '../../lib/assistant'
import {dateText,openLink,State,useLoad} from './tools'
import type {PilotUI} from './journey'
import {t} from './astra-text'

export function Intake({ctx,r,hypothesis,close}:{ctx:PilotUI;r:LeadUpdate;hypothesis?:string;close?:()=>void}){
  const {s,busy,run}=ctx,{days,today:d,delta}=r
  const [more,expand]=useState(false)
  const peak=Math.max(...days.map(v=>v.total),1)
  const widget=r.business==='garage'?'leads':'adu'
  const pinned=s.board.visible.includes(widget)
  const title=t(pinned?'homeUnpin':'homePin')
  const status=[
    [t('leadNa')+' · NA',d.na,'na'],[t('leadCallback'),d.callback,'callback'],[t('leadConfirmed'),d.confirmed,'confirmed'],
    [t('leadNew'),d.fresh,'new'],[t('leadContact'),d.contacting,'contacting'],[t('leadRejected'),d.rejected,'rejected'],
    ...(d.other?[[t('leadOther'),d.other,'other']]:[]),
  ] as const
  function pin(){
    const rest=s.board.visible.filter(k=>k!==widget)
    void run({action:'dashboard',widgets:pinned?rest:[widget,...rest]})
  }
  return <section className="ym-intake" data-business={r.business} aria-label={t('newIntake')}>
    <header className="ym-between">
      <h2>{t('newIntake')} <bdi>{r.business==='garage'?'Group A':'Group B'}</bdi></h2>
      <div className="ym-row">
        <button className="ym-icon" type="button" disabled={busy} aria-pressed={pinned} aria-label={title} title={title} onClick={pin}>
          {pinned?<PinOff size={15}/>:<Pin size={15}/>}</button>
        {close&&<button type="button" className="ym-icon" aria-label={t('leadReturn')} title={t('leadReturn')} onClick={close}><X size={16}/></button>}
      </div>
    </header>
    <div className="ym-intake-range"><span><bdi>{dateText(d.day)} · {r.time} Kyiv</bdi>{r.sources&&' · '+t('garageSources')}</span>
      <details><summary aria-label={t('dailyCutoff')}><Info size={14}/></summary><p>{t('dailyCutoff')}</p></details>
    </div>
    <div className="ym-intake-data">
      <div><strong>{d.total}</strong><small data-trend={Math.sign(delta)}>
        <bdi dir="ltr">{delta>0?'+':''}{delta}</bdi> {t('vsYesterday')}</small></div>
      <div>
        <div className="ym-spark" dir="ltr" role="img" aria-label={t('leadDays')+' · '+days.slice().reverse().map(v=>v.day+' '+v.total).join(', ')}>
          {days.slice().reverse().map((day,i)=><div key={day.day} data-now={i===days.length-1} title={day.day+' · '+day.total}>
            <small>{day.total}</small><i style={{height:Math.max(3,day.total/peak*66)+'%'}}/><small>{day.day.slice(-2)}</small></div>)}
        </div>
        <small>{t('meanIntake')} · <bdi>{r.expected}</bdi></small>
      </div>
    </div>
    <div className="ym-intake-status">{status.slice(0,more?status.length:3).map(([name,n,id])=><span key={id} data-status={id}>
      <small>{name}</small><bdi>{n}</bdi></span>)}</div>
    <button type="button" className="ym-link" aria-expanded={more} onClick={()=>expand(!more)}>{t('leadMore')}<ChevronDown size={14}/></button>
    {hypothesis&&<div className="ym-intake-why"><b>{t('leadHypothesis')}</b><p>{hypothesis}</p></div>}
    <div className="ym-intake-buttons">
      {r.studio&&<button type="button" className="ym-btn ym-primary" data-develop onClick={()=>openLink('/crm?view=studio&project='+r.business)}>
        <Sparkles size={15}/>{t('leadStudio')}</button>}
      {r.actions.callbacks&&<a className="ym-btn" href={r.actions.callbacks}><PhoneCall size={15}/>{t('leadCallback')}{d.due>0&&' · '+d.due}</a>}
      {r.actions.compare&&<a className="ym-btn" href={r.actions.compare}><ChartNoAxesCombined size={15}/>{t('leadPerf')}</a>}
      <a className="ym-link" href={r.actions.leads}>{t('leadPanel')}<ArrowUpRight size={15}/></a>
    </div>
  </section>
}
export function PinnedIntake({ctx,business}:{ctx:PilotUI;business:Business}){
  const query=useLoad<LeadUpdate>(assistantPath+'?operation=leads&project='+business,45000)
  return <div className="ym-card ym-live-card">
    {query.data&&<Intake ctx={ctx} r={query.data}/>}
    <State query={query}/>
  </div>
}
