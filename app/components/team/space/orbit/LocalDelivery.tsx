import {useState,type MutableRefObject} from 'react'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import {execute,verifySender,type Brief,type Snapshot} from '../cloud'
import {useCompute} from './Compute'
import {runLabel,computeState} from './model-run'
import './delivery.css'

export function localReceipt(q:Brief,w:ReturnType<typeof words>){
  return q.delivery==='processing'||q.delivery==='queued'?runLabel(q.delivery,w):
    q.delivery==='stopped'?w('Зупинено','Остановлено','Stopped','נעצר'):
    q.delivery==='draft'?w('Збережено приватно','Сохранено в черновиках','Saved privately','נשמר באופן פרטי'):
    q.delivery==='interrupted'?w('Відповіді немає','Нет ответа','Response interrupted','התשובה נעצרה'):undefined
}

type Props={
  q:Brief;s:Snapshot;locked:boolean;pending:MutableRefObject<AbortController|null>
  working:(value:boolean)=>void;reload:()=>void;changed?:(id:string)=>void
}
// The compact room panel and the full thread share the same private
// receipts. Neither view implies that a saved draft went to an agent.
export function LocalDelivery({q,s,locked,pending,working,reload,changed}:Props){
  const {locale}=useI18n(),w=words(locale)
  const compute=useCompute(s)
  const [confirm,review]=useState<string>()
  const [error,warn]=useState(false)
  async function changeDraft(id:string,action:'retry'|'forget'|'stop'){
    if(locked||pending.current)return
    const route=action==='retry'?s.host?.route:undefined
    if(route){
      const choice=await compute.review({text:q.text.replace(/^#bOS\/[a-z]+\n(?:#thread\/[0-9a-f-]{36}\n)?/,''),context:q.context,turn:!!q.replyTo,retry:true})
      if(choice!=='send'||pending.current)return
    }
    const ac=new AbortController()
    pending.current=ac;working(true);warn(false)
    try{
      await verifySender(s,ac.signal)
      if(ac.signal.aborted)return
      await execute({action,id,route},crypto.randomUUID(),ac.signal)
      if(!ac.signal.aborted){review(undefined);changed?.(id);reload()}
    }catch{if(!ac.signal.aborted){warn(true);reload()}}
    finally{if(!ac.signal.aborted){working(false);pending.current=null}}
  }
  const stage=q.delivery==='processing'&&s.host?.idleMinutes?computeState(s.host.compute,w):''
  return <div className="wd-delivery" data-delivery={q.delivery}>
    {compute.dialog}
    <span role="status">{stage||localReceipt(q,w)||new Date(q.answered??q.at).toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit'})}</span>
    {confirm===q.id?<><button type="button" disabled={locked} onClick={()=>void changeDraft(q.id,'forget')}>{w('Видалити назавжди','Удалить навсегда','Delete permanently','מחיקה לצמיתות')}</button>
      <button type="button" onClick={()=>review(undefined)}>{w('Скасувати','Отмена','Cancel','ביטול')}</button></>:<>
      {s.host?.model&&q.status==='open'&&(q.delivery==='processing'||q.delivery==='queued')&&
        <button type="button" disabled={locked} data-stop-model onClick={()=>void changeDraft(q.id,'stop')}>{w('Зупинити','Остановить','Stop','עצירה')}</button>}
      {s.host?.model&&q.status==='open'&&q.delivery!=='processing'&&q.delivery!=='queued'&&<button type="button" data-retry-model disabled={locked} onClick={()=>void changeDraft(q.id,'retry')}>{w('Надіслати моделі','Отправить модели','Send to model','שליחה למודל')}</button>}
      <button type="button" disabled={locked} onClick={()=>review(q.id)}>{w('Видалити','Удалить','Delete','מחיקה')}</button></>}
          {error&&<small role="alert">{w('Перевір стан запиту.','Проверь состояние запроса.','Check the request status.','יש לבדוק את מצב הבקשה.')}</small>}
          </div>
}
