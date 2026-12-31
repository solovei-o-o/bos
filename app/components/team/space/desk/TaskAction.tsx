import {useDraftField} from '../../../useDraftField'
import {useEffect,useRef,useState,type FormEvent} from 'react'
import {ClipboardCheck,LoaderCircle,X} from 'lucide-react'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import {kyivDay} from '../../../../lib/team'
import {TaskPriority} from '../TaskPriority'
import type {TaskDraft} from './intent'
import {execute,verifySender,type Snapshot,type Task} from '../cloud'
import type {ThreadDrafts} from '../orbit/thread-drafts'

function packet(form:HTMLFormElement,step?:string){
  const fields=new FormData(form)
  const order={action:'task' as const,title:(step??String(fields.get('title')??'')).trim(),
    due:String(fields.get('due')||kyivDay()),priority:String(fields.get('priority')??'normal')}
  return {order,body:JSON.stringify(order)}
}

// Commands with side effects always stop at this human-owned preview.
// A repeated click or a lost response reuses the same operation.
export function TaskAction({s,title,lines,due,priority,busy,working,close,offline,attempts}:TaskDraft&{s:Snapshot;attempts:ThreadDrafts;busy:boolean;offline?:boolean;working:(b:boolean)=>void;close:(created?:string,task?:Task)=>void}){
  const w=words(useI18n().locale)
  const modal=useRef<HTMLDialogElement>(null)
  const [unconfirmed,retry]=useState(false)
  const request=useRef<AbortController|null>(null)
  const [problem,warn]=useState(false)
  const [name,update]=useState(title)
  const taskName=useDraftField<HTMLInputElement>(name)
  useEffect(()=>{
    const dialog=modal.current!
    retry(attempts.pendingTask(packet(dialog.querySelector('form')!).body))
    dialog.showModal()
    dialog.querySelector('input')?.focus()
    return ()=>{dialog.close();request.current?.abort()}
  },[])
  const cancel=w('Скасувати','Отменить','Cancel','ביטול')
  const submit=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault()
    if(offline||busy||request.current||!name.trim()||name.trim().length>155)return
    const {order,body}=packet(e.currentTarget)
    const ac=new AbortController()
    request.current=ac
    working(true);warn(false)
    try{
      await verifySender(s,ac.signal)
      ac.signal.throwIfAborted()
      const op=attempts.confirmTask(body)
      const {id}=await execute(order,op,ac.signal)
      attempts.receivedTask(body,op)
      if(!ac.signal.aborted)close(order.title,typeof id==='string'&&id?
        {id,title:order.title,due:order.due,assignedToMe:true}:undefined)
    }catch{if(!ac.signal.aborted){retry(attempts.pendingTask(body));warn(true)}}
    finally{if(!ac.signal.aborted)working(false);request.current=null}
  }
  return <dialog ref={modal} className="wd-action-sheet" data-task-preview aria-labelledby="wd-task-title"
    onCancel={e=>{e.preventDefault();e.stopPropagation();if(!busy)close()}}>
    <form onChange={event=>{
      // A native select changes before React commits the controlled title.
      const element=event.target
      const step=element instanceof HTMLSelectElement&&element.hasAttribute('data-response-lines')
        ?lines?.[Number(element.value)]:undefined
      warn(false)
      retry(attempts.pendingTask(packet(event.currentTarget,step).body))
    }} onSubmit={submit} onKeyDown={event=>{
      if(event.key==='Enter'&&(event.repeat||event.nativeEvent.isComposing))event.preventDefault()
    }}>
      <header><ClipboardCheck/><h2 id="wd-task-title">{w('Завдання для себе','Задача для себя','Task for myself','משימה לעצמי')}</h2>
        <button type="button" className="wd-icon" onClick={()=>close()} disabled={busy} aria-label={cancel}><X/></button></header>
      {lines&&<label>{w('Пункт відповіді','Пункт ответа','Step from reply','שלב מהתשובה')}
        <select data-response-lines disabled={busy} dir="auto" defaultValue="0"
          onChange={event=>update(lines[Number(event.currentTarget.value)]??'')}>
          {lines.map((label,i)=><option key={i} value={String(i)} dir="auto">{i+1}. {label}</option>)}
        </select></label>}
      <label>{w('Назва','Название','Title','שם')}<input name="title" autoComplete="off" dir="auto" required ref={taskName} onChange={e=>update(e.target.value)} disabled={busy} maxLength={155}/></label>
      <label>{w('Дата виконання','Срок','Due date','תאריך יעד')}<input name="due" type="date" defaultValue={due||kyivDay()} required disabled={busy} min="2000-01-01" max="2099-12-31"/></label>
      <TaskPriority owner={s.user.role==='owner'} priority={priority} busy={busy} label/>
      {name.trim().length>155&&<p role="alert">{w('Скороти назву до 155 символів','Сократи название до 155 символов','Shorten the title to 155 characters','עד 155 תווים')}</p>}
      {offline&&<p role="status">{w('Немає зв’язку. Можна відредагувати завдання або скасувати.','Нет сети. Можно изменить задачу или отменить.','Offline. You can edit the task or cancel.','אין חיבור. אפשר לערוך את המשימה או לבטל.')}</p>}
      {unconfirmed&&!offline&&<p role="alert" data-retry-task>{w(
        'Збереження ще не підтверджено. Повторіть із тими ж даними, щоб уникнути дубля.',
        'Сохранение ещё не подтверждено. Повторите с теми же данными, чтобы избежать дубля.',
        'No receipt yet. Retry with the same details to avoid creating a duplicate.',
        'השמירה טרם אושרה. כדי למנוע כפילות, נסו שוב עם אותם פרטים.'
      )}</p>}
      {problem&&!offline&&!unconfirmed&&<p role="alert">{w('Збереження не підтверджено. Перевір дані.','Сохранение не подтверждено. Проверь данные.','Save unconfirmed. Check the fields.','השמירה לא אושרה. יש לבדוק את השדות.')}</p>}
      <footer>
        <button type="button" className="wd-button" disabled={busy} onClick={()=>close()}>{cancel}</button>
        <button type="submit" className="wd-button" disabled={offline||busy||!name.trim()||name.trim().length>155}>
          {busy&&<LoaderCircle className="cw-spin"/>}{unconfirmed?w('Повторити збереження','Повторить сохранение','Retry save','שמירה חוזרת'):w('Створити завдання','Создать задачу','Create task','יצירת משימה')}
        </button>
      </footer>
    </form>
  </dialog>
}
