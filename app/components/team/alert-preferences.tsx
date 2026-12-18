'use client'
import {useEffect,useState} from 'react'
import {Bell,Check,ChevronRight,MonitorSmartphone,Play,Volume2,Vibrate,Wind,type LucideIcon} from 'lucide-react'
import {alertTopics,type AlertFeed,type AlertTopic} from '../../lib/team-alerts'
import {useI18n} from '../i18n'
import {ui} from '../i18n/interface'
import {audioAvailable,hapticAvailable,quiet,useFeedback,type Device} from './feedback'
import {browserSignal,canSubscribe,permission,requestNotifications,startPush,stopPush,updatePush} from './delivery'
import {clockText} from './tools'

export const topics:Record<AlertTopic,string>={chat:'Чат',mail:'Внутрішня пошта',tasks:'Завдання',calendar:'Зустрічі',finance:'Фінансові запити',calls:'Передзвони'}
function Switch({title,checked,change,icon:Icon,hint,disabled}:{title:string;checked:boolean;change:()=>void;icon?:LucideIcon;hint?:string;disabled?:boolean}){
  return <button type="button" role="switch" aria-label={title} aria-checked={checked} className="yf-switch" onClick={change} disabled={disabled}>
    {Icon&&<Icon size={17} aria-hidden="true"/>}<span>{title}{hint&&<small>{hint}</small>}</span>
    <i aria-hidden="true"><i>{checked&&<Check size={10}/>}</i></i>
  </button>
}
export function FeedbackSettings({feed,hasCalls=false,open}:{feed?:AlertFeed;hasCalls?:boolean;open?:()=>void}){
  const {device:d,change,sample,stored}=useFeedback()
  const [message,setMessage]=useState(''),[busy,run]=useState(false)
  const [access,status]=useState(permission)
  const [reduce,setReduce]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
  const {locale}=useI18n()
  const sound=audioAvailable(),vibration=hapticAvailable(),muted=quiet(d)
  const identity=feed?.identity,denied=access==='denied',available=access!=='unavailable'
  const system=d.system&&access==='granted'
  useEffect(()=>{
    const motion=matchMedia('(prefers-reduced-motion: reduce)')
    function read(){status(permission());setReduce(motion.matches)}
    window.addEventListener('focus',read)
    motion.addEventListener('change',read)
    return ()=>{motion.removeEventListener('change',read);window.removeEventListener('focus',read)}
  },[])
  async function update(patch:Partial<Device>){
    if(busy)return
    setMessage('')
    if(!identity||!d.push||!('topics' in patch||'quietUntil' in patch)){change(patch);return}
    run(true)
    try{
      const valid=await updatePush(identity,{...d,...patch})
      change({...patch,push:valid})
    }catch{setMessage(ui('Не вдалося оновити пристрій. Спробуйте ще раз.'))}
    finally{run(false)}
  }
  async function preview(key:'sound'|'haptic',enable=false){
    const ok=await sample(key)
    if(ok&&enable)change({[key]:true})
    setMessage(ok?'':ui(key==='sound'?'Звук зараз недоступний.':'Вібрація зараз недоступна.'))
  }
  async function enable(which:'system'|'push'|'test'){
    if(busy||!feed)return
    run(true);setMessage('')
    try{
      if(which==='test'){
        const ok=await browserSignal(feed.identity,d,()=>open?.(),true)
        if(!ok)setMessage(ui('Браузер не показав сповіщення. Перевірте дозволи.'))
      }else if(which==='system'&&!d.system){
        const ok=await requestNotifications(feed.identity,d)
        if(ok)change({system:true})
        else if(permission()==='default')setMessage(ui('Дозвіл не надано. Сповіщення доступні в кабінеті.'))
      }else if(which==='push'&&!d.push){
        if(await startPush(feed,d))change({push:true})
        else setMessage(ui('Фонові сповіщення недоступні на цьому пристрої.'))
      }else{
        await stopPush(feed.identity,d,which==='system')
        change(which==='system'?{system:false,push:false}:{push:false})
      }
    }catch{setMessage(ui('Не вдалося оновити пристрій. Спробуйте ще раз.'))}
    finally{status(permission());run(false)}
  }
  const note=!available?ui('Браузер не підтримує системні сповіщення.'):
    denied?ui('Сповіщення заблоковані в налаштуваннях браузера.'):
    d.push?ui('Також після закриття вкладки.'):ui('Коли вкладка відкрита у фоні.')
  return <div className="yf-settings" lang={locale}>
    {feed&&<section>
      <h3>{ui('На цьому пристрої')}</h3>
      <Switch icon={Bell} title={ui('Банери в кабінеті')} checked={d.banner} change={()=>void update({banner:!d.banner})}/>
      <Switch icon={MonitorSmartphone} title={ui('Системні сповіщення')} checked={system}
        hint={note} disabled={busy||(!d.system&&(!available||denied))} change={()=>void enable('system')}/>
      {system&&feed.publicKey&&canSubscribe()&&<Switch title={ui('Після закриття вкладки')} checked={d.push}
        disabled={busy} change={()=>void enable('push')}/>}
      {system&&<button type="button" className="ym-link" disabled={busy} onClick={()=>void enable('test')}>{ui('Тестове сповіщення')}<ChevronRight size={15}/></button>}
      <small>{ui('На заблокованому екрані видно лише назву Workspace bOS та факт нової події.')}</small>
    </section>}
    <section>
      <h3>{ui('Звук і відгук')}</h3>
      <Switch title={ui('Звуки дій')} icon={Volume2} disabled={!sound} checked={d.sound&&sound}
        hint={sound?ui('Під час дзвінка звуки й вібрація вимикаються.'):ui('Звук зараз недоступний.')}
        change={()=>d.sound?change({sound:false}):void preview('sound',true)}/>
      {d.sound&&sound&&<div className="yf-volume"><input type="range" min="1" max="100" aria-label={ui('Гучність')}
        dir="ltr" value={d.volume} onChange={e=>change({volume:Number(e.target.value)})}/>
        <bdi>{d.volume}%</bdi>
        <button type="button" className="ym-icon" aria-label={ui('Прослухати')} title={ui('Прослухати')} onClick={()=>void preview('sound')}><Play size={15}/></button>
      </div>}
      <Switch icon={Vibrate} title={ui('Тактильний відгук')} disabled={!vibration} checked={d.haptic&&vibration}
        hint={vibration?undefined:ui('Цей браузер не підтримує вібрацію.')}
        change={()=>d.haptic?change({haptic:false}):void preview('haptic',true)}/>
      {d.haptic&&vibration&&<button className="ym-link" type="button" onClick={()=>void preview('haptic')}>{ui('Перевірити вібрацію')}<ChevronRight size={15}/></button>}
      <Switch icon={Wind} title={ui('Анімації')} checked={d.motion&&!reduce} disabled={reduce}
        hint={reduce?ui('Ви зменшили рух у налаштуваннях пристрою.'):undefined} change={()=>change({motion:!d.motion})}/>
    </section>
    {feed&&<section>
      <h3>{ui('Не турбувати')}</h3>
      <div className="yf-quiet">
        {([0,30,60,480] as const).map((m,i)=><button type="button" key={m} disabled={busy||(!muted&&!m)}
          onClick={()=>void update({quietUntil:m?Date.now()+m*60_000:0})}>{ui(['Вимкнути','30 хв','1 год','8 год'][i])}</button>)}
      </div>
      <small>{muted?ui('До {0} нові події збиратимуться без сигналів.',clockText(d.quietUntil)):
        ui('На час паузи вимикаються банери, звук, вібрація й системні сповіщення.')}</small>
    </section>}
    {feed&&<section>
      <h3>{ui('Які події сповіщати')}</h3>
      <small>{ui('Усі доступні події залишаються в центрі сповіщень.')}</small>
      {alertTopics.filter(k=>k!=='calls'||hasCalls).map(k=><Switch key={k} title={ui(topics[k])} checked={d.topics.includes(k)} disabled={busy}
        change={()=>void update({topics:d.topics.includes(k)?d.topics.filter(x=>x!==k):[...d.topics,k]})}/>)}
    </section>}
    <section>
      <h3>{ui('Швидкі дії')}</h3>
      <small>{ui('Натисніть і утримуйте запис або розділ. На комп’ютері скористайтеся правою кнопкою миші чи Shift+F10.')}</small>
    </section>
    {!stored&&<small role="alert">{ui('Браузер не зберіг налаштування. Вони діятимуть до перезавантаження.')}</small>}
    {message&&<p className="ym-warning" role="status">{message}</p>}
  </div>
}
