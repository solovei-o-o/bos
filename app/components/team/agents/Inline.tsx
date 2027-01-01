import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,History,Plus} from 'lucide-react'
import {readyFor,type Agent} from '../../../lib/agents/catalog'
import {Ask} from './Diagram'
import {JobResult} from './Reports'
import {service} from './labels'
import {Btn,Failure,useHub} from './shared'

export type Line={
  id:string;text:string;edit:(text:string)=>void;task?:(title:string)=>void;hub?:()=>void
}

// One execution route, including the same cost confirmation and scope checks.
// Nothing is relayed to the default chat or submitted on opening this view.
export function Inline({line,show,current}:{line:Line;show:string;current:Agent}){
  const {data,t,l,open,select,profiles,stamp,busy}=useHub()
  const area=useRef<HTMLDivElement>(null)
  const [history,list]=useState(false)
  const candidates=data.agents.filter(a=>a.id==='core'||readyFor(a,data.key))
  const node=candidates.find(a=>a.id===current.id)??candidates[0]
  useEffect(()=>{
    area.current?.closest('.orb-discussion')?.scrollTo({top:0})
    if(!show)area.current?.querySelector<HTMLTextAreaElement>('[data-agent-prompt]')?.focus({preventScroll:true})
  },[show,node.id])
  return <div ref={area} className="ep-stack ah-line" data-core-line>
    <div className="ep-between">
      {line.hub&&<Btn quiet data-core-hub onClick={line.hub} disabled={busy}>
        {t('Усі агенти','Все агенты','Agent hub','כל הסוכנים')}<ArrowUpRight size={14}/></Btn>}
      {show?<Btn quiet data-core-new disabled={busy} onClick={()=>open()}><Plus size={14}/>
        {t('Новий запит','Новый запрос','New request','בקשה חדשה')}</Btn>:
      data.jobs.length>0&&<Btn quiet data-core-history aria-expanded={history} onClick={()=>list(!history)}>
        <History size={14}/>24 {t('год','ч','h','שעות')} · {data.jobs.length}</Btn>}
    </div>
    {show?<JobResult key={show} id={show} task={line.task}/>:<>
      {history&&<div className="ah-list">{data.jobs.map(row=>
        <Btn quiet key={row.id} data-core-entry onClick={()=>{list(false);open({form:'run',id:row.id})}}>
          <span>{stamp(row.started)} · {l.state[row.state]} · {row.active} / {row.total}</span>
        </Btn>)}</div>}
      <label>{t('Виконавець','Исполнитель','Run with','הפעלה באמצעות')}
        <select data-core-agent value={node.id} onChange={e=>select(e.target.value)} disabled={busy}>
          {candidates.map(n=><option key={n.id} value={n.id}>{n.name} · {service(t,profiles.get(n.provider))}</option>)}
        </select>
      </label>
      <Ask key={node.id} a={node} line={line.id} draft={line.text} updateDraft={line.edit}/>
      <Failure/>
    </>}
  </div>
}
