import {deskFetch} from '../../../lib/desk-fetch'
'use client'
import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,CalendarDays,ChartNoAxesColumn,ClipboardCheck,Inbox,Wallet,Check,ChevronRight,Code2,LoaderCircle,MessagesSquare,Monitor,ShieldCheck,X} from 'lucide-react'
import {words} from '../../../lib/journey'
import {queueChanged} from '../../../lib/workspace-sync'
import {serverSeat,showSidecar} from '../../../lib/server-seat'
import type {Page} from '../../../lib/team-navigation'
import {ui} from '../../i18n/interface'
import {useI18n} from '../../i18n'
import type {Desk} from '../tools'
import {useFeedback} from '../feedback'
import {useThreadDraft} from '../messenger-state'
import {AgentBar} from '../agent-bar'
import {usePrivateRelay,progress} from '../connected'
import {destination,inspect,shortcutsFor,type Insight} from './intent'
import './console.css'

type Sheet='tools'|'profile'|'privacy'
type Props={
 desk:Desk;pages:Page[];talk:()=>void;move:(p:Page)=>void;open:(url:string)=>unknown
 disabled:boolean;working:(s:boolean)=>void;explore:()=>void
}
export function Console({desk,pages,talk,move,disabled,working,open,explore}:Props){
  const {locale}=useI18n(),w=words(locale)
  const [sheet,show]=useState<Sheet>(),[card,setCard]=useState<Insight>()
  const [request,follow]=useState<string>(),[loading,read]=useState(false)
  const area=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null)
  const abort=useRef<AbortController|null>(null)
  const saved=useThreadDraft('assistant')
  const {cue}=useFeedback()
  const bridge=usePrivateRelay(!disabled&&!desk.rehearsal&&!serverSeat)
  const linked=!desk.rehearsal&&bridge.available&&bridge.online.includes('codex')
  const ai=linked&&bridge.active==='codex'
  const route=ai?'codex:'+bridge.q.data?.device:undefined
  const changed=!!saved.text&&(saved.via!==route)
  const brain=ai?bridge.q.data?.brain:undefined
  const [effort,choose]=useState<string>()
  const persistent=desk.assistantTier!=='chat'&&brain?.persistent&&brain.model===effort?brain.model:undefined
  const title=brain?brain.model.replace(/^gpt-([0-9.]+)-astra$/i,'GPT-$1 Astra'):undefined
  useEffect(()=>{choose(undefined)},[bridge.q.data?.device,brain?.model])
  const current=bridge.data.find(m=>m.id===request)
  const busy=loading||bridge.action.busy||!!request&&!current&&!bridge.q.error||!!current&&['waiting','running'].includes(current.state)
  const role=desk.assistantTier
  const preset=serverSeat?'ChatGPT · Dot':role==='control'?'Skydive + Codex':role==='lead'?'Codex':'ChatGPT'
  const shortcut=shortcutsFor(w).filter(([id])=>pages.some(p=>p.id===id))
  const suggested=desk.owner?['finance','leads','plan']:desk.role==='finance'?['finance','plan','calendar']:
    shortcut.some(([k])=>k==='traffic')?['traffic','plan','calendar']:['leads','plan','calendar','chat']
  const icons={finance:Wallet,leads:Inbox,traffic:ChartNoAxesColumn,plan:ClipboardCheck,calendar:CalendarDays,chat:MessagesSquare}
  const picks=suggested.flatMap(key=>shortcut.filter(([id])=>id===key)).slice(0,3)
  const quick=w('Дії у просторі','Действия в пространстве','Workspace actions','פעולות במרחב')
  const profile=w('Профіль помічника','Профиль помощника','Assistant profile','פרופיל עוזר')
  const close=w('Закрити','Закрыть','Close','סגירה')
  const dialog=w('Увесь чат','Весь чат','Full chat','כל השיחה')
  const lookup=w('У просторі','В пространстве','Workspace','במרחב')
  const demo=w('Демо','Демо','Demo','הדגמה')
  const prompt=ai||serverSeat?w('Напиши в ChatGPT…','Напиши в ChatGPT…','Message ChatGPT…','הודעה ל־ChatGPT…'):
    role==='control'||desk.role==='finance'?w('Коли буде касовий розрив?','Когда будет кассовый разрыв?','Ask about cash shortfalls or today’s plan…','שאלו על תזרים או על התכנון להיום…'):
    w('Що в плані на день?','Что в плане на день?','What’s on my agenda?','מה התכנון להיום?')
  const unavailable=w('Дані недоступні. Перевір підключення й повтори.','Данные недоступны. Проверь подключение и повтори.',
    'Data unavailable. Check the connection and try again.','אין גישה לנתונים. בדקו את החיבור ונסו שוב.')
  function focus(){input.current?.focus({preventScroll:true})}
  function dismiss(){
    show(undefined);setCard(undefined);follow(undefined);bridge.action.clear()
  }
  function toggle(next:Sheet){
    if(sheet===next){show(undefined);focus()}
    else show(next)
  }
  useEffect(()=>{
    working(busy)
    return ()=>working(false)
  },[busy,working])
  useEffect(()=>()=>{
    abort.current?.abort()
  },[])
  useEffect(()=>{
    if(disabled){abort.current?.abort();dismiss()}
  },[disabled])
  useEffect(()=>{
    if(!request||current)return
    const timeout=setTimeout(()=>{follow(undefined);setCard({source:'ChatGPT',heading:unavailable,detail:dialog})},10000)
    return ()=>clearTimeout(timeout)
  },[request,current])
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(document.querySelector('dialog[open],[aria-modal=true]')||e.defaultPrevented)return
      if(e.key==='Escape'&&area.current?.contains(e.target as Node)){
        e.preventDefault()
        if(sheet)show(undefined)
        else if(busy)input.current?.blur()
        else dismiss()
      }
      if((e.metaKey||e.ctrlKey)&&!e.shiftKey&&e.code==='KeyJ'&&!e.altKey&&area.current?.offsetHeight){
        e.preventDefault();focus()
      }
    }
    const away=(e:PointerEvent)=>{if(!area.current?.contains(e.target as Node))show(undefined)}
    window.addEventListener('keydown',key)
    if(sheet)document.addEventListener('pointerdown',away)
    return ()=>{window.removeEventListener('keydown',key);document.removeEventListener('pointerdown',away)}
  },[sheet,busy])
  async function ask(forced?:string){
    const text=forced?shortcut.find(([id])=>id===forced)?.[1]??forced:saved.text.trim()
    if(disabled||busy||!text||abort.current)return
    if(!forced&&changed)return
    if(!forced&&saved.intent){talk();return}
    const controller=new AbortController()
    abort.current=controller;read(true);dismiss()
    const page=destination(text,pages,forced)
    if(page)move(page)
    try{
      if(!forced&&serverSeat){
        const r=await deskFetch('/api/act',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
          headers:{'X-bOS':'7','Content-Type':'application/json'},signal:AbortSignal.any([controller.signal,AbortSignal.timeout(16000)]),
          body:JSON.stringify({action:'ask',text,context:false,op:saved.requestId??crypto.randomUUID()})})
        if(!r.ok)throw Error()
        const {seq,repeated,notified}=await r.json() as {seq?:number;repeated?:boolean;notified?:boolean}
        if(!Number.isSafeInteger(seq))throw Error()
        queueChanged(seq,!repeated&&!notified)
        if(!controller.signal.aborted){saved.sent();showSidecar('dot')}
        return
      }
      if(!forced&&ai){
        if(await bridge.sendNow(text,saved.requestId,persistent)&&saved.requestId&&!controller.signal.aborted){
          follow(saved.requestId);saved.sent()
        }
        return
      }
      if(!page){
        setCard({heading:w('Що відкрити?','Что открыть?','What would you like to open?','מה לפתוח?'),
          detail:w('Вибери дію або перейди в особистий чат.','Выбери действие или перейди в личный чат.',
            'Choose an action or open your private chat.','בחרו פעולה או עברו לשיחה הפרטית.'),source:lookup})
        return
      }
      const answer=await inspect(page,text,desk,locale,w,controller.signal)
      if(!controller.signal.aborted){
        if(!forced)saved.sent()
        setCard(answer);cue('tap')
      }
    }catch{
      if(!controller.signal.aborted)setCard({heading:unavailable,detail:ui(page?.name??''),source:lookup})
    }finally{if(abort.current===controller){abort.current=null;read(false)}}
  }
  const tip=bridge.action.error||undefined
  const stop=current&&['waiting','running'].includes(current.state)?()=>bridge.control(current):loading?()=>abort.current?.abort():undefined
  const activity=loading?w('Звіряю дані…','Сверяю данные…','Checking records…','בדיקת נתונים…'):
    current?progress(current):request?w('Чекаю відповіді…','Жду ответ…','Waiting for a reply…','בהמתנה לתשובה…'):undefined
  const screen=card||activity||tip
  return <div className="b3-console" ref={area} data-tier={role} data-state={busy?'busy':screen?'answer':'ready'}>
    <div className="ba-deck">
    {sheet?<section data-ba-sheet={sheet} className="ba-sheet" aria-label={profile}>
      <header><b>{sheet==='tools'?w('Швидкі дії','Быстрые действия','Quick actions','פעולות מהירות'):sheet==='profile'?preset:
        w('Доступ і приватність','Доступ и приватность','Access and privacy','גישה ופרטיות')}</b>
        <button type="button" aria-label={close} onClick={()=>{show(undefined);focus()}}><X/></button></header>
      {sheet==='tools'?<>
        <div className="ba-picks">{shortcut.map(([id,label])=><button key={id} data-ba-pick={id} type="button" disabled={disabled||busy} onClick={()=>void ask(id)}>{label}</button>)}</div>
        <button data-ba="all" type="button" onClick={()=>{show(undefined);explore()}}>{ui('Усі розділи')}<ChevronRight/></button>
      </>:serverSeat?<>
        <p>{w('Текст надходить у твій приватний діалог Dot. Відкрий його в ChatGPT, щоб отримати відповідь. Робочі дані можна додати до запиту окремо.',
          'Текст попадает в твой личный диалог Dot. Открой его в ChatGPT для ответа. Рабочие данные добавляются отдельно.',
          'Messages go to your private Dot thread. Open it in ChatGPT for a reply. You choose when to include your work summary.',
          'הטקסט מגיע לשיחה הפרטית עם Dot. יש לפתוח אותה ב־ChatGPT לקבלת תשובה. אפשר לצרף סיכום עבודה בנפרד.')}</p>
        {role!=='chat'&&<button type="button" data-ba="workshop" onClick={()=>{show(undefined);showSidecar('dot',w('Підготуй план зміни bOS. ','Подготовь план изменения bOS. ','Plan a bOS change. ','הכנת תוכנית לשינוי bOS. '))}}><Code2/>Codex</button>}
      </>:sheet==='profile'?<>
        {role==='control'&&<p><Monitor/> {w('Skydive запускається в ChatGPT на Mac. Вибери його в бічній панелі ChatGPT та повернися до цього вікна.',
          'Skydive запускается в ChatGPT на Mac. Выбери его в боковой панели ChatGPT и вернись в это окно.',
          'Start Skydive in the ChatGPT sidebar on your Mac, then return to this window.',
          'הפעילו את Skydive בסרגל הצד של ChatGPT ב־Mac וחזרו לחלון הזה.')}</p>}
        <button type="button" data-ba="local" aria-pressed={!ai} onClick={()=>{bridge.select(null);show(undefined);focus()}}><ShieldCheck/>{lookup} · {w('локальні дії','локальные действия','local actions','פעולות מקומיות')}{!ai&&<Check/>}</button>
        {linked&&<button type="button" data-ba="relay" aria-pressed={ai} onClick={()=>{bridge.select('codex');show(undefined);focus()}}><Code2/>{role==='chat'?'ChatGPT':'ChatGPT · Codex'}{ai&&<Check/>}</button>}
        {role!=='chat'&&brain?.persistent&&<button type="button" data-ba="persistent" aria-pressed={!!persistent} onClick={()=>choose(persistent?undefined:brain.model)}>Persistent{persistent&&<Check/>}</button>}
        {!linked&&<p>{desk.rehearsal?w('У демо працюють локальні команди на тестових даних.','В демо доступны локальные команды на тестовых данных.',
          'Demo commands use local sample data.','במצב הדגמה זמינות פעולות מקומיות עם נתוני דוגמה.'):
          w('Під’єднай ChatGPT на своєму Mac у налаштуваннях помічника.','Подключи ChatGPT на Mac в настройках помощника.',
            'Connect ChatGPT in the assistant settings on your Mac.','חברו את ChatGPT בהגדרות העוזר ב־Mac.')}</p>}
        {role!=='chat'&&pages.some(p=>p.id==='suite')&&<button type="button" data-ba="workshop" onClick={()=>{show(undefined);open('/crm?view=suite&pane=development')}}><Code2/>{w('Розробка bOS','Разработка bOS','Develop bOS','פיתוח bOS')}</button>}
      </>:<>
        <p>{ai?w('У твій ChatGPT надійде текст із поля. Швидкі дії й перегляд даних виконуються в bOS.',
          'В твой ChatGPT поступит текст из поля. Быстрые действия и просмотр данных выполняются в bOS.',
          'Your ChatGPT receives only the text you type. Quick actions and data previews run inside bOS.',
          'רק הטקסט שהוקלד יישלח ל־ChatGPT. פעולות מהירות וצפייה בנתונים מתבצעות בתוך bOS.'):
          w('Запит залишається в bOS. Локальні команди відкривають лише доступні тобі розділи.',
            'Запрос остаётся в bOS. Локальные команды открывают только доступные тебе разделы.',
            'Your request stays in bOS. Local commands only open sections you can access.',
            'הבקשה נשארת ב־bOS. פעולות מקומיות פותחות רק חלקים שיש לך הרשאה אליהם.')}</p>
        <p>{w('Платіж або публікацію підтверджує людина з відповідним доступом.',
          'Платёж или публикацию подтверждает человек с нужным доступом.',
          'Payments and releases require approval by an authorized person.',
          'תשלום ופרסום דורשים אישור של אדם מורשה.')}</p>
      </>}
      <button type="button" onClick={()=>{show(undefined);talk()}}><MessagesSquare/>{dialog}<ArrowUpRight/></button>
    </section>:screen&&<section className="ba-sheet ba-card" data-report={card?.compare?'leads':undefined} data-ba="answer" aria-live="polite">
      <header>{busy?<LoaderCircle className="ba-spin"/>:<Check/>}
        <b>{tip?w('Перевір з’єднання','Проверь соединение','Check connection','בדקו את החיבור'):card?.source??current?.model??(request?'ChatGPT':lookup)}</b>
        <button type="button" data-ba="full" onClick={talk}>{dialog}<ArrowUpRight/></button>
        {!busy&&<button type="button" data-ba="dismiss" aria-label={close} onClick={dismiss}><X/></button>}</header>
      {card?.heading&&<strong>{card.heading}</strong>}
      {card?.compare?<div className="ba-leads">
        <div className="ba-figures">{card.compare.lines.slice(4,7).map(row=><div key={row.label}>
          <bdi>{row.value}</bdi><span>{row.label}</span>
        </div>)}</div>
        <details className="ba-windows"><summary>{w('Порівняти періоди','Сравнить периоды','Compare periods','השוואת תקופות')}</summary>
          <table><thead><tr><th scope="col">CRM</th><th scope="col">{card.compare.now}</th><th scope="col">{card.compare.before}</th></tr></thead>
            <tbody>{card.compare.lines.map(row=><tr key={row.label}><th scope="row">{row.label}</th>
              <td>{row.value}</td><td>{row.earlier}</td></tr>)}</tbody></table>
          <p>{card.detail}</p></details>
        </div>:<p dir="auto">{tip??card?.detail??activity}</p>}
      {card?.href&&<button type="button" data-ba="open" onClick={()=>{
        if(open(card.href!)!==false)dismiss()
      }}>{card.cta}<ArrowUpRight/></button>}
    </section>}
    {!sheet&&!screen&&!busy&&!saved.text&&!disabled&&picks.length>0&&
      <div className="ba-suggest" role="group" aria-label={quick}>
        {picks.map(([id,label])=>{
          const Icon=icons[id as keyof typeof icons]
          return <button type="button" key={id} data-ba-suggest={id} onClick={()=>void ask(id)} title={lookup+' · '+label}>
            <Icon aria-hidden="true"/>{label}</button>
        })}
      </div>}
    <AgentBar field={input} value={saved.text} set={v=>saved.type(v,route)}
      hint={changed?<button type="button" data-ba="accept-route" onClick={()=>saved.route(route)}>{w('Змінився отримувач. Залишити чернетку для','Получатель изменился. Оставить черновик для','Destination changed. Keep this draft for','היעד השתנה. לשמור את הטיוטה עבור')} {ai?'ChatGPT':lookup}?</button>:undefined} prompt={prompt} working={busy} test={desk.rehearsal}
      disabled={disabled||changed} warm={bridge.warm} remote={ai} submit={()=>void ask()} stop={stop}
      title={ai?(role==='chat'?'ChatGPT':title??'Codex'):preset} mode={serverSeat?undefined:desk.rehearsal?demo:persistent?'Persistent':ai?undefined:lookup}
      more={()=>toggle('tools')} open={sheet==='tools'} permission={()=>toggle('privacy')} model={()=>toggle('profile')}/>
    </div>
  </div>
}
