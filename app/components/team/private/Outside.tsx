import {serverSeat} from '../../../lib/server-seat'
import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,Check,Copy,ExternalLink,History,KeyRound,Maximize2,Minimize2,PanelsTopLeft,ShieldCheck,X} from 'lucide-react'
import {words} from '../../../lib/journey'
import {aioHome,aioSections} from '../../../lib/aio-tracker'
import {adsWebsite,adsPortal} from '../../../lib/adspower'
import {useI18n} from '../../i18n'
import {ui} from '../../i18n/interface'
import {record,work,type Destination,type Outside} from '../../work-activity'
import {Tile,panelNative,take,openApp} from './Launchpad'
import './outside.css'

const locations={home:aioHome,...aioSections}
type Section=keyof typeof locations
const sections=Object.keys(locations) as Section[]
const destination:Record<Destination,string>={meta:'Meta Ads',google:'Google Ads',tiktok:'TikTok Ads',reddit:'Reddit Ads',snap:'Snapchat Ads',other:'…'}
const link='https://campaign.example.test/demo?cid=DEMO-42'
type Access={allowed:boolean;demo:boolean;app:Outside}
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
  const [attempt,stamp]=useState(0),[marked,report]=useState(false)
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
    let running=false,first=true
    const check=async()=>{
      if(running)return
      running=true
      try{
        const a=await work<Access>('outside',{app},signal)
        if(signal.aborted)return
        if(!a?.allowed||a.app!==app)throw Error()
        allow(a);fail(false)
        if(first&&shown&&!native){
          const enter=take(app)||serverSeat&&app==='aio'
          if(app==='aio'&&(enter||a.demo))select(prev=>prev??'home')
          if(a.demo||app==='aio'&&(enter||selected)){
            attached.current=true
            record(app==='aio'?'aio.open':'adspower.open')
          }
        }
      }catch{if(!signal.aborted){allow(undefined);fail(true);select(undefined);launch(false);widen(false)}}
      finally{running=false;first=false}
    }
    void check()
    const pulse=window.setInterval(()=>{if(!document.hidden)void check()},20000)
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)void check()},{signal})
    window.addEventListener('bos:work-delayed',()=>warn(true),{signal})
    document.addEventListener('keydown',e=>{if(e.key==='Escape')widen(false)},{signal})
    return ()=>{
      ctrl.abort();clearInterval(pulse)
      if(shown&&attached.current){attached.current=false;record(desk?'adspower.return':'aio.return')}
    }
  },[app,native,retry,shown])
  useEffect(()=>{
    if(wide)frame.current?.querySelector('button')?.focus()
  },[wide])
  function close(){
    if(attached.current)record(desk?'adspower.return':'aio.return')
    attached.current=false
    select(undefined);widen(false);tag(undefined);launch(false);mark(false);report(false)
  }
  function browse(section:Section){
    if(native&&!demo)return
    if(!selected||section==='home')record('aio.open')
    attached.current=true
    select(section);stamp(x=>x+1);report(false)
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
  const account=w('Вхід через обліковий запис сервісу','Вход с аккаунтом сервиса','Sign in with the provider','כניסה באמצעות חשבון השירות')
  return <section hidden={!shown} inert={!shown} className="bo" data-outside={shown?app:undefined} aria-label={title}>
    {error?<button type="button" data-retry onClick={()=>refresh(n=>n+1)}>{w('Перевірити доступ ще раз','Проверить доступ ещё раз','Retry access check','בדיקה חוזרת')}</button>:!current?<p>…</p>:<>
      <div className="bo-note"><History/><span>{note}</span></div>
      {bad&&<p role="alert">{w('Не вдалося підтвердити дію.','Не удалось подтвердить действие.','Could not confirm the action.','הפעולה לא אושרה.')}</p>}
      <div className="bo-card" ref={frame} data-large={wide||undefined}>
        <header>
          <Tile id={app}/><div><h2>{title}{demo&&<b>DEMO</b>}</h2>
            <p><bdi dir="ltr">{desk?'www.adspower.com':'app.aio.tech/app/'}</bdi> · {demo?w('Навчальний приклад без зовнішнього з’єднання','Учебный пример без внешнего подключения',
              'Offline practice. No external connections.','תרגול מקומי ללא חיבור חיצוני'):account}</p></div>
          {shown&&<button type="button" data-vault title={ui('Робочі паролі')} aria-label={ui('Робочі паролі')} onClick={()=>open('/crm?view=locker&app='+app)}><KeyRound/></button>}
          {selected&&<>
            <button type="button" data-scale aria-label={w('Розмір панелі','Размер панели','Panel size','גודל החלונית')} onClick={()=>widen(!wide)}>{wide?<Minimize2/>:<Maximize2/>}</button>
            <button type="button" data-out-close aria-label={back} onClick={close}><X/></button>
          </>}
        </header>
        {!desk&&<div className="bo-shelf">{sections.map(k=>
          <button key={k} type="button" data-bos-outside={native?(k==='home'?'aio':'aio.'+k):undefined} aria-pressed={selected===k} data-tab={k}
            onClick={()=>browse(k)}>{names[k]}</button>)}
          {!demo&&!native&&selected&&<button type="button" data-link-marker aria-pressed={marked}
            onClick={()=>{report(true);record('aio.link')}}>{marked?<Check/>:<History/>}{w('Позначити копіювання','Отметить копирование','Mark link copied','סימון העתקת קישור')}</button>}
          {!demo&&!native&&<a href={locations[selected??'home']} target="_blank" rel="noopener noreferrer" onClick={()=>record('aio.open')}><ExternalLink/>AIO</a>}
        </div>}
        {desk&&!demo&&<div className="bo-shelf">
          {native?<button type="button" data-bos-outside="adspower"><PanelsTopLeft/>{launchText} AdsPower</button>:
            <a href={adsPortal} rel="noopener noreferrer" target="_blank" data-open-outside onClick={()=>record('adspower.open')}>
              {launchText} AdsPower <ExternalLink/></a>}
          {native?<button type="button" data-bos-outside="adspower.site">www.adspower.com</button>:
            <a href={adsWebsite} rel="noopener noreferrer" target="_blank">www.adspower.com <ExternalLink/></a>}
          <p>{serverSeat?w('Для входу через Google відкрий AdsPower в окремій вкладці. Профілі запускаються в застосунку AdsPower.',
            'Для входа через Google открой AdsPower в отдельной вкладке. Профили запускаются в приложении AdsPower.',
            'Open AdsPower in a separate tab to sign in with Google. Profiles run in the AdsPower app.',
            'לכניסה דרך Google יש לפתוח את AdsPower בכרטיסייה נפרדת. הפרופילים פועלים ביישום AdsPower.'):native?w('Кабінет відкриється поруч. Профіль запускається в AdsPower на цьому Mac.',
            'Кабинет откроется рядом. Профиль запускается в AdsPower на этом Mac.',
            'The console opens alongside bOS. Profiles run in AdsPower on this Mac.',
            'המסוף ייפתח לצד bOS. הפרופיל פועל ביישום AdsPower במחשב זה.'):
            w('У застосунку bOS для Mac сервіс відкривається поруч. У браузері потрібна окрема вкладка.',
              'В bOS для Mac сервис открывается рядом. В браузере нужна отдельная вкладка.',
              'The Mac app opens the service alongside bOS. A browser requires a separate tab.',
              'ביישום ה־Mac השירות נפתח לצד bOS. בדפדפן נדרשת לשונית נפרדת.')}</p></div>}
        {!desk&&!demo&&!native&&selected&&<iframe key={attempt} title={'AIO · '+names[selected]} src={locations[selected]}
          sandbox="allow-same-origin allow-scripts allow-forms" referrerPolicy="no-referrer"
          allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; payment 'none'"/>}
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
  </section>
}
