import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,type PointerEvent} from 'react'
import {ArrowLeft,ArrowRight,BookOpen,Bookmark,Check,ChevronRight,Compass,Eye,Globe2,Hand,History,Link2,LockKeyhole,Maximize2,Minimize2,MousePointer2,PanelTop,Plus,RefreshCw,RotateCw,Save,Send,Square,Trash,Undo2,X} from 'lucide-react'
import {Loading,Notice,errorMessage,transport,usePolling,useTask,useTerms} from './common'
import type {Input,Inquiry,Send as Api,Side} from './types'
import Greeting from './Greeting'
import {QuickActions} from './QuickActions'
import './custom-url.css'

type Offer={id:string;phase:'invited';by:string;url:string;revision:number;until:number}
type Point=[number,number]
type View={id:string;revision:number;phase:'active'|'private'|'invited';controller:Side;by:string;until:number;
 online:boolean;transfer?:Side;surface:string;active:number;tabs:string[];url:string;bookmarks?:string[];back:boolean;forward:boolean;
 mark?:{anchor:string;points:Point[];until:number}}
type Response={session?:View;offer?:Offer;busy?:boolean;id?:string;canStop?:boolean;canStart:boolean;pages?:string[];
 saved?:{active:number;tabs:string[];bookmarks:string[];updated:string}}
type Parent={api:Api;side:Side;active?:boolean;refresh?:()=>void}
type Do=(op:string,rest?:Input)=>Promise<boolean>
const send=transport('clients')

// CRM has an inquiry id, not a capability for a customer's browser.
// Resolve the same server-authorized conversation every time the card opens.
export function ClientWindow({lead,greeting=false}:{lead:string;greeting?:boolean}){
  const {w,title}=useTerms()
  const read=useCallback((signal:AbortSignal)=>send<{origin:Inquiry|null}>('inquiry',{lead},signal),[lead])
  const {data,error,refresh}=usePolling(read,7000)
  const {run,error:issue,loading}=useTask(send,refresh)
  const id=data?.origin?.room
  const api=useMemo(()=>id?transport('clients',id):null,[id])
  if(error)return <Notice message={errorMessage(w,error)} retry={refresh}/>
  if(!data)return <Loading/>
  if(!data.origin||data.origin.take)return <Notice message={w('Відкрийте призначену вам картку.','Откройте назначенную вам карточку.','Open a client assigned to you.','יש לבחור לקוח המשויך אליך.')}/>
  if(api&&greeting)return <Greeting api={api} key={id}/>
  return api?<CustomURL api={api} key={id} side="staff"/>:<section className="bs-block bx-intro">
    <h3>{greeting?title.greeting:'Custom URL'}</h3>
    <p>{w('Спочатку створіть захищений діалог із цим клієнтом. Запрошення можна надіслати окремо.',
      'Сначала создайте защищённый диалог с этим клиентом. Приглашение можно отправить отдельно.',
      'Start a private conversation with this customer first. You can send an invitation separately.',
      'תחילה פתחו שיחה מאובטחת עם הלקוח. אפשר לשלוח הזמנה בנפרד.')}</p>
    <Notice message={issue}/>
    <button type="button" data-bs="browse-link" disabled={loading} onClick={()=>void run('link',{lead,title:greeting?title.greeting:'Custom URL'})}>
      <Link2 size={15}/>{w('Створити діалог','Создать диалог','Create conversation','פתיחת שיחה')}</button>
  </section>
}
export default function CustomURL({api,side,refresh:refreshRoom,active=true}:Parent){
  const {w,c,date}=useTerms()
  const [tab]=useState(()=>crypto.randomUUID())
  const visible=useRef(active)
  visible.current=active
  const read=useCallback((signal:AbortSignal)=>api<Response>('browse',{tab,op:'view',visible:visible.current&&!document.hidden},signal),[api,tab])
  const {data,error,refresh}=usePolling(read,active?1100:6000)
  const {run,error:issue,warn,loading}=useTask(api,refresh)
  const [notice,say]=useState(''),[url,set]=useState('')
  const v=data?.session, offer=data?.offer
  const staff=side==='staff'
  const latest=useRef<View|undefined>(undefined)
  latest.current=v
  useEffect(()=>{
    const stop=()=>{
      const x=latest.current
      if(x)void api('browse',{op:'stop',tab,id:x.id}).catch(()=>{})
    }
    window.addEventListener('pagehide',stop)
    return ()=>{window.removeEventListener('pagehide',stop);stop()}
  },[api,tab])
  const op:Do=async(name,args={})=>{
    say('')
    const target=v??offer
    const success=await run('browse',{tab,op:name,id:target?.id??data?.id,revision:target?.revision,...args})
    refresh()
    if(success){
      if(name==='save'||name==='finish')say(w('Вкладки й закладки збережено.','Вкладки и закладки сохранены.','Tabs and bookmarks saved.','הלשוניות והסימניות נשמרו.'))
      if(name==='join'||name==='invite'||name==='decline'||name==='stop'||name==='finish')refreshRoom?.()
    }
    return !!success
  }
  if(error)return <Notice message={errorMessage(w,error)} retry={refresh}/>
  if(!data)return <Loading/>
  const pages=data.pages??[],saved=data.saved
  const dest=url||saved?.tabs[saved.active]||pages[0]
  return <div className="bs-block bx" data-bs="browse-panel">
    <Notice message={issue} dismiss={()=>warn('')} retry={refresh}/>
    {notice&&<small role="status" className="bs-good bs-row"><Check size={14}/>{notice}</small>}
    {v?<Surface key={v.id} {...{v,pages,side,op,loading}}/>:data.busy?<div className="bs-inset bs-block">
      <strong>Custom URL</strong>
      <small>{w('Відкрито в іншому вікні.','Открыто в другом окне.','Open in another window.','פתוח בחלון אחר.')}</small>
      {data.canStop&&<button type="button" data-bs="browse-stop" disabled={loading} onClick={()=>void op('stop')}>{c.stop}</button>}
    </div>:offer?<div className="bs-block bs-inset bx-offer" data-bs="browse-invite">
      <strong className="bs-row"><PanelTop size={18}/>Custom URL · <bdi>{offer.by}</bdi></strong>
      <bdi dir="ltr">{offer.url}</bdi>
      <p>{w('До 15 хвилин ви разом переглядатимете вкладки й підказки. Спочатку навігацією керує фахівець. Передача потребує вашої згоди. Сеанс можна зупинити в будь-який час.',
       'До 15 минут вы вместе видите вкладки и подсказки. Сначала навигацией управляет специалист. Для передачи нужно ваше согласие. Остановить сеанс можно в любой момент.',
       'For up to 15 minutes you share tabs and guidance. Your adviser starts as navigator. Taking over requires your consent. Stop at any time.',
       'למשך עד 15 דקות תראו יחד לשוניות והנחיות. הנציג מתחיל בניווט והעברה דורשת הסכמה. אפשר לעצור בכל רגע.')}</p>
      <small>{w('Доступу до пристрою, файлів та особистих вкладок немає.','Нет доступа к устройству, файлам и личным вкладкам.','No access to your device, files or personal tabs.','אין גישה למכשיר, לקבצים או ללשוניות הפרטיות שלך.')}</small>
      <div className="bs-row"><button type="button" className="bs-primary" disabled={loading} data-bs="browse-join" onClick={()=>void op('join',{consent:true,url:offer.url})}>{c.accept}</button>
        <button type="button" disabled={loading} data-bs="browse-refuse" onClick={()=>void op('decline')}>{c.decline}</button></div>
    </div>:!staff?<div className="bs-inset bs-block">
      <b>Custom URL</b><small>{w('Сеанс завершився або запрошення вже не діє.','Сеанс завершился или приглашение истекло.','Session ended or invitation expired.','המפגש הסתיים או שההזמנה פגה.')}</small>
    </div>:<section className="bs-block bx-intro">
      <span className="bs-eyebrow"><LockKeyhole size={13}/>{c.private}</span>
      <h3 className="bs-row"><Globe2 size={23}/>Custom URL</h3>
      <p>{w('Відкрийте матеріал і запросіть клієнта. Ви зможете разом переходити між сторінками та показувати потрібні кроки.',
        'Откройте материал и пригласите клиента. Можно вместе переходить между страницами и показывать нужные шаги.',
        'Open a resource and invite your client. Browse the same pages and point out the next step together.',
        'פתחו חומר והזמינו את הלקוח. תוכלו לעבור בין דפים יחד ולסמן את הצעד הבא.')}</p>
      <label>URL<select data-bs="browse-start-url" dir="ltr" value={dest} onChange={e=>set(e.target.value)}>
        {pages.map(k=><option key={k}>{k}</option>)}</select></label>
      <div className="bs-row"><button type="button" className="bs-primary" data-bs="browse-start" disabled={!dest||loading} onClick={()=>void op('start',{url:dest})}>
        <Compass size={15}/>{c.open}</button>
        {!!saved?.tabs.length&&<button type="button" data-bs="browse-restore" disabled={loading} onClick={()=>void op('restore')}>
          <History size={15}/>{w('Відновити','Восстановить','Restore','שחזור')} · {saved.tabs.length}</button>}</div>
      {saved&&<details><summary>{date(saved.updated)} · {saved.tabs.length}</summary>
        <ul>{saved.tabs.map((k,i)=><li key={i} dir="ltr">{k}</li>)}</ul>
        <button type="button" data-bs="browse-forget" disabled={loading} onClick={()=>void op('forget')}>
          <Trash size={15}/>{w('Видалити збережені вкладки й закладки','Удалить сохранённые вкладки и закладки','Remove saved tabs and bookmarks','מחיקת הלשוניות והסימניות השמורות')}</button>
      </details>}
      <small>{w('Для показу є локальна академія. Власник може додати сторінки компанії в розділі «Сервіси компанії» → Custom URL.',
       'Для показа есть локальная академия. Владелец может добавить страницы через «Сервисы компании» → Custom URL.',
       'The local academy is included. Owners can add public pages under Company services → Custom URL.',
       'האקדמיה המקומית כלולה. אפשר להוסיף דפים ציבוריים דרך שירותי הארגון ← Custom URL.')}</small>
    </section>}
  </div>
}

function Surface({v,pages,side,op,loading}:{v:View;pages:string[];side:Side;op:Do;loading:boolean}){
  const {w,c,date}=useTerms()
  const staff=side==='staff',live=v.phase==='active',mine=v.controller===side,can=mine&&!v.transfer&&v.phase!=='invited'
  const chosen=v.bookmarks?.includes(v.url)
  const [full,maximize]=useState(false),[pen,draw]=useState(false),[address,set]=useState<string>()
  const [mark,local]=useState<Point[]>([])
  const canvas=useRef<HTMLElement>(null)
  const panel=useRef<HTMLDialogElement>(null),drawing=useRef<{surface:string;anchor:string;points:Point[]}|undefined>(undefined),[expired,retire]=useState(false)
  useEffect(()=>{
    const shell=panel.current
    if(!shell)return
    shell.close()
    if(full)shell.showModal()
    else shell.show()
    return ()=>shell.close()
  },[full])
  useEffect(()=>{set(undefined);local([]);drawing.current=undefined},[v.surface])
  useEffect(()=>{
    retire(false)
    if(v.mark){const timer=setTimeout(()=>retire(true),Math.max(0,v.mark.until-Date.now()));return()=>clearTimeout(timer)}
  },[v.mark?.until])
  const visible=mark.length?mark:!expired&&v.mark?v.mark.points:[]
  const key=mark.length?drawing.current?.anchor:!expired?v.mark?.anchor:undefined
  const [area,measure]=useState({left:0,top:0,width:1000,height:1000,ratio:1})
  useLayoutEffect(()=>{
    const el=canvas.current
    if(!el||!key)return
    const refresh=()=>{
      const box=el.getBoundingClientRect(),r=targetBox(el,key)
      if(box.width<1||box.height<1)return
      measure({left:(r.left-box.left)*1000/box.width,top:(r.top-box.top)*1000/box.height,
        width:r.width*1000/box.width,height:r.height*1000/box.height,ratio:box.width/box.height})
    }
    const observer=new ResizeObserver(refresh)
    observer.observe(el)
    const target=el.querySelector<HTMLElement>('[data-anchor="'+key+'"]')
    if(target)observer.observe(target)
    refresh()
    return ()=>observer.disconnect()
  },[key,v.surface,full])
  const positions=visible.map(([x,y])=>[area.left+x*area.width/1000,area.top+y*area.height/1000])
  const title=(url:string)=>url.startsWith('bos://')?'Academy · '+url.slice(14):new URL(url).hostname
  const current=address??v.url
  const dest=pages.includes(current)
  const point=(event:PointerEvent<SVGSVGElement>,anchor:string):Point=>{
    const rect=targetBox(canvas.current!,anchor)
    const at=(d:number,l:number)=>Math.max(0,Math.min(1000,Math.round(d/l*1000)))
    return [at(event.clientX-rect.left,rect.width),at(event.clientY-rect.top,rect.height)]
  }
  const annotate=w('Вказати на сторінці','Указать на странице','Point on page','סימון על הדף')
  const expand=full?w('Згорнути','Свернуть','Collapse','מזעור'):w('Розгорнути','Развернуть','Expand','הגדלה')
  const save=w('Зберегти й закрити','Сохранить и закрыть','Save and close','שמירה וסגירה')
  const give=w('Передати навігацію','Передать навигацию','Pass navigation','העברת הניווט')
  const wait=w('Очікуємо згоди','Ждём согласия','Awaiting consent','ממתין להסכמה')
  const back=()=>void op('back'),forward=()=>void op('forward')
  const pin=()=>void op('bookmark')
  return <dialog ref={panel} className="bs-inset bs-block bx-window" data-bs="browser" data-phase={v.phase} data-expanded={full} data-control={v.controller}
    onCancel={e=>{e.preventDefault();maximize(false)}} aria-label="Custom URL">
    <header className="bs-between">
      <div className="bs-row"><b dir="ltr">Custom URL</b><small>{live?<><i className={'bs-dot'+(v.online?' on':'')}/> {date(v.until,true)}</>:v.phase==='invited'?wait:c.private}</small></div>
      <div className="bs-row">
        <button type="button" data-bs="browse-full" className="bs-icon" title={expand} aria-label={expand} onClick={()=>maximize(!full)}>{full?<Minimize2 size={15}/>:<Maximize2 size={15}/>}</button>
        <QuickActions target=".bx-window" items={[
          {label:c.back,key:'back',icon:ArrowLeft,run:back,disabled:!can||!v.back},
          {label:c.next,key:'forward',icon:ArrowRight,run:forward,disabled:!can||!v.forward},
          {label:c.retry,key:'reload',icon:RotateCw,run:()=>void op('reload'),disabled:!can},
          {label:expand,key:'expand',icon:Maximize2,run:()=>maximize(!full)},
          staff&&{label:w('Закладка','Закладка','Bookmark','סימנייה'),icon:Bookmark,key:'bookmark',run:pin},
          staff&&live&&{label:annotate,icon:MousePointer2,key:'draw',run:()=>draw(!pen)},
          live&&can&&{label:give,key:'pass',icon:Hand,run:()=>void op('pass')},
          staff&&mine&&{label:save,key:'save',icon:Save,run:()=>void op('finish')},
          {label:c.stop,key:'stop',icon:Square,danger:true,run:()=>void op('stop')}
        ]}/>
        <button type="button" disabled={loading} className="bs-alert" data-bs="browse-stop" onClick={()=>void op('stop')}><Square size={12}/>{c.stop}</button>
      </div>
    </header>
    {live&&<div className="bs-between bx-role" data-bs="browse-role">
      <span className="bs-row">{mine?<Hand size={15}/>:<Eye size={15}/>}
        {mine?w('Ви керуєте','Вы управляете','You navigate','הניווט אצלך'):
          staff?w('Керує клієнт','Управляет клиент','Client navigates','הלקוח מנווט'):v.by}</span>
      {v.transfer===side?<div className="bs-row">
        <button type="button" className="bs-primary" disabled={loading} data-bs="browse-accept" onClick={()=>void op('accept',{consent:true})}>{w('Взяти навігацію','Принять управление','Take navigation','קבלת הניווט')}</button>
        <button type="button" disabled={loading} onClick={()=>void op('refuse')}>{c.decline}</button>
      </div>:v.transfer?<button type="button" onClick={()=>void op('withdraw')}>{wait} · {c.cancel}</button>:
       mine&&<button type="button" disabled={loading} data-bs="browse-pass" onClick={()=>void op('pass')}>{give}</button>}
    </div>}
    <nav className="bs-tabs" dir="ltr" aria-label="Custom URL">
      {v.tabs.map((url,i)=><span key={i} className="bs-row">
        <button type="button" data-bs={'browse-tab-'+i} className="bs-text" aria-current={i===v.active?'page':undefined} disabled={!can||loading} onClick={()=>void op('select',{index:i})}>
          {i+1} · {title(url)}</button>
        {can&&v.tabs.length>1&&<button className="bs-icon" type="button" aria-label={c.close+' '+(i+1)} onClick={()=>void op('close',{index:i})}><X size={13}/></button>}
      </span>)}
      {can&&v.tabs.length<6&&<button type="button" className="bs-icon" disabled={loading||!dest} data-bs="browse-new" aria-label={w('Нова вкладка','Новая вкладка','New tab','לשונית חדשה')} onClick={()=>void op('new',{url:current})}><Plus size={17}/></button>}
    </nav>
    <div className="bs-row bx-address" dir="ltr">
      <button type="button" aria-label={c.back} className="bs-icon" data-bs="browse-back" disabled={!can||!v.back||loading} onClick={back}><ArrowLeft size={15}/></button>
      <button type="button" aria-label={c.next} className="bs-icon" data-bs="browse-forward" disabled={!can||!v.forward||loading} onClick={forward}><ArrowRight size={15}/></button>
      <select name="address" aria-label="URL" data-bs="browse-url" value={current} disabled={!can||loading} onChange={e=>set(e.target.value)}>
        {pages.map(k=><option key={k}>{k}</option>)}
      </select>
      {can&&<button type="button" className="bs-icon" disabled={!dest||loading} data-bs="browse-open" aria-label={v.url===current?c.retry:c.open} onClick={()=>void (v.url===current?op('reload'):op('open',{url:current}))}>
        {v.url===current?<RefreshCw size={14}/>:<ArrowRight size={14}/>}</button>}
      {staff&&<button type="button" aria-label={w('Закладка','Закладка','Bookmark','סימנייה')} className="bs-icon" disabled={loading} aria-pressed={!!chosen} data-bs="browse-bookmark" onClick={pin}>
        <Bookmark size={16} fill={chosen?'currentColor':'none'}/></button>}
    </div>
    {staff&&!!v.bookmarks?.length&&<div className="bs-tabs">
      {v.bookmarks.map(k=><button type="button" className="bs-text" disabled={!can||loading} onClick={()=>void op('open',{url:k})} key={k}><Bookmark size={12}/>{title(k)}</button>)}
    </div>}
    <section className="bx-canvas" ref={canvas} data-bs="viewport">
      {samplePage(v.url)?<Academy key={v.surface} url={v.url} active={can&&!loading} pages={pages.slice(0,4)} open={url=>void op('open',{url})}/>:
        <PublicPage key={v.surface} url={v.url}/>}
      {live&&<svg className="bx-layer" data-drawing={pen&&staff} data-bs="marks" viewBox="0 0 1000 1000" preserveAspectRatio="none"
        onPointerDown={event=>{
          if(!pen||!staff||event.button!==0||!event.isPrimary)return
          event.currentTarget.setPointerCapture(event.pointerId)
          const anchor=[...canvas.current!.querySelectorAll<HTMLElement>('[data-anchor]')].map(el=>el.dataset.anchor!).find(k=>{
            const r=targetBox(canvas.current!,k)
            return event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom
          })||'canvas'
          const points=[point(event,anchor)]
          drawing.current={surface:v.surface,points,anchor};local(points)
        }}
        onPointerMove={event=>{
          const d=drawing.current
          if(!d||!event.isPrimary||d.points.length>=64)return
          d.points.push(point(event,d.anchor));local([...d.points])
        }}
        onPointerCancel={()=>{drawing.current=undefined;local([])}}
        onPointerUp={event=>{
          const d=drawing.current
          if(!d||!event.isPrimary)return
          drawing.current=undefined
          void op('mark',d).then(()=>{local([]);draw(false)})
        }}>
        {visible.length>1?<polyline data-relative={key} points={positions.map(p=>p.join(',')).join(' ')} fill="none" stroke="#f7ba44" strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>:
          visible.length===1&&<circle data-relative={key} transform={'translate('+positions[0][0]+' '+positions[0][1]+') scale('+(1/area.ratio)+' 1)'} r={30} fill="#ffcb3266" stroke="#fee359" strokeWidth="3" vectorEffect="non-scaling-stroke"/>}
      </svg>}
    </section>
    <footer className="bs-between">
      <div className="bs-row">
        {staff&&v.phase==='private'&&<button type="button" className="bs-primary" disabled={loading} data-bs="browse-send" onClick={()=>void op('invite')}><Send size={14}/>{w('Запросити клієнта','Пригласить клиента','Invite client','הזמנת לקוח')}</button>}
        {staff&&live&&<button type="button" data-bs="mark-mode" aria-pressed={pen} onClick={()=>draw(!pen)}><MousePointer2 size={14}/>{annotate}</button>}
        {staff&&live&&!!visible.length&&<button type="button" aria-label={c.cancel} onClick={()=>void op('clear',{surface:v.surface})}><Undo2 size={14}/></button>}
      </div>
      {staff&&mine&&<button type="button" disabled={loading} data-bs="browse-save" onClick={()=>void op('finish')}><Save size={14}/>{save}</button>}
    </footer>
    <small>{staff?w('Зберігаються адреси вкладок і закладки. Позначки зникають через 6 секунд.',
      'Сохраняются адреса вкладок и закладки. Отметки исчезают через 6 секунд.',
      'Only tab URLs and bookmarks are saved. Marks fade after six seconds.',
      'נשמרות רק כתובות וסימניות. סימונים נעלמים אחרי שש שניות.'):
      w('Спільна навігація лише в цій панелі.','Навигация только в этой панели.','Shared navigation is limited to this panel.','ניווט משותף מוגבל לאזור הזה.')}</small>
  </dialog>
}
const samplePage=(url:string)=>url.startsWith('bos://academy/')

// Semantic anchors are normalized within the actual illustrated region,
// so a chart remains aligned if it moves below the text on a phone.
function targetBox(el:HTMLElement,name:string){
  const target=el.querySelector<HTMLElement>('[data-anchor="'+name+'"]')
  if(!target)return el.getBoundingClientRect()
  const box=target.getBoundingClientRect()
  if(name!=='chart')return box
  const scale=Math.min(box.width/260,box.height/128)
  return new DOMRect(box.left+(box.width-260*scale)/2,box.top+(box.height-128*scale)/2,260*scale,128*scale)
}
function Academy({url,pages,active,open}:{url:string;pages:string[];active:boolean;open:(url:string)=>void}){
  const {w,c}=useTerms()
  const index=pages.indexOf(url)
  const steps=[
    [w('Знайомство з кабінетом','Знакомство с кабинетом','Your client portal','היכרות עם החשבון'),
     w('Пройдіть три кроки з фахівцем. Спробуйте передати навігацію та повернутися на попередню сторінку.',
       'Пройдите три шага со специалистом. Передайте навигацию и вернитесь на предыдущую страницу.',
       'Explore three steps with your adviser. Pass navigation, then return to a previous page.',
       'עברו על שלושה צעדים עם הנציג. נסו להעביר את הניווט ולחזור לדף הקודם.')],
    [w('Два навчальні рахунки','Два учебных счёта','Two practice accounts','שני חשבונות לתרגול'),
     w('Main починається з нуля. Virtual дає 10 000 умовних доларів для вправ. Їхні історії розділено.',
       'Main начинается с нуля. Virtual даёт 10 000 условных долларов для упражнений. Истории раздельны.',
       'Main starts at zero. Virtual provides 10,000 practice dollars. Each keeps a separate history.',
       'חשבון Main מתחיל באפס. בחשבון Virtual יש 10,000 דולר לתרגול. לכל חשבון היסטוריה נפרדת.')],
    [w('Як читати графік','Как читать график','Reading a chart','קריאת גרף'),
     w('Кожна точка відповідає одному інтервалу. На прикладі знайдіть найбільше падіння від вершини.',
       'Каждая точка — один интервал. Найдите на примере самое большое снижение от пика.',
       'Each point represents an interval. Locate the greatest decline from a peak on this sample.',
       'כל נקודה מייצגת פרק זמן. מצאו בגרף לדוגמה את הירידה הגדולה ביותר מהשיא.')],
    [w('Перевіряємо результат','Проверяем результат','Review the outcome','בדיקת התוצאה'),
     w('Передайте навігацію колезі. Відкрийте практикум у чаті та порівняйте два сценарії на однакових даних.',
       'Передайте навигацию коллеге. Откройте практикум в чате и сравните сценарии на одних данных.',
       'Pass navigation back. In the chat, open Practice lab and compare two rules on the same data.',
       'החזירו את הניווט. פתחו את מעבדת התרגול בשיחה והשוו שני כללים על אותם נתונים.')]
  ]
  return <div className="bx-academy" data-bs="academy" data-index={index}>
    <div className="bs-between" data-anchor="bar"><b className="bs-row"><BookOpen size={16}/> bOS Academy</b><span>DEMO · 0{index+1} / 04</span></div>
    <div className="bx-lesson">
      <div><h3 data-anchor="heading">{steps[index][0]}</h3><p data-anchor="text">{steps[index][1]}</p></div>
      <svg data-anchor="chart" viewBox="0 0 260 128" aria-hidden="true">
        {[23,49,75,101].map(y=><path key={y} d={'M2 '+y+'H258'} stroke="#ffffff26" strokeDasharray="3 4"/>)}
        {index===1?<g><rect x="32" y="93" width="77" height="8" rx="4" fill="#9ca6ca"/><rect x="144" y="27" width="77" height="74" rx="6" fill="#8ef3c5"/>
          <text x="50" y="120" fill="white" fontSize="13">Main</text><text x="155" y="120" fill="white" fontSize="13">Virtual</text></g>:
        index===2?<><path d="M5 99L30 72L55 76L80 51L106 29L129 40L154 23L179 66L205 75L230 44L254 48" stroke="#8ef3c5" strokeWidth="3" strokeLinejoin="round" fill="none"/>
          <circle cx="154" cy="23" r="4" fill="#ffd469"/><circle cx="205" cy="75" r="4" fill="#ffd469"/></>:
        index===3?<><circle cx="130" cy="62" r="50" fill="#73e3be19" stroke="#8ef3c5"/><path d="M101 64L120 82L158 42" stroke="#8ef3c5" strokeWidth="7" fill="none" strokeLinecap="round"/></>:
        <>{[0,1,2].map(i=><g key={i} transform={'translate('+(8+38*i)+' '+(57-i*24)+')'}>
          <rect width="156" height="56" rx="9" fill={['#392e72','#7965ce','#b5a8ff'][i]} stroke="#d3cfff"/>
          <circle cx="20" cy="18" r="5" fill="#17213f"/><rect x="32" y="13" width="68" height="10" rx="4" fill="#dfe1ff"/></g>)}</>}
      </svg>
    </div>
    <div className="bs-between"><div className="bs-row" data-anchor="steps">
      {pages.map((p,i)=><button key={p} type="button" data-bs={'page-'+i} disabled={!active} aria-label={steps[i][0]} aria-current={p===url?'page':undefined} onClick={()=>open(p)}>{i+1}</button>)}
    </div>
    <button type="button" disabled={!active} data-anchor="next" data-bs="page-next" onClick={()=>open(pages[(index+1)%4])}>{index===3?c.back:c.next}<ChevronRight size={13} className="bs-flip"/></button></div>
  </div>
}
function PublicPage({url}:{url:string}){
  const {w,c}=useTerms(),[open,set]=useState(false)
  // Consent to shared navigation is distinct from loading a third-party site.
  // A credentialless, strictly sandboxed preview cannot run scripts or forms.
  const supported=typeof HTMLIFrameElement!=='undefined'&&'credentialless' in HTMLIFrameElement.prototype
  if(!open||!supported)return <section className="bs-block bx-permission">
    <bdi dir="ltr">{url}</bdi>
    <small>{supported?w('Сайт отримає запит з вашого пристрою. Відкриється лише перегляд. Сайт може забороняти вбудовування.',
      'Сайт получит запрос с вашего устройства. Откроется только просмотр. Сайт может запрещать встраивание.',
      'The site will receive a request from this device. Read-only preview requires the site to allow embedding.',
      'האתר יקבל בקשה מהמכשיר. תצוגה לקריאה בלבד דורשת תמיכה בהטמעה.'):
      w('Цей браузер не підтримує ізольований перегляд зовнішніх сторінок. Доступна локальна академія.',
        'Этот браузер не поддерживает изолированный просмотр внешних страниц. Доступна локальная академия.',
        'This browser lacks isolated external previews. The local academy remains available.',
        'הדפדפן אינו תומך בתצוגה חיצונית מבודדת. האקדמיה המקומית זמינה.')}</small>
    {supported&&<button type="button" onClick={()=>set(true)} data-bs="browse-load">{c.open} · {new URL(url).host}</button>}
  </section>
  return <iframe title={url} referrerPolicy="no-referrer" sandbox="" ref={f=>{
    if(f&&!f.hasAttribute('src')){f.setAttribute('credentialless','');f.src=url}
  }} tabIndex={-1} inert/>
}
