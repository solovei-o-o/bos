'use client'
import {useState} from 'react'
import {ChartNoAxesColumn,Check,Plus,X} from 'lucide-react'
import type {Room} from '../../../lib/team'
import type {ChatPoll} from '../../../lib/messenger'
import {Modal,send,team,useAction} from '../tools'
import {notifyInbox} from './events'
import {say} from './spaces'

export const pollName=()=>say('Створити опитування','Создать опрос','Create poll','יצירת סקר')
export function NewPoll({room,close}:{room:Room;close:()=>void}){
  const [id]=useState(()=>crypto.randomUUID())
  const [list,set]=useState(['',''])
  const [question,ask]=useState('')
  const [multiple,allow]=useState(false)
  const action=useAction(()=>notifyInbox())
  const options=list.map(v=>v.trim()).filter(Boolean)
  const duplicate=options.length!==new Set(options.map(v=>v.normalize('NFKC').toLowerCase())).size
  const create=()=>action.run(async()=>{
    await send(team+'poll',{action:'create',room,id,question,options,mode:multiple?'multiple':'single'})
    close()
  })
  return <Modal title={pollName()} busy={action.busy} onClose={close}>
    <form className="yc-panel" onSubmit={e=>{e.preventDefault();void create()}}>
      <label>{say('Запитання','Вопрос','Question','שאלה')}<input name="question" maxLength={220} required value={question} onChange={e=>ask(e.target.value)}/></label>
      <fieldset><legend>{say('Варіанти відповіді','Варианты ответа','Answers','אפשרויות')}</legend>
        {list.map((v,i)=><div className="ym-row" key={i}><input name="option" placeholder={say('Варіант','Вариант','Option','אפשרות')+' '+(i+1)}
          maxLength={112} value={v} onChange={e=>set(list.map((s,n)=>n===i?e.target.value:s))}/>
          {list.length>2&&<button type="button" className="ym-icon" onClick={()=>set(list.filter((_,n)=>n!==i))}
            aria-label={say('Видалити варіант','Удалить вариант','Delete option','מחיקת אפשרות')+' '+(i+1)}><X size={15}/></button>}</div>)}
        {list.length<10&&<button type="button" className="ym-link" onClick={()=>set([...list,''])}>
          <Plus size={15}/>{say('Додати варіант','Добавить вариант','Add option','הוספת אפשרות')}</button>}
        {duplicate&&<p role="alert">{say('Варіанти мають відрізнятися','Варианты должны отличаться','Options must be different','יש לבחור אפשרויות שונות')}</p>}
      </fieldset>
      <label className="yc-toggle"><input type="checkbox" checked={multiple} onChange={e=>allow(e.target.checked)}/>
        {say('Кілька відповідей','Несколько ответов','Multiple answers','מספר תשובות')}</label>
      <p className="yc-sub">{say('У чаті видно лише підсумки голосування.','В чате видны только результаты голосования.',
        'Only totals appear in the chat.','רק סיכום ההצבעות מופיע בצ׳אט.')}</p>
      {action.feedback}
      <button className="ym-btn ym-primary" type="submit" disabled={action.busy||!question.trim()||options.length<2||duplicate}>
        <ChartNoAxesColumn size={16}/>{pollName()}</button>
    </form>
  </Modal>
}
export function Poll({room,id,canClose,poll}:{room:Room;id:string;canClose:boolean;poll:ChatPoll}){
  const [prompt,confirm]=useState(false)
  const {closed,votes,options}=poll
  const mine=options.flatMap((o,n)=>o.chosen?[n]:[])
  const action=useAction(()=>notifyInbox(true))
  const change=(choices?:number[])=>action.run(()=>send(team+'poll',choices?{action:'vote',room,id,choices}:{action:'close',room,id}))
  const multiple=poll.mode==='multiple'
  const end=say('Завершити опитування','Завершить опрос','Close poll','סיום הסקר')
  return <div className="yc-poll" onDoubleClick={e=>e.stopPropagation()}>
    <small>{closed?say('Голосування завершено','Опрос завершён','Poll closed','הסקר הסתיים'):multiple?
      say('Кілька відповідей','Несколько ответов','Multiple answers','מספר תשובות'):say('Одна відповідь','Один ответ','Single answer','תשובה אחת')}</small>
    {options.map((o,n)=>{
      const width=votes?Math.round(o.count*100/votes):0
      return <button type="button" className="yc-choice" key={n} disabled={closed||action.busy} aria-pressed={o.chosen}
        onClick={()=>void change(o.chosen?mine.filter(i=>i!==n):multiple?[...mine,n]:[n])}>
        <i style={{width:width+'%'}}/><span>{o.chosen&&<Check size={14}/>}<bdi>{o.text}</bdi></span><strong>{width}%</strong>
      </button>
    })}
    <div className="ym-between"><span>{say('Учасників','Участников','Voters','מצביעים')} · {votes}</span>
      {!closed&&canClose&&<button type="button" className="ym-link" disabled={action.busy} onClick={()=>confirm(true)}>{end}</button>}
    </div>
    {action.feedback}
    {prompt&&!closed&&<Modal title={end} busy={action.busy} onClose={()=>confirm(false)}>
      <div className="yc-panel"><p>{say('Після цього голосувати вже не можна.','После этого проголосовать нельзя.',
        'Voting will end for everyone.','לא יהיה ניתן להצביע לאחר מכן.')}</p>
        <button type="button" className="ym-btn ym-primary" disabled={action.busy} onClick={()=>void change().then(ok=>{if(ok)confirm(false)})}>{end}</button>
      </div>
    </Modal>}
  </div>
}
