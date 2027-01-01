import {useState} from 'react'
import {ArrowUpRight,CheckCircle2,ChevronRight,Clock3,FolderOpen,GitFork,History,Layers3,PauseCircle,Play,Plus,UserCheck} from 'lucide-react'
import {cycles} from '../../../lib/enterprise/graph'
import {filters,route,type Drawing,type Filter,type Pipeline,type Target} from './model'
import {cyclesFor,dutiesFor,filtersFor,symbols} from './labels'
import {Back,Btn,Empty,Icon,Next,Pages,Pending,Sheet,Tag,useApp,useRemote} from './shared'
import {Structure} from './Master'
import {Begin,Run} from './Run'
import {requiresFinance} from './drawing'

export function ActivityBoard({target}:{target:Target}){
  const {t,home,view,design,has,stamp}=useApp()
  const [filter,set]=useState<Filter>(target.filter??'all'),[page,change]=useState(0),[picker,pick]=useState(false)
  const {data,error}=useRemote<Pipeline>(!target.run&&!target.launch?route('pipeline',{filter,page}):'')
  const labels=filtersFor(t),copy=cyclesFor(t),duties=dutiesFor(t)
  const live=home.designs.filter(d=>d.live&&d.kind!=='organization')
  const allowed=live.filter(d=>d.canStart),studio=home.canDesign&&has('processStudio')
  const launch=(d:Drawing)=>{pick(false);view({page:'activity',launch:d.id,filter})}
  const create=t('Почати процес','Запустить процесс','Start process','התחלת תהליך')
  if(target.run)return <Run key={target.run} id={target.run}/>
  if(target.launch)return <Begin key={target.launch} drawing={live.find(d=>d.id===target.launch)} initial={target}/>
  if(!data)return <Pending error={error}/>
  const choose=(f:Filter)=>{set(f);change(0)}
  const metrics=[['due',UserCheck],['active',Clock3],['paused',PauseCircle],['completed',CheckCircle2]] as const
  const awaiting=home.owner?home.designs.filter(d=>!d.mine&&d.submitted):[]
  const presets=cycles.filter(kind=>!requiresFinance(kind)||home.hasFinance)
  const library=<div className="ep-templates">{presets.map(kind=>{
    const Symbol=symbols[kind]
    return <button type="button" key={kind} onClick={()=>design(kind)}>
      <Symbol size={20}/><b>{copy[kind]}</b><span>Studio <ArrowUpRight size={14}/></span>
    </button>
  })}</div>
  const startLabel=t('Оберіть шаблон у Studio','Выберите шаблон в Studio','Pick a Studio template','בחירת תבנית Studio')
  const templates=<div className="ep-stack">
    {allowed.map(d=>{
      const Symbol=symbols[d.kind]
      return <button type="button" className="ep-list-item" key={d.id} onClick={()=>launch(d)}>
        <span className="ep-symbol"><Symbol size={18}/></span><div><b dir="auto">{d.liveTitle}</b><small>{copy[d.kind]} · v{d.live}</small></div>
        <Next/></button>
    })}
  </div>
  return <section className="ep-stack ep-board">
    <div className="ep-between">
      <h2>{t('Робота команди','Работа команды','Team operations','פעילות הצוות')}</h2>
      <div className="ep-row">
        {studio&&live.length>0&&<Btn onClick={()=>pick(true)}><FolderOpen size={16}/>{t('Бібліотека','Библиотека','Library','ספרייה')} · {live.length}</Btn>}
        {!!allowed.length&&<Btn primary onClick={()=>allowed.length===1?launch(allowed[0]):pick(true)}><Plus size={16}/>{create}</Btn>}
      </div>
    </div>
    <div className="ep-metrics">{metrics.map(([id,Symbol])=>
      <button key={id} type="button" aria-pressed={filter===id} onClick={()=>choose(filter===id?'all':id)}>
        <span><Symbol size={16}/>{labels[id]}</span><bdi>{data.totals[id]}</bdi>
      </button>)}</div>
    {awaiting.length>0&&<button type="button" className="ep-list-item" onClick={()=>design(undefined,awaiting[0].id)}>
      <span className="ep-symbol"><GitFork size={16}/></span><div><b>{t('Розгляд у Studio','Проверка в Studio','Studio review','בדיקה ב-Studio')} · {awaiting.length}</b>
      <small dir="auto">{awaiting[0].title}</small></div><Next/></button>}
    <Structure/>
    {(!!data.totals.all||!studio||!!live.length)&&<>
      <div className="ep-between"><div className="ep-row"><h3>{t('Запуски','Запуски','Process runs','הרצות')}</h3>
        <bdi>{data.totals[filter]}</bdi></div>
        <select value={filter} aria-label={t('Стан процесу','Статус процесса','Process filter','מצב תהליך')} onChange={e=>choose(e.target.value as Filter)}>
          {filters.map(k=><option key={k} value={k}>{labels[k]} · {data.totals[k]}</option>)}</select></div>
      {!data.results.length?<Empty heading={t('Тут поки немає процесів','Здесь пока нет процессов','No runs here yet','אין עדיין תהליכים')}>
        {filter!=='all'?<Btn onClick={()=>choose('all')}>{labels.all}<Next/></Btn>:allowed.length>0?
          <button type="button" className="ep-link" onClick={()=>launch(allowed[0])}><Play size={14}/>{allowed[0].liveTitle}</button>:
          <p>{t('Після публікації тут з’являться процеси, відкриті для вашої ролі.','После публикации здесь появятся доступные процессы.',
            'Published processes appear here when your role can start them.','תהליכים יופיעו לפי הרשאות התפקיד.')}</p>}</Empty>:
        <div className="ep-table"><table><thead><tr><th>{t('Процес','Процесс','Process','תהליך')}</th><th>{t('Крок','Шаг','Step','שלב')}</th>
          <th>{t('Статус','Статус','Status','מצב')}</th><th>{t('Зміни','Изменения','Updated','עדכון')}</th><th/></tr></thead>
          <tbody>{data.results.map(r=>{
            const details=()=>view({page:'activity',run:r.id})
            return <tr key={r.id} onClick={details} className="ep-openable">
              <td><button className="ep-link" type="button" onClick={e=>{e.stopPropagation();details()}}><bdi>{r.subject}</bdi></button>
                <small><bdi>{r.code}</bdi> · {copy[r.cycle]} · v{r.version}</small></td>
              <td>{r.next?<><bdi>{r.next.title}</bdi><small>{duties[r.next.duty]}</small></>:'—'}</td>
              <td><Tag value={r.canAct?'due':r.state}/></td><td>{stamp(new Date(r.updated))}</td><td><ChevronRight size={16} className="ep-direction"/></td>
            </tr>
          })}</tbody></table></div>}
      <Pages page={page} count={data.totals[filter]} limit={50} onPage={change}/>
    </>}
    {studio&&!live.length&&<><h3>{startLabel}</h3>{library}</>}
    {picker&&<Sheet title={create} wide close={()=>pick(false)}><div className="ep-stack">
      {templates}
      {studio&&<><h3>{startLabel}</h3>{library}</>}
    </div></Sheet>}
  </section>
}

type AuditItem={seq:number;event:string;member:string;target:string;revision:number;at:string;details:Record<string,string|number|null>}
export function HistoryPage({target}:{target?:string}){
  const {t,home,view,stamp,design}=useApp()
  const [offsets,set]=useState<number[]>([])
  const {data,error}=useRemote<{rows:AuditItem[]}>(route('history',{id:target,before:offsets.at(-1)}))
  if(!data)return <Pending error={error}/>
  return <section className="ep-stack">
    <div className="ep-between"><h2><History size={21}/>{t('Журнал ERP','Журнал ERP','ERP audit trail','יומן ביקורת ERP')}</h2>
      {target&&<Btn onClick={()=>{set([]);view({page:'history'})}}>{t('Усі зміни','Все изменения','All changes','כל השינויים')}</Btn>}</div>
    {data.rows.length?<div className="ep-table"><table><thead><tr>
      <th>#</th><th>{t('Подія','Событие','Event','אירוע')}</th><th>{t('Учасник','Участник','Member','משתמש')}</th>
      <th>{t('Запис','Запись','Record','רשומה')}</th><th>{t('Коли','Когда','When','מתי')}</th></tr></thead><tbody>
      {data.rows.map(r=><tr key={r.seq}><td>{r.seq}</td>
        <td><details><summary dir="ltr">{r.event}</summary>
          {Object.entries(r.details).map(([k,v])=>v!==null&&<small key={k}><bdi>{k} · {String(v)}</bdi></small>)}</details></td>
        <td>{home.seats.find(s=>s.id===r.member)?.name??r.member.slice(0,8)}</td>
        <td><button type="button" className="ep-link" onClick={()=>{
          if(r.event.startsWith('run.'))view({page:'activity',run:r.target})
          else if(home.canDesign&&home.designs.some(d=>d.id===r.target))design(undefined,r.target)
          else {set([]);view({page:'history',audit:r.target})}
        }}><bdi>{r.target.slice(0,8)} · v{r.revision}</bdi></button></td><td>{stamp(new Date(r.at))}</td></tr>)}
    </tbody></table></div>:<Empty heading={t('Змін поки немає','Изменений пока нет','No changes yet','אין שינויים')}/>}
    <div className="ep-between">
      {!!offsets.length&&<Back onClick={()=>set(offsets.slice(0,-1))}>{t('Новіші','Новые','Newer','חדש יותר')}</Back>}
      {data.rows.length===100&&<Btn onClick={()=>set([...offsets,data.rows.at(-1)!.seq])}>{t('Раніше','Ранее','Earlier','מוקדם יותר')}<Next/></Btn>}
    </div>
  </section>
}
