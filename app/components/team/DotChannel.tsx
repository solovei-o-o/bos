import {localSeat} from '../../lib/server-seat'
import {useEffect,useRef,useState} from 'react'
import {CheckCheck,ChevronDown,Cloud,Clock3,PlugZap,RefreshCw,Radio,Unplug} from 'lucide-react'
import {connectionSettings} from '../../lib/chatgpt-workspace.mjs'
import type {ChannelState} from '../../lib/dot-channel'
import {words,type Language} from '../../lib/journey'

export function channelTitle(state:ChannelState,locale:Language){
  const w=words(locale),s=state.result
  if(!s)return state.status==='offline'?w('Зв’язок не підтверджено','Связь не подтверждена','Connection unverified','החיבור לא אומת'):
    w('Перевіряю зв’язок','Проверяю связь','Checking connection','בדיקת חיבור')
  if(s.notice?.status==='delivered')return w('ChatGPT прийняв сигнал','ChatGPT принял сигнал','Signal accepted by ChatGPT','האות התקבל ב־ChatGPT')
  if(s.notice?.status==='retry')return w('Сигнал не доставлено','Сигнал не доставлен','Signal not delivered','האות לא נמסר')
  if(s.notice?.status==='sending')return w('Передаю сигнал','Передаю сигнал','Sending signal','שולח אות')
  if(!s.linked)return w('Підключити ChatGPT','Подключить ChatGPT','Connect ChatGPT','חיבור ChatGPT')
  if(!s.assist)return w('Лише статус','Только статус','Status only','מצב בלבד')
  if(!s.subscriptions)return w('Dot на запит','Dot по запросу','Dot on request','Dot לפי בקשה')
  return w('Dot отримує сповіщення','Dot получает уведомления','Dot notifications on','התראות Dot פעילות')
}

// A plain "test" without a reply channel is treated as a connection check.
// Announce this before Enter and keep the ordinary queue path available.
export function useDotProbe(value:string,enabled:boolean,context:boolean,state:ChannelState,locale:Language){
  const w=words(locale)
  const [send,override]=useState(false)
  const body=value.trim().toLowerCase()
  const exact=['test','тест','בדיקה'].includes(body)
  useEffect(()=>{if(!exact)override(false)},[exact])
  const offered=!localSeat&&enabled&&exact&&!state.result?.assist&&!context&&!send
  const check=!localSeat&&enabled&&(body==='/test'||offered)
  const label=w('Перевірити зв’язок','Проверить связь','Check connection','בדיקת החיבור')
  const hint=offered?<div className="bos-probe" data-connection-test="">
    <span>{w('Enter перевірить зв’язок без запиту','Enter проверит связь без запроса','Enter checks the connection without queuing a question','Enter בודק את החיבור ללא הוספת בקשה')}</span>
    <button type="button" onClick={()=>override(true)}>{w('У чергу','В очередь','Queue instead','הוספה לתור')}</button>
  </div>:null
  return {check,label,hint}
}

type Props={state:ChannelState;locale:Language;counter?:number;peek?:number;compact?:boolean}
export function DotChannel(props:Props){
  return localSeat?null:<HostedChannel {...props}/>
}
function HostedChannel({state,locale,counter,peek,compact}:Props){
  const w=words(locale)
  const [detail,expand]=useState(false),[busy,tick]=useState(false)
  const [probed,probe]=useState(false)
  const host=useRef<HTMLDetailsElement>(null)
  const s=state.result,amount=counter
  useEffect(()=>{
    if(!peek)return
    probe(true);tick(true)
    expand(true)
    state.refresh()
  },[peek])
  useEffect(()=>{
    if(compact)return
    const reveal=()=>{
      if(!host.current)return
      expand(true);state.refresh()
      host.current.querySelector('summary')?.focus({preventScroll:true})
    }
    window.addEventListener('bos:show-channel',reveal)
    return ()=>window.removeEventListener('bos:show-channel',reveal)
  },[compact,state.refresh])
  useEffect(()=>{tick(false)},[state.result?.checked,state.status])
  useEffect(()=>{
    if(!detail)return
    const down=(e:PointerEvent)=>{if(!host.current?.contains(e.target as Node))expand(false)}
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();expand(false);host.current?.querySelector('summary')?.focus()}
    }
    document.addEventListener('pointerdown',down)
    document.addEventListener('keydown',key,true)
    return ()=>{document.removeEventListener('pointerdown',down);document.removeEventListener('keydown',key,true)}
  },[detail])
  const fmt=(at:number)=>new Date(at).toLocaleTimeString(locale,{hour12:false})
  const title=channelTitle(state,locale)
  const mode=s?.notice?.status==='retry'||state.status==='offline'?'warning':s?.subscriptions?'live':s?.linked?'connected':'idle'
  const answered=s?.notice?.status==='delivered'
  const Icon=answered?CheckCheck:mode==='live'?Radio:mode==='warning'?Unplug:s?.linked?PlugZap:Cloud
  const label=w('Зв’язок із Dot','Связь с Dot','Dot connection','חיבור ל־Dot')
  if(state.status==='idle')return null
  return <details className="bos-channel" data-state={mode} data-compact={compact?'yes':'no'} ref={host}
    open={detail} onToggle={e=>{expand(e.currentTarget.open);if(!e.currentTarget.open)probe(false)}}>
    <summary aria-label={label} title={title} aria-expanded={detail}>
      <Icon aria-hidden="true"/><span>{compact?'ChatGPT':title}</span><ChevronDown aria-hidden="true"/>
    </summary>
    {detail&&<section aria-label={label}>
      <div className="bos-channel-head"><b>{label}</b>
        <button type="button" aria-label={w('Перевірити зараз','Проверить сейчас','Check now','בדיקה כעת')}
          onClick={()=>{tick(true);state.refresh()}} aria-busy={busy}><RefreshCw/></button>
      </div>
      {probed&&<div className="bos-probe-result" role="status" data-check-only="">
        {w('Перевірка з’єднання. Черга не змінилась.','Проверка соединения. Очередь не менялась.',
          'Connection check. No question was queued.','בדיקת חיבור. לא נוספה שאלה לתור.')}
      </div>}
      <dl>
        <div><dt><Cloud/>{w('Черга bOS','Очередь bOS','bOS queue','תור bOS')}</dt><dd>{amount??'—'}</dd></div>
        <div><dt><PlugZap/>ChatGPT</dt><dd>{s?s.linked?w('Підключено','Подключён','Connected','מחובר'):w('Без з’єднання','Нет связи','Not linked','לא מחובר'):'—'}</dd></div>
        <div data-grant={s?.assist?'assist':s?.linked?'counts':'none'}><dt><CheckCheck/>{w('Приватні відповіді','Личные ответы','Private replies','תשובות פרטיות')}</dt>
          <dd>{!s?'—':s.assist?w('Обрані запити','Выбранные запросы','Selected only','רק לפי בחירה'):w('Вимкнено','Отключены','Off','כבוי')}</dd></div>
        <div><dt><Radio/>{w('Підписки Dot','Подписки Dot','Dot subscriptions','מנויי Dot')}</dt><dd>{s?.subscriptions??'—'}</dd></div>
        {s?.notice?.at&&<div><dt><Clock3/>{answered?w('Сигнал прийнято','Сигнал принят','Signal accepted','האות התקבל'):w('Спроба','Попытка','Attempt','ניסיון')}</dt><dd>{fmt(s.notice.at)}</dd></div>}
      </dl>
      <p role="status">{!s?title:!s.linked?
        w('У плагінах ChatGPT підключи робочий простір bOS. Потім відкрий цей чат знову.',
        'Подключи рабочее пространство bOS в плагинах ChatGPT. Затем открой этот чат.',
        'Connect your bOS workspace in ChatGPT plugins, then reopen this chat.',
        'יש לחבר את סביבת bOS בתוספי ChatGPT ולפתוח שוב את השיחה.'):
        !s.assist?w(
          'У ChatGPT відкрий плагін компанії та онови підключення. Для приватних відповідей підтвердь dot:assist у своєму профілі. Після цього вибери запит у bOS.',
          'Обнови подключение плагина компании в ChatGPT и подтверди dot:assist для личных ответов. Затем выбери запрос в bOS.',
          'Reconnect your company plugin in ChatGPT and approve dot:assist for private replies. Then select a question in bOS.',
          'חברו מחדש את תוסף החברה ב־ChatGPT ואשרו dot:assist לתשובות פרטיות. לאחר מכן בחרו בקשה ב־bOS.'):
        !s.subscriptions?w('Залиши вкладку відкритою й попроси ChatGPT відповісти на вибраний запит bOS. Для сповіщень вибери в Dot подію bos.dot.queued.',
          'Оставь вкладку открытой и попроси ChatGPT ответить на выбранный запрос bOS. Для уведомлений выбери событие bos.dot.queued в Dot.',
          'Keep this tab open and ask ChatGPT to answer your selected bOS question. In Dot, choose bos.dot.queued to receive notifications.',
          'יש להשאיר את הלשונית פתוחה ולבקש מ־ChatGPT לענות לבקשה שנבחרה ב־bOS. להתראות בחרו באירוע bos.dot.queued ב־Dot.'):
        w('Dot отримує сповіщення з часом і станом черги. Для відповідей на обрані запити тримай вкладку відкритою.',
          'Dot получает уведомления со временем и статусом очереди. Для ответов на выбранные запросы держи вкладку открытой.',
          'Dot receives the queue state and event time. Keep this tab open for replies to questions you choose.',
          'Dot מקבל את מצב התור וזמן האירוע. יש להשאיר את הלשונית פתוחה לתשובות לבקשות שנבחרו.')}</p>
      <footer>{s&&<time>{w('Перевірено','Проверено','Checked','נבדק')} · {fmt(s.checked)}</time>}
        <a href={s?.assist?'https://chatgpt.com/dots':connectionSettings(s?.plugin)} target="_blank" rel="noopener noreferrer">{s?.assist?'Dot':w('Плагіни ChatGPT','Плагины ChatGPT','ChatGPT plugins','תוספי ChatGPT')} ↗</a></footer>
    </section>}
  </details>
}
