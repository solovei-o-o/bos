import {watchReads} from '../../../lib/refresh-loop.ts'
import {serverSeat} from '../../../lib/server-seat'
import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {ArrowUpRight,Check,Copy,ExternalLink,History,KeyRound,Maximize2,Minimize2,PanelsTopLeft,ShieldCheck,X} from 'lucide-react'
import {words} from '../../../lib/journey'
import {aioHome,aioSections} from '../../../lib/aio-tracker'
import {adsWebsite,adsPortal} from '../../../lib/adspower'
import {useI18n} from '../../i18n'
import {ui} from '../../i18n/interface'
import {record,work,type Destination,type Outside} from '../../work-activity'
import {Tile,panelNative,take,openApp} from './Launchpad'
import AdsPanel from './AdsPanel'
import PlacementLinks from './PlacementLinks'
import {RouteCard,type RouteState} from '../DestinationCard'
import './outside.css'

const locations={home:aioHome,...aioSections}
type Section=keyof typeof locations
const sections=Object.keys(locations) as Section[]
const destination:Record<Destination,string>={meta:'Meta Ads',google:'Google Ads',tiktok:'TikTok Ads',reddit:'Reddit Ads',snap:'Snapchat Ads',other:'…'}
const link='https://campaign.example.test/demo?cid=DEMO-42'
type Access={allowed:boolean;demo:boolean;app:Outside;profile?:string;destinations?:RouteState[]}
type Props={app:Outside;open:(url:string)=>unknown}
// Distinct destinations with separate mount lifetimes. AIO can keep its
// frame when switching apps. Leaving this pair drops both instances.
export default function OutsidePanel({app,open}:Props){
  return <main>
    <ExternalApp key="aio" app="aio" shown={app==='aio'} open={open}/>
    <ExternalApp key="adspower" app="adspower" shown={app==='adspower'} open={open}/>
  </main>
}
function ExternalApp({app,shown,open}:Props&{shown:boolean}){
  const {locale}=useI18n(),w=words(locale)
  const attached=useRef(false),visited=useRef(false)
  const [native]=useState(panelNative)
  const [access,allow]=useState<Access>(),[error,fail]=useState(false),[retry,refresh]=useState(0)
  const [selected,select]=useState<Section>(),[wide,widen]=useState(false),frame=useRef<HTMLDivElement>(null)
  const [active,launch]=useState(false),[copied,mark]=useState(false)
  const [chosen,tag]=useState<Destination>(),[bad,warn]=useState(false)
  const [marked,report]=useState(false)
  const [more,expand]=useState(false)
  const [portal,toggle]=useState(false)
  const current=access?.app===app?access:undefined,demo=!!current?.demo
  const title=app==='aio'?'AIO':'AdsPower'
  const names={home:'AIO',dashboard:w('Огляд','Обзор','Overview','סקירה'),campaigns:w('Кампанії','Кампании','Campaigns','קמפיינים'),
    sources:w('Джерела','Источники','Sources','מקורות'),destinations:w('Напрямки','Направления','Destinations','יעדים')}
  const back=w('Повернутися','Вернуться','Return','חזרה')
  const launchText=w('Відкрити','Открыть','Open','פתיחה')
  const desk=app==='adspower'
  useEffect(()=>{
    const ctrl=new AbortController(),{signal}=ctrl
    if(!shown){widen(false);if(!visited.current)return}
    visited.current=true
    let first=true
    const loop=watchReads(async signal=>{
      try{
        const a=await work<Access>('outside',{app},signal)
        if(signal.aborted)return
        if(!a?.allowed||a.app!==app)throw Error()
        allow(a);fail(false)
        if(first&&shown&&!native){
          const enter=take(app)||serverSeat&&app==='aio'
          if(app==='aio'&&(enter||a.demo))select(prev=>prev??(serverSeat&&!a.demo?'campaigns':'home'))
          if(a.demo||app==='aio'&&(enter||selected)){
            attached.current=true
            record(app==='aio'?'aio.open':'adspower.open')
          }
        }
      }catch{if(!signal.aborted){allow(undefined);fail(true);select(undefined);launch(false);widen(false)}}
      finally{if(!signal.aborted)first=false}
    },20000,{initialWhileHidden:true})
    window.addEventListener('bos:work-delayed',()=>warn(true),{signal})
    document.addEventListener('keydown',e=>{if(e.key==='Escape')widen(false)},{signal})
    return ()=>{
      ctrl.abort();loop.stop()
      if(shown&&attached.current){attached.current=false;record(desk?'adspower.return':'aio.return')}
    }
  },[app,native,retry,shown])
  useLayoutEffect(()=>{
    // Choose focus before the first painted frame. A delayed focus on the
    // vault button can otherwise steal the first keystrokes in Cloud Browser.
    const panel=frame.current
    if(!wide||!panel)return
    const cloud=desk&&panel.querySelector<HTMLIFrameElement>('.bo-ads iframe:not([hidden])')
    if(cloud)cloud.focus({preventScroll:true})
    else if(!panel.contains(document.activeElement))panel.querySelector('button')?.focus({preventScroll:true})
  },[wide,desk])
  function close(){
    if(attached.current)record(desk?'adspower.return':'aio.return')
    attached.current=false
    select(undefined);widen(false);tag(undefined);launch(false);mark(false);report(false)
  }
  function browse(section:Section){
    if((native&&!demo)||selected===section)return
    if(!selected||section==='home')record('aio.open')
    attached.current=true
    select(section);report(false)
    if(section!=='home')record(('aio.'+section) as `aio.${typeof section}`)
  }
  async function copy(){
    try{await navigator.clipboard.writeText(link);mark(true);record('tracker.copied')}
    catch{warn(true)}
  }
  const note=w('У повторі видно переходи й позначки. Вміст сторінок, логіни та посилання туди не потрапляють.',
    'В повторе видны переходы и отметки. Содержимое страниц, логины и ссылки не записываются.',
    'Playback records navigation and your markers. Page content, logins and links stay private.',
    'ההפעלה מציגה מעברים וסימונים. תוכן הדפים, שמות משתמש וקישורים נשארים פרטיים.')
  // A third-party cookie may be unavailable even after a successful login
  // in another tab. Keep sign-in in this panel without relaying credentials.
  const direct=!desk&&!native&&!demo&&window.top===window.self
  const focus=serverSeat&&!desk&&!demo&&!native
  const central=focus&&current?.destinations?.[0]?.mode==='central'?current.destinations[0]:undefined
  const manual=central?.placement
  // During a rolling update the office object can still use the old protocol.
  // Keep the buyer out of the parent console while the next read catches up.
  const unavailable=focus&&current?.destinations?.[0]?.mode==='offline'||
    !!central&&!manual&&typeof central.received!=='number'
  const cabinet=!manual||portal&&typeof central?.received==='number'
  const hint=w('Для входу з кодом відкрий AIO в цій вкладці. Кнопка «Назад» поверне до bOS.',
    'Для входа с кодом откройте AIO в этой вкладке. Кнопка «Назад» вернёт в bOS.',
    'Sign in with a code in this tab. Use Back to return to bOS.',
    'לכניסה עם קוד פתחו את AIO בלשונית זו. לחצו על חזרה כדי לחזור אל bOS.')
  const account=w('Вхід через обліковий запис сервісу','Вход с аккаунтом сервиса','Sign in with the provider','כניסה באמצעות חשבון השירות')
  return <section hidden={!shown} inert={!shown} className="bo" data-outside={shown?app:undefined} aria-label={title}>
    {error||unavailable?<div className="bo-card">
      {unavailable&&<RouteCard route={{mode:'offline'}}/>}
      <button type="button" data-retry onClick={()=>refresh(n=>n+1)}>{w('Повторити','Повторить','Try again','ניסיון חוזר')}</button>
    </div>:!current?<p>…</p>:<>
      {manual&&central&&!wide&&<PlacementLinks key={central.id+':'+manual.rev} placement={manual} route={central}
        portal={portal} toggle={()=>toggle(!portal)} refresh={()=>refresh(n=>n+1)}
        update={placement=>allow({...current,destinations:[{...central,placement}]})}/>}
      {cabinet&&<>
      {(!focus||more)&&<div className="bo-note"><History/><span>{note}</span></div>}
      {bad&&<p role="alert">{w('Не вдалося підтвердити дію.','Не удалось подтвердить действие.','Could not confirm the action.','הפעולה לא אושרה.')}</p>}
      <div className="bo-card" ref={frame} data-large={wide||undefined}>
        <header>
          <Tile id={app}/><div>{(!serverSeat||demo)&&<h2>{title}{demo&&<b>DEMO</b>}</h2>}
            {focus?<p className="bo-workflow"><bdi dir="ltr">Campaigns → Link generator</bdi></p>:
            <p><bdi dir="ltr">{desk?'app.adspower.com':'app.aio.tech/app/'}</bdi> · {demo?w('Навчальний приклад без зовнішнього з’єднання','Учебный пример без внешнего подключения',
              'Offline practice. No external connections.','תרגול מקומי ללא חיבור חיצוני'):direct?hint:account}</p>}</div>
          {shown&&<button type="button" data-vault title={ui('Робочі паролі')} aria-label={ui('Робочі паролі')} onClick={()=>open('/crm?view=locker&app='+app)}><KeyRound/></button>}
          {selected&&<>
            <button type="button" data-scale aria-label={w('Розмір панелі','Размер панели','Panel size','גודל החלונית')} onClick={()=>widen(!wide)}>{wide?<Minimize2/>:<Maximize2/>}</button>
            <button type="button" data-out-close aria-label={back} onClick={close}><X/></button>
          </>}
        </header>
        {!desk&&<div className="bo-shelf">
          {direct&&<a data-aio-signin href={locations[selected??'home']} rel="noopener noreferrer" target="_self"
            title={hint} onClick={()=>record('aio.open')}><ShieldCheck/>{w('Вхід з 2FA','Вход с 2FA','Sign in with 2FA','כניסה עם 2FA')}</a>}
          {sections.filter(k=>!focus||more||k==='campaigns'||k===selected).map(k=>
          <button key={k} type="button" data-bos-outside={native?(k==='home'?'aio':'aio.'+k):undefined} aria-pressed={selected===k} data-tab={k}
            onClick={()=>browse(k)}>{names[k]}</button>)}
          {focus&&<button data-aio-more type="button" aria-expanded={more} onClick={()=>expand(!more)}>{more?w('Менше','Меньше','Less','פחות'):ui('Ще')}</button>}
          {(!focus||more)&&!demo&&!native&&selected&&<button type="button" data-link-marker aria-pressed={marked}
            onClick={()=>{report(true);record('aio.link')}}>{marked?<Check/>:<History/>}{w('Позначити копіювання','Отметить копирование','Mark link copied','סימון העתקת קישור')}</button>}
          {(!focus||more)&&!demo&&!native&&<a href={locations[selected??'home']} target="_blank" rel="noopener noreferrer" onClick={()=>record('aio.open')}><ExternalLink/>AIO</a>}
        </div>}
        {!manual&&!desk&&!demo&&!wide&&!!current.destinations?.length&&<div className="bo-routes">
          {current.destinations.map((r,i)=><RouteCard key={r.mode==='offline'?i:r.id} route={r}/>)}
        </div>}
        {desk&&!demo&&serverSeat&&!native&&shown&&<AdsPanel wide={wide} widen={widen}/>}
        {desk&&!demo&&(!serverSeat||native)&&<div className="bo-shelf">
          {native?<button type="button" data-bos-outside="adspower"><PanelsTopLeft/>{launchText} AdsPower</button>:
            <a href={adsPortal} rel="noopener noreferrer" target="_blank" data-open-outside onClick={()=>record('adspower.open')}>
              {launchText} AdsPower <ExternalLink/></a>}
          {native?<button type="button" data-bos-outside="adspower.site">www.adspower.com</button>:
            <a href={adsWebsite} rel="noopener noreferrer" target="_blank">www.adspower.com <ExternalLink/></a>}
          <p>{native?w('Кабінет відкриється поруч. Профіль запускається в AdsPower на цьому Mac.',
            'Кабинет откроется рядом. Профиль запускается в AdsPower на этом Mac.',
            'The console opens alongside bOS. Profiles run in AdsPower on this Mac.',
            'המסוף ייפתח לצד bOS. הפרופיל פועל ביישום AdsPower במחשב זה.'):
            w('У застосунку bOS для Mac сервіс відкривається поруч. У браузері потрібна окрема вкладка.',
              'В bOS для Mac сервис открывается рядом. В браузере нужна отдельная вкладка.',
              'The Mac app opens the service alongside bOS. A browser requires a separate tab.',
              'ביישום ה־Mac השירות נפתח לצד bOS. בדפדפן נדרשת לשונית נפרדת.')}</p></div>}
        {!desk&&!demo&&!native&&selected&&<iframe key={current.profile} title={'AIO · '+names[selected]} src={locations[selected]}
          sandbox="allow-same-origin allow-scripts allow-forms allow-storage-access-by-user-activation" referrerPolicy="no-referrer"
          allow="storage-access https://app.aio.tech; camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; payment 'none'"/>}
        {demo&&!desk&&<section className="bo-example">
          <b>{names[selected??'dashboard']}</b>
          <h3>{selected==='sources'?'Meta Ads':selected==='destinations'?'DEMO · /welcome':'DEMO · Morning flight'}</h3>
          <samp dir="ltr">{link}</samp>
          <div>
            <button type="button" data-example="copy" onClick={copy}>{copied?<Check/>:<Copy/>}
              {copied?w('Скопійовано','Скопировано','Copied','הועתק'):w('Копіювати посилання','Копировать ссылку','Copy link','העתקת קישור')}</button>
            <button type="button" data-example="next" onClick={e=>openApp('adspower',open,e.nativeEvent.isTrusted)}>AdsPower<ArrowUpRight/></button>
          </div>
        </section>}
        {demo&&desk&&<section className="bo-example">
          <b>DEMO · Mac</b><h3>Buying · 02</h3>
          <div><button type="button" disabled={active} data-example="start" onClick={()=>{attached.current=true;launch(true);record('adspower.active')}}>
            {active?<><Check/>{w('Профіль активний','Профиль активен','Profile active','פרופיל פעיל')}</>:w('Запустити демо-профіль','Запустить демо-профиль','Start demo profile','הפעלת פרופיל הדגמה')}</button>
            {active&&<button type="button" onClick={close}>{back}</button>}</div>
        </section>}
      </div>
      {desk&&(!demo||active)&&<section className="bo-destinations">
        <h3>{w('З якою платформою працюєте?','С какой платформой работаете?','Which platform are you working in?','באיזו פלטפורמה אתם עובדים?')}</h3>
        <p>{w('Позначка для повтору. Реклама не запускається.','Отметка для повтора. Реклама не запускается.',
          'Marks this point in playback. No ads will run.','סימון להפעלה החוזרת בלבד. לא תופעל פרסומת.')}</p>
        <div>{(Object.keys(destination) as Destination[]).map(k=>
          <button key={k} type="button" data-platform={k} aria-pressed={chosen===k} onClick={()=>{tag(k);record('ads.'+k as `ads.${Destination}`)}}>
            {chosen===k&&<Check/>}{k==='other'?w('Інше','Другое','Other','אחר'):destination[k]}</button>)}</div>
      </section>}
      <p className="bo-note"><ShieldCheck/>{w('Власник бачить події команди за 30 днів. Кожен працівник бачить свої.',
        'Владелец видит события команды за 30 дней. Каждый сотрудник видит свои.',
        'The owner can replay 30 days of team events. Staff see their own events.',
        'הבעלים רואה 30 ימי פעילות של הצוות. עובדים רואים את הפעילות שלהם.')}</p>
      </>}
    </>}
  </section>
}
