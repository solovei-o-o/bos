import {useState} from 'react'
import {Activity,ArrowUpRight,Check,ChevronDown,ChevronUp,Clock3,LoaderCircle,ShieldCheck,X} from 'lucide-react'
import {timelineClock,timelineZone,clockDetail} from '../components/team/space/focus-session.ts'
import {useDesk,IconButton} from './shared'

// Render one actual check, outside the question stream. Reading the queue
// neither posts a new question nor marks an existing one answered.
export function CheckTrail(){
 const {reading}=useDesk()
 return reading.run?<Detail key={reading.run.start}/>:null
}
function Detail(){
 const {t,w,l,reading:f,go}=useDesk()
 const {run:r,stage}=f
 const [fold,collapse]=useState(false)
 const totals=stage==='verified'?r.totals:undefined
 const failed=stage==='failed'
 const live=r.from==='chatgpt'
 const title=live?'Dot · ChatGPT':t('Перевірка bOS','bOS check','Проверка bOS','בדיקת bOS')
 const steps=r.trace?.steps||[]
 const words={
   queued:t('У черзі','Queued','В очереди','בתור'),
   reading:t('План','Plan','План','תוכנית'),
   inbox:t('Вхідні','Inbox','Входящие','תיבה'),
   verified:t('Звірено','Verified','Сверено','אומת')
 }
 const note=failed?t('Не вдалося звірити','Could not verify','Не удалось сверить','האימות נכשל'):
   totals?words.verified:steps.length?words[steps.at(-1).phase]:r.plan?words.inbox:words.reading
 const Icon=failed?Clock3:totals?ShieldCheck:LoaderCircle
 const metrics=totals&&[
    [t('У черзі','Queued','В очереди','בתור'),totals.pending],
    [t('На розгляді','Review','На рассмотрении','לבדיקה'),totals.review],
    [w('tasks'),totals.tasks],
    [t('Запити витрат','Expenses','Расходы','הוצאות'),totals.expenses],
 ]
 return <section className="check-trail" data-stage={stage} data-origin={r.from} data-folded={fold} aria-label={title}>
   <header>
     <button type="button" className="check-head" aria-expanded={!fold} onClick={()=>collapse(x=>!x)}>
       <Icon size={16} aria-hidden/><strong>{title}</strong>
       <span role="status">{note}</span>
       {!!steps.length&&<small dir="ltr">{steps.length}/4</small>}
       {fold?<ChevronDown size={16}/>:<ChevronUp size={16}/>}
     </button>
     {r.end&&<IconButton label={w('close')} onClick={f.dismiss}><X size={15}/></IconButton>}
   </header>
   {!fold&&<div className="check-content">
     {steps.length>0&&<ol aria-label={timelineZone} data-zone={timelineZone}>
       {steps.map(({phase,at})=><li data-phase={phase} key={phase}>
         <span><Check size={12}/>{words[phase]}</span><time title={clockDetail(at)} dir="ltr" dateTime={new Date(at).toISOString()}>{timelineClock.format(at)}</time>
       </li>)}
     </ol>}
     {totals&&<dl>{metrics.map(([label,number])=><div key={label}><dt>{label}</dt><dd>{number}</dd></div>)}</dl>}
     <footer>
       {steps.length>0&&<span><bdi>{timelineZone}</bdi> · {new Date(steps[0].at).toLocaleDateString(l)}</span>}
       {!live&&<span>{t('Читання даних без ШІ','Read-only · no AI','Чтение данных без ИИ','קריאה בלבד ללא AI')}</span>}
       <button type="button" onClick={()=>go('activity')}><Activity size={14}/>{w('activity')}<ArrowUpRight size={13}/></button>
     </footer>
   </div>}
 </section>
}
