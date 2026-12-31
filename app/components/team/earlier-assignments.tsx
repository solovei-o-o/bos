'use client'
import {useState} from 'react'
import {ui} from '../i18n/interface'
import {f,Modal,send,stamp,State,useAction,useLoad} from './tools'
import {assistantUrl} from '../../lib/assistant-adapters'

// Preserve previously issued commands. New work is always assigned using
// the planner so dates, sprint, progress, XP and discussion share one record.
type Item={id:string;title:string;recipientName:string;updatedAt:string;instruction:string;revision:number;status:'queued'|'in_progress'|'completed';result:string|null}
const path=assistantUrl('/api/leadgen/ops/dot')
export function EarlierAssignments({focus}:{focus:boolean}){
  const query=useLoad<{tasks:Item[];recipients:{id:string}[];canAssign:boolean;moreTasks:boolean}>(path,30000)
  const [current,select]=useState<Item>()
  const action=useAction(query.retry)
  const data=query.data
  if(!data)return focus?<State query={query}/>:null
  if(!data.tasks.length)return focus?<p className="ym-muted">{ui('Попередніх доручень немає.')}</p>:null
  const pending=data.tasks.filter(i=>i.status!=='completed').length
  return <details className="ym-card" open={focus||pending>0}>
    <summary>{ui('Попередні доручення')} · {pending}</summary>
    {data.tasks.map(item=><button className="ym-task-main" type="button" key={item.id} onClick={()=>{action.clear();select(item)}}>
      <b dir="auto">{item.title}</b>
      <small><bdi>{item.recipientName}</bdi> · {stamp(item.updatedAt)} · {ui(item.status==='completed'?'Виконано':item.status==='queued'?'Заплановано':'У роботі')}</small>
    </button>)}
    {data.moreTasks&&<small>{ui('Показано останні 200 доручень.')}</small>}
    {current&&<Modal title={current.title} onClose={()=>select(undefined)} busy={action.busy} draft>
      <form className="ym-form" onSubmit={event=>{
        event.preventDefault()
        const result=f(new FormData(event.currentTarget),'result')
        const status=current.status==='queued'?'in_progress':'completed'
        void action.run(async()=>{
          await send(path,{action:'update',id:current.id,revision:current.revision,status,...(status==='completed'?{result}:{})})
          select(undefined)
        },ui('Збережено'))
      }}>
        <bdi>{current.recipientName}</bdi>
        <p dir="auto" style={{whiteSpace:'pre-wrap'}}>{current.instruction}</p>
        {current.result&&<p dir="auto" style={{whiteSpace:'pre-wrap'}}>{current.result}</p>}
        {!data.canAssign&&current.status!=='completed'&&<>
          {current.status==='in_progress'&&<label>{ui('Результат')}<textarea name="result" required maxLength={6000}/></label>}
          <button className="ym-btn ym-primary" disabled={action.busy}>{ui(current.status==='queued'?'Почати роботу':'Завершити')}</button>
        </>}
        {action.feedback}
      </form>
    </Modal>}
  </details>
}
