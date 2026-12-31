import {useEffect,useLayoutEffect,useState,useRef,useMemo,type CSSProperties} from 'react'
import {ArrowUpRight,Bot,CheckCircle2,ChevronRight,MessagesSquare,Sparkles,Users,X} from 'lucide-react'
import {serverSeat} from '../../../lib/server-seat'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
import {ui} from '../../i18n/interface'
import {useLoad,send,team} from '../tools'
import {openMessenger} from '../messenger-state'
import {taskPath} from '../companion'
import type {Beacon,Floor,Partner,SpatialCard} from '../../../lib/spatial'
import {shortcuts} from './Shortcuts'
import type {Orbit} from './crew'

const endpoint=team+'spatial'
const shade=(p:Partner)=>{
  if(p.unread||p.beacon==='talk')return '#57d9ff'
  if(p.beacon==='focus')return '#c1adff'
  if(p.beacon==='free')return '#74f8cc'
  switch(p.card?.status){
    case 'active':return '#76dfff'
    case 'blocked':return '#ff978e'
    case 'done':return '#8ef7cb'
    case 'planned':return '#ffda89'
    default:return '#bcc9e1'
  }
}
function weight(p:Partner){
  return (p.unread?10:0)+(p.beacon?5:0)+(p.card?.status==='blocked'?4:p.card?.status==='active'?3:p.card?1:0)
}
export function useFloor(enabled:boolean){
  const query=useLoad<Floor>(enabled?endpoint:null,6000)
  const floor=query.error||!enabled?undefined:query.data
  const [selected,highlight]=useState('')
  const [roster,show]=useState(false)
  const [transmit,set]=useState<Beacon>()
  const [fresh,notify]=useState(''),known=useRef<Set<string>|undefined>(undefined)
  const [fault,fail]=useState(false)
  const [saving,lock]=useState(false)
  const own=useRef(false)
  useEffect(()=>{
    if(!floor){known.current=undefined;notify('');return}
    const found=floor.mine.find(t=>known.current&&!known.current.has(t.id)&&t.status!=='done')
    if(found)notify(found.id)
    known.current=new Set(floor.mine.map(t=>t.id))
    if(transmit&&floor.shared!==transmit&&!own.current)set(undefined)
  },[floor])
  async function broadcast(beacon:Beacon|'off'){
    if(own.current)return
    own.current=true
    lock(true)
    try{
      await send<Floor>(endpoint,{beacon})
      set(beacon==='off'?undefined:beacon)
      fail(false);query.revalidate()
    }catch{fail(true);set(undefined)}
    finally{lock(false);own.current=false}
  }
  useEffect(()=>{
    if(!transmit||!enabled||query.error)return
    const timer=setInterval(()=>{if(!document.hidden)void broadcast(transmit)},20_000)
    return ()=>clearInterval(timer)
  },[transmit,enabled,query.error])
  const display=useMemo(()=>{
    const peers=[...(floor?.peers??[])].sort((a,b)=>weight(b)-weight(a)||a.id.localeCompare(b.id))
    const chosen=peers.findIndex(p=>p.id===selected)
    if(chosen>=6)peers.splice(5,0,...peers.splice(chosen,1))
    const visible=peers.slice(0,6)
    const orbits:Orbit[]=visible.map(({id,unread,beacon,card},index)=>{
      const send:number[]=[]
      if(unread||floor?.mine.some(t=>t.waiting.includes(id)))send.push(6)
      visible.forEach((p,i)=>{if(p.card?.waiting.includes(id))send.push(i)})
      return {slot:index+1,color:shade(visible[index]),active:!!beacon||card?.status==='active'||!!unread,highlight:id===selected,send}
    })
    return {peers,visible,orbits}
  },[floor,selected])
  const {peers,visible,orbits}=display
  const next=floor?.mine.find(t=>t.id===fresh&&t.status!=='done')??floor?.mine.find(t=>t.status!=='done')??floor?.mine[0]
  const fingerprint=JSON.stringify(orbits)
  return {...display,next,newTask:!!next&&next.id===fresh,seen:()=>notify(''),orbits,fingerprint,floor,
    query,selected,highlight,roster,show,transmit,broadcast,fault,saving,peers,
    inspect:(i:number)=>{highlight(visible[i]?.id??'');show(true)}}
}
type State=ReturnType<typeof useFloor>
const colour=(p:Partner)=>({'--tone':shade(p)}) as CSSProperties
const identify=(p:Partner)=>p.id==='@owner'?'Founder':p.label
const stamps=(w:ReturnType<typeof words>)=>({
  active:w('У роботі','В работе','In progress','בביצוע'),
  done:w('Виконано','Выполнено','Complete','בוצע'),
  blocked:w('Потрібна допомога','Нужна помощь','Needs help','נדרשת עזרה'),
  planned:w('Заплановано','Запланировано','Planned','מתוכנן'),
  focus:w('Фокус','Фокус','In focus','בריכוז'),
  free:w('На зв’язку','На связи','Available','זמין'),
  talk:w('Обговорімо','Обсудим','Let’s talk','נדבר'),
  off:w('Без сигналу','Без сигнала','No signal','ללא אות'),
})
type Props={children?:React.ReactNode;state:State;open:(path:string)=>unknown;talk:()=>void;shrink:()=>void}
export function Presence(props:Props){
  const {state:s,open,talk}=props,{next,floor}=s
  const w=words(useI18n().locale),labels=stamps(w)
  const mine=s.newTask?w('Нове завдання','Новая задача','New task','משימה חדשה'):next?labels[next.status]:''
  const name=w('Команда','Команда','Team','צוות')
  const unread=s.peers.reduce((n,p)=>n+p.unread,0)
  const assistant=serverSeat?'Dot':'Kumo'
  return <div className="b3-live">
    <button type="button" data-crew="show" {...shortcuts("team",name)} aria-haspopup="dialog" onClick={()=>{s.query.revalidate();s.show(true)}}>
      <Users/><span>{name}</span>{floor&&<b>{s.peers.length}</b>}
      {unread>0&&<em>{unread}</em>}
    </button>
    <div className="b3-bots">{s.visible.map((p,i)=><button key={p.id} data-companion={i} {...shortcuts('peer-'+p.id,identify(p))} style={colour(p)}
      type="button" aria-haspopup="dialog" aria-label={identify(p)} title={identify(p)+(p.beacon?' · '+labels[p.beacon]:p.card?' · '+labels[p.card.status]:'')}
      onClick={()=>s.inspect(i)}><Bot/>{p.unread>0&&<i/>}</button>)}</div>
    <div className="b3-mytask" aria-live="polite" data-incoming={s.newTask||undefined}>
      {next&&<button type="button" data-crew="task" key={next.id} {...shortcuts("my-task",next.title)} data-progress={next.status} onClick={()=>{
        props.shrink();if(open(taskPath(next)))s.seen()
      }} title={next.title}>
        {next.status==='done'?<CheckCircle2/>:<ChevronRight/>}<b>{mine}</b><span dir="auto">{next.title}</span>
      </button>}
    </div>
    {props.children}
    <button type="button" data-crew="talk" {...shortcuts("copilot",assistant)} onClick={talk} title={w('Мій помічник','Мой помощник','My assistant','העוזר שלי')}><Sparkles/><span>{assistant}</span></button>
    {s.roster&&<Roster {...props}/>}
  </div>
}
function Roster({state:s,open,shrink}:Props){
  const w=words(useI18n().locale),labels=stamps(w)
  const dialog=useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{
    const el=dialog.current!
    el.showModal()
    if(s.selected)el.querySelector<HTMLElement>('[data-selected=true]')?.scrollIntoView({block:'center'})
    return ()=>el.close()
  },[])
  const close=()=>{dialog.current?.close();s.show(false)}
  const chat=(p:Partner)=>{
    close();shrink()
    openMessenger({recipient:p.id,revision:p.revision})
  }
  function row(t:SpatialCard,own=false){
    const waiting=t.waiting.map(id=>s.peers.find(p=>p.id===id)).filter((p):p is Partner=>!!p).map(identify)
    return <button key={t.id} className="b3-line" type="button" data-assignment={t.status} onClick={()=>{
      close();shrink();if(open(taskPath(t))&&own)s.seen()
    }}>
      <div><small>{labels[t.status]} · <bdi>{t.day}</bdi></small><bdi>{t.title}</bdi>
        {waiting.length>0&&<small>{w('Очікує на','Ожидает','Waiting for','ממתין ל־')} {waiting.join(', ')}</small>}
      </div><ArrowUpRight/>
    </button>
  }
  const title=w('Команда в просторі','Команда в пространстве','Team in this space','צוות במרחב')
  return <dialog ref={dialog} onCancel={close} className="b3-finder b3-roster" aria-label={title}>
    <div><header><strong>{title}</strong><button type="button" onClick={close} title={ui('Закрити')}><X/></button></header>
      <div className="b3-results">
        {!s.floor?<button type="button" onClick={s.query.revalidate}>{ui('Повторити')}</button>:<>
          <h3>{w('Мій сигнал для колег','Мой сигнал для коллег','My signal to colleagues','האות שלי לעמיתים')}</h3>
          <div className="b3-signals">
            {(['off','free','focus','talk'] as const).map(b=><button type="button" key={b} data-signal={b} disabled={s.saving}
              aria-pressed={(s.floor?.shared??'off')===b} onClick={()=>void s.broadcast(b)}>{labels[b]}</button>)}
          </div>
          <p>{w('Колеги з твого списку чатів бачать сигнал. Він зникне до 45 секунд після виходу.',
            'Коллеги из твоего списка чатов видят сигнал. Он исчезнет в течение 45 секунд после выхода.',
            'Colleagues in your chat directory can see this signal. It expires within 45 seconds of leaving.',
            'האות גלוי לעמיתים ברשימת השיחות ונעלם תוך 45 שניות מהיציאה.')}</p>
          {s.fault&&<p role="alert">{ui('Не вдалося оновити дані. Перевірте з’єднання.')}</p>}
          <h3>{w('Помічники колег','Помощники коллег','Team assistants','עוזרי הצוות')}</h3>
          {!s.peers.length&&<p>{w('У твоєму списку ще немає колег.','В твоём списке пока нет коллег.','No colleagues in your directory yet.','עדיין אין עמיתים ברשימה.')}</p>}
          {s.peers.map(p=><article key={p.id} style={colour(p)} data-selected={s.selected===p.id}>
            <div><button type="button" className="b3-peer" onClick={()=>{s.highlight(p.id);close()}} title={w('Показати в 3D','Показать в 3D','Highlight in 3D','הצגה בתלת ממד')}>
              <Bot/><bdi>{identify(p)}</bdi><small>{labels[p.beacon??'off']}</small>
            </button>
            <button type="button" data-crew="message" onClick={()=>chat(p)} aria-label={ui('Чат')+' · '+identify(p)}>
              <MessagesSquare/>{p.unread>0&&<b>{p.unread}</b>}
            </button></div>
            {p.card&&row(p.card)}
          </article>)}
          <h3>{ui('Мої завдання')}</h3>
          {s.floor.mine.map(t=>row(t,true))}
          <button type="button" data-crew="all" onClick={()=>{close();shrink();open('/crm?view=plan')}}>
            {ui('Завдання')}<ArrowUpRight/>
          </button>
        </>}
      </div>
    </div>
  </dialog>
}
