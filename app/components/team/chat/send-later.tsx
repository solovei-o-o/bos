'use client'
import {useEffect,useState} from 'react'
import {CalendarClock,Clock3,Pencil,Trash2,X} from 'lucide-react'
import {targetPath,type Conversation,type LaterMessage} from '../../../lib/messenger'
import {localeFormat} from '../../i18n/core'
import {Modal,send,State,team,useAction,useLoad} from '../tools'
import {display,notifyInbox,useInboxRefresh} from './common'
import {say} from './spaces'

const local=(at:Date)=>new Date(at.getTime()-60000*at.getTimezoneOffset()).toISOString().slice(0,16)
const next=()=>local(new Date(Math.ceil((Date.now()+900000)/300000)*300000))
export const timeTitle=()=>say('Запланувати повідомлення','Запланировать сообщение','Schedule message','תזמון הודעה')
const cancel=()=>say('Скасувати','Отменить','Cancel','ביטול')
const href=team+'outbox'
export function SendLater({row,close}:{row:Conversation;close:()=>void}){
  const [now,tick]=useState(()=>Date.now())
  useEffect(()=>{
    const id=window.setInterval(()=>tick(Date.now()),5000)
    return ()=>window.clearInterval(id)
  },[])
  const [current,edit]=useState<LaterMessage>()
  const [text,write]=useState('')
  const [date,change]=useState(next)
  const [removing,remove]=useState<string>()
  const [draftId,rotate]=useState(()=>crypto.randomUUID())
  const query=useLoad<{items:LaterMessage[]}>(href+'?'+targetPath(row.to),15000)
  const action=useAction(()=>{query.revalidate();notifyInbox(true)})
  useInboxRefresh(query.revalidate)
  const schedule=()=>action.run(async()=>{
    await send(href,{action:'schedule',to:row.to,body:text,due:new Date(date).toISOString(),
      id:current?.id??draftId,revision:current?.revision??0,reply:current?.reply??null})
    choose()
  })
  function choose(item?:LaterMessage){
    edit(item);write(item?.body??'');rotate(crypto.randomUUID());remove(undefined)
    change(item&&Date.parse(item.due)>now+60000?local(new Date(item.due)):next())
  }
  const erase=(item:LaterMessage)=>action.run(async()=>{
    await send(href,{action:'cancel',id:item.id,to:row.to,revision:item.revision})
    if(item.id===current?.id)choose()
    remove(undefined)
  })
  return <Modal title={timeTitle()} onClose={close} busy={action.busy} draft={!!text.trim()&&text!==current?.body}>
    <div className="yc-panel yc-later">
      <div className="ym-row"><CalendarClock size={17}/><bdi>{display(row)}</bdi></div>
      <label>{say('Текст','Текст','Message','הודעה')}
        <textarea data-schedule-text dir="auto" value={text} rows={3} onChange={e=>write(e.target.value)} maxLength={4000}/></label>
      <label>{say('Час надсилання','Время отправки','Send at','מועד שליחה')} · <bdi>{Intl.DateTimeFormat().resolvedOptions().timeZone}</bdi>
        <input data-schedule-time type="datetime-local" min={local(new Date(now))} value={date} onChange={e=>change(e.target.value)}/></label>
      <small className="yc-sub">{say('Час за вашим пристроєм. Якщо зміниться доступ, повідомлення залишиться на перевірку.',
        'Время устройства. При изменении доступа нужно будет проверить сообщение.',
        'Device time. If access changes, the message stays on hold for your review.',
        'לפי שעון המכשיר. אם ההרשאות ישתנו ההודעה תמתין לבדיקה.')}</small>
      {action.feedback}
      <div className="ym-row">
        {current&&<button type="button" className="ym-btn" onClick={()=>choose()}>{cancel()}</button>}
        <button type="button" className="ym-btn ym-primary" data-schedule-submit disabled={action.busy||!text.trim()||!(Date.parse(date)>now+5000)}
          onClick={()=>void schedule()}><Clock3 size={15}/>{current?say('Оновити','Обновить','Update','עדכון'):say('Запланувати','Запланировать','Schedule','תזמון')}</button>
      </div>
      <State query={query}/>
      {query.data?.items.map(item=><article className="yc-queued" key={item.id} data-schedule-state={item.state}>
        <div>
          <small>{item.state==='failed'?say('Перевірте одержувачів і час','Проверьте получателей и время',
            'Check recipients and time','בדיקת נמענים ומועד'):item.state==='sending'?say('Надсилаю','Отправляю','Sending','שולח'):
            new Date(item.due).toLocaleString(localeFormat(),{dateStyle:'short',timeStyle:'short'})}</small>
          <p dir="auto">{item.body}</p>
        </div>
        {item.state!=='sending'&&(removing===item.id?<><button className="ym-icon" type="button" aria-label={cancel()} onClick={()=>remove(undefined)}><X size={16}/></button>
          <button type="button" className="ym-btn im-danger" disabled={action.busy} onClick={()=>void erase(item)}>
            {say('Видалити','Удалить','Delete','מחיקה')}</button></>:<>
          <button type="button" className="ym-icon" data-edit-scheduled aria-label={say('Змінити','Изменить','Edit','עריכה')} onClick={()=>choose(item)}><Pencil size={16}/></button>
          <button type="button" className="ym-icon" data-stop-scheduled aria-label={cancel()} onClick={()=>remove(item.id)}><Trash2 size={16}/></button>
        </>)}
      </article>)}
    </div>
  </Modal>
}
