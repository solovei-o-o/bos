import {useContext,useState,type CSSProperties,type KeyboardEvent} from 'react'
import {ArrowUpRight,Boxes,RefreshCw,ShieldCheck} from 'lucide-react'
import {clientName,type Grant} from '../../../../lib/frontier'
import {localSeat} from '../../../../lib/server-seat'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import {useAccess} from '../desk/AgentAccess'
import {localClients,type LocalClient} from '../desk/route'
import {agentArea,AgentSignal,ReadTime} from './AgentStatus'
import {Hologram,Angles,type Renderer} from './Hologram'
import {OrbitWindow} from './window'
import type {Lens} from './projector'
import type {Sound} from './acoustics'
import './agent-bay.css'

const tones:Record<LocalClient,string>={codex:'#af99ff',openclaw:'#ff7567',hermes:'#7cd7ff',qwencode:'#ffd373'}
const colors=localClients.map(client=>tones[client])

function recent(grants:Grant[]){
  let read:Grant['lastRead']
  for(const g of grants)if(g.lastRead&&(!read||g.lastRead.at>read.at))read=g.lastRead
  return read
}

export default function AgentBay({stage,initial,sound,open,close}:{
  stage:Renderer;initial?:LocalClient;sound:(effect:Sound)=>void;open:(key:LocalClient)=>void;close:()=>void
}){
  const w=words(useI18n().locale)
  const {data,error,retry,revalidate}=useAccess()
  const cue=useContext(AgentSignal)
  const [lens,angle]=useState<Lens>('orbit')
  const [selected,change]=useState<LocalClient|undefined>(initial)
  const grants=data?.grants??[]
  const last=grants.find(g=>localClients.some(client=>g.client===client))
  const key=selected??localClients.find(i=>i===last?.client)??localClients[0]
  const focus=localClients.indexOf(key)
  const list=localClients.map(client=>grants.filter(g=>g.client===client))
  const live=list[focus],read=recent(live)
  const pulse=cue&&!cue.review?localClients.findIndex((k,i)=>k===cue.client&&recent(list[i])?.at===cue.at):-1
  const label=w('Агенти в 3D','Агенты в 3D','Agents in 3D','סוכנים בתלת־ממד')
  const seats=w('Чинні дозволи','Действующие разрешения','Active grants','הרשאות בתוקף')
  const setup=localSeat?live.length?w('Керувати доступом','Управление доступом','Manage access','ניהול גישה'):
    w('Налаштувати','Настроить','Set up','הגדרה'):w('Комплект запуску','Комплект запуска','Launch kit','ערכת הפעלה')
  function choose(id:LocalClient){change(id);sound('snap')}
  function step(e:KeyboardEvent<HTMLButtonElement>,i:number){
    const shift=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0
    if(!shift||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return
    e.preventDefault();e.stopPropagation()
    const next=localClients[(i+localClients.length+shift)%localClients.length]
    choose(next)
    e.currentTarget.parentElement?.querySelector<HTMLButtonElement>('[data-dock-client="'+next+'"]')?.focus({preventScroll:true})
  }
  return <OrbitWindow name="agents" title={label} icon={Boxes} close={close}
    tools={<Angles lens={lens} onChange={v=>{angle(v);sound('glass')}}/>}>
    <Hologram stage={stage}
      model={{kind:'agents',colors,ratios:list.map(items=>items.length?1:0),focus,pulse,lens}}>
      {localClients.map((id,i)=><button type="button" key={id} data-orb-point data-dock-client={id}
        data-approved={!!list[i].length||undefined} style={{'--tone':tones[id]} as CSSProperties}
        aria-label={clientName[id]+(data?' · '+seats+' '+list[i].length:'')} aria-pressed={id===key}
        onClick={()=>choose(id)} onKeyDown={e=>step(e,i)}>
        <span>{clientName[id]}</span>{list[i].length>0&&<bdi>{list[i].length}</bdi>}
      </button>)}
    </Hologram>
    <div className="orb-foot orb-agents" data-reading-client={localClients[pulse]} style={{'--tone':tones[key]} as CSSProperties}>
      <div className="orb-agent-row">
        <h2>{clientName[key]}</h2><span>MCP · stdio</span>
        <button type="button" className="orb-action" data-agent-setup={key} onClick={()=>open(key)}>
          {setup}<ArrowUpRight aria-hidden/></button>
      </div>
      {localSeat?<div className="orb-agent-row">
        <div aria-live="polite" data-session-total={data?live.length:undefined}>
          {error?w('Не вдалося перевірити доступ','Не удалось проверить доступ','Could not check access','בדיקת הגישה נכשלה'):
            !data?w('Перевіряю дозволи…','Проверяю разрешения…','Checking access…','בודק גישה…'):
            !live.length?w('Немає чинних дозволів','Нет действующих разрешений','No active grants','אין הרשאות בתוקף'):
            <><b><ShieldCheck aria-hidden/>{seats} · {live.length}</b> {read?<span data-receipt-zone={read.area}>
              {w('Останнє читання','Последнее чтение','Last read','קריאה אחרונה')} · {agentArea(read.area,w)} · <ReadTime at={read.at} full/></span>:
              w('У цих сеансах читань ще немає.','В этих сеансах чтений пока нет.','No reads in these sessions yet.','אין עדיין קריאות בהפעלות אלה.')}</>}
        </div>
        <button className="orb-agent-refresh" type="button" onClick={error?retry:revalidate}
          aria-label={w('Перевірити доступ','Проверить доступ','Refresh access','רענון גישה')}><RefreshCw/></button>
      </div>:<p>{w('Ці комплекти працюють із власним сервером компанії. Для цієї хмарної області відкрий MCP.',
        'Эти комплекты работают с собственным сервером компании. Для облачной области открой MCP.',
        'These kits connect to a self-hosted office. Open MCP for this cloud workspace.',
        'הערכות מתחברות לשרת מקומי של החברה. לסביבת הענן פתחו את MCP.')}</p>}
      {localSeat&&live.map(g=><div key={g.id} className="orb-agent-grant">
        <b>{g.areas.map(area=>agentArea(area,w)).join(' · ')}</b>
        <span>{g.allowReview?w('Читати й пропонувати','Читать и предлагать','Read and propose','קריאה והצעות'):
          w('Лише читати','Только читать','Read only','קריאה בלבד')}</span>
        <span>{w('до','до','until','עד')} <ReadTime at={g.expires} full/></span>
      </div>)}
    </div>
  </OrbitWindow>
}
