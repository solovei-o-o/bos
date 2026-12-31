import {useEffect,useRef,useState} from 'react'
import {Check,ChevronLeft,ChevronRight,ClipboardCheck,CloudOff,Inbox,Link2,LoaderCircle,Pause,Play,RefreshCw,RotateCcw,ShieldCheck,Unlink,X} from 'lucide-react'
import {localSeat} from '../../../lib/server-seat'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
import {dotLink} from './cloud'
import {command,consume,valid,route,timelineClock,timelineZone,clockDetail,useFocusRun,type Destination} from './focus-session'
export {isFocusQuery,useFocusRun} from './focus-session'

type Focus=ReturnType<typeof useFocusRun>
export function FocusCard({focus:f,visit}:{focus:Focus;visit?:(desk:Destination)=>void}){
  const {locale}=useI18n(),w=words(locale)
  const {run:r,stage}=f
  if(!r||!stage)return null
  const done=stage==='verified',bad=stage==='failed',totals=r.totals&&!f.replay&&f.live?f.live:r.totals
  const labels=[w('Старт','Старт','Start','התחלה'),w('План','План','Plan','תוכנית'),
    w('Вхідні','Входящие','Inbox','דואר נכנס'),w('Звірено','Сверено','Verified','אומת')]
  const clock=(at?:number)=>at?new Date(at).toLocaleTimeString(locale,{hourCycle:'h23'}):''
  const replay=w('Повторити шлях','Повторить путь','Replay path','הצגה חוזרת')
  const cursor=f.replay?route.indexOf(f.replay):-1
  const close=w('Закрити','Закрыть','Close','סגירה')
  const check=w('Перевірити зараз','Проверить сейчас','Check now','בדיקה כעת')
  const waiting=<LoaderCircle className="cw-spin"/>
  const ms=Math.max(0,(r.end??r.start)-r.start)
  const rows=[
    {key:'plan',Icon:ClipboardCheck,title:w('Завдання','Задачи','Tasks','משימות'),total:totals?.tasks},
    {key:'expenses',Icon:ShieldCheck,title:w('Фінансові запити','Финансовые запросы','Expense requests','בקשות הוצאה'),total:totals?.expenses},
    {key:'queue',Icon:Inbox,title:localSeat?w('Відкриті запити','Открытые запросы','Open requests','בקשות פתוחות'):w('У черзі Dot','В очереди Dot','In Dot’s queue','בתור Dot'),total:totals?.pending}
  ] as const
  const duration=new Intl.NumberFormat(locale,{style:'unit',unit:ms>=1000?'second':'millisecond',maximumFractionDigits:2}).format(ms>=1000?ms/1000:ms)
  return <aside className="cw-run" data-run={stage} data-source={r.from} data-channel={r.trace?.channel} data-replay={f.replay?'yes':'no'} aria-label="Dot · Cloud 3D">
    <header><span>{f.replay?w('Повтор','Повтор','Replay','שידור חוזר'):r.from==='chatgpt'?'ChatGPT · Dot':'Dot · bOS'}</span>
      {r.trace&&!f.replay?<time dir="ltr" title={clockDetail(r.trace.steps.at(-1)!.at)}>{timelineClock.format(r.trace.steps.at(-1)!.at)} · {r.trace.steps.length}/4</time>:<time>{clock(r.start)}</time>}
      {r.end&&<button aria-label={close} onClick={f.dismiss}><X/></button>}</header>
    <div role="status" aria-live="polite">
      <strong>{bad?w('Перевірку не завершено','Проверка не завершена','Check incomplete','הבדיקה לא הושלמה'):
        done?w('Перевірено','Проверено','Verified','נבדק')+' · '+duration:
        stage==='plan'?w('Звіряю пріоритети','Сверяю приоритеты','Checking priorities','בדיקת סדרי עדיפויות'):
        stage==='expenses'?w('Фінансові запити','Финансовые запросы','Expense requests','בקשות הוצאה'):
        w('Читаю чергу Dot','Читаю очередь Dot','Reading the Dot queue','קריאת תור Dot')}</strong>
      {!f.replay&&r.trace&&<div className="cw-trace" role="group" aria-label={'Dot · '+timelineZone} data-zone={timelineZone}>
        {r.trace.steps.map(({phase,at},i)=><span key={phase} data-phase={phase} data-at={at}>{labels[i]}
          <time dir="ltr" title={clockDetail(at)} dateTime={new Date(at).toISOString()}>{timelineClock.format(at)}</time></span>)}
      </div>}
      {done&&!f.replay&&totals&&<small className="cw-life" data-lifecycle="">
        <span>Dot</span>
        <span>{w('На перевірку','На проверку','For review','לבדיקה')} <b>{totals.review}</b></span>
        <span>{w('З відповіддю','С ответом','Answered','נענו')} <b>{totals.answered}</b></span>
        <span>{w('Застосовано','Применено','Applied','הוחלו')} <b>{totals.applied}</b></span>
      </small>}
      {done&&!f.replay&&totals?.work&&totals.tasks>0&&<small className="cw-life" data-work="">
        <span>{w('План','План','Plan','תוכנית')}</span>
        <span>{w('Заплановано','Запланировано','Planned','מתוכנן')} <b>{totals.work.planned}</b></span>
        <span>{w('У роботі','В работе','Active','בעבודה')} <b>{totals.work.active}</b></span>
        <span>{w('Заблоковано','Заблокировано','Blocked','חסום')} <b>{totals.work.blocked}</b></span>
      </small>}
      {rows.map(({key,Icon,title,total},i)=>{
        const read=f.replay?route.indexOf(f.replay)>i:key==='queue'?done:!!r.plan
        const enter=!!totals&&(!!visit||!!f.replay)
        const visible=read&&totals
        const active=f.flight===key
        return <button type="button" className="cw-stop" data-stop={key} key={key} aria-current={active?'step':undefined}
          disabled={!enter} onClick={()=>{if(f.replay)f.seek(key);else if(enter)visit?.(key)}}>
          <Icon/>{title}<i/>{read?<Check/>:bad?'—':active||(!f.replay&&stage==='plan'&&i<2)?waiting:'·'}
          {visible&&<b>{total}</b>}{enter&&!f.replay&&<span aria-hidden>›</span>}
        </button>
      })}
    </div>
    {f.replay&&<footer className="cw-playback" dir="ltr">
      <button disabled={cursor===0} onClick={()=>f.seek(route[cursor-1])} aria-label={w('Попередня дія','Предыдущее действие','Previous step','שלב קודם')}><ChevronLeft/></button>
      <button aria-pressed={f.held} onClick={()=>f.hold(!f.held)} aria-label={f.held?
        w('Продовжити повтор','Продолжить повтор','Resume replay','המשך הצגה'):w('Затриматися на дії','Остановиться на действии','Hold this step','השהיה בשלב זה')}>
        {f.held?<Play/>:<Pause/>}</button>
      <span>{cursor+1} / {route.length}</span>
      <button disabled={cursor===route.length-1} onClick={()=>f.seek(route[cursor+1])} aria-label={w('Наступна дія','Следующее действие','Next step','שלב הבא')}><ChevronRight/></button>
    </footer>}
    {r.end&&!f.replay&&<footer>
      {totals?<button onClick={f.play}><RotateCcw/>{replay}</button>:<CloudOff/>}
      <button onClick={f.start} title={check} aria-label={check}><RefreshCw/>{!totals&&check}</button>
    </footer>}
    {!f.replay&&r.from==='chatgpt'&&totals&&<small>{r.delivered===undefined?'…':r.delivered?
      w('Підсумок отримав сервер Dot','Итог получил сервер Dot','Dot server received the counts','שרת Dot קיבל את הספירות'):
      w('Доставку не підтверджено','Доставка не подтверждена','Delivery unconfirmed','המסירה לא אושרה')}</small>}
  </aside>
}
export function FocusActions({focus,open,owner,disabled}:{focus:Focus;open:()=>void;owner:boolean;disabled:boolean}){
  const {locale}=useI18n(),w=words(locale)
  const [endpoint,set]=useState(''),[error,fail]=useState(false)
  const connected=focus.connection==='linked'
  async function manage(){
    fail(false)
    try{
      if(connected){await focus.unlink();set('')}
      else set((await dotLink<{endpoint:string}>('enroll')).endpoint)
    }catch{fail(true)}
  }
  return <div className="cw-quick">
    <button type="button" disabled={disabled} onClick={open}><ClipboardCheck/>{w('Пріоритети й черга Dot','Приоритеты и очередь Dot','Priorities and Dot queue','סדרי עדיפויות ותור Dot')}</button>
    {(connected||owner&&focus.connection==='idle')&&<button type="button" onClick={manage} disabled={disabled} title={connected?
      w('Від’єднати ChatGPT','Отключить ChatGPT','Disconnect ChatGPT','ניתוק ChatGPT'):
      w('Підключити ChatGPT','Подключить ChatGPT','Connect ChatGPT','חיבור ChatGPT')}>{connected?<><Unlink/>{w('Від’єднати ChatGPT','Отключить ChatGPT','Disconnect ChatGPT','ניתוק ChatGPT')}</>:<><Link2/>ChatGPT</>}</button>}
    {endpoint&&!connected&&<small>{w('MCP для ChatGPT · реєстрація відкрита на 10 хв','MCP для ChatGPT · регистрация открыта на 10 мин','ChatGPT MCP · registration open for 10 min','הרשמת MCP פתוחה לעשר דקות')}<br/><bdi>{endpoint}</bdi></small>}
    {error&&<small role="alert">{w('Не вдалося змінити підключення','Не удалось изменить подключение','Could not update connection','שינוי החיבור נכשל')}</small>}
  </div>
}
export function DotConsent(){
  const {locale}=useI18n(),w=words(locale)
  const [ref]=useState(()=>command('connectDot'))
  const [state,set]=useState<'loading'|'ready'|'stopped'|'failed'|'saving'>('loading')
  const [client,display]=useState('')
  const [local,setLocal]=useState(false),dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const modal=dialog.current
    if(!modal)return
    modal.showModal()
    return ()=>modal.close()
  },[ref])
  const [assist,privateScope]=useState(false),[accepted,check]=useState(false)
  useEffect(()=>{
    if(!valid(ref))return
    const ac=new AbortController()
    void dotLink<{name:string;host:string;scope:string;assist?:boolean;port?:number}>('inspect',{ref},ac.signal).then(data=>{
      const port=data.port??0
      const device=data.host==='127.0.0.1'&&data.name==='Codex'&&Number.isInteger(port)&&port>=1024&&port<=65535&&!data.assist
      if(data.scope!=='focus:read'||(!device&&(!['chatgpt.com','chat.openai.com'].includes(data.host)||data.port!==undefined)))throw Error()
      if(ac.signal.aborted)return
      display(data.name+' · '+data.host+(device?':'+port:''))
      setLocal(device);privateScope(data.assist===true);set('ready')
    }).catch(()=>{if(!ac.signal.aborted)set('failed')})
    return ()=>ac.abort()
  },[ref])
  if(!valid(ref)||state==='stopped')return null
  const stop=()=>{consume('connectDot');set('stopped')}
  async function decide(allow:boolean){
    if(state==='failed'){stop();return}
    if(state==='saving'||allow&&(state!=='ready'||(assist||local)&&!accepted))return
    set('saving')
    try{
      const data=await dotLink<{next?:string}>(allow?'allow':'decline',{ref,...(allow&&assist?{assist:true}:{}),...(allow&&local?{local:true}:{})})
      if(!allow){stop();return}
      const url=new URL(data.next!)
      if(!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(url.origin)||url.pathname!=='/oauth/finish')throw Error()
      location.replace(url.href)
    }catch{set('failed')}
  }
  return <dialog className="cw-consent" ref={dialog} aria-modal="true" aria-labelledby="cw-client"
    onCancel={e=>{e.preventDefault();if(state!=='saving')void decide(false)}}><section>
    <Link2/><strong id="cw-client"><bdi>{client||'bOS'}</bdi></strong>
    <p>{state==='failed'?w('Запит недоступний. Повтори підключення зі свого пристрою.','Запрос недоступен. Повтори подключение со своего устройства.','Request unavailable. Restart the connection from your device.','הבקשה אינה זמינה. התחילו את החיבור מחדש מהמכשיר שלכם.'):
      local?w('Codex отримає підсумки черги, завдань і витрат, типи та час дій команди. Доступ лише для читання, без текстів запитів. Він діє до 30 днів і завершується разом із підключенням ChatGPT.',
        'Codex получит сводку очереди, задач и расходов, типы и время действий команды. Доступ только для чтения, без текста запросов. До 30 дней и не дольше подключения ChatGPT.',
        'Codex can read counts for Dot, tasks and expenses, and team activity types and times. No message content. This read-only connection ends with your ChatGPT link or after 30 days, whichever comes first.',
        'ל־Codex תהיה גישה לספירות התור, המשימות וההוצאות, סוגי פעולות הצוות וזמניהן, ללא תוכן. גישה לקריאה בלבד עד 30 ימים או עד לניתוק ChatGPT, המוקדם מביניהם.'):
      w('Дозволити перевірку на 30 днів? ChatGPT побачить підсумки черги, завдань і витрат, типи та час дій без вмісту. У власника звіт охоплює команду. Сповіщення надсилаються лише за підпискою.',
      'Разрешить проверку на 30 дней? ChatGPT увидит сводку очереди, задач и расходов, типы и время действий без содержания. У владельца отчёт включает команду. Уведомления только по подписке.',
      'Allow checks for 30 days? ChatGPT can read counts for Dot, tasks and expenses, and activity types and times without their content. Owners see team totals. Notifications require a subscription.',
      'לאפשר בדיקות למשך 30 יום? ChatGPT יראה ספירות בתור, משימות, הוצאות, סוגי פעולות ושעות ללא תוכן. לבעלים יש סיכום של הצוות. התראות דורשות הרשמה.')}</p>
    {local&&state!=='failed'&&<label className="cw-private-scope"><input type="checkbox" checked={accepted} onChange={e=>check(e.target.checked)}/>
      <span>{w('Я щойно запустив вхід Codex на цьому комп’ютері й хочу повернутися до нього.',
        'Я только что запустил вход Codex на этом компьютере и хочу вернуться к нему.',
        'I just started Codex sign-in on this computer and want to return to it.',
        'התחלתי כעת כניסה ל־Codex במחשב הזה וברצוני לחזור אליו.')}</span></label>}
    {assist&&state!=='failed'&&<label className="cw-private-scope"><input type="checkbox" checked={accepted} onChange={e=>check(e.target.checked)}/>
      <span>{w('Також дозволяю ChatGPT читати текст запитів, які я надішлю з увімкненим Dot, і залишати приватну відповідь. На кожен запит є 10 хвилин. Учасники її не бачать. Можна вимкнути перед надсиланням.',
        'Также разрешаю ChatGPT читать текст запросов, отправленных с включённым Dot, и оставлять личный ответ. На каждый запрос есть 10 минут. Участники его не видят. Можно отключить перед отправкой.',
        'Also let ChatGPT read questions I send with Dot enabled and save a private answer. Each request expires in 10 minutes. Other members cannot see the answer. I can turn this off before sending.',
        'אישור ל־ChatGPT לקרוא בקשות שאשלח עם Dot פעיל ולשמור תשובה פרטית. כל בקשה תקפה לעשר דקות. חברים אחרים לא יראו את התשובה. אפשר לכבות לפני השליחה.')}</span></label>}
    <button disabled={state==='saving'||state==='loading'} onClick={()=>void decide(false)}>{w('Скасувати','Отмена','Cancel','ביטול')}</button>
    {state!=='failed'&&<button disabled={state!=='ready'||(assist||local)&&!accepted} onClick={()=>void decide(true)}>{w('Підключити','Подключить','Connect','חיבור')}</button>}
  </section></dialog>
}
