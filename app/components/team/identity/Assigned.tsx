import {lazy,Suspense,useEffect,useRef,useState} from 'react'
import {BookOpen,Bot,Check,ChevronRight,ClipboardCheck,ContactRound,Fingerprint,GitFork,
  Layers3,LoaderCircle,Monitor,RefreshCw,ShieldCheck,UsersRound} from 'lucide-react'
import {features,type Feature} from '../../../lib/identity/access'
import {words,type Language} from '../../../lib/journey'
import {api,jsonBody} from '../../api'
import {useI18n} from '../../i18n'
import {SignOut} from '../../auth/sign-out'
import type {Shape} from '../space/layout'
import type {Stage} from '../space/stage'
import {AddBrowser,Btn,Icon,MyProfile,Pager,Panel} from './controls'
import {labels,sections,problem,role,type T} from './labels'
import type {BrowserResult} from './browser'
import '../enterprise/enterprise.css'
import './identity.css'

const AgentHub=lazy(()=>import('../agents/AgentHub'))
const Enterprise=lazy(()=>import('../enterprise/Enterprise'))
const icons={tasks:ClipboardCheck,people:UsersRound,leads:ContactRound,processes:Layers3,studio:GitFork,
  registry:BookOpen,ledger:BookOpen,agents:Bot,profile:Fingerprint}
type Tool=Feature|'profile'
const waiting=<div className="ep-wait"><LoaderCircle size={19} className="ep-spin"/></div>
const route:Record<Tool,Shape>={tasks:'tasks',people:'team',leads:'sales',processes:'tasks',studio:'traffic',
  registry:'notes',ledger:'ledger',agents:'nucleus',profile:'access'}
const erpPages={processes:'activity',registry:'records',ledger:'ledger',studio:'studio'}
function Room({tools,open,t}:{tools:Tool[];open:(id:Tool)=>void;t:T}){
  const host=useRef<HTMLDivElement>(null)
  const [unavailable,fail]=useState(false),[ready,live]=useState(false)
  const names={...sections(t),profile:labels(t).device}
  const stage=useRef<Stage|undefined>(undefined),choose=useRef(open)
  choose.current=open
  // The nucleus maps to Core (or the current profile). A shared planning
  // deck opens Tasks and the ERP run board, so never exceed seven berths.
  const optional=tools.includes('agents')?'agents':'profile'
  const points=[optional,...tools.filter(f=>f!=='agents'&&f!=='profile'&&!(f==='processes'&&tools.includes('tasks')))] as Tool[]
  const key=points.join('/')
  useEffect(()=>{
    let gone=false
    const node=host.current
    if(!node)return
    const pick=(i:number)=>{const entry=points[Math.max(0,i)];if(!gone&&entry)choose.current(entry)}
    const broken=()=>{if(!gone)fail(true)}
    void import('../space/mount-campus').then(({campus})=>{
      if(gone)return
      stage.current=campus({host:node,scene:'campus',shapes:points.map((f,i)=>i===0?'nucleus':route[f]),focus:0,
        move:!matchMedia('(prefers-reduced-motion: reduce)').matches,pick,menu:pick,piece:pick,talk:()=>pick(0),
        ready:()=>{if(!gone)live(true)},partner:()=>{},broken},true)
    }).catch(broken)
    return ()=>{gone=true;stage.current?.release();stage.current=undefined}
  },[key])
  if(unavailable)return <p className="ep-hint">{t('3D недоступне. Оберіть розділ у меню.','Выберите раздел в меню.','3D unavailable. Use the menu to open a tool.','בחרו כלי מהתפריט.')}</p>
  return <section className="ia-room" ref={host}>
    {!ready&&waiting}
    {points.map((f,i)=>{
      const Symbol=icons[f]
      return <button type="button" className="ia-berth" data-seat={i} onClick={()=>open(f)} key={f}><Symbol size={15}/>{names[f]}</button>
    })}
  </section>
}

type Item={id:string;status?:string;state?:string;role?:string;name?:string;first?:string;last?:string;phone?:string;
  title?:string;email?:string;body?:string;progress?:string;mine?:number;revision:number;due?:string;quality?:string;cycle?:string;test?:number}
type Collection={pageSize:number;rows:Item[];count:number}
function Items({kind,t,edit}:{kind:Feature;t:T;edit:boolean}){
  const [page,go]=useState(0),[epoch,bump]=useState(0),[error,fail]=useState('')
  const [payload,receive]=useState<Collection>(),[saving,lock]=useState('')
  const [entry,toggle]=useState('')
  useEffect(()=>{
    const c=new AbortController()
    void api<Collection>('/api/bos/assigned?view='+kind+'&page='+page,{signal:c.signal,cache:'no-store'}).then(d=>{
      if(!c.signal.aborted){
        if(page&&d.count<=page*d.pageSize)go(page-1)
        else {receive(d);fail('')}
      }
    }).catch(e=>{if(!c.signal.aborted){receive(undefined);fail(problem(t,e))}})
    return ()=>c.abort()
  },[kind,page,epoch])
  const statuses:Record<string,string>={planned:t('У плані','В плане','Planned','מתוכנן'),active:t('У роботі','В работе','In progress','בעבודה'),
    done:t('Виконано','Готово','Done','הושלם'),blocked:t('Заблоковано','Заблокировано','Blocked','חסום'),
    completed:t('Завершено','Завершено','Completed','הושלם'),paused:t('На паузі','На паузе','Paused','מושהה')}
  async function change(r:Item,status:string){
    if(saving||r.status===status)return
    lock(r.id)
    try{
      await api('/api/bos/assigned',{method:'POST',...jsonBody({action:'task',id:r.id,revision:r.revision,requestId:crypto.randomUUID(),status})})
      bump(n=>n+1)
    }catch(e){fail(problem(t,e))}finally{lock('')}
  }
  return <div className="ep-stack">
    <div className="ep-between"><h2>{sections(t)[kind]} <small>{payload?.count}</small></h2>
      <Icon title={labels(t).check} quiet onClick={()=>bump(n=>n+1)}><RefreshCw size={15}/></Icon></div>
    {error&&<div className="ep-notice" role="alert">{error}</div>}
    {!payload&&!error&&waiting}
    {payload&&!payload.rows.length&&<div className="ep-empty"><Check size={19}/>{t('Записів поки немає','Пока нет записей','No records yet','אין רשומות')}</div>}
    {payload?.rows.map(r=>{
      const active=r.id===entry,status=r.status??r.state??''
      const text=r.name??r.title??(r.first?[r.first,r.last].join(' '):(r.cycle??'')+' · '+r.id.slice(0,8))
      return <article className="ia-work" key={r.id}>
        <button type="button" aria-expanded={active} onClick={()=>toggle(active?'':r.id)}>
          <div><strong dir="auto">{text}</strong><small>{r.role?role(t,r.role):r.due??r.quality}{r.test?' · TEST':''}</small></div>
          {status&&<span className="ep-tag" data-state={status}>{statuses[status]??status}</span>}<ChevronRight size={16}/>
        </button>
        {active&&<div className="ep-stack">
          <small dir="ltr">ID · {r.id}</small>
          {r.phone&&<bdi>{r.phone}</bdi>}{r.email&&<bdi>{r.email}</bdi>}
          {r.body&&<p dir="auto">{r.body}</p>}{r.progress&&<p dir="auto">{r.progress}</p>}
          {kind==='tasks'&&edit&&!!r.mine&&<div className="ep-row">{['planned','active','blocked','done'].map(s=>
            <Btn key={s} onClick={()=>change(r,s)} disabled={!!saving} aria-pressed={status===s}>{statuses[s]}</Btn>)}</div>}
        </div>}
      </article>
    })}
    {payload&&<Pager t={t} page={page} pages={Math.ceil(payload.count/payload.pageSize)} select={n=>{go(n);receive(undefined)}}/>}
  </div>
}
function Tools({me,t,locale}:{me:BrowserResult;t:T;locale:Language}){
  const {policy:g}=me
  const tools=features.filter(f=>g.rights[f])
  const space=g.front==='space'
  const [active,pick]=useState<Feature|undefined>(space?undefined:tools[0])
  const [url,set]=useState(new URL(location.href))
  const names=sections(t)
  const [menu,ask]=useState(false),[session,identify]=useState(me)
  function show(k?:Tool,u=new URL(location.href)){
    if(k==='profile'){ask(true);return}
    stageTop.current?.scrollTo(0,0)
    if(k&&k in erpPages)u.searchParams.set('area',erpPages[k as keyof typeof erpPages])
    set(u);pick(k)
  }
  function launch(href:string){
    const u=new URL(href,location.origin)
    show(u.searchParams.get('view')==='processStudio'?'studio':'processes',u)
  }
  const stageTop=useRef<HTMLElement>(null)
  const frame=g.front==='focus'?'focus':space?'space':'classic'
  const l=labels(t)
  function render(view:Feature){
    if(view==='agents')return <Suspense fallback={waiting}><AgentHub locale={locale}/></Suspense>
    if(Object.hasOwn(erpPages,view)&&(view!=='processes'||g.fields.includes('details')&&g.fields.includes('amounts'))){
      const current=new URL(url)
      current.searchParams.set('area',erpPages[view as keyof typeof erpPages])
      return <Suspense fallback={waiting}><Enterprise key={view+url.href} studio={view==='studio'} locale={locale}
        open={launch} pages={tools.flatMap(f=>f==='processes'||f==='studio'?[{
          id:f==='studio'?'processStudio':'erp',name:names[f],href:'/crm?view='+(f==='studio'?'processStudio':'erp'),tags:'',tab:'',panel:'team' as const,group:'delivery' as const
        }]:[])} url={current}/></Suspense>
    }
    return <Items kind={view} t={t} key={view} edit={g.rights[view]===2}/>
  }
  return <div className="ep ia ia-desktop" data-office-edition={frame}>
    <header className="ep-between ia-brand">
      <div className="ep-row"><span className="ia-logo">b</span><strong>{me.user}</strong>
        <span className="ep-tag">{l.fronts[frame]}</span></div>
      <div className="ep-row">
        {!g.managed&&<a href="/crm?view=accessMap" className="ep-link">{l.permissions}</a>}
        <Icon quiet onClick={()=>show('profile')} title={l.device}><Fingerprint size={19}/></Icon>
        <SignOut single/>
      </div>
    </header>
    <div className="ia-shell">
      <nav className="ia-tools" aria-label="bOS">
        {space&&<button type="button" aria-pressed={!active} onClick={()=>show()}><Layers3 size={18}/>3D</button>}
        {tools.map(entry=>{
          const Glyph=icons[entry]
          return <button key={entry} type="button" data-tool={entry} aria-pressed={active===entry} onClick={()=>show(entry)}>
            <Glyph size={17}/>{names[entry]}</button>
        })}
      </nav>
      <main ref={stageTop}>{active?render(active):!tools.length?
        <div className="ep-empty"><ShieldCheck size={22}/><strong>{t('Немає призначених функцій','Нет назначенных функций','No tools assigned','אין כלים משויכים')}</strong></div>:
        <Room tools={tools} open={show} t={t}/>}</main>
    </div>
    {menu&&<Panel t={t} title={l.device} close={()=>ask(false)}>
      <div className="ep-stack"><MyProfile t={t} me={session}/><AddBrowser me={session} t={t}
        done={v=>identify(v)} refresh={()=>window.dispatchEvent(new Event('bos:access-changed'))}/></div>
    </Panel>}
  </div>
}
export default function Assigned({initial:me,retry}:{initial:BrowserResult;retry:()=>void}){
  const {locale,dir}=useI18n(),t=words(locale),l=labels(t)
  const b=me.policy.blocked
  const device=b==='device'||b==='revoked'
  return <div className="ym ya ia-frame" dir={dir}>
    {!b?<Tools key={me.stamp} me={me} locale={locale} t={t}/>:
      <div className="ep ia ia-lock" data-reason={b}>
        <div className="ep-stack"><div className="ep-between"><strong>bOS</strong><SignOut single>{l.logout}</SignOut></div>
          {device?<Monitor size={31}/>:<ShieldCheck size={31}/>}
          <h2>{device?t('Підтвердьте браузер','Подтвердите браузер','Approve this browser','אישור הדפדפן'):
            b==='method'?t('Увійдіть іншим способом','Выберите другой вход','Use a different sign-in','יש להשתמש בכניסה אחרת'):l.disabled}</h2>
          {device?<AddBrowser me={me} t={t} done={retry} refresh={retry}/>:b==='method'?<>
            <p>{l.methods} · {me.policy.methods.map(m=>l.methodsList[m]).join(', ')}</p>
            <SignOut single>{t('Змінити спосіб входу','Изменить способ входа','Switch sign-in method','שינוי כניסה')}</SignOut>
          </>:<p>{t('Зверніться до власника робочого простору.','Свяжитесь с владельцем.','Contact the workspace owner.','פנו לבעלים.')}</p>}
          {!device&&<Btn onClick={retry}><RefreshCw size={15}/>{l.check}</Btn>}
        </div>
      </div>}
  </div>
}
