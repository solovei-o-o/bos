'use client'
import {useState,type FormEvent} from 'react'
import {ArrowRight,CheckCircle2,ClipboardList} from 'lucide-react'
import {assistantPath} from '../../lib/assistant'
import {manualQueueHint,pausedQueue,requestsHref,type OwnerInstruction,type OwnerSettings} from '../../lib/owner-request'
import {ui} from '../i18n/interface'
import {Modal,State,openLink,send,useAction,useLoad} from './tools'

const examples=[
  ['Передзвони','Перевір прострочені передзвони Group A та запропонуй послідовність роботи.'],
  ['Якість джерел','Порівняй джерела заявок Group A за підтвердженнями, відмовами й дублікатами.'],
  ['Заявки','Покажи відкриті заявки та передані клієнтам роботи, які ще чекають результату.'],
]
type Draft={id:string;title:string;prompt:string}
function draft(text:string):Draft{
  return {id:crypto.randomUUID(),title:Array.from(text.split(/[\r\n]/)[0].trim()).slice(0,70).join(''),prompt:text}
}
export default function OwnerRequest({initial,accepted,close}:{initial:string;accepted:()=>void;close:()=>void}){
  const [form,edit]=useState(()=>draft(initial))
  const query=useLoad<OwnerSettings>(assistantPath+'?operation=configure')
  const [receipt,confirm]=useState<OwnerInstruction>()
  const action=useAction()
  const enabled=query.data?.enabled&&!query.error
  const update=(patch:Partial<Draft>)=>{
    if(action.busy||receipt)return
    action.clear()
    edit({...form,...patch,id:crypto.randomUUID()})
  }
  async function submit(e:FormEvent){
    e.preventDefault()
    const title=form.title.trim(),prompt=form.prompt.trim()
    if(!enabled||receipt||action.busy||!title||!prompt)return
    await action.run(async()=>{
      try{
        const response=await send<{request:OwnerInstruction}>(assistantPath+'?operation=delegated',
          {requestId:form.id,title,prompt,automatic:false})
        confirm(response.request);accepted()
      }catch{throw new Error('Черга тимчасово недоступна. Зміни збережено в чернетці.')}
    },'','sent')
  }
  const queue=()=>{close();openLink(requestsHref)}
  return <Modal key={receipt?.id??'edit'} title={ui(receipt?'Доручення додано до черги':'Доручити асистенту')}
    busy={action.busy} onClose={close}>
    {receipt?<div className="ym-stack" data-owner-receipt={receipt.id}>
      <strong className="ym-row" role="status"><CheckCircle2 size={20}/><bdi>{receipt.title}</bdi></strong>
      <p>{ui(manualQueueHint)}</p>
      <button className="ym-btn ym-primary" type="button" onClick={queue}>{ui('Відкрити доручення')}<ArrowRight size={16}/></button>
    </div>:<form className="ym-stack" data-owner-request onSubmit={submit}>
      <State query={query}/>
      {query.data&&<p>{ui(query.data.enabled?manualQueueHint:pausedQueue)}</p>}
      {!form.prompt.trim()&&<div className="ym-row ym-wrap">{examples.map(([title,prompt])=>
        <button type="button" className="ym-btn" key={title} onClick={()=>update({title:ui(title),prompt:ui(prompt)})}>{ui(title)}</button>)}</div>}
      <label>{ui('Назва доручення')}<input name="title" dir="auto" maxLength={160} required value={form.title}
        disabled={action.busy} onChange={e=>update({title:e.target.value})}/></label>
      <label>{ui('Завдання для асистента')}<textarea name="prompt" dir="auto" maxLength={6000} required rows={6}
        value={form.prompt} disabled={action.busy} onChange={e=>update({prompt:e.target.value})}/></label>
      {action.feedback}
      <div className="ym-between ym-wrap">
        <button className="ym-link ym-row" type="button" onClick={()=>openLink(requestsHref)} disabled={action.busy}>
          <ClipboardList size={16}/>{ui('Черга асистента')}</button>
        <button type="button" data-owner-draft className="ym-btn" disabled={action.busy||!form.prompt.trim()||form.prompt.length>4000}
          title={ui('Текст відкриється у приватному вікні Mac для перевірки. Стан черги залишиться без змін.')}>{ui('Відкрити чернетку в CORE')}</button>
        <button className="ym-btn ym-primary" disabled={!enabled||action.busy||!form.title.trim()||!form.prompt.trim()}>{ui('Додати до черги')}</button>
      </div>
    </form>}
  </Modal>
}
