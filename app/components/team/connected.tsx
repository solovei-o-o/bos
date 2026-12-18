'use client'
import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,Bot,Check,Globe,Link2,Monitor,Network,RefreshCw,Trash2,X} from 'lucide-react'
import {agentPath,maxContext,providerName,providers,type Connected,type Provider,type Turn,type Usage} from '../../lib/connected-agents'
import {words} from '../../lib/journey'
import type {Journey} from '../../server/team/journey'
import {currentLocale,localeFormat} from '../i18n/core'
import {api} from '../api'
import {Modal,State,send,uid,useAction,useLoad} from './tools'
import './connected.css'

const live=(r:Turn)=>r.state==='waiting'||r.state==='running'
const number=(v:number|null)=>v===null?'—':v.toLocaleString(localeFormat())
const signal='ym:agent-change'
const text=()=>words(currentLocale())
export function progress(turn:Turn){
  const w=text()
  switch(turn.state){
    case 'waiting':return w('Передаю на Mac…','Передаю на Mac…','Passing to Mac…','מעביר ל־Mac…')
    case 'running':return turn.engine==='research'?w('Перевіряю джерела…','Проверяю источники…','Checking sources…','בודק מקורות…'):
      w('Готую відповідь…','Готовлю ответ…','Working on your answer…','מכין תשובה…')
    case 'cancelled':return w('Зупинено','Остановлено','Stopped','הופסק')
    case 'expired':return w('Зв’язок перервався. Автоповтор вимкнено.','Связь прервалась. Автоповтор отключён.','Connection lost. No automatic retry.','החיבור נותק. אין ניסיון חוזר אוטומטי.')
    case 'failed':return w('Немає відповіді. Перевірте підключення на Mac.','Нет ответа. Проверьте подключение на Mac.',
      'No answer. Check the connection on your Mac.','אין מענה. בדקו את חיבור ה־Mac.')
    default:return turn.answer??''
  }
}
function brief(s:Journey){
  const w=words(s.language)
  // This is the complete user-visible attachment. No customer identifiers,
  // contact details, message excerpts or typed drafts are selected by default.
  const lines=[
    s.day+' · '+s.position+' · '+s.department,
    w('Мої задачі','Мои задачи','My tasks','המשימות שלי')+' · '+s.tasks.length,
    w('Виконано сьогодні','Сделано сегодня','Completed today','הושלם היום')+' · '+s.evidence.today,
    ...s.tasks.filter(a=>!a.protected&&a.status!=='done').slice(0,5).map(a=>a.day+' · '+a.status+' · '+a.title)
  ]
  return lines.join('\n').slice(0,maxContext)
}
export function usePrivateRelay(visible:boolean){
  const [choice,pick]=useState<Provider|null>()
  const [selection,open]=useState(false)
  const [context,attach]=useState('')
  const [previous,prepend]=useState<{messages:Turn[];end:boolean}>()
  const q=useLoad<Connected>(visible?agentPath:null,30000)
  const {revalidate}=q
  const warmed=useRef(0)
  // Mobile tabs can sleep through a desktop restart. Check the registration
  // as the user starts typing, while the draft remains on this device.
  const warm=()=>{
    const now=Date.now()
    if(!visible||now-Math.max(q.at??0,warmed.current)<4500)return
    warmed.current=now
    revalidate()
  }
  const action=useAction(()=>window.dispatchEvent(new Event(signal)))
  const online=q.data?.engines??[]
  const automatic=choice===undefined&&!q.error&&q.data?.work==='auto'&&online.includes('codex')
  const active=automatic?'codex' as const:choice??null
  const messages=q.data?.messages
  const waiting=messages?.some(live)??false
  const turn=messages?.at(-1)
  const changed=turn&&turn.id+turn.state
  useEffect(()=>{
    if(!visible||!waiting&&!automatic)return
    const id=window.setInterval(revalidate,waiting?3200:11000)
    return ()=>window.clearInterval(id)
  },[waiting,visible,automatic,revalidate])
  useEffect(()=>{
    if(!visible)return
    window.addEventListener(signal,revalidate)
    return ()=>window.removeEventListener(signal,revalidate)
  },[visible,revalidate])
  const data=q.data?[...new Map([...(previous?.messages??[]),...q.data.messages].map(r=>[r.id,r])).values()]:[]
  const available=!q.error&&!!q.data
  const sendNow=async(prompt:string,nonce?:string,persistent?:string)=>{
    if(!active||!available||!online.includes(active)||!q.data?.device||waiting)return false
    const device=q.data.device
    const ok=await action.run(async()=>{
      const request={action:'ask',id:nonce||uid(),device,engine:active,persistent,
        prompt,context:active==='research'||q.data?.attachments===false?'':context}
      try{await send(agentPath,request)}
      catch(e){
        if((e as {status?:number}).status===409){
          // An old tab must not replay a private question to a new computer.
          revalidate()
          const fresh=await api<Connected>(agentPath).catch(()=>null)
          if(fresh?.messages.some(m=>m.id===request.id&&m.engine===active&&m.prompt===prompt&&m.context===request.context))return
          if(fresh&&fresh.device!==device)throw new Error(text()(
            'Підключення до Mac змінилося. Чернетка збережена. Перевірте підключення й надішліть ще раз.',
            'Подключение к Mac изменилось. Черновик сохранён. Проверьте подключение и отправьте ещё раз.',
            'The Mac connection changed. Your draft is here. Check the connection and send again.',
            'החיבור ל־Mac השתנה. הטיוטה נשמרה. בדקו את החיבור ושלחו שוב.'))
        }
        throw e
      }
    },'','sent')
    if(ok)attach('')
    return ok
  }
  const select=(value:Provider|null)=>{pick(value);attach('');open(false);action.clear()}
  const toggleWork=async()=>{
    const link=q.data
    if(!link?.work||!link.device||action.busy)return
    const enabled=link.work!=='auto'
    if(await action.run(()=>send(agentPath,{action:'work',enabled,device:link.device}))){
      pick(enabled?undefined:null);attach('');revalidate()
    }
  }
  const more=async()=>{
    if(!data.length)return
    await action.run(async()=>{
      const earlier=await api<Connected>(agentPath+'?before='+data[0].requested)
      prepend({messages:[...earlier.messages,...data],end:!earlier.earlier})
    })
  }
  function control(r:Turn){
    if(action.busy)return
    const cancel=live(r)
    if(!cancel&&!window.confirm(text()('Видалити цей обмін з Astra? Копія у провайдера залишиться.',
      'Удалить этот обмен из Astra? Копия у провайдера останется.','Remove this exchange from Astra? Its provider copy stays.',
      'למחוק את ההודעות האלה מ־Astra? העותק אצל הספק יישאר.')))return
    void action.run(async()=>{
      await send(agentPath,{action:cancel?'cancel':'forget',id:r.id})
      if(!cancel)prepend(undefined)
    })
  }
  return {data,active,automatic,warm,toggleWork,attach,context:q.data?.attachments===false?'':context,selection,open,select,action,available,online,waiting,q,sendNow,control,changed,
    more,earlier:previous?!previous.end:q.data?.earlier,ready:!active||online.includes(active)&&available&&!waiting}
}
export function useConnected(s:Journey,visible:boolean,home=false){
  const {data,...connection}=usePrivateRelay(visible)
  const [requested,choose]=useState<string>()
  const brain=connection.active==='codex'?connection.q.data?.brain:undefined
  const key=connection.q.data?.device
  useEffect(()=>{choose(undefined)},[key,brain?.model,brain?.persistent])
  const persistent=brain?.persistent&&requested===brain.model?brain.model:undefined
  const merged=[
    ...(home?s.messages.slice(-6):s.messages).map(m=>({...m,turn:undefined as Turn|undefined})),
    ...data.flatMap(r=>[{who:'me' as const,text:r.prompt,time:new Date(r.requested).toISOString(),turn:r,record:undefined,engine:undefined},
      {who:'pilot' as const,text:progress(r),time:new Date(r.finished??r.started??r.requested).toISOString(),turn:r,record:undefined,engine:undefined}])
  ].sort((a,b)=>Date.parse(a.time)-Date.parse(b.time))
  return {s,...connection,brain,persistent,choose,log:home?merged.slice(-6):merged}
}
type Connection=ReturnType<typeof useConnected>
export function EngineButton({c}:{c:Connection}){
  const w=text()
  const label=w('Моя модель','Моя модель','My model','המודל שלי')
  return <button type="button" data-agent-menu aria-pressed={!!c.active} title={label} aria-label={label}
    onClick={()=>{c.open(true);c.q.revalidate()}}><Network size={15}/>{c.active?providerName[c.active]:label}
    {!!c.online.length&&<i/>}</button>
}
export function EngineState({c}:{c:Connection}){
  const w=text()
  if(!c.active)return c.action.feedback
  return <>{c.action.feedback}<div className="yn-using">
    <button className="ym-link" type="button" onClick={()=>c.open(true)}>
      <Monitor size={14}/>{providerName[c.active]} · {c.online.includes(c.active)?c.automatic&&!c.context?w('Синхронізація · Мій день','Синхронизация · Мой день','Sync · My day','סנכרון · היום שלי'):c.context?w('З контекстом','С контекстом','With context','עם הקשר'):w('Лише запит','Только запрос','Question only','רק השאלה'):w('Немає зв’язку','Нет связи','Offline','לא מחובר')}
    </button>
    <button type="button" className="ym-icon" aria-label={w('Повернутись до Astra','К Astra','Back to Astra','חזרה ל־Astra')} onClick={()=>c.select(null)}><X size={14}/></button>
  </div></>
}
export function TokenReport(){
  const q=useLoad<{rows:Usage[]}>(agentPath+'?view=usage',30000)
  const w=text()
  return <section className="yn-usage">
    <strong>{w('Використання за 30 днів','Использование за 30 дней','Usage in 30 days','שימוש ב־30 ימים')}</strong>
    <State query={q}/>
    {q.data?.rows.map(r=><div key={r.member+r.engine}>
      <bdi>{r.name} · {providerName[r.engine]}</bdi>
      <span>{w('В роботі','В работе','Running','בתהליך')} {r.running} · {r.average==null?'—':number(Math.round(r.average/1000))+' s'}</span>
      <small>{w('Завершено','Завершено','Completed','הושלמו')} {r.completed} / {r.requests} · {w('З вимірюванням','Измерено','Measured','מדידות')} {r.observed}</small>
      <small dir="ltr">IN {number(r.input)} · OUT {number(r.output)} · Cache {number(r.cached)}</small>
    </div>)}
    {!q.data?.rows.length&&q.data&&<small>{w('У цьому просторі поки немає запитів до підключених моделей.','В этом пространстве пока нет запросов к подключённым моделям.',
      'No requests to connected models in this workspace yet.','אין עדיין בקשות למודלים מחוברים.')}</small>}
    <small>{w('Запити з Astra та робочої гілки. Кеш входить до IN. Прочерк означає, що провайдер не надав даних.',
      'Запросы из Astra и рабочей ветки. Кеш входит в IN. Прочерк означает, что данных нет.',
      'Astra and connected work thread requests. Cache is part of IN. A dash means the provider did not report a value.',
      'בקשות מ־Astra ומשיחת העבודה. המטמון כלול בקלט. מקף מציין נתון חסר.')}</small>
  </section>
}
export function EnginePanel({c}:{c:Connection}){
  const w=text(),link=c.q.data,owner=c.s.role==='owner'
  const summary=brief(c.s)
  const active=c.active
  const disconnect=async()=>{
    if(!link?.device||!window.confirm(w('Зупинити чергу й від’єднати цей Mac?','Остановить очередь и отключить Mac?','Stop the queue and disconnect this Mac?','לעצור את התור ולנתק את ה־Mac?')))return
    if(await c.action.run(()=>send(agentPath,{action:'disconnect',device:link.device})))c.select(null)
  }
  return <Modal title={w('Асистент і моделі','Ассистент и модели','Assistant and models','העוזר והמודלים')} onClose={()=>c.open(false)}>
    <div className="yn-panel ym-stack">
      <small>{w('Модель відповідає в цьому приватному чаті. Дії у просторі виконує Astra за вашими правами.',
        'Модель отвечает в этом личном чате. Действия в пространстве выполняет Astra с вашими правами.',
        'Answers appear in this private chat. Astra uses your workspace permissions for actions.',
        'התשובות יופיעו בשיחה הפרטית. Astra תבצע פעולות בהתאם להרשאות שלך.')}</small>
      <State query={c.q}/>
      {link?.work&&<div className="ym-stack yn-sync">
        <label><input type="checkbox" checked={link.work==='auto'} disabled={c.action.busy} onChange={()=>void c.toggleWork()}/>
          {w('Синхронізувати з Codex · Мій день','Синхронизировать с Codex · Мой день','Sync with Codex · My day','סנכרון עם Codex · היום שלי')}</label>
        <small>{w('Нові запитання та відповіді видно тут і в одній робочій гілці ChatGPT. Команди простору виконує Astra. Пауза зупиняє активний запит. Інші чати залишаються приватними.',
          'Новые вопросы и ответы видны здесь и в одной рабочей ветке ChatGPT. Команды выполняет Astra. Пауза останавливает текущий запрос. Другие чаты остаются приватными.',
          'New questions and answers appear here and in one ChatGPT Work thread. Astra handles workspace commands. Pausing cancels the current request. Other chats stay private.',
          'שאלות ותשובות חדשות יופיעו כאן ובשיחת עבודה אחת ב־ChatGPT. פקודות לסביבת העבודה יבוצעו ב־Astra. השהיה תעצור את הבקשה הפעילה. שאר השיחות פרטיות.')}</small>
      </div>}
      <div className="yn-list">
        <button type="button" aria-pressed={!active} data-engine="workspace" onClick={()=>c.select(null)}><Bot size={17}/>Astra{!active&&<Check size={16}/>}</button>
        {providers.map(key=>{
          const Icon=key==='research'?Globe:Monitor
          return <button key={key} type="button" aria-pressed={active===key} data-engine={key} disabled={!c.online.includes(key)}
            onClick={()=>c.select(key)}><Icon size={17}/>{providerName[key]}{active===key?<Check size={16}/>:<small>{c.online.includes(key)?'Mac':'Offline'}</small>}</button>
        })}
      </div>
      {c.brain?.persistent&&<label><input type="checkbox" data-agent="persistent" checked={!!c.persistent} disabled={c.waiting} onChange={e=>c.choose(e.target.checked?c.brain?.model:undefined)}/><bdi>{c.brain.model}</bdi> · Persistent</label>}
      {active&&active!=='research'&&c.q.data?.attachments!==false&&<details open={!!c.context}>
        <summary>{w('Контекст одного запиту','Контекст одного запроса','Context for one question','הקשר לשאלה אחת')}</summary>
        <p dir="auto">{c.context||summary}</p>
        <label><input type="checkbox" checked={!!c.context} onChange={e=>c.attach(e.target.checked?summary:'')}/>
          {w('Додати до наступного запиту','Добавить к следующему запросу','Include in next question','הוספה לשאלה הבאה')}</label>
      </details>}
      <small>{w('На Mac відкрийте «Моделі» в панелі застосунку. Для Codex потрібен вхід у ChatGPT, для Claude потрібен ключ Anthropic. Для пошуку в інтернеті використовуйте лише публічні запити.',
        'На Mac откройте «Модели» на панели приложения. Для Codex войдите в ChatGPT, для Claude нужен ключ Anthropic. Для веб-поиска используйте только открытые сведения.',
        'Open Models on your Mac. Sign into ChatGPT for Codex or provide an Anthropic key for Claude. Use only public queries for web research.',
        'פתחו מודלים ב־Mac. התחברו ל־ChatGPT עבור Codex או הזינו מפתח Anthropic עבור Claude. חיפוש באינטרנט מיועד למידע ציבורי בלבד.')}</small>
      <div className="ym-row ym-wrap">
        {typeof navigator!=='undefined'&&navigator.userAgent.includes('BOSWindow/6.4')&&
          <button type="button" className="ym-btn" onClick={()=>window.dispatchEvent(new Event('ym:models'))}>
            <Monitor size={14}/>{w('Налаштувати на Mac','Настроить на Mac','Manage on Mac','ניהול ב־Mac')}
          </button>}
        <button className="ym-btn" type="button" onClick={c.q.revalidate}><RefreshCw size={14}/>{w('Перевірити','Проверить','Refresh','ריענון')}</button>
        {link?.device&&<button className="ym-link" type="button" onClick={()=>void disconnect()}><Link2 size={14}/>{w('Від’єднати Mac','Отключить Mac','Disconnect Mac','ניתוק Mac')}</button>}
      </div>
      {owner&&<TokenReport/>}
    </div>
  </Modal>
}
export function TurnTools({turn,c}:{turn:Turn;c:Connection}){
  const w=text()
  return <div className="yn-tools">
    {turn.model&&<small>{turn.model}{turn.input!==null&&turn.output!==null?' · '+number(turn.input+turn.output)+' tokens':''}</small>}
    {turn.answer&&turn.engine==='research'&&[...new Set(turn.answer.match(/https:\/\/[^\s()<>"\]]+/gu))].slice(0,8).map(ref=>{
      const url=URL.parse(ref.replace(/[.,!?;]+$/,''))
      return url&&!url.username&&!url.password&&url.host&&url.protocol==='https:'?
        <a key={ref} href={url.href} rel="noopener noreferrer" target="_blank">{url.hostname}<ArrowUpRight size={12}/></a>:null
    })}
    <button className="ym-link" type="button" onClick={()=>c.control(turn)} disabled={c.action.busy}>
      {live(turn)?<><X size={13}/>{w('Зупинити','Остановить','Stop','עצירה')}</>:<><Trash2 size={13}/>{w('Видалити','Удалить','Remove','מחיקה')}</>}
    </button>
  </div>
}
