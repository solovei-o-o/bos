import {useEffect,useRef,useState,type FormEvent} from 'react'
import {useI18n} from '../../i18n'
import {words} from '../../../lib/journey'
import {TaskPriority} from './TaskPriority'
import {currencies,units,type Currency} from '../../../lib/team'
import {execute,type Order,type Brief,type Snapshot} from './cloud'
import type {Artifact} from './artifacts'

export function Draft({editor,edit,q,s,busy,working,drafting,reload,completed}:{editor:string;edit:(id:string)=>void;q:Brief;s:Snapshot;busy:boolean;working:(value:boolean)=>void;drafting:(kind?:Artifact)=>void;reload:()=>void;completed:(kind:Artifact,ok:boolean)=>void}){
  const w=words(useI18n().locale)
  const {type,title,due,priority}=q.proposal!
  const editing=editor===q.id
  const [error,fail]=useState(false),[confirmed,confirm]=useState(false)
  const request=useRef<AbortController|null>(null)
  useEffect(()=>()=>request.current?.abort(),[])
  useEffect(()=>{
    if(editing&&!q.applied&&!confirmed){
      drafting(type)
      return ()=>drafting(undefined)
    }
  },[editing,q.applied,confirmed,type,drafting])
  const label=type==='task'?w('Завдання для себе','Задача для себя','Task for me','משימה לעצמי'):
    type==='message'?w('Повідомлення','Сообщение','Message','הודעה'):w('Запит на витрату','Заявка на расход','Expense request','בקשת הוצאה')
  useEffect(()=>{if(editing&&(q.applied||confirmed))edit('')},[editing,q.applied,confirmed,edit])
  if(q.applied||confirmed)return <small>✓ {label} · {w('Підтверджено','Подтверждено','Confirmed','אושר')}</small>
  if(!editing)return <button type="button" className="cw-review" disabled={busy||!!editor} onClick={()=>edit(q.id)}>{label} · {w('Переглянути','Проверить','Review','לבדיקה')}</button>
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(busy||request.current)return
    const data=new FormData(event.currentTarget)
    const field=(k:string)=>String(data.get(k)??'').trim()
    const value=field('title'),to=field('to'),amount=field('amount'),currency=field('currency') as Currency
    if(!value||type==='message'&&!s.people.some(p=>p.id===to)||type==='cost'&&(!units(amount,currency)||units(amount,currency)==='0')){fail(true);return}
    const brief=q.id
    const order:Order=type==='task'?{action:type,brief,title:value,due:field('due'),priority:field('priority')}:
      type==='message'?{action:type,brief,text:value,to}:
      {action:type,brief,title:value,amount,currency,due:field('due'),category:field('category')}
    const ac=new AbortController()
    request.current=ac;working(true);fail(false)
    try{
      // The server derives a stable business action key from the private brief.
      await execute(order,crypto.randomUUID(),ac.signal)
      if(!ac.signal.aborted){confirm(true);completed(type,true);reload()}
    }catch{if(!ac.signal.aborted){fail(true);completed(type,false);reload()}}
    finally{request.current=null;if(!ac.signal.aborted)working(false)}
  }
  return <form className="cw-draft" onSubmit={submit}>
    <strong>{label}</strong>
    <textarea name="title" defaultValue={title} aria-label={label} required maxLength={type==='message'?3200:155} disabled={busy}/>
    {type==='message'?<select name="to" required disabled={busy} aria-label={w('Кому','Кому','To','אל')}>
      <option value="">{w('Вибери одержувача','Выбери получателя','Choose recipient','בחירת נמען')}</option>
      {s.people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>:
      <input type="date" name="due" required={type==='cost'} defaultValue={due||''} disabled={busy} aria-label={w('Термін','Срок','Due','מועד')}/>}
    {type==='task'&&<TaskPriority owner={s.user.role==='owner'} priority={priority} busy={busy}/>}
    {type==='cost'&&<>
      <input name="amount" inputMode="decimal" placeholder={w('Сума','Сумма','Amount','סכום')} required disabled={busy}/>
      <select name="currency" disabled={busy} required aria-label={w('Валюта','Валюта','Currency','מטבע')}>
        <option value="">—</option>{currencies.map(c=><option key={c}>{c}</option>)}</select>
      <select name="category" disabled={busy} required aria-label={w('Категорія','Категория','Category','קטגוריה')}>
        <option value="media">{w('Реклама','Реклама','Ads','פרסום')}</option><option value="services">{w('Сервіси','Сервисы','Services','שירותים')}</option>
        <option value="ops">{w('Оплата роботи','Оплата работы','Labor','עבודה')}</option><option value="other">{w('Інше','Другое','Other','אחר')}</option></select>
    </>}
    {error&&<small role="alert">{w('Не підтверджено. Перевір дані й стан запиту.','Нет подтверждения. Проверь данные и статус.','Unconfirmed. Check fields and request status.','אין אישור. יש לבדוק נתונים ומצב.')}</small>}
    <div><button type="button" disabled={busy} onClick={()=>edit('')}>{w('Назад','Назад','Back','חזרה')}</button>
    <button className="cw-review" type="submit" disabled={busy}>{type==='message'?w('Надіслати','Отправить','Send','שליחה'):
      type==='cost'?w('Подати запит','Подать заявку','Request approval','בקשת אישור'):w('Створити завдання','Создать задачу','Create task','יצירת משימה')}</button></div>
  </form>
}
