'use client'
import {useState} from 'react'
import {BrainCircuit,Check,ChevronDown,Eraser,LockKeyhole,Pencil,Plus,Trash2} from 'lucide-react'
import {switches,themes,type MemoryItem,type MyContext,type Theme} from '../../../lib/portrait'
import {kyivDay} from '../../../lib/team'
import {assistantPath} from '../../../lib/assistant'
import {currentLocale} from '../../i18n/core'
import {Modal,State,team,send,useAction,uid,useLoad,dateText} from '../tools'
import {say,topic,memory,save,saved,edit,del,cancel} from './copy'

const flags=()=>({
  remember:say('Враховувати мої нотатки в локальній моделі','Учитывать заметки в локальной модели','Use my notes in local model replies','שימוש בהערות במודל המקומי'),
  recent:say('Брати останні 6 реплік для локальної відповіді','Учитывать 6 последних реплик в локальном ответе','Use the last 6 turns for local answers','שימוש ב־6 הודעות אחרונות במענה מקומי'),
  work:say('Додавати підсумок роботи до локальної відповіді','Добавлять сводку работы в локальный ответ','Include my work summary in local answers','שימוש בסיכום העבודה במענה מקומי'),
  attachments:say('Дозволити додавати контекст вручну для Codex і Claude','Разрешить вручную прикладывать контекст для Codex и Claude',
    'Allow manual attachments for Codex and Claude','לאפשר צירוף הקשר ידני עבור Codex ו־Claude')
})
const add=()=>say('Нова нотатка','Новая заметка','New note','הערה חדשה')
const clear=()=>say('Стерти нотатки','Стереть заметки','Erase notes','מחיקת הערות')
const reset=()=>say('Очистити діалог Astra','Очистить диалог Astra','Clear Astra dialogue','ניקוי השיחה עם Astra')
const endpoint=team+'memory'
const noteBody=({id,text,area,enabled,until}:MemoryItem)=>({id,text,area,enabled,until})
type Edit={note:MemoryItem;revision:number}
function Form({initial,close}:{initial:Edit;close:()=>void}){
  const {note,revision}=initial
  const [data,set]=useState(note)
  const action=useAction()
  const dirty=JSON.stringify(note)!==JSON.stringify(data)
  return <Modal title={note.updated?edit():add()} busy={action.busy} draft={dirty} onClose={close}>
    <form className="ym-stack ap-form" onSubmit={e=>{
      e.preventDefault()
      if(dirty)void action.run(async()=>{
        await send(endpoint,{action:'save',revision,...noteBody(data)})
        close()
      },saved())
    }}>
      <label>{say('Тема','Тема','Topic','נושא')}
        <select name="area" value={data.area} onChange={e=>set({...data,area:e.target.value as Theme})}>
          {themes.map(k=><option key={k} value={k}>{topic()[k]}</option>)}
        </select>
      </label>
      <label>{say('Що варто врахувати','Что учитывать','What should I keep in mind?','מה חשוב לזכור')}
        <textarea data-memory-note autoComplete="off" required rows={4} value={data.text} maxLength={240} dir="auto"
          onChange={e=>set({...data,text:e.target.value.replace(/[\n\r]+/g,' ')})}
          placeholder={say('Спочатку показуй цифри, потім наступний крок.','Сначала покажи цифры, затем следующий шаг.',
            'Show the numbers first, then the next step.','קודם נתונים ואז השלב הבא.')}/></label>
      <small>{say('Пропустіть паролі, ключі та особисті дані клієнтів.','Не указывайте пароли, ключи или личные данные клиентов.',
        'Leave out passwords, keys and personal customer details.','אין לכלול סיסמאות, מפתחות או מידע אישי של לקוחות.')}</small>
      <label>{say('Використовувати до дати включно · необов’язково','Использовать до даты включительно · необязательно',
        'Use through this date · optional','שימוש עד לתאריך כולל · רשות')}
        <input name="until" type="date" min={kyivDay()} value={data.until??''} onChange={e=>set({...data,until:e.target.value||null})}/>
      </label>
      {action.feedback}
      <button type="submit" disabled={action.busy||!dirty||!data.text.trim()} className="ym-btn ym-primary">{save()}</button>
    </form>
  </Modal>
}
export function MemoryCenter({revision}:{revision:number}){
  const q=useLoad<MyContext>(endpoint,60000)
  const [change,form]=useState<Edit>()
  const [confirm,ask]=useState<{key:'notes'|'thread'|'item';id?:string;revision:number}>()
  const [store,keep]=useState<MyContext>()
  const state=q.data&&store&&store.revision>q.data.revision?store:q.data
  const action=useAction()
  const run=(cmd:object)=>action.run(async()=>{
    const result=await send<MyContext>(endpoint,{revision:state!.revision,...cmd})
    keep(result);ask(undefined)
  },'','saved')
  const erase=async()=>{
    if(!confirm)return
    if(confirm.key==='thread'){
      await action.run(async()=>{
        await send(assistantPath,{action:'forget',revision:confirm.revision,lang:currentLocale(),nonce:uid()})
        ask(undefined)
      },saved())
    }else await run({action:confirm.id?'remove':'clear',id:confirm.id,revision:confirm.revision})
  }
  const labels=flags()
  const on=say('Враховувати','Учитывать','Use note','שימוש בהערה')
  const explanation=say('Нотатки приватні. До зовнішньої моделі потрапить тільки ваш запит і те, що ви додасте вручну. Пошук у мережі отримує лише запит.',
    'Заметки приватны. Внешняя модель получает ваш запрос и то, что вы приложите вручную. Поиск в сети получает только запрос.',
    'Notes are private. Connected models receive your question and manual attachments. Web research receives the question alone.',
    'ההערות פרטיות. מודלים מחוברים מקבלים את השאלה וקבצים שצורפו ידנית. חיפוש ברשת מקבל את השאלה בלבד.')
  return <section id="ap-memory" className="ym-card ap-section ap-memory" tabIndex={-1}>
    <div className="ym-between"><h2><BrainCircuit size={18}/>{memory()}</h2>
      {state&&<button type="button" className="ym-btn" data-memory-new disabled={action.busy||state.items.length>=24}
        onClick={()=>form({revision:state.revision,note:{id:uid(),area:'preferences',text:'',enabled:true,until:null,updated:''}})}><Plus size={15}/>{add()}</button>}</div>
    <div className="ap-explain"><LockKeyhole size={16}/><span>{explanation}</span></div>
    <State query={q}/>
    {state&&<>
      <div className="ap-switches">
        {switches.map(name=><button key={name} disabled={action.busy} role="switch" data-setting={name}
          aria-checked={state.flags[name]} onClick={()=>void run({action:'setting',name,value:!state.flags[name]})}>
          {labels[name]}<i/></button>)}
      </div>
      <div className="ap-notes">
        {state.items.map(item=>{
          const expired=!!item.until&&item.until<kyivDay()
          return <article className="ap-note" data-note-key={item.id} key={item.id} data-off={!item.enabled||expired||!state.flags.remember}>
            <button disabled={action.busy||expired} aria-pressed={item.enabled} className="ym-icon" aria-label={on+' · '+item.text} title={on}
              onClick={()=>void run({action:'save',...noteBody(item),enabled:!item.enabled})}>{item.enabled&&<Check size={14}/>}</button>
            <div><small>{topic()[item.area]}{item.until?' · '+dateText(item.until,true):''}{expired?' · '+say('Термін минув','Срок истёк','Expired','פג תוקף'):''}</small>
              <p dir="auto">{item.text}</p></div>
            <button type="button" className="ym-icon" aria-label={edit()} disabled={action.busy}
              onClick={()=>form({note:item,revision:state.revision})}><Pencil size={15}/></button>
            <button type="button" className="ym-icon" aria-label={del()} disabled={action.busy}
              onClick={()=>ask({key:'item',id:item.id,revision:state.revision})}><Trash2 size={15}/></button>
          </article>
        })}
      </div>
      {!confirm&&action.feedback}
      <details className="ap-erase">
        <summary><Eraser size={14}/>{say('Керування історією','Управление историей','Manage history','ניהול היסטוריה')}<ChevronDown size={14}/></summary>
        <button type="button" className="ym-link" onClick={()=>ask({key:'thread',revision})}>{reset()}</button>
        {state.items.length>0&&<button type="button" className="ym-link" onClick={()=>ask({key:'notes',revision:state.revision})}>{clear()}</button>}
      </details>
      {confirm&&<Modal title={confirm.key==='thread'?reset():confirm.key==='notes'?clear():del()} onClose={()=>ask(undefined)} busy={action.busy}>
        <div className="ym-stack ap-form"><p>{confirm.key==='thread'?
          say('Текст діалогу й чернетка плану в Astra зникнуть. Робочі записи, журнал дій та окремі чати моделей залишаться.',
            'Текст диалога и черновик плана в Astra исчезнут. Рабочие записи, журнал действий и отдельные чаты моделей сохранятся.',
            'Remove the Astra conversation and pending plan. Work records, audit events and linked model histories stay.',
            'השיחה וטיוטת התוכנית יוסרו. רישומי עבודה, פעולות ושיחות מודלים מקושרים יישמרו.'):
          say('Видалені нотатки не можна відновити. Попередні відповіді збережуться.','Заметки нельзя будет вернуть. Прошлые ответы сохранятся.',
            'Deleted notes cannot be restored. Previous answers stay.','לא ניתן לשחזר הערות שנמחקו. תשובות קודמות יישארו.')}</p>
          {action.feedback}
          <div className="ym-between"><button className="ym-btn" onClick={()=>ask(undefined)}>{cancel()}</button>
            <button className="ym-btn ap-danger" data-memory-remove disabled={action.busy} onClick={()=>void erase()}>{del()}</button></div></div>
      </Modal>}
    </>}
    {change&&<Form initial={change} close={()=>form(undefined)}/>}
  </section>
}
