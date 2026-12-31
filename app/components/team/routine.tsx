'use client'
import {useState} from 'react'
import {ChevronDown,CopyCheck,Sparkles} from 'lucide-react'
import {ui} from '../i18n/interface'
import type {Routine} from '../../server/team/routines'
import {send,team,useAction,useLoad} from './tools'
import {useAstra} from './companion'
import {useFeedback} from './feedback'

type Proposal=NonNullable<Routine['proposal']>
const endpoint=team+'routine'
function Preview({proposal,task,name}:{proposal:Proposal;task:string;name:string}){
  const [picked,choose]=useState(()=>proposal.steps.map((_,i)=>i))
  const {cue,notify}=useFeedback()
  const action=useAction()
  return <details className="ax-routine">
    <summary onClick={()=>cue('menu')}><Sparkles size={16}/><span>{ui('{0} пропонує знайомі кроки',name)}</span><ChevronDown size={16}/></summary>
    <p>{ui('З вашого виконаного завдання «{0}». Виберіть кроки, які варто повторити.',proposal.title)}</p>
    {proposal.steps.map((step,index)=><label key={index} className="ym-checkbox">
      <input type="checkbox" disabled={action.busy} checked={picked.includes(index)}
        onChange={event=>choose(event.target.checked?[...picked,index]:picked.filter(id=>id!==index))}/>
      <bdi>{step}</bdi>
    </label>)}
    <button type="button" className="ym-btn" disabled={!picked.length||action.busy} onClick={()=>void action.run(async()=>{
      await send(endpoint,{task,proof:proposal.proof,steps:picked})
      notify(ui('Кроки додано в чекліст'))
    })}><CopyCheck size={16}/>{ui('Додати вибране')} · {picked.length}</button>
    {action.feedback}
  </details>
}
export function RoutineHint({task}:{task:string}){
  const astra=useAstra()
  const query=useLoad<Routine>(astra?endpoint+'?task='+encodeURIComponent(task):null)
  const proposal=query.data?.proposal
  const name=astra?.query.data?.pilot.name
  return proposal&&name&&!query.error?<Preview key={proposal.proof} proposal={proposal} task={task} name={name}/>:null
}
