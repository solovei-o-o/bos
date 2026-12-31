'use client'
import {useWorkspaceStamp} from '../chat/clock'
import {useCallback,useEffect,useRef,useState} from 'react'
import {Activity,BookOpenCheck,ChartNoAxesCombined,CheckCircle2,Database,GitFork,History,Layers,LoaderCircle,RefreshCw,X} from 'lucide-react'
import {words,type Language} from '../../../lib/journey'
import type {Page as Destination} from '../../../lib/team-navigation'
import {api,jsonBody} from '../../api'
import {useFeedback} from '../feedback'
import {Context,Icon,Btn,Notice,code,useData,why,type App} from './shared'
import {endpoint,read,route,type Home,type Mutation,type Result,type Target,type Page} from './model'
import {ActivityBoard,HistoryPage} from './Board'
import {Master} from './Master'
import {Books,Forecast} from './Books'
import {Studio} from './Studio'
import './enterprise.css'

type Props={studio:boolean;locale:Language;open:(href:string)=>void;pages:Destination[];url:URL}
const guard=(error:string)=>['access_denied','sign_in','package_inactive','not_available'].includes(error)
export default function Enterprise({studio,locale,open,pages,url}:Props){
  const stamp=useWorkspaceStamp(locale)
  const t=words(locale),{cue}=useFeedback()
  const [epoch,bump]=useState(0),[busy,lock]=useState(false),[error,fail]=useState(''),[notice,say]=useState('')
  const [connection,offline]=useState(false)
  const [target,go]=useState<Target>(()=>{
    const q=url.searchParams,sub=q.get('area')
    return {page:(['activity','records','ledger','forecast','history'].includes(sub??'')?sub:'activity') as Page,
      run:q.get('run')||undefined,launch:q.get('launch')||undefined}
  })
  const container=useRef<HTMLDivElement>(null)
  const home=useData<Home>(route('home'),epoch)
  const h=home.data
  const working=useRef(false),retry=useRef<{raw:string;id:string}|null>(null)
  const reload=useCallback(()=>{fail('');bump(i=>i+1)},[])
  useEffect(()=>{
    if(!notice)return
    const handle=setTimeout(()=>say(''),4200)
    return ()=>clearTimeout(handle)
  },[notice])
  useEffect(()=>{
    if(!h)return
    const controller=new AbortController()
    let last=Date.now(),checking=false
    async function check(force=false){
      if(!h||document.hidden||checking||working.current)return
      checking=true
      try{
        const update=await read<{revision:number}>(route('changes'),controller.signal)
        if(controller.signal.aborted)return
        offline(false)
        if(force||update.revision!==h.revision||Date.now()-last>=45000){last=Date.now();bump(i=>i+1)}
      }catch(e){
        if(!controller.signal.aborted){
          offline(true)
          if(guard(code(e)))bump(i=>i+1)
        }
      }finally{checking=false}
    }
    const timer=setInterval(()=>void check(),6500)
    const resume=()=>void check(true)
    document.addEventListener('visibilitychange',resume)
    window.addEventListener('online',resume)
    window.addEventListener('bos-refresh',resume)
    return ()=>{
      controller.abort();clearInterval(timer)
      document.removeEventListener('visibilitychange',resume)
      window.removeEventListener('online',resume)
      window.removeEventListener('bos-refresh',resume)
    }
  },[h])
  function view(next:Target){
    fail('');go(next)
    container.current?.scrollIntoView({block:'nearest'})
  }
  function launch(name:string,args:Record<string,string>={}){
    const page=pages.find(p=>p.id===name)
    if(!page)return
    const dest=new URL(page.href,location.origin)
    for(const k of Object.keys(args))dest.searchParams.set(k,args[k])
    open(dest.pathname+dest.search)
  }
  async function post(data:Mutation,message?:string,path=endpoint){
    if(working.current)return
    working.current=true;lock(true);fail('');say('')
    // An ambiguous network failure keeps the same idempotency key on retry.
    // The form stays local to this tab, including on shared workstations.
    const raw=path+'|'+JSON.stringify(data)
    const id=retry.current?.raw===raw?retry.current.id:crypto.randomUUID()
    retry.current={raw,id}
    try{
      const payload=path===endpoint?{...data,requestId:id}:{...data,nonce:id}
      const value=await api<Result>(path,{method:'POST',...jsonBody(payload)})
      if(!value?.ok)throw new Error('Empty receipt')
      retry.current=null
      offline(false);cue(data.action==='simulate'?'done':'saved')
      if(message)say(message)
      bump(i=>i+1)
      return value
    }catch(e){
      const reason=code(e)
      if((e as {status:number})?.status<500)retry.current=null
      fail(reason);cue('error')
      if(guard(reason)||reason==='stale')bump(i=>i+1)
    }finally{working.current=false;lock(false)}
  }
  if(!h)return <section className="ep" dir={locale==='he'?'rtl':'ltr'}><div className="ep-wait" role="status">{home.error?
    <><span>{why(t,home.error)}</span><Btn onClick={reload}><RefreshCw size={15}/>{t('Спробувати ще','Повторить','Try again','ניסיון חוזר')}</Btn></>:
    <><LoaderCircle size={16} className="ep-spin"/>{studio?'Studio':'ERP'}</>}</div></section>
  const has=(name:string)=>pages.some(p=>p.id===name)
  const ctx:App={t,locale,stamp,home:h,busy,epoch,clear:()=>fail(''),error,fail,reload,post,view,has,open:launch,
    design:(kind,id)=>launch('processStudio',id?{diagram:id}:kind?{start:kind}:{})}
  const tabs=[
    ['activity',t('Процеси','Процессы','Processes','תהליכים'),Activity,!h.limits||!!h.limits.processes],
    ['records',t('Довідники','Справочники','Directory','מדריך'),Layers,!h.limits||!!h.limits.registry],
    ['ledger',t('Головна книга','Главная книга','General ledger','ספר ראשי'),BookOpenCheck,h.finance],
    ['forecast',t('Планування','Планирование','Planning','תכנון'),ChartNoAxesCombined,h.canReport||h.duties.includes('prepare')],
    ['history',t('Журнал дій','Журнал действий','Audit trail','יומן ביקורת'),History,h.owner]
  ] as const
  const {page}=target
  const visible=tabs.some(([id,,,available])=>id===page&&available)
  return <Context.Provider value={ctx}><div ref={container} data-bos={studio?'processStudio':'erp'} className={'ep'+(studio?' ep-studio':'')}
    dir={locale==='he'?'rtl':'ltr'}>
    {!studio&&<header className="ep-nav"><h1>ERP</h1><nav aria-label="ERP">
      {tabs.map(([id,label,Symbol,allowed])=>allowed&&<button type="button" aria-current={page===id?'page':undefined} key={id}
        onClick={()=>view({page:id})}><Symbol size={16}/>{label}</button>)}
    </nav>
      <div className="ep-row">
        <Icon quiet onClick={reload} disabled={busy} title={t('Оновити','Обновить','Refresh','רענון')}><RefreshCw size={15} className={home.pending?'ep-spin':''}/></Icon>
        {h.canDesign&&has('processStudio')&&<Btn onClick={()=>ctx.design()}><GitFork size={15}/>Studio</Btn>}
      </div>
    </header>}
    {error&&<Notice error={error} action={reload}/>}
    {connection&&<div className="ep-hint" role="status">{t('Немає зв’язку. Час останньої перевірки застарів.','Сеть недоступна. Данные могут устареть.','Reconnecting. Data may be out of date.','מתחבר מחדש. ייתכן שהמידע אינו עדכני.')}</div>}
    {studio?<Studio initial={url.searchParams.get('diagram')} kind={url.searchParams.get('start')}/>:
      !visible?<Notice error="access_denied"/>:
      page==='records'?<Master initial={target.record}/>:page==='ledger'?<Books initial={target}/>:
      page==='forecast'?<Forecast initial={target}/>:page==='history'?<HistoryPage target={target.audit}/>:<ActivityBoard target={target}/>}
    {notice&&<div role="status" className="ep-toast"><CheckCircle2 size={16}/>{notice}
      <Icon title={t('Закрити','Закрыть','Close','סגירה')} quiet onClick={()=>say('')}><X size={14}/></Icon></div>}
    {page==='history'&&h.owner&&!studio&&<div className="ep-storage"><Database size={14}/>
      {h.storage==='postgres'?'PostgreSQL':'SQLCipher'} {h.cluster&&<>· Redis {h.cluster.cache?t('доступний','доступен','online','מחובר'):t('недоступний','недоступен','offline','מנותק')}
      {' · '}{t('У черзі','В очереди','Queued','בתור')} {h.cluster.pending} · {t('Обчислено','Вычислено','Processed','עובדו')} {h.cluster.completed}</>}</div>}
  </div></Context.Provider>
}
