'use client'
import {useEffect,useRef,useState} from 'react'
import {AlertTriangle,CheckCheck,CloudDownload,PauseCircle,RefreshCw} from 'lucide-react'
import {words} from '../../lib/journey'
import {currentLocale,localeFormat} from '../i18n/core'
import {api} from '../api'
import {Modal,refresh,send} from './tools'
import {RecordsFilter} from './record-source'
import type {RecordSource} from '../../lib/record-source'
import './replica.css'

type Totals={scanned:number;created:number;updated:number;local:number;conflicts:number;missing:number}
type Automatic={enabled:boolean;intervalSeconds:number;running:boolean;delayed?:boolean;last?:string;full?:string;failure?:string;build?:string;updated?:string;
  updates:number;backlog:number;conflicts:number;total?:number;active?:number}
type Status={run:string;phase:'database'|'assets'|'complete';total:number;active:number;tables:number;
  finished?:string;source:'office'|'crm';build:string;summary:Totals;files:Totals;skipped:number;automatic?:Automatic}
type Plan={receipt:string;at:string;build:string;active:number;records:number;tables:number;changes:{table:string;amount:number}[]}
const number=(n:number)=>n.toLocaleString(localeFormat())
const when=(s:string)=>new Date(s).toLocaleString(localeFormat(),{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Kyiv'})
export function ReplicaControl({home,paired,selected}:{home:RecordSource;paired:boolean;selected:RecordSource}){
  const [choice,choose]=useState(selected)
  const source=paired?choice:home
  const [opened,open]=useState(false)
  const t=words(currentLocale())
  const name=t('Синхронізувати копію','Синхронизировать копию','Sync this copy','סנכרון העותק')
  return <>
    <button type="button" className="ym-icon ym-pull-control" title={name} data-work-jump="replica" aria-label={name} onClick={()=>open(true)}><CloudDownload size={18}/></button>
    {opened&&<ReplicaPanel key={source} title={name} source={source} choose={paired?choose:undefined} close={()=>open(false)}/>}
  </>
}
function ReplicaPanel({title,source,close,choose}:{title:string;source:RecordSource;close:()=>void;choose?:(next:RecordSource)=>void}){
  const endpoint='/api/team/replica?ymRecords='+source
  const t=words(currentLocale())
  const [state,set]=useState<Status>()
  const [plan,preview]=useState<Plan>()
  const [busy,work]=useState(false)
  const [error,fail]=useState('')
  const [done,finish]=useState(false)
  const stop=useRef(false)
  const active=useRef(false)
  const name=source==='crm'?'Leadgen CRM':'Workspace bOS'
  useEffect(()=>{
    const c=new AbortController()
    const check=()=>{if(!active.current)void api<Status>(endpoint,{signal:c.signal}).then(r=>{
      if(!c.signal.aborted&&!active.current){set(r);fail(prev=>prev==='status'?'':prev)}
    }).catch(()=>{if(!c.signal.aborted&&!active.current)fail('status')})}
    check()
    const timer=setInterval(()=>{if(!document.hidden)check()},30000)
    return ()=>{stop.current=true;c.abort();clearInterval(timer)}
  },[endpoint])
  const read=async()=>{
    if(active.current)return
    active.current=true;work(true);fail('');finish(false)
    try{preview(await send<Plan>(endpoint,{op:'preview'}))}
    catch{fail('check')}
    finally{active.current=false;work(false)}
  }
  const run=async()=>{
    if(!state||active.current||!plan&&state.phase==='complete')return
    stop.current=false;active.current=true;work(true);fail('')
    try{
      let next=state
      if(state.phase==='complete'){
        next=await send<Status>(endpoint,{op:'start',receipt:plan!.receipt,run:state.run})
        preview(undefined);set(next)
      }
      while(next.phase!=='complete'&&!stop.current){
        next=await send<Status>(endpoint,{op:'next',run:next.run})
        set(next)
      }
      if(next.phase==='complete'){finish(true);refresh()}
    }catch(e){
      fail((e as {status?:number}).status===409?'changed':'paused')
      preview(undefined)
      try{set(await api<Status>(endpoint))}catch{/* keep last committed cursor */}
    }finally{work(false);active.current=false}
  }
  const paused=state&&state.phase!=='complete'
  const label=t('Перевірити зміни','Проверить изменения','Check for changes','בדיקת שינויים')
  const count=state?.summary
  const auto=state?.automatic
  const conflicts=auto?.conflicts??((state?.summary.conflicts||0)+(state?.files.conflicts||0))
  const retained=(state?.summary.local||0)+(state?.files.local||0)+(state?.summary.missing||0)+(state?.files.missing||0)
  return <Modal title={title} busy={busy} onClose={close}>
    <div className="ym-replica ym-stack">
      {choose&&!busy&&<RecordsFilter source={source} onChange={choose}/>}
      <div className="ym-replica-map" dir="ltr"><bdi>{name}</bdi><span>→</span><bdi>Astra</bdi></div>
      <p>{t('Лише до Astra. Локальні зміни й видалені в джерелі записи залишаться в копії.',
        'Только в Astra. Локальные изменения и удалённые в источнике записи сохранятся.',
        'Imports only into Astra. Local edits and records removed at the source stay in this copy.',
        'ייבוא ל־Astra בלבד. עריכות מקומיות ורשומות שנמחקו במקור נשמרות בעותק.')}</p>
      <small>{t('Оновлюються дані. Версії модулів виходять окремо.','Обновляются данные. Версии модулей выходят отдельно.','This sync updates data. Module releases are separate.','הסנכרון מעדכן נתונים. גרסאות המודולים מתפרסמות בנפרד.')}</small>
      {auto?.enabled&&!paused&&<AutoStatus info={auto}/>}
      {state?.finished&&<small>{t('Остання повна звірка','Последняя полная сверка','Last full comparison','השוואה מלאה אחרונה')} · {when(auto?.full&&auto.full>state.finished?auto.full:state.finished)} · {t('Київ','Киев','Kyiv','קייב')}</small>}
      {state&&<dl className="ym-replica-totals">
        <div><dt>{t('Записів у джерелі','Записей в источнике','Source records','רשומות במקור')}</dt><dd>{number(plan?.records??auto?.total??state.total)}</dd></div>
        <div><dt>{t('Активні учасники','Активные участники','Active members','חברים פעילים')}</dt><dd>{number(plan?.active??auto?.active??state.active)}</dd></div>
        <div><dt>{t('Файли','Файлы','Files','קבצים')}</dt><dd>{number(state.files.scanned)}</dd></div>
      </dl>}
      {plan&&<div className="ym-stack">
        <p>{t('Перевірено','Проверено','Checked','נבדק')} · {when(plan.at)}</p>
        <p>{t('Порівняю вміст записів, навіть якщо їхня кількість не змінилась. Коли той самий запис змінений з обох боків, збережу вашу версію.',
          'Сравню записи даже при одинаковом количестве. При изменениях с обеих сторон оставлю вашу версию.',
          'Records are compared even if counts match. If both sides changed, your version is kept.',
          'הרשומות יושוו גם אם מספרן זהה. במקרה של שינוי בשני הצדדים תישמר הגרסה שלך.')}</p>
        {plan.changes.length>0&&<small>{t('Зміна кількості записів','Изменение количества записей','Net record change','שינוי בכמות הרשומות')} · {number(plan.changes.reduce((s,e)=>s+e.amount,0))}</small>}
      </div>}
      {paused&&<div className="ym-stack" role="status">
        <progress max={Math.max(state.total,1)} value={Math.min(count?.scanned??0,state.total)}/>
        <b>{state.phase==='assets'?t('Копіюю файли','Копирую файлы','Copying files','מעתיק קבצים'):
          number(count?.scanned??0)+' / '+number(state.total)}</b>
      </div>}
      {done&&count&&<p className="ym-row" role="status"><CheckCheck size={17}/>{t('Додано','Добавлено','Added','נוספו')} {number(count.created)} · {t('Оновлено','Обновлено','Updated','עודכנו')} {number(count.updated)} · {t('Збережено локально','Сохранено локально','Kept locally','נשמרו מקומית')} {number(retained)}</p>}
      {conflicts>0&&<p className="ym-row"><AlertTriangle size={16}/>{t('Потребують звірки','Нужна сверка','Need review','דורשות בדיקה')} · {number(conflicts)}</p>}
      {error&&<p role="alert">{error==='changed'?t('Джерело оновилось. Перевірте зміни повторно.','Источник изменился. Повторите проверку.','Source changed. Check again.','המקור השתנה. בדקו שוב.'):
        t('Немає зв’язку. Завершені кроки збережено.','Нет связи. Завершённые шаги сохранены.','Connection interrupted. Completed steps are saved.','החיבור הופסק. הצעדים שהושלמו נשמרו.')}</p>}
      <div className="ym-row ym-wrap">
        {busy&&paused?<button type="button" className="ym-btn" onClick={()=>{stop.current=true}}><PauseCircle size={16}/>{t('Призупинити','Приостановить','Pause','השהיה')}</button>:
         <button type="button" className="ym-btn ym-primary" disabled={!state||busy} onClick={()=>void (plan||paused?run():read())}>
           {busy?<RefreshCw size={16}/>:<CloudDownload size={16}/>}
           {paused?t('Продовжити','Продолжить','Resume','המשך'):plan?t('Перенести зміни','Перенести изменения','Import changes','ייבוא שינויים'):label}
         </button>}
        <button type="button" className="ym-btn" disabled={busy} onClick={close}>{t('Закрити','Закрыть','Close','סגירה')}</button>
      </div>
    </div>
  </Modal>
}

function AutoStatus({info}:{info:Automatic}){
  const t=words(currentLocale())
  const minutes=Math.round(info.intervalSeconds/60)
  return <div className="ym-replica-auto" data-delayed={info.delayed||!!info.failure||undefined} role="status">
    <header><RefreshCw size={16}/><strong>{t('Автооновлення','Автообновление','Automatic sync','סנכרון אוטומטי')}</strong>
      <span>{t('кожні','каждые','every','כל')} {minutes} {t('хв','мин','min','דקות')}</span>
    </header>
    <small>{info.running?t('Перевіряю зміни…','Проверяю изменения…','Looking for changes…','בודק שינויים…'):
      info.failure?t('Останню перевірку перервано. Спробую ще раз автоматично.','Проверка прервалась. Повторю автоматически.','Last check interrupted. Will retry automatically.','הבדיקה הופסקה. יתבצע ניסיון חוזר.'):
      info.last?t('Перевірено','Проверено','Checked','נבדק')+' · '+when(info.last)+' · '+t('Київ','Киев','Kyiv','קייב'):
      t('Очікую першої перевірки','Ожидаю первой проверки','Waiting for first check','ממתין לבדיקה הראשונה')}</small>
    {info.delayed&&<strong>{t('Оновлення затримується. Перевірте зміни перед роботою з даними.','Обновление задерживается. Проверьте изменения перед работой с данными.','Sync is delayed. Check for changes before relying on these records.','הסנכרון מתעכב. יש לבדוק שינויים לפני השימוש בנתונים.')}</strong>}
    {info.updated&&<small>{t('Останні зміни','Последние изменения','Last changes','שינויים אחרונים')} · {when(info.updated)}</small>}
    {info.backlog>0&&<small>{t('Таблиць у черзі','Таблиц в очереди','Tables queued','טבלאות בתור')} · {number(info.backlog)}</small>}
  </div>
}
