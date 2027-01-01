'use client'
import {useEffect,useEffectEvent,useRef,useState,type ReactNode} from 'react'
import {ArrowDown,ArrowUp,RotateCcw} from 'lucide-react'
import {useMessenger} from './messenger-state'
import {showMe} from './orbit-actions'
import {applyLayout,widgetName,type Widget} from '../../lib/workspace-agent'
import {assistantPath} from '../../lib/assistant'
import type {Journey} from '../../server/team/journey'
import {currentLocale} from '../i18n/core'
import {ui} from '../i18n/interface'
import {Modal,State,useLoad} from './tools'
import {Workspace,type PilotUI} from './journey'
import {t} from './astra-text'
import {Intake} from './intake'
import {MyDay} from './guide'
import {Dialogue} from './journey-chat'
import {DayActivity} from './DayActivity'
import {serverSeat} from '../../lib/server-seat'
import './home.css'

function Customize({ctx,close}:{ctx:PilotUI;close:()=>void}){
  const {s,busy,run,problem}=ctx
  const [visible,set]=useState(s.board.visible)
  const [revision]=useState(s.revision)
  const choices=visible.concat(s.board.available.filter(k=>!visible.includes(k)))
  function move(id:Widget,n:number){
    const index=visible.indexOf(id),next=[...visible]
    next.splice(index,1)
    next.splice(index+n,0,id)
    set(next)
  }
  async function save(widgets:Widget[]|null){if(await run({action:'dashboard',widgets},revision))close()}
  return <Modal title={t('homeDashboard')} onClose={close} busy={busy}><div className="ym-stack ym-tune">
    <p>{t('homeBoardHint')}</p>
    <div>{choices.map(k=>{
      const name=widgetName(k,s.language),i=visible.indexOf(k)
      return <div key={k} className="ym-between" data-widget={k}>
        <label><input type="checkbox" disabled={busy} checked={i>=0} onChange={e=>set(e.target.checked?[...visible,k]:visible.filter(id=>id!==k))}/>{name}</label>
        {i>=0&&<div className="ym-row">
          <button type="button" className="ym-icon" disabled={busy||i===0} aria-label={name+' · '+t('homePrevious')} onClick={()=>move(k,-1)}><ArrowUp size={15}/></button>
          <button type="button" className="ym-icon" disabled={busy||i===visible.length-1} aria-label={name+' · '+t('homeNext')} onClick={()=>move(k,1)}><ArrowDown size={15}/></button>
        </div>}
      </div>
    })}</div>
    {problem&&<p role="alert" className="ym-warning">{ui(problem)}</p>}
    <div className="ym-between ym-wrap">
      <button type="button" className="ym-link" disabled={busy} onClick={()=>void save(null)}><RotateCcw size={15}/>{t('homeReset')}</button>
      <button type="button" className="ym-btn ym-primary" disabled={busy} onClick={()=>void save(visible)}>{ui('Зберегти')}</button>
    </div>
  </div></Modal>
}

type Slots=(key:Widget,ctx?:PilotUI)=>ReactNode
function Dashboard({ctx,slot,team}:{ctx:PilotUI;slot:Slots;team:boolean}){
  const [edit,customize]=useState(false),[closed,setClosed]=useState('')
  const {s}=ctx
  const {layout,planLayout}=useMessenger()
  const handled=useRef<typeof layout>(undefined)
  const apply=useEffectEvent(()=>{
    if(!layout||handled.current===layout)return
    handled.current=layout
    planLayout(undefined)
    const order=applyLayout(s.board,layout)
    if(!order)return
    void ctx.run({action:'dashboard',widgets:layout.op==='reset'?null:order},s.revision).then(next=>{
      if(next)showMe('overview',{local:true})
    })
  })
  useEffect(()=>{
    if(layout&&!ctx.busy&&!s.needsSync)apply()
  },[layout,ctx.busy,s.needsSync])
  const stamp=s.messages.findLast(m=>m.who==='me')?.time??''
  const report=s.instruction?.kind==='department'&&s.instruction.report&&closed!==stamp?s.instruction.report:undefined
  const visible=s.board.visible.filter(id=>!report||id!==(report.business==='adu'?'adu':'leads'))
  const feature=report?undefined:visible.find(id=>id!=='work')
  const cards=visible.filter(id=>id!==feature)
  return <>
    <div className="ym-home-top" data-insight={!!report} data-twin={!!(feature||report)}>
      <div className="ym-home-agent">
        <div className="aj" data-pane="talk">
          <MyDay/>
          {serverSeat?<DayActivity team={team} member={s.member} customize={()=>customize(true)}/>:
            <Dialogue {...ctx} visible home customize={()=>customize(true)}/>}
        </div>
      </div>
      {report?<div className="ym-card ym-live-card" role="region" tabIndex={-1} aria-label={t('leadDays')} data-home-result>
        <Intake ctx={ctx} r={report} hypothesis={s.instruction?.lines.at(-1)} close={()=>setClosed(stamp)}/>
      </div>:feature&&<div data-home-widget={feature} key={feature}>{slot(feature,ctx)}</div>}
    </div>
    {!!cards.length&&<div className="ym-home-grid">{cards.map(id=><div key={id} data-home-widget={id}>{slot(id,ctx)}</div>)}</div>}
    {edit&&<Customize ctx={ctx} close={()=>customize(false)}/>}
  </>
}
export function HomeAgent({slot,team}:{slot:Slots;team:boolean}){
  const query=useLoad<Journey>({path:assistantPath,language:currentLocale()},20000)
  if(!query.data)return <><State query={query}/>{query.error&&<>
    <MyDay/><div className="ym-home-grid">{(['plan','stats','deadlines','calendar'] as const).map(id=>
      <div key={id} data-home-widget={id}>{slot(id)}</div>)}</div>
  </>}</>
  return <Workspace snapshot={query.data} pane={null} key={query.data.member} home={ctx=><Dashboard ctx={ctx} slot={slot} team={team}/>}/>
}
