'use client'
import {useDraftField} from '../useDraftField'
import {rankApp} from './catalog-names'
import {appQuery} from '../../lib/discovery'
import {ownerActions} from '../../lib/owner-actions'
import {currentLocale} from '../i18n/core'
import {createLinks} from '../../lib/workspace-agent'
import {useEffect,useId,useRef,useState,type KeyboardEvent} from 'react'
import {Activity,Bell,ArrowDownLeft,ArrowRight,AtSign,BookOpen,BriefcaseBusiness,CalendarDays,ChartNoAxesCombined,
  CheckCheck,ChevronRight,CircleDollarSign,ClipboardCheck,ContactRound,Files,Fingerprint,Flag,FolderKanban,Globe2,
  Headphones,History,House,Inbox,KeyRound,Layers3,Library,Link2,Mail,MapPin,Megaphone,MessagesSquare,Network,
  Phone,PhoneForwarded,Pin,PinOff,Plus,Radio,ReceiptText,Search,Settings2,ShieldCheck,Sparkles,Target,UserPlus,
  UsersRound,Wallet,Workflow,Orbit,Trophy,X,type LucideIcon} from 'lucide-react'
import {api,jsonBody} from '../api'
import {ui} from '../i18n/interface'
import {type Page,groupLabels,groups} from '../../lib/team-navigation'
import type {findRecords} from '../../server/team/navigation'
import type {OpsData} from '../operations/types'
import {dateText,team,type Desk} from './tools'

const icons:Record<string,LucideIcon>={
  locker:KeyRound,aio:Network,adspower:Layers3,space:Orbit,personal:House,profile:Orbit,journey:Sparkles,arena:Trophy,overview:House,plan:ClipboardCheck,calendar:CalendarDays,chat:MessagesSquare,docs:Files,mail:Mail,
  finance:ReceiptText,wallets:Wallet,staff:UsersRound,directory:ShieldCheck,access:Fingerprint,accounts:AtSign,rights:KeyRound,
  sales:ContactRound,leads:ContactRound,adLeads:ContactRound,calls:Phone,deskLeads:Headphones,callbacks:PhoneForwarded,consultations:Phone,visitors:MessagesSquare,
  performance:ChartNoAxesCombined,integrations:Link2,'core-telephony':Phone,'core-chat':Sparkles,'core-updates':Activity,
  'core-inbox':Inbox,'core-planning':Flag,'core-goals':Target,'core-budget':CircleDollarSign,'core-audit':History,
  'core-node-work':Files,'core-onboarding':BookOpen,'core-growth':ChartNoAxesCombined,'core-publishing':Globe2,
  'core-client-handoffs':ArrowRight,'core-finance':CircleDollarSign,'core-modules':Layers3,'core-materials':Files,
  ads:Activity,delivery:FolderKanban,money:Wallet,people:UsersRound,tools:Settings2,insights:ChartNoAxesCombined,
  channels:Network,campaigns:Megaphone,traffic:Radio,library:Library,quality:CheckCheck,spend:Wallet,
  accessMap:ShieldCheck,agentHub:Sparkles,erp:Layers3,processStudio:Network,projects:FolderKanban,partners:BriefcaseBusiness,jobs:MapPin,sources:Network,assistant:Sparkles,studio:Workflow,intake:UserPlus,
}
export const icon=(id:string)=>icons[id]??Workflow
export type CommandMode='search'|'add'|'pins'|'owner'
export type Option={id:string;name:string;hint:string;href:string;glyph?:LucideIcon}
export function createActions(pages:Page[],mail:boolean){
  return createLinks(pages,mail).map(action=>({...action,glyph:icon(action.id)}))
}
function recordMatches(query:string,pages:Page[],signal:AbortSignal){
  const leads=pages.find(p=>p.id==='leads')
  const desk=leads?.panel==='admin'?'admin-desk?view=leads&filter=all':
    leads?.panel==='manager'?'manager-desk?tab=leads&scope=all':leads?.panel==='operations'?'ops?view=leads':''
  const records=api<Awaited<ReturnType<typeof findRecords>>>(team+'find',{signal,method:'POST',...jsonBody({query})})
    .then(({tasks,campaigns})=>[
      ...tasks.map(item=>({id:'t'+item.id,name:item.title,hint:ui('Завдання')+' · '+dateText(item.day,true),glyph:ClipboardCheck,
        href:'/crm?view=plan&'+new URLSearchParams({day:item.day,entry:item.id})})),
      ...campaigns.map(item=>({id:'c'+item.id,name:item.name,hint:ui('Кампанії')+' · '+(item.channel||ui('Мої джерела')),glyph:Megaphone,
        href:'/buyer?view=insights&'+new URLSearchParams({campaign:item.id,...(item.channel?{channel:item.channel}:{personal:'1'})})})),
    ])
  const customer=desk&&leads?api<Pick<OpsData,'leads'>>('/api/leadgen/'+desk+'&page=1&search='+encodeURIComponent(query),{signal})
    .then(({leads:rows})=>rows.slice(0,6).map(l=>({id:'l'+l.id,name:[[l.firstName,l.lastName].filter(Boolean).join(' ')||l.externalId||l.id, l.phone || l.email || l.campaign].filter(Boolean).join(' · '),
      hint:ui('Заявки')+' · '+dateText(l.createdAt,true)+' · '+l.id.slice(-5),glyph:ContactRound,href:leads.href+'&lead='+encodeURIComponent(l.id)}))):Promise.resolve([])
  return Promise.allSettled([records,customer])
}
const normalize=(s:string)=>s.toLocaleLowerCase().normalize('NFKC').trim()
export function Commands({mode,pages,shortcuts,actions,pins,clickUpLists,onAlerts,onOpen,onClose,onSave}:{
  mode:CommandMode;pages:Page[];shortcuts:Page[];actions:Option[];pins:string[];clickUpLists:Desk['clickUpLists']
  onAlerts:(mode:'list'|'settings')=>void;onOpen:(href:string)=>void;onClose:()=>void;onSave:(value:string[])=>void
}){
  const dialog=useRef<HTMLDialogElement>(null)
  const [selected,select]=useState(0),[value,write]=useState('')
  const search=useDraftField<HTMLInputElement>(value)
  const [saved,setSaved]=useState(()=>pins.filter(id=>pages.some(p=>p.id===id)))
  const [result,setResult]=useState<{query:string;options:Option[];failed:boolean}>()
  const id=useId()
  const query=normalize(value)
  const lookup=mode==='search'&&query.length>=2
  const customize=mode==='pins'
  useEffect(()=>{
    const modal=dialog.current!
    modal.showModal()
    search.current?.focus()
    return ()=>modal.close()
  },[])
  useEffect(()=>{
    if(!lookup)return
    const abort=new AbortController()
    const timer=setTimeout(()=>{
      void recordMatches(query,pages,abort.signal).then(parts=>{
        if(abort.signal.aborted)return
        setResult({query,failed:parts.some(p=>p.status==='rejected'),
          options:parts.flatMap(p=>p.status==='fulfilled'?p.value:[])})
      })
    },240)
    return ()=>{clearTimeout(timer);abort.abort()}
  },[lookup,query,pages])
  const matches=(words:string)=>query.split(/\s+/).every(part=>normalize(words).includes(part))
  const ordered=groups.flatMap(group=>pages.filter(p=>p.group===group&&p.id!=='overview'&&!p.contextual))
  const list=customize?ordered:query?pages.filter(p=>!['salesSources','deskLeads'].includes(p.id)):shortcuts
  const terms=appQuery(query)
  const sections=list.filter(p=>rankApp(terms,p,ui(groupLabels[p.group]),ui(p.name))||matches([ui(p.name),p.name,p.id,p.tags,ui(groupLabels[p.group])].join(' ')))
    .map(p=>({id:p.id,name:ui(p.name),hint:ui(groupLabels[p.group]),href:p.href,glyph:icon(p.id)}))
  const add=actions.filter(a=>matches(ui(a.name)+' '+ui(a.hint))).map(a=>({...a,id:'new-'+a.id,name:ui(a.name),hint:ui('Створити'),glyph:Plus}))
  const found=lookup&&result?.query===query?result.options:[]
  const sources:Option[]=[]
  if(lookup&&pages.some(p=>p.id==='profile')&&matches(ui('Зовнішні акаунти')+' Google ChatGPT '+ui('Прив’язати')+' '+ui('Від’єднати'))){
    sources.push({id:'external-accounts',name:ui('Зовнішні акаунти'),hint:'Google · ChatGPT',href:'/crm?view=profile&pane=links',glyph:Fingerprint})
  }
  if(lookup&&pages.some(p=>p.id==='chat')&&matches(ui('Гілки розвитку')+' Astra RPG skills automation')){
    sources.push({id:'astra-tree',name:ui('Гілки розвитку'),hint:ui('Копілот Astra'),href:'/crm?view=chat&mode=copilot&pane=tree',glyph:Sparkles})
  }
  if(lookup&&clickUpLists.length){
    const option=(id:string,name:string,listId:string):Option=>({id,name,hint:ui('Завдання'),glyph:ClipboardCheck,
      href:'/crm?view=plan&clickup='+encodeURIComponent(listId)})
    const base=ui('Завдання ClickUp')
    if(matches(base+' clickup import')&&(/click|^cl|import/.test(query)||matches('ClickUp'))){
      sources.push(option('clickup',base,clickUpLists[0].listId))
    }
    for(const list of clickUpLists){
      if(list.name&&matches(list.name+' ClickUp')&&!matches('ClickUp')){
        sources.push(option('clickup-'+list.listId,list.name+' · ClickUp',list.listId))
        if(sources.length===8)break
      }
    }
  }
  const devices:Option[]=[
    {id:'alert-list',name:ui('Центр сповіщень'),hint:ui('Непрочитані'),href:'#alerts',glyph:Bell},
    {id:'alert-settings',name:ui('Налаштування сповіщень'),hint:ui('Звук і відгук'),href:'#feedback',glyph:Settings2},
  ].filter(a=>matches([a.name,a.hint,a.id==='alert-settings'?[ui('Анімації'),ui('Тактильний відгук'),ui('Не турбувати'),'haptic'].join(' '):'notifications'].join(' ')))
  const index=(mode==='owner'||lookup)?ownerActions(pages,currentLocale()).filter(item=>
    matches([item.name,ui(item.hint),...item.operations].join(' '))).map(item=>({
      id:'work-'+item.id,name:item.name,hint:ui(item.hint),href:item.href,glyph:icon(item.section)
    })):[]
  const destinations=new Set([...sources,...sections].map(item=>item.href))
  const rows:Option[]=mode==='owner'?index:mode==='add'?add:customize?sections:query?
    [...sources,...found,...devices,...sections,...index.filter(item=>!destinations.has(item.href)),...add]:[...sections,...add,...devices]
  const active=Math.min(selected,Math.max(rows.length-1,0))
  const toggle=(key:string)=>setSaved(prev=>prev.includes(key)?prev.filter(x=>x!==key):prev.length>=6?prev:[...prev,key])
  function choose(item:Option){
    if(customize)return toggle(item.id)
    if(item.id==='alert-list'||item.id==='alert-settings')return onAlerts(item.id==='alert-list'?'list':'settings')
    onOpen(item.href)
  }
  function keydown(event:KeyboardEvent<HTMLInputElement>){
    if(event.nativeEvent.isComposing)return
    if(event.key==='Escape'){event.preventDefault();onClose();return}
    if(!rows.length)return
    if(event.key==='Enter'){event.preventDefault();if(event.currentTarget.value===value)choose(rows[active]);return}
    if(!['ArrowUp','ArrowDown'].includes(event.key))return
    event.preventDefault()
    const next=(active+(event.key==='ArrowUp'?-1:1)+rows.length)%rows.length
    select(next)
    document.getElementById(id+'-'+next)?.scrollIntoView({block:'nearest'})
  }
  const title=mode==='owner'?'Дії власника':customize?'Швидкий доступ':mode==='add'?'Створити':'Пошук і дії'
  return <dialog className="ym-modal ya-command" ref={dialog} aria-label={ui(title)} onCancel={onClose}
    onClick={e=>{if(e.target===dialog.current){const r=e.currentTarget.getBoundingClientRect()
      if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)onClose()}}}>
    <div className="ya-search-head">
      <Search size={19}/>
      <input type="text" inputMode="search" ref={search} autoComplete="off" aria-label={ui(title)}
        placeholder={ui(customize?'Знайти розділ':mode==='add'?'Створити…':'Знайти дію, завдання, заявку…')}
        maxLength={100} onChange={e=>{write(e.target.value);select(0)}} onKeyDown={keydown}/>
      <button type="button" className="ym-icon" aria-label={ui('Закрити')} onClick={onClose}><X size={18}/></button>
    </div>
    <div className="ya-results" key={query}>
      <div className="ya-command-hint" role="status">
        {customize?ui('До шести розділів у порядку вибору'):lookup&&result?.query!==query?ui('Шукаємо записи…'):
          mode==='search'&&query?ui('Результати'):ui(title)}
      </div>
      {rows.map((item,i)=>{
        const Icon=item.glyph||ChevronRight
        const position=saved.indexOf(item.id)
        return <button type="button" className="ya-option" key={item.id} data-option={item.id} id={id+'-'+i} data-active={i===active}
          aria-pressed={customize?position!==-1:undefined} disabled={customize&&position===-1&&saved.length>=6}
          onClick={()=>choose(item)} onFocus={()=>select(i)}>
          <Icon size={18}/><bdi>{item.name}</bdi>
          <small>{customize&&position!==-1?position+1:item.hint}</small>
          {customize?position!==-1?<PinOff size={15}/>:<Pin size={15}/>:<ArrowDownLeft size={14}/>}
        </button>
      })}
      {!rows.length&&(!lookup||result?.query===query)&&<p className="ym-empty">{ui('Нічого не знайдено')}</p>}
      {lookup&&result?.query===query&&result.failed&&<p role="alert" className="ym-warning">{ui('Частину записів не вдалося завантажити.')}</p>}
    </div>
    {customize&&<footer className="ym-between">
      <button type="button" className="ym-link" onClick={()=>setSaved([])}>{ui('За роллю')}</button>
      <button type="button" className="ym-btn ym-primary" onClick={()=>onSave(saved)}>{ui('Зберегти')} · {saved.length}/6</button>
    </footer>}
  </dialog>
}
