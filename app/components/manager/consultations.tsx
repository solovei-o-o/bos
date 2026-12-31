'use client'

import {useState} from 'react'
import {CheckCircle2,Phone,PhoneIncoming,RefreshCw} from 'lucide-react'
import {ui} from '../i18n/interface'
import {Modal,stamp,send,State,useAction,useLoad} from '../team/tools'
import './consultations.css'

const queue='/api/doorway-notes/queue'
const topics={
  movement:'Ворота застрягають, зупиняються або рухаються нерівно',
  noise:'Незвичний звук або вібрація',
  care:'Обслуговування або виїзд майстра',
  general:'Запитання щодо гаражних воріт',
}
type Callback={
  reference:string;topic:keyof typeof topics;consentAt:string;phone:string|null
  fullName:string|null;description:string|null;state:'open'|'mine'|'assigned';sample:number;qualifiedAt:string|null
}
const unavailable='Не вдалося оновити чергу консультацій. Перевірте доступ та повторіть спробу.'
const result={claim:'Ви взяли звернення в роботу',qualify:'Звернення підтверджено',close:'Звернення закрито'}
type Confirm={reference:string;op:'close'|'qualify'}

export default function Consultations(){
  const query=useLoad<{requests:Callback[]}>(queue,30000)
  const action=useAction()
  const [pending,confirm]=useState<Confirm>()
  const [closed,hide]=useState<string[]>([])
  const rows=query.error?undefined:query.data?.requests.filter(row=>!closed.includes(row.reference))
  const selected=pending&&rows?.find(row=>row.state==='mine'&&row.reference===pending.reference)
  const closing=pending?.op==='close'
  const label=ui(closing?'Закрити звернення':'Підтвердити звернення')
  async function submit(reference:string,operation:keyof typeof result){
    await action.run(async()=>{
      try{
        await send(queue+'/'+reference+'/'+operation,{})
        if(operation==='close')hide(ids=>[...ids,reference])
      }
      catch(e){
        query.retry()
        throw new Error((e as {status?:number}).status===409?'Запит уже змінився або призначений іншій людині.':unavailable)
      }
    },result[operation])
    confirm(undefined)
  }

  return <section className="ym-stack consult-queue" aria-label={ui('Консультації Group A')}>
    <header className="ym-between">
      <p className="ym-muted">{ui('Заберіть запит, щоб побачити контакт. У черзі видно до 100 звернень за останні сім днів.')}</p>
      <button className="ym-icon" type="button" onClick={query.retry} disabled={action.busy} aria-label={ui('Оновити')}><RefreshCw size={17}/></button>
    </header>
    {action.feedback}
    <State query={{...query,error:query.error?unavailable:undefined}}/>
    {rows?.length===0&&<p className="ym-card ym-muted">{ui('Запитів на консультацію поки немає')}</p>}
    {rows?.map(row=><article className="ym-card consult-row" key={row.reference} data-consult={row.state}>
      <div className="consult-body">
        <time className="ym-muted ym-row" dateTime={row.consentAt}><PhoneIncoming size={15}/>{stamp(row.consentAt)}</time>
        <h3>{ui(topics[row.topic]??topics.general)}</h3>
        {row.state==='mine'&&<>
          {row.fullName&&<strong dir="auto">{row.fullName}</strong>}
          {row.description&&<p dir="auto">{row.description}</p>}
          {row.sample?<small className="ym-warning">{ui('Тестовий номер. Не телефонуйте.')}</small>:null}
          {row.phone&&(!row.sample&&/^\+1\d{10}$/.test(row.phone)
            ?<a className="ym-btn ym-primary" dir="ltr" href={'tel:'+row.phone}><Phone size={16}/>{row.phone}</a>
            :<bdi dir="ltr">{row.phone}</bdi>)}
        </>}
      </div>
      <div className="ym-row ym-wrap consult-actions">
        {row.state==='open'&&<button className="ym-btn ym-primary" type="button" disabled={action.busy} data-claim onClick={()=>submit(row.reference,'claim')}>{ui('Взяти запит')}</button>}
        {row.state==='assigned'&&<small>{ui('Вже в іншого менеджера')}</small>}
        {row.state==='mine'&&<>
          {row.qualifiedAt?<span className="ym-row ym-success"><CheckCircle2 size={16}/>{ui(result.qualify)}</span>:
            !row.sample&&<button className="ym-btn" type="button" data-qualify disabled={action.busy} onClick={()=>confirm({reference:row.reference,op:'qualify'})}>{ui('Підтвердити звернення')}</button>}
          <button className="ym-btn" type="button" disabled={action.busy} data-close onClick={()=>confirm({reference:row.reference,op:'close'})}>{ui('Закрити звернення')}</button>
        </>}
      </div>
    </article>)}
    {pending&&selected&&(closing||(!selected.sample&&!selected.qualifiedAt))&&
      <Modal title={label} busy={action.busy} onClose={()=>confirm(undefined)}>
        <div className="ym-stack">
          <strong dir="auto">{selected.fullName||ui(topics[selected.topic])} · <bdi dir="ltr">{selected.phone}</bdi></strong>
          <p>{ui(closing?'Видалити звернення з черги разом із контактними даними? Відновити їх тут буде неможливо.':'Підтвердьте, що звернення дійсне. Це збереже кваліфікацію заявки.')}</p>
          <div className="ym-row ym-wrap">
            <button className="ym-btn" type="button" disabled={action.busy} onClick={()=>confirm(undefined)}>{ui('Скасувати')}</button>
            <button className="ym-btn ym-primary" type="button" data-confirm-consult disabled={action.busy} onClick={()=>submit(pending.reference,pending.op)}>{label}</button>
          </div>
        </div>
      </Modal>}
  </section>
}
