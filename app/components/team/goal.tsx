'use client'
import {ArrowDownRight,ArrowRight,ArrowUpRight,Info,Minus,PhoneCall} from 'lucide-react'
import type {SalesPulse} from '../../server/team/outcomes'
import {ui} from '../i18n/interface'
import {t} from './astra-text'
import {dateText,State,team,useLoad,type Desk} from './tools'

export function TeamGoal({desk:d}:{desk:Desk}){
  const visible=d.full||d.position==='finance'||(d.position==='garage'&&d.role!=='worker')||
    d.buyer&&d.role==='affiliate'
  const q=useLoad<SalesPulse>(visible?team+'outcomes':null,30000),r=q.data
  if(!visible)return null
  if(!r)return <State query={q}/>
  const buyer=r.scope==='sources',change=r.finished-r.previous
  const Trend=change>0?ArrowUpRight:change<0?ArrowDownRight:Minus
  const facts=[
    [t('garageNew'),r.received,null],
    [t('garageBooked'),r.booked,null],
    [t('garageLost'),r.handoff,r.order],
    [t('garageDue'),r.callbacks,r.callback],
  ] as const
  return <section className="ym-card ym-objective" aria-label={ui('Клієнтський сервіс')+' · '+t('dailyGoal')} data-work-record>
    <div className="ym-between ym-wrap">
      <div className="ym-row"><span className="ym-kicker">{ui('Клієнтський сервіс')}</span>
        <span>{buyer?t('garageSources'):t('dailyGoal')}</span></div>
      <div className="ym-row"><small><bdi>{dateText(r.from)} – {dateText(r.through)}</bdi> · Kyiv</small>
        <details><summary aria-label={t('garageExplain')}><Info size={16}/></summary><p>{t('garageExplain')}</p></details>
      </div>
    </div>
    <h2>{t('garageGoal')}</h2>
    <div className="ym-goal-body">
      <div className="ym-goal-result">
        <span>{t('garageClosed')}</span>
        <div className="ym-row"><strong>{r.finished}</strong>
          <bdi dir="ltr" data-change={Math.sign(change)}><Trend size={15}/>{change>0?'+':''}{change}</bdi>
        </div>
        <small>{r.previous} · {t('garageCompare')}</small>
      </div>
      <div className="ym-goal-funnel">
        {facts.map(([name,n,href])=>{
          const metric=<><span>{name}</span><strong>{n}{href&&<ArrowUpRight size={16}/>}</strong></>
          return href?<a href={href} key={name}>{metric}</a>:<div key={name}>{metric}</div>
        })}
      </div>
    </div>
    {(r.order||r.callback||buyer)&&<div className="ym-row ym-wrap ym-goal-actions">
      {r.order&&<a className="ym-btn ym-primary" href={r.order}>{t('garageOpen')}<ArrowRight size={16}/></a>}
      {r.callback&&<a className="ym-btn" href={r.callback}><PhoneCall size={15}/>{ui('Передзвони')}</a>}
      {buyer&&<a className="ym-btn" href="/buyer?view=insights">{t('garageInspect')}<ArrowRight size={16}/></a>}
    </div>}
    <State query={q}/>
  </section>
}
