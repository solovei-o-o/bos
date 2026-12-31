import {useId,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Cloud,LockKeyhole,X} from 'lucide-react'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import type {Snapshot} from '../cloud'
import {processorName,computeState} from './model-run'
import './compute.css'

type Decision='send'|'draft'|'cancel'
type Review={text:string;context?:boolean;turn?:boolean;retry?:boolean}

// Per submission. A previous decision never authorises another question.
// Render only for a Vast processor. The server verifies the route independently.
export function useCompute(s:Snapshot){
  const w=words(useI18n().locale)
  const state=s.host?.compute
  const auto=s.host?.processor?.type==='vast'&&!!s.host.idleMinutes
  const stage=computeState(state,w)
  const unavailable=auto&&state!=='gpuKey'&&state!=='expired'?'':stage
  const title=useId(),popup=useRef<HTMLDialogElement>(null)
  const pending=useRef<((decision:Decision)=>void)|undefined>(undefined)
  const [details,show]=useState<Review>()
  const target=s.host?.processor
  useLayoutEffect(()=>{
    show(undefined)
    return ()=>{
      pending.current?.('cancel')
      pending.current=undefined
    }
  },[s.host?.route,s.user.id,s.user.role])
  useLayoutEffect(()=>{
    const d=popup.current
    if(!d)return
    d.showModal()
    return ()=>d.close()
  },[details])
  function choose(action:Decision){
    pending.current?.(action)
    pending.current=undefined
    show(undefined)
  }
  function review(row:Review):Promise<Decision>{
    if(pending.current)return Promise.resolve('cancel')
    if(target?.type!=='vast'&&!unavailable)return Promise.resolve('send')
    return new Promise<Decision>(resolve=>{
      pending.current=resolve
      show(row)
    })
  }
  const cancel=w('Скасувати','Отмена','Cancel','ביטול')
  const dialog=details&&target?createPortal(<dialog data-review-compute className="bx-consent"
    ref={popup} aria-labelledby={title} onCancel={e=>{e.preventDefault();e.stopPropagation();choose('cancel')}}
    onKeyDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
    <header><Cloud aria-hidden/><h2 id={title} dir="ltr">{processorName(target,w)}</h2>
      <button type="button" aria-label={cancel} onClick={()=>choose('cancel')}><X/></button></header>
    {unavailable?<p role="status">{unavailable}. {w('Можна повернутися до запиту пізніше. bOS почекає на твоє рішення.',
      'Можно вернуться к запросу позже. bOS дождётся твоего решения.',
      'You can return to this request later. Sending requires a new confirmation.',
      'אפשר לחזור לבקשה בהמשך. שליחה תדרוש אישור נוסף.')}</p>:
    target.type==='vast'?<p>{w('Цей запит обробить орендований GPU компанії. Сервер Vast.ai отримає текст нижче.',
      'Этот запрос обработает арендованный GPU компании. Сервер Vast.ai получит текст ниже.',
      'The company rents this GPU. The Vast.ai host will receive the text below.',
      'החברה שוכרת את המעבד הגרפי. השרת של Vast.ai יקבל את הטקסט הבא.')}</p>
    :<p>{w('Модель знову онлайн. Надіслати запит?','Модель снова онлайн. Отправить запрос?','Model back online. Send request?','המודל שוב זמין. לשלוח?')}</p>}
    {auto&&!unavailable&&<p data-power-note>{stage&&<strong>{stage}. </strong>}{w(
      'За потреби bOS увімкне платну GPU. Перший запуск може зайняти кілька хвилин. Пауза після простою',
      'При необходимости bOS включит платную GPU. Первый запуск может занять несколько минут. Пауза через',
      'bOS starts the paid GPU when needed. First use may take a few minutes. Idle timeout',
      'בעת הצורך bOS יפעיל את המעבד בתשלום. ההפעלה הראשונה עשויה להימשך כמה דקות. זמן המתנה להשהיה'
    )} · {s.host?.idleMinutes} {w('хв','мин','min','דק׳')}</p>}
    <blockquote dir="auto">{details.text}</blockquote>
    {details.turn&&<p data-turn>{w('Також буде передано попереднє запитання та вибрану відповідь.',
      'Также передадим предыдущий вопрос и выбранный ответ.',
      'This includes the previous question and the selected answer.',
      'גם השאלה הקודמת והתשובה שנבחרה יישלחו.')}</p>}
    {details.context&&<p data-context>{w('Додано вибрані лічильники роботи.','Добавлены выбранные счётчики работы.',
      'Includes your selected work counts.','כולל את מוני העבודה שנבחרו.')}</p>}
    <footer>
      {details.retry||details.turn?<button type="button" onClick={()=>choose('cancel')}>{cancel}</button>:
        <button type="button" data-private-draft onClick={()=>choose('draft')}><LockKeyhole/>{w('Лишити в офісі','Оставить в офисе','Save in office','שמירה במשרד')}</button>}
      {!unavailable&&<button type="button" data-send-gpu={target.type==='vast'||undefined} onClick={()=>choose('send')}>{target.type==='vast'?
        auto&&state==='sleeping'?w('Увімкнути й надіслати','Включить и отправить','Start GPU and send','הפעלה ושליחה'):
        w('Надіслати в Vast.ai','Отправить в Vast.ai','Send to Vast.ai','שליחה אל Vast.ai'):
        w('Надіслати','Отправить','Send','שליחה')}</button>}
    </footer>
  </dialog>,document.body):null
  return {review,dialog}
}
