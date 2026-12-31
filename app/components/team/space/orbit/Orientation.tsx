import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties} from 'react'
import {ArrowRight,ArrowUpRight,Check,ChevronLeft,Compass,LoaderCircle,RotateCcw,X} from 'lucide-react'
import {pinnedRoom,type NativeRoom,type Anchors} from '../../../../lib/orbit-rooms'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import type {Area} from '../activity'
import type {Snapshot} from '../cloud'
import {zones} from '../work-log'
import {colours} from '../layout'
import {office} from './window'
import './orientation.css'

type Seat=Snapshot['user']
type Copy=ReturnType<typeof words>
type Stop={room:Area;title:string;description:string;go:string;open:'thread'|'level'|'dashboard'|'apps';app?:string}
function course(role:Seat['role'],w:Copy,paired:boolean):Stop[]{
  const thread=w('Відкрити гілку','Открыть ветку','Open thread','פתיחת שיחה')
  const board=w('Подивитися дашборд','Открыть дашборд','View dashboard','פתיחת לוח בקרה')
  const roleStop:Record<Seat['role'],Stop>={
    owner:{room:'leads',title:w('Від заявки до результату','От заявки до результата','From lead to outcome','מפנייה לתוצאה'),
      description:w('Порівняй заявки за два дні. Натисни на стовпчик, щоб побачити деталі.','Сравни заявки за два дня. Нажми на столбец, чтобы увидеть детали.','Compare two days of leads. Select a column to inspect the numbers.','השוו פניות של יומיים. בחרו עמודה להצגת הנתונים.'),go:board,open:'dashboard'},
    buyer:{room:'traffic',title:w('Почни з джерела','Начни с источника','Start at the source','מתחילים במקור'),
      description:w('Вибери джерело та звір заявки за сім днів. AIO й AdsPower доступні в застосунках кімнати.','Выбери источник и сверь заявки за семь дней. AIO и AdsPower доступны в приложениях комнаты.','Pick a source and compare seven days of leads. AIO and AdsPower live in this room’s apps.','בחרו מקור ובדקו פניות משבעה ימים. AIO ו־AdsPower ביישומי החדר.'),go:board,open:'dashboard'},
    finance:{room:'finance',title:w('Побачити запит у контексті','Увидеть запрос в контексте','See the request in context','הקשר לבקשת תשלום'),
      description:w('Відкрий фінансові запити, щоб побачити суми, авторів і статуси. Екскурсія нічого не погоджує.','Открой финансовые запросы, чтобы увидеть суммы, авторов и статусы. Экскурсия ничего не согласует.','Review amounts, requesters and statuses. This tour never approves a request.','עיינו בסכומים, בשולחים ובסטטוסים. הסיור אינו מאשר בקשות.'),go:w('До запитів','К запросам','View requests','פתיחת בקשות'),open:'apps',app:'finance'},
    assistant:{room:'team',title:w('Тримай команду в курсі','Держи команду в курсе','Keep everyone in sync','סנכרון הצוות'),
      description:w('Вибери колегу чи чат. Перед надсиланням звір адресата. Повернися стрілкою над чатом.','Выбери коллегу или чат. Перед отправкой проверь получателя. Вернись стрелкой над чатом.','Choose a teammate or a chat. Check the recipient before sending. Use the arrow above the chat to return.','בחרו חבר צוות או שיחה ובדקו את הנמען לפני השליחה. לחזרה לחצו על החץ מעל השיחה.'),go:w('До чатів','К чатам','Open chats','פתיחת שיחות'),open:'apps',app:'chat'}
  }
  return [
    {room:'dot',title:w('Я Dot. Ходімо зі мною','Я Dot. Идём со мной','I’m Dot. Come look around','אני Dot. בואו לסיור'),
      description:paired?w('Пиши в треді ChatGPT поруч і слідкуй за моїм рухом. У кожної кімнати є своя приватна історія запитів у bOS.','Пиши в треде ChatGPT рядом и следи за моим движением. У каждой комнаты своя приватная история запросов в bOS.','Work in the ChatGPT thread beside this space and follow my movements. Each room has a private request history in bOS.','כתבו בשיחת ChatGPT שלצד המרחב ועקבו אחרי התנועה שלי. לכל חדר היסטוריית בקשות פרטית ב־bOS.'):
        w('Відкрий тред і введи /overview. Побачиш свій день без надсилання повідомлення. Кожна кімната має власну історію.',
          'Открой тред и введи /overview. Увидишь свой день без отправки сообщения. В каждой комнате своя история.',
          'Open a thread and enter /overview to see your day without sending a message. Each room has its own history.',
          'פתחו שיחה והקלידו ‎/overview כדי לראות את היום שלכם בלי לשלוח הודעה. לכל חדר היסטוריה משלו.'),go:thread,open:'thread'},
    {room:'standards',title:w('Як працює команда','Как работает команда','How the team works','איך עובדים יחד'),
      description:w('Тут зібрані стандарти роботи й навчання. Проходь у своєму темпі. Ознайомлення з документами підтверджуєш окремо.','Здесь собраны стандарты работы и обучение. Иди в своём темпе. Ознакомление с документами подтверждаешь отдельно.','Find your team’s standards and training here. Take it at your own pace. Policy acknowledgements are always separate.','כאן תמצאו נהלים והדרכות בקצב שלכם. אישורי קריאה ניתנים בנפרד.'),go:w('До навчання','К обучению','View training','להדרכה'),open:'apps',app:'core-onboarding'},
    roleStop[role],
    {room:'plan',title:w('Що зробити сьогодні','Что сделать сегодня','What’s on today','מה עושים היום'),
      description:w('Вибери завдання на дошці, щоб почати його або завершити. Досвід додається після підтвердження сервером.','Выбери задачу на доске, чтобы начать её или завершить. Опыт добавляется после подтверждения сервером.','Pick a task on the board to start or finish it. Your XP changes after the server confirms the work.','בחרו משימה בלוח כדי להתחיל או לסיים. הניסיון מתעדכן לאחר אישור השרת.'),go:board,open:'dashboard'},
    {room:'dot',title:w('Ростемо разом','Растём вместе','Grow together','צומחים יחד'),
      description:w('За виконану роботу ти відкриваєш здібності й відзнаки. Клавіша L показує гілки розвитку. H поверне до екскурсії.','За выполненную работу ты открываешь способности и значки. L открывает ветки развития. H возвращает к экскурсии.','Complete work to unlock skills and badges. Press L to explore the skill tree or H to revisit this tour.','השלימו עבודה כדי לפתוח כישורים ותגים. לחצו L להצגת הכישורים או H לסיור חוזר.'),go:w('Мій розвиток','Моё развитие','My progress','ההתקדמות שלי'),open:'level'}
  ]
}

type Marker={revision:number;step:number;quiet:boolean;anchors?:Anchors}
const endpoint='/api/team/assistant?operation=orbit'
const initial:Marker={step:0,revision:-1,quiet:false}
function checked(value:Marker){
  if(!Number.isSafeInteger(value.revision)||value.revision<0||!Number.isInteger(value.step)||value.step<0||
    value.step>5||typeof value.quiet!=='boolean')throw Error('bookmark')
  return value
}
export function useOrientation(user:Seat|undefined,channel:string|undefined,move:(area:Area)=>void){
  const [stamp,update]=useState(initial)
  const [seal,remember]=useState<{channel:string;id:string;fingerprint:string}>()
  // An opaque, account-separated bookmark can only resolve a location. The
  // original live URL and key are never sent to or stored in the notebook.
  useEffect(()=>{
    remember(undefined)
    if(!channel||!user||user.role!=='owner'||!crypto.subtle)return
    let stale=false
    const scope=JSON.stringify(['bos-orbit-room-v1',location.origin,user.id,channel])
    void crypto.subtle.digest('SHA-256',new TextEncoder().encode(scope)).then(bytes=>{
      const fingerprint=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
      if(!stale)remember({channel,id:user.id,fingerprint})
    }).catch(()=>{})
    return ()=>{stale=true}
  },[user?.id,user?.role,user?.rooms?.join('/'),channel])
  const code=seal&&seal.channel===channel&&seal.id===user?.id?seal.fingerprint:undefined
  const room=pinnedRoom(stamp.anchors,code)
  const [index,show]=useState<number>()
  const [busy,working]=useState(false)
  const [offline,warn]=useState(false)
  const ac=useRef<AbortController|null>(null)
  const {locale}=useI18n()
  const w=words(locale)
  const steps=course(user?.role??'assistant',w,!!channel).filter(step=>!user?.rooms||user.rooms.includes(step.room))
  const current=index===undefined?undefined:steps[index]
  useLayoutEffect(()=>{
    show(undefined);update(initial);working(false);warn(false)
    if(!user)return
    const controller=ac.current=new AbortController()
    void office<Marker>(endpoint,controller.signal).then(checked).then(value=>{
      if(!controller.signal.aborted)update(value)
    }).catch(()=>{if(!controller.signal.aborted)warn(true)})
    return ()=>{ac.current?.abort();ac.current=null}
  },[user?.id,user?.role,channel])
  function jump(page:number){
    if(page>=steps.length){show(undefined);return}
    show(page);move(steps[page].room)
  }
  function start(){if(!busy)jump(stamp.step>=steps.length?0:stamp.step)}
  function stop(){show(undefined)}
  async function save(step:number,quiet:boolean){
    if(busy||!user)return
    const old=index
    working(true);warn(false)
    ac.current?.abort()
    const controller=ac.current=new AbortController()
    let ok=false
    try{
      // Fetch the latest revision. Other tabs can finish a task or equip a
      // badge during this walk. Never re-save a stale copy of the notebook.
      const fresh=checked(await office<Marker>(endpoint,controller.signal))
      const marker=checked(await office<Marker>(endpoint,controller.signal,
        {action:'orbit',step:Math.max(fresh.step,step===steps.length?5:step),quiet:quiet||fresh.step>=5,revision:fresh.revision,nonce:crypto.randomUUID()}))
      if(!controller.signal.aborted){update(marker);ok=true}
    }catch{if(!controller.signal.aborted)warn(true)}
    finally{if(!controller.signal.aborted)working(false)}
    if(controller.signal.aborted)return
    if(quiet||step>=steps.length){
      if(!ok)update(prev=>({...prev,step,quiet:true}))
      stop()
    }else if(old!==undefined)jump(step)
  }
  const native=code&&stamp.anchors?{
    room,ready:true,occupied:(target:NativeRoom)=>!!stamp.anchors?.[target]&&room!==target,
    change:async (target:NativeRoom|null,signal:AbortSignal)=>{
      // Only replace the bindings the owner actually saw. A separate device
      // might have reassigned either end while this window was open.
      if(location.hash!=='#bos-live='+channel)throw Error('conversation')
      const fresh=checked(await office<Marker>(endpoint,signal))
      if(!fresh.anchors||pinnedRoom(fresh.anchors,code)!==room||
         target&&fresh.anchors[target]!==stamp.anchors?.[target]){
        if(!signal.aborted)update(fresh)
        throw Error('concurrent')
      }
      if(signal.aborted||location.hash!=='#bos-live='+channel)throw Error('conversation')
      const next=checked(await office<Marker>(endpoint,signal,{action:'orbit-link',
        room:target,fingerprint:code,revision:fresh.revision,nonce:crypto.randomUUID()}))
      if(signal.aborted||location.hash!=='#bos-live='+channel)return
      update(next)
      if(!next.anchors||pinnedRoom(next.anchors,code)!==(target??undefined))throw Error('concurrent')
    },
  }:undefined
  return {stamp,busy,current,index,steps,w,start,stop,jump,save,offline,native}
}

type Guide=ReturnType<typeof useOrientation>
export type NativeLink=Guide['native']
export function Entrance({guide,introduce}:{guide:Guide;introduce:boolean}){
  const {w,start,stamp,busy,offline}=guide
  const label=stamp.step&&stamp.step<5?w('Продовжити','Продолжить','Continue','המשך'):
    w('Екскурсія','Экскурсия','Take a tour','סיור')
  const expanded=!offline&&!stamp.quiet&&stamp.revision!==-1
  // In an active Codex thread the space stays a visualization. A new
  // unaccompanied employee gets a greeting without a blocking modal.
  const hello=expanded&&introduce&&!stamp.revision&&!stamp.step
  const hour=new Date().getHours()
  const greeting=hour>=5&&hour<12?w('Доброго ранку!','Доброе утро!','Good morning!','בוקר טוב!'):
    hour>=12&&hour<18?w('Добрий день!','Добрый день!','Good afternoon!','צהריים טובים!'):
    hour>=18?w('Добрий вечір!','Добрый вечер!','Good evening!','ערב טוב!'):w('Привіт!','Привет!','Hello!','שלום!')
  const phrase=greeting+' '+w('Я Dot','Я Dot','I’m Dot','אני Dot')
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.repeat||e.isComposing||e.code!=='KeyH')return
      if(e.target instanceof HTMLElement&&(e.target.isContentEditable||e.target.closest('input,textarea,select,[role=textbox],[role=combobox]')))return
      if(document.querySelector('dialog:modal,[role=menu],.cd-picker'))return
      e.preventDefault();start()
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  return <div className="orb-entry" data-welcome={expanded||undefined} data-intro={hello||undefined}>
    <button type="button" onClick={start} aria-label={!expanded?label:undefined} aria-keyshortcuts="H" data-tour-start title={label+' · H'} disabled={busy}>
      {hello&&<bdi className="orb-greeting"><i aria-hidden/>{phrase}</bdi>}
      <Compass/>{expanded&&<span>{label}{stamp.step>0&&<bdi> · {stamp.step}/5</bdi>}</span>}
    </button>
    {expanded&&<button type="button" data-tour-skip aria-label={w('Сховати підказку','Скрыть подсказку','Hide hint','הסתרת רמז')} disabled={busy}
      onClick={()=>void guide.save(stamp.step,true)}><X/></button>}
    {offline&&<span role="status">{w('Прогрес не збережено','Прогресс не сохранён','Progress unsaved','ההתקדמות לא נשמרה')}</span>}
  </div>
}
export function Orientation({guide,user,open}:{guide:Guide;user:Seat;open:(action:Stop['open'],app?:string)=>void}){
  const {steps,w,busy,offline,index,current,jump,save,stop}=guide
  const next=useRef<HTMLButtonElement>(null)
  useLayoutEffect(()=>{if(!document.querySelector('dialog:modal'))next.current?.focus({preventScroll:true})},[index])
  if(!current||index===undefined)return null
  const rooms=zones(user.role,w,user.rooms),room=rooms.findIndex(r=>r.id===current.room)
  const back=w('Назад','Назад','Back','חזרה')
  const role={owner:w('Власник','Владелец','Owner','בעלים'),finance:w('Фінанси','Финансы','Finance','כספים'),
    buyer:w('Медіабаєр','Медиабайер','Media buyer','רכש מדיה'),assistant:w('Асистент','Ассистент','Assistant','סיוע')}[user.role]
  return <article className="cw-run orb-guide" data-tour={index} data-guide-room={current.room}
    style={{'--tint':colours[room]} as CSSProperties} aria-label={role}>
    <div className="orb-itinerary">
      <bdi>{role}</bdi>
      {steps.map(({room},i)=>{
        const Icon=rooms.find(r=>r.id===room)!.Icon
        return <span aria-current={index===i?'step':undefined} data-past={i<index||undefined} key={i}>
          {i<index?<Check/>:<Icon/>}</span>
      })}
      <bdi dir="ltr">{index+1} / {steps.length}</bdi>
      <button type="button" onClick={stop} data-tour-stop disabled={busy}
        aria-label={w('Відкласти','Отложить','Pause tour','השהיה')}><X/></button>
    </div>
    <div aria-live="polite">
      <h2>{current.title}</h2><p>{current.description}</p>
      {offline&&<small>{w('Прогрес не збережено. Спробую знову на наступному кроці.','Прогресс не сохранён. Повторю на следующем шаге.','Progress unsaved. I’ll try again at the next step.','ההתקדמות לא נשמרה. אנסה שוב בשלב הבא.')}</small>}
    </div>
    <footer>
      {index>0&&<button onClick={()=>jump(index-1)} data-tour-back title={back} aria-label={back} disabled={busy}><ChevronLeft/></button>}
      {index===0&&guide.stamp.step>0&&<RotateCcw aria-hidden/>}
      <button onClick={()=>open(current.open,current.app)} data-tour-try disabled={busy}>{current.go}<ArrowUpRight/></button>
      <button ref={next} className="orb-next" data-tour-next disabled={busy} onClick={()=>void save(index+1,index===steps.length-1)}>
        {index===steps.length-1?w('Готово','Готово','Done','סיום'):w('Далі','Далее','Next','הבא')}{busy?<LoaderCircle className="cw-spin"/>:<ArrowRight/>}
      </button>
    </footer>
  </article>
}
