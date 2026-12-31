import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react'
import {ArrowRight,Check,ChevronRight,ClipboardCheck,LoaderCircle,MessageSquare,RefreshCw,Search,Workflow,X} from 'lucide-react'
import {type WorkFlow,type WorkRun,type WorkRuns,productFlows} from '../../../../lib/product-flows'
import {words} from '../../../../lib/journey'
import type {Session} from '../../../leadgen/types'
import {ui} from '../../../i18n/interface'
import {useI18n} from '../../../i18n'
import {icon} from '../../commands'
import type {Area} from '../activity'
import type {Log} from '../orbit/board-data'
import {office,WorkError} from '../orbit/window'
import type {Instrument} from '../orbit/stations'
import {directory} from './directory'
import './workflows.css'

export type FlowProps={
  log?:Log;session:Session;areas:Area[];current?:string;launch:(app:Instrument)=>void
  thread?:()=>void;initial?:string;filter?:string;updated?:()=>void
}
type Desk=WorkRuns&{apps:Instrument[];options:WorkFlow[]}
type Phase='reading'|'saving'|'ready'|'stale'|'error'
const today=()=>{
  const now=new Date()
  return new Date(now.valueOf()-now.getTimezoneOffset()*60000).toISOString().slice(0,10)
}

function nextApps(focus:Instrument,apps:Instrument[],flows:WorkFlow[]){
  const id=focus.page.id,parent=focus.page.parent??id
  const suggestions=flows.flatMap(f=>{
    const i=f.steps.findIndex(s=>s.app===id)
    return i<0?[]:f.steps.slice(i+1,i+2).map(s=>s.app)
  })
  const peers=apps.filter(a=>(a.page.parent??a.page.id)===parent||a.area===focus.area)
  const unique=new Set([...suggestions,...peers.map(a=>a.page.id),'plan','overview'])
  return [...unique].filter(p=>p!==id).flatMap(p=>apps.filter(a=>a.page.id===p)).slice(0,4)
}

export default function Workflows({session,areas,current,launch,close,thread,initial,filter,updated,log}:FlowProps&{close:()=>void}){
  const {locale,dir}=useI18n(),w=words(locale)
  const modal=useRef<HTMLDialogElement>(null),heading=useId()
  const [desk,setDesk]=useState<Desk>()
  const [term,search]=useState(filter??''),[choice,select]=useState(initial)
  const [day,date]=useState(today)
  const [phase,set]=useState<Phase>('reading')
  const [outcome,setOutcome]=useState<{title:string;detached:boolean}>()
  const pending=useRef<AbortController|null>(null)
  const background=useRef<AbortController|null>(null)
  const lastChange=log?.live.data?.recent.reduce((n,r)=>r.mine&&r.source==='server'&&r.event.startsWith('task.')?Math.max(n,r.seq):n,0)
  const synced=useRef(lastChange)
  const areaKey=areas.join(',')
  const key=[session.tenantId,session.userId,session.appRole,session.scopeId,areaKey,locale].join('/')
  const preview=useRef<HTMLElement>(null)
  const options=useRef<HTMLDivElement>(null)
  const field=useRef<HTMLInputElement>(null)
  const saving=phase==='saving',blocked=phase!=='ready'
  const title=w('Робочі процеси','Рабочие процессы','Workflows','תהליכי עבודה')
  const leave=w('Закрити','Закрыть','Close','סגירה')
  const refresh=w('Оновити','Обновить','Refresh','רענון')
  function openApp(entry:Instrument){
    if(blocked)return
    close()
    const route=flow&&(flow.steps.some(s=>s.app===entry.page.id)||entry.page.id==='plan')?flow.id:undefined
    launch(route?{...entry,workflow:route}:entry)
  }
  async function load(change?:{body:object;step?:boolean;finished?:string;detached?:boolean},silent=false){
    // A journal refresh must never swallow the next click. Interrupt the
    // read and let a revision-checked write take precedence over it.
    if(change&&pending.current&&pending.current!==background.current)return
    pending.current?.abort()
    const c=new AbortController()
    pending.current=c
    background.current=silent?c:null
    if(!silent)set(change?'saving':'reading')
    if(!silent)setOutcome(undefined)
    try{
      if(change){
        const result=await office<{id?:string;ok?:boolean}>(change.step?'/api/team/task':'/api/team/workflows',c.signal,change.body)
        if(change.step?!result.ok:!result.id)throw Error('missing receipt')
        if(!c.signal.aborted)updated?.()
      }
      const [apps,data]=await Promise.all([directory(session,areas,c.signal),office<WorkRuns>('/api/team/workflows',c.signal)])
      if(c.signal.aborted)return
      const options=productFlows(locale,apps.map(a=>a.page.id))
      const runs=data.runs.filter(run=>options.some(f=>f.id===run.flow))
      setDesk({apps,options,runs,more:data.more})
      if(change?.finished)setOutcome({title:change.finished,detached:!!change.detached})
      set('ready')
    }catch(error){
      if(c.signal.aborted)return
      // Only a new read is offered after a lost response. Never replay a write.
      setDesk(undefined)
      set(error instanceof WorkError&&error.status===409?'stale':'error')
    }finally{
      if(pending.current===c)pending.current=null
      if(background.current===c)background.current=null
    }
  }
  useLayoutEffect(()=>{
    const dialog=modal.current!
    dialog.showModal()
    return ()=>{pending.current?.abort();dialog.close()}
  },[])
  useEffect(()=>{
    setDesk(undefined)
    void load()
    const check=()=>{if(!document.hidden&&!pending.current)void load()}
    document.addEventListener('visibilitychange',check)
    return ()=>{pending.current?.abort();document.removeEventListener('visibilitychange',check)}
  },[key])
  useEffect(()=>{
    // Reuse the live server journal. A step event has no title or record ID.
    // Re-read through the current seat rather than applying a browser delta.
    if(lastChange===undefined||phase!=='ready')return
    const before=synced.current
    synced.current=lastChange
    if(lastChange>(before??0))void load(undefined,true)
  },[lastChange,phase])
  const active=desk?.apps.find(a=>a.page.id===current)
  const byApp=new Map(desk?.apps.map(a=>[a.page.id,a]))
  const runs=new Map(desk?.runs.map(r=>[r.flow,r]))
  const exact=term.trim().toLowerCase()
  const exactId=desk?.options.some(f=>f.id===exact)
  const weight=(f:WorkFlow)=>(runs.has(f.id)?4:0)+(current&&f.steps.some(s=>s.app===current)?2:0)
  const matches=(desk?.options??[]).filter(f=>{
    if(exactId)return f.id===exact
    const title=[f.id,f.name,f.product,...f.steps.flatMap(s=>[s.label,ui(byApp.get(s.app)!.page.name)])].join(' ').toLocaleLowerCase(locale)
    return term.trim().toLocaleLowerCase(locale).split(/\s+/).every(t=>title.includes(t))
  }).sort((a,b)=>weight(b)-weight(a))
  const flow=matches.find(f=>f.id===choice)??matches[0]
  const run=flow&&runs.get(flow.id)
  const rows:WorkRun['steps']=run?.steps??flow?.steps.map(s=>({...s,done:0,id:s.app,revision:0}))??[]
  const count=rows.filter(s=>s.done).length
  const canFinish=run&&count===rows.length&&flow.steps.every(s=>rows.some(row=>row.app===s.app))
  const next=rows.find(s=>!s.done)
  const complete=w('Завершити завдання','Завершить задачу','Complete task','השלמת משימה')
  const start=w('Створити завдання','Создать задачу','Create task','יצירת משימה')
  const back=w('Усі процеси','Все процессы','All workflows','כל התהליכים')
  function choose(f:WorkFlow){
    select(f.id)
    setOutcome(undefined)
    preview.current?.scrollTo(0,0)
    if(modal.current&&modal.current.clientWidth<700)preview.current?.scrollIntoView({block:'start'})
  }
  return <dialog className="bos-process" ref={modal} dir={dir} aria-labelledby={heading} data-flow-panel
    onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();if(!saving)close()}}
    onClick={e=>{if(e.target===e.currentTarget&&!saving)close()}}>
    <div className="bp-panel">
      <header className="bp-top">
        <Workflow/><h2 id={heading}>{title}</h2>
        <button type="button" disabled={saving} data-flow-refresh onClick={()=>void load()} aria-label={refresh} title={refresh}>
          {phase==='reading'?<LoaderCircle className="bp-spin"/>:<RefreshCw/>}
        </button>
        <button type="button" disabled={saving} onClick={close} aria-label={leave} title={leave} data-flow-close><X/></button>
      </header>
      {active&&desk&&<div className="bp-links">
        <strong>{ui(active.page.name)}</strong>
        <div>{nextApps(active,desk.apps,desk.options).map(app=>{
          const Glyph=icon(app.page.id)
          return <button key={app.page.id} disabled={blocked} type="button" data-related-app={app.page.id} onClick={()=>openApp(app)}>
            <Glyph/>{ui(app.page.name)}
          </button>
        })}
        {thread&&<button type="button" className="bp-thread" disabled={blocked} data-flow-thread onClick={()=>{close();thread()}}>
          <MessageSquare/>{w('У тред','В тред','Open thread','לשרשור')}</button>}</div>
      </div>}
      {!desk?<div className="bp-message" role="status">
        {phase==='reading'?<LoaderCircle className="bp-spin"/>:<>
          {phase==='stale'?w('Завдання змінилося. Перевір поточний стан.','Задача изменилась. Проверь текущее состояние.','The task changed. Review the current state.','המשימה השתנתה. כדאי לבדוק את המצב העדכני.'):
            w('Стан не підтверджено. Онови, щоб звірити з планером.','Статус не подтверждён. Обнови для сверки с планером.','Could not confirm the status. Refresh to check the planner.','המצב לא אומת. יש לרענן כדי לבדוק ביומן.')}
          <button type="button" onClick={()=>void load()}><RefreshCw/>{refresh}</button>
        </>}
      </div>:<div className="bp-body" aria-busy={blocked}>
        <div className="bp-menu" ref={options}>
          <div className="bp-filter"><Search/>
            <input ref={field} type="search" value={term} maxLength={70} onChange={e=>{search(e.target.value);setOutcome(undefined)}}
              aria-label={title} placeholder={w('Процес або застосунок','Процесс или приложение','Workflow or app','תהליך או יישום')}/>
          </div>
          <div className="bp-choices">
            {matches.map(f=>{
              const r=runs.get(f.id)
              const First=icon(f.steps[0].app)
              return <button key={f.id} type="button" aria-pressed={f.id===flow?.id} data-flow={f.id} onClick={()=>choose(f)} disabled={saving}>
                <First/><span>{f.name}</span>
                {r?<small dir="ltr">{r.steps.filter(s=>s.done).length}/{r.steps.length}</small>:<ChevronRight className="bp-arrow"/>}
              </button>
            })}
          </div>
          {desk.more&&<button type="button" disabled={blocked} onClick={()=>openApp(byApp.get('plan')!)}>{ui(byApp.get('plan')!.page.name)}</button>}
        </div>
        <section className="bp-detail" ref={preview}>
          {!flow?<div className="bp-message">{w('Нічого не знайдено','Ничего не найдено','No results','אין תוצאות')}
            <button type="button" onClick={()=>{search('');field.current?.focus()}}>{back}</button></div>:<>
            <button type="button" className="bp-back" onClick={()=>{options.current?.scrollIntoView({block:'start'});field.current?.focus()}}>{back}</button>
            <div className="bp-kicker">
              <ClipboardCheck/>{run?w('У планері','В планере','In planner','בתכנון'):w('Шаблон','Шаблон','Template','תבנית')}
              <span dir={run?'ltr':undefined}>{run?count+' / '+rows.length:w('Кроки','Шаги','Steps','שלבים')+' · '+rows.length}</span>
            </div>
            <h3 data-selected-flow={flow.id}>{run?.title??flow.name}</h3>
            {outcome&&<p className="bp-success" role="status" data-flow-finished={outcome.detached?'converted':'completed'}>
              <Check/>{outcome.detached?w('Збережено в планері','Сохранено в планере','Kept in planner','נשמר בלוח התכנון'):
                w('Виконано','Выполнено','Completed','הושלם')} · {outcome.title}</p>}
            {run?<progress max={Math.max(1,rows.length)} value={count} aria-label={run.title}/>:<p>
              {w('Відкривай кроки окремо або додай завдання з чеклістом у свій планер.','Открывай шаги отдельно или добавь задачу с чек-листом в свой планер.','Open any step or add a task with a checklist to your planner.','ניתן לפתוח כל שלב או להוסיף משימה עם רשימת פעולות לתכנון.')}
            </p>}
            <ol>
              {rows.map((row,i)=>{
                const app=row.app&&byApp.get(row.app)
                return <li key={row.id} data-checked={!!row.done} data-next={!!run&&row===next}>
                  {run?<button type="button" role="checkbox" className="bp-tick" aria-checked={!!row.done} aria-label={row.label} disabled={blocked}
                    onClick={()=>{select(flow.id);void load({step:true,body:{action:'toggle',task:run.id,id:row.id,
                      revision:row.revision,taskRevision:run.revision,done:!row.done}})}}>
                    {row.done?<Check/>:i+1}</button>:<span className="bp-num">{i+1}</span>}
                  <button type="button" className="bp-step" data-flow-app={row.app??'plan'} disabled={blocked}
                    onClick={()=>openApp(app||byApp.get('plan')!)}>
                    <span>{row.label}<small>{ui((app||byApp.get('plan')!).page.name)}</small></span><ArrowRight className="bp-arrow"/>
                  </button>
                </li>
              })}
            </ol>
            {run&&<details className="bp-convert" key={run.id}>
              <summary>{w('Залишити як звичайне завдання','Оставить как обычную задачу','Keep as a regular task','שמירה כמשימה רגילה')}</summary>
              <p>{w('У планері залишаться завдання, дата й усі позначки. Кроки можна буде видаляти. Зв’язок із цим процесом зникне.',
                'В планере останутся задача, дата и все отметки. Шаги можно будет удалять. Связь с этим процессом исчезнет.',
                'The task, date and all checked steps stay in your planner. You can remove steps there. This ends the link to this workflow.',
                'המשימה, התאריך והסימונים יישארו בלוח התכנון. יהיה אפשר להסיר שלבים. הקישור לתהליך הזה יסתיים.')}</p>
              <button type="button" disabled={blocked} data-flow-convert
                onClick={()=>{select(flow.id);void load({finished:run.title,detached:true,body:{action:'detach',flow:flow.id,
                  task:run.id,revision:run.revision,language:locale,requestId:crypto.randomUUID()}})}}>
                {w('Від’єднати від процесу','Отвязать от процесса','Unlink workflow','ניתוק התהליך')}</button>
            </details>}
            <footer>
              {run?<button type="button" disabled={blocked} data-flow-plan title={ui(byApp.get('plan')!.page.name)} onClick={()=>openApp(byApp.get('plan')!)}>
                <ClipboardCheck/>{ui(byApp.get('plan')!.page.name)} · <time dateTime={run.day}>{new Intl.DateTimeFormat(locale,{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(run.day+'T00:00:00Z'))}</time></button>:
                <label>{w('На дату','На дату','Date','תאריך')}<input type="date" required value={day} min="2000-01-01" max="2099-12-31"
                  onChange={e=>date(e.target.value)} disabled={blocked}/></label>}
              {!run?<button type="button" className="bp-main" data-flow-start disabled={blocked||!/^20\d\d-\d\d-\d\d$/.test(day)}
                onClick={()=>{select(flow.id);void load({body:{action:'start',flow:flow.id,day,language:locale,requestId:crypto.randomUUID()}})}}>
                {saving?<LoaderCircle className="bp-spin"/>:<ClipboardCheck/>}{start}</button>:
                canFinish?<button type="button" data-flow-complete className="bp-main" disabled={blocked}
                  onClick={()=>void load({finished:run.title,body:{action:'finish',flow:flow.id,task:run.id,revision:run.revision,
                    language:locale,requestId:crypto.randomUUID()}})}><Check/>{complete}</button>:
                  <button type="button" disabled={blocked} className="bp-main" data-flow-next onClick={()=>openApp(byApp.get(next?.app??'plan')!)}>
                    {ui(byApp.get(next?.app??'plan')!.page.name)}<ArrowRight className="bp-arrow"/></button>}
            </footer>
          </>}
        </section>
      </div>}
    </div>
  </dialog>
}
