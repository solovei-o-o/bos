import {MousePointer2} from 'lucide-react'
import {useTerms} from './common'
import type {Advice,DeskProps} from './types'
import './care.css'

export function Incoming({message,run,show,loading,d}:DeskProps&{message:Advice}){
  const {w,title,date}=useTerms()
  const {id,revision,body,expires}=message
  const invoke=async(choice:'open'|'dismiss')=>{
    if(await run('care',{op:'respond',choice,id,revision})&&choice==='open')show(body.target)
  }
  const enabled=d.brand.trading||['home','documents','messages','decisions'].includes(body.target)
  return <aside className="bs-inset bs-compact bc-prompt" role="status" data-bs="prompt">
    <div className="bs-between"><b className="bs-row"><MousePointer2 size={15}/><bdi>{body.title}</bdi></b>
      <small>{d.case.manager??d.brand.company} · {date(expires)}</small></div>
    <p className="bs-pre" dir="auto">{body.text}</p>
    <div className="bs-row"><button type="button" className="bs-primary" data-bs="prompt-open" disabled={!enabled||loading} onClick={()=>void invoke('open')}>
      <bdi>{body.button}</bdi>{body.button!==title[body.target]&&' · '+title[body.target]}</button>
      <button type="button" className="bs-text" disabled={loading} data-bs="prompt-dismiss" onClick={()=>void invoke('dismiss')}>{w('Пропустити','Пропустить','Dismiss','דילוג')}</button></div>
  </aside>
}
