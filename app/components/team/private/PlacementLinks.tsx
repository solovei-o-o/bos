import {useRef,useState} from 'react'
import {Check,Copy,Link2,Settings2} from 'lucide-react'
import {api,jsonBody} from '../../api'
import {useI18n} from '../../i18n'
import {record} from '../../work-activity'
import {words} from '../../../lib/journey'
import {RouteCard,type Placement,type RouteState} from '../DestinationCard'
import {useDraftGuard} from '../../draft-guard'

type Props={
  placement:Placement;route:Exclude<RouteState,{mode:'offline'}>;portal:boolean
  toggle:()=>void;update:(p:Placement)=>void;refresh:()=>void
}
const endpoint='/api/bos/aio-links'
export default function PlacementLinks({placement:p,route,portal,toggle,update,refresh}:Props){
  const w=words(useI18n().locale),owner=typeof route.received==='number'
  const [creative,tag]=useState(''),[link,result]=useState(''),[copied,mark]=useState(false)
  const [campaign,choose]=useState(p.ready?p.campaign:''),[source,change]=useState(''),[qa,test]=useState(!p.ready||p.qa)
  const [error,warn]=useState(''),[busy,wait]=useState(false),[confirm,ask]=useState(false)
  const field=useRef<HTMLInputElement>(null),pending=useRef(false)
  const valid=/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(creative)
  useDraftGuard(!!source||busy)
  async function submit(action:'configure'|'generate'|'disable'){
    if(pending.current)return
    pending.current=true;wait(true);warn('');mark(false);ask(false);result('')
    const meta={action,rev:p.rev,destination:route.id}
    try{
      if(action==='generate'){
        const r=await api<{url:string}>(endpoint,{method:'POST',...jsonBody({...meta,creative})})
        result(r.url)
      }else{
        const r=await api<{placement:Placement}>(endpoint,{method:'POST',...jsonBody(action==='disable'?meta:{...meta,campaign,url:source.trim(),qa})})
        update(r.placement)
      }
    }catch(e){
      const status=(e as {status?:number}).status
      if(status===409||status===403||status===503)refresh()
      warn(status===422?w('Перевір ID і повний лінк Manual Placement.','Проверь ID и полную ссылку Manual Placement.','Check the ID and the full Manual Placement link.','בדקו מזהה וקישור מלא מסוג Manual Placement.'):
        w('Не вдалося підтвердити маршрут. Онови сторінку.','Не удалось подтвердить маршрут. Обнови страницу.','Could not verify the route. Refresh to retry.','לא ניתן לאמת את הנתיב. רעננו את הדף.'))
    }finally{pending.current=false;wait(false)}
  }
  async function copy(){
    if(!link)return
    warn('')
    try{await navigator.clipboard.writeText(link);mark(true);record('aio.link')}
    catch{field.current?.focus();field.current?.select();warn(w('Скопіюй виділений лінк.','Скопируй выделенную ссылку.','Copy the selected link.','העתיקו את הקישור המסומן.'))}
  }
  return <section className="bo-placement" data-bos="manual-link">
    <div className="bo-card">
      <header>
        <Link2 size={20}/><h3>{w('Посилання кампанії','Ссылка кампании','Campaign link','קישור לקמפיין')}</h3>
        {p.ready&&p.qa&&<strong data-test-link>{w('Тільки тест','Только тест','Test only','בדיקה בלבד')}</strong>}
      </header>
      {p.ready?<form onSubmit={e=>{e.preventDefault();if(valid)void submit('generate')}}>
        <p dir="ltr">#{p.campaign} · {p.domain} · Default Leads Form</p>
        <label htmlFor="bo-creative">{w('Мітка креативу','Метка креатива','Creative label','תווית קריאייטיב')}</label>
        <div className="bo-create">
          <input id="bo-creative" dir="ltr" autoComplete="off" placeholder="id_story_01" value={creative} disabled={busy}
            maxLength={64} onChange={e=>{tag(e.target.value);result('');warn('');mark(false)}}/>
          <button type="submit" className="bo-generate" disabled={!valid||busy} data-manual="generate">
            {w('Створити посилання','Создать ссылку','Create link','יצירת קישור')}</button>
        </div>
        {!!creative&&!valid&&<small>{w('Почни з літери або цифри','Начни с буквы или цифры','Start with a letter or number','התחילו באות או ספרה')} · A–Z a–z 0–9 . _ -</small>}
        {link&&<div className="bo-create">
          <input dir="ltr" ref={field} readOnly aria-label="URL" value={link} onFocus={e=>e.target.select()}/>
          <button data-manual="copy" type="button" onClick={()=>void copy()}>
            {copied?<><Check/>{w('Скопійовано','Скопировано','Copied','הועתק')}</>:<><Copy/>{w('Копіювати','Копировать','Copy','העתקה')}</>}
          </button>
        </div>}
      </form>:<p>{w('Власник ще не додав посилання кампанії.','Владелец ещё не добавил ссылку кампании.','The owner has not added a campaign link yet.','הבעלים טרם הוסיפו קישור לקמפיין.')}</p>}
      <RouteCard route={route}/>
      {owner&&<details open={!p.ready||undefined}>
        <summary><Settings2 size={16}/> {w('Шаблон посилання','Шаблон ссылки','Link template','תבנית קישור')}</summary>
        <form autoComplete="off" onSubmit={e=>{e.preventDefault();void submit('configure')}}>
          <p>Campaigns → Link generator → Manual Placement → Default link</p>
          <label>{w('ID кампанії','ID кампании','Campaign ID','מזהה קמפיין')}
            <input data-manual="campaign" dir="ltr" inputMode="numeric" maxLength={12} required value={campaign} disabled={busy} onChange={e=>{choose(e.target.value);ask(false)}}/></label>
          <label>{w('Повне публічне посилання без токенів','Полная публичная ссылка без токенов','Full public link without tokens','קישור ציבורי מלא ללא אסימונים')}
            <input data-manual="url" type="url" dir="ltr" placeholder="https://…" required disabled={busy} maxLength={511} value={source} onChange={e=>{change(e.target.value);ask(false)}}/></label>
          <label className="bo-qa"><input type="checkbox" checked={qa} disabled={busy} onChange={e=>test(e.target.checked)}/>
            {w('Позначити як тестову кампанію','Отметить как тестовую кампанию','Mark as a test campaign','סימון כקמפיין בדיקה')}</label>
          <div className="bo-shelf">
            <button type="submit" data-manual="save" disabled={busy||!source.trim()||!/^\d{1,12}$/.test(campaign)}>
              {w('Зберегти для баєра','Сохранить для байера','Save for buyer','שמירה עבור הקונה')}</button>
            {p.ready&&<button type="button" disabled={busy} data-manual="disable" onClick={()=>confirm?void submit('disable'):ask(true)}>
              {confirm?w('Підтвердити вимкнення','Подтвердить отключение','Confirm disabling','אישור השבתה'):w('Вимкнути генератор','Отключить генератор','Disable generator','השבתת מחולל הקישורים')}
            </button>}
          </div>
        </form>
      </details>}
      {error&&<p role="alert">{error}</p>}
    </div>
    {owner&&<button type="button" data-manual="portal" aria-expanded={portal} onClick={toggle}>
      {portal?w('Згорнути кабінет AIO','Свернуть кабинет AIO','Hide AIO console','הסתרת AIO'):w('Відкрити кабінет AIO','Открыть кабинет AIO','Open AIO console','פתיחת AIO')}
    </button>}
  </section>
}
