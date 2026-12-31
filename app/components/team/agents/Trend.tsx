import {useState} from 'react'
import {Activity,Pause,Play} from 'lucide-react'
import type {Metric,Agent,Point} from '../../../lib/agents/catalog'
import {maxWatches,samplingHours} from '../../../lib/agents/catalog'
import {Btn,useHub} from './shared'
type Reading={at:string;items:Point[]}

export function SampleControl({a}:{a:Agent}){
  const {t,change,data,busy,stamp}=useHub()
  const [hours,duration]=useState(0)
  if(!a.mine||!a.days||a.kind==='core'||!a.enabled||a.link!=='current'||!data.edit)return null
  const watch=a.watch
  const background=watch?!!watch.until:!!hours
  const count=data.agents.filter(n=>!!n.watch).length
  return <section className="ah-watch ep-stack compact">
    <div className="ep-between">
      <h3><Activity size={17}/>{t('Зміни показників','Изменения показателей','Track changes','מעקב אחר שינויים')}</h3>
      <Btn quiet aria-pressed={!!watch} disabled={busy||!watch&&count>=maxWatches}
        data-agent-watch onClick={()=>change({action:'watch',id:a.id,previous:watch?.id??null,revision:data.revision,
          ...(!watch&&hours?{hours}:{})},()=>duration(0))}>
        {watch?<><Pause size={15}/>{t('Зупинити','Остановить','Stop','עצירה')}</>:
          <><Play size={15}/>{t('Увімкнути','Включить','Enable','הפעלה')}</>}
      </Btn>
    </div>
    {!watch?<label className="ah-hours">{t('Коли перевіряти','Когда проверять','When to check','מועד הבדיקה')}
      <select value={hours} onChange={e=>duration(Number(e.target.value))} disabled={busy} data-agent-hours>
        <option value="0">{t('Поки відкриті агенти Core','Пока открыты агенты Core','While Core agents are open','כשהסוכנים פתוחים')}</option>
        {samplingHours.map(n=><option key={n} value={n}>{t('У фоні','В фоне','In background','ברקע')} · {n} {t('год','ч','h','שע׳')}</option>)}
      </select>
    </label>:watch.until&&<strong data-agent-until={watch.until}>
      {t('У фоні до','В фоне до','In background until','ברקע עד')} {stamp(watch.until)}
    </strong>}
    <p>{background?t('Сервер щохвилини перевіряє зміни навіть із закритою вкладкою. Фоновий режим зупиниться при виході, зміні доступу або за таймером.',
      'Сервер проверяет данные каждую минуту даже с закрытой вкладкой. Фоновый режим остановится при выходе, изменении прав или по таймеру.',
      'The server checks even with the tab closed. Background checks stop at sign-out, on access changes or at the selected time.',
      'השרת בודק שינויים גם כשהלשונית סגורה. בדיקות הרקע נעצרות ביציאה, בשינוי הרשאות או בתום הזמן.'):
      t('Перевірка щохвилини, поки відкриті агенти Core.','Проверка раз в минуту, пока открыты агенты Core.',
        'Checks run every minute while Core agents are open.','בדיקה בכל דקה כשהסוכנים פתוחים.')}
      {' '}{t('Зберігаємо тільки зміни показників, без викликів ШІ.','Сохраняются только изменения показателей без вызовов ИИ.',
        'Only changes in counts are saved. No model calls.','נשמרים רק שינויים במדדים, ללא פנייה למודל.')}</p>
    <small data-sample-at={watch?.checked??''} aria-live="polite">
      {watch?.checked?t('Перевірено','Проверено','Checked','נבדק')+' '+stamp(watch.checked)+' · ':''}
      {t('Активні','Активные','Active','פעילים')} {count} / {maxWatches}
    </small>
  </section>
}

export function Trend({history}:{history:Reading[]}){
  const {t,l,stamp}=useHub()
  const [metric,focus]=useState<Metric>(),[point,set]=useState<string>()
  const keys=[...new Set(history.flatMap(f=>f.items.map(i=>i.key)))]
  const key=keys.find(k=>k===metric)??keys.find(k=>k==='total')??keys[0]
  const points=history.slice().reverse().flatMap((f,i)=>{
    const reading=f.items.find(p=>p.key===key)
    return reading?[{value:reading.value,at:f.at,id:f.at+'-'+i}]:[]
  })
  if(!key||history.length<2||!points.length)return null
  const lo=Math.min(...points.map(n=>n.value)),hi=Math.max(...points.map(n=>n.value))
  const selected=points.find(p=>p.id===point)??points.at(-1)!
  const index=points.indexOf(selected)
  const diff=selected.value-points[0].value
  const x=(i:number)=>points.length===1?260:9+i/(points.length-1)*502
  const y=(v:number)=>hi===lo?55:96-(v-lo)/(hi-lo)*84
  const shape=points.map((p,i)=>x(i)+','+y(p.value)).join(' ')
  return <div className="ah-trend ep-stack compact" data-agent-trend>
    <div className="ep-between">
      <label>{t('Динаміка','Динамика','Trend','מגמה')}
        <select value={key} onChange={e=>{focus(e.target.value as Metric);set(undefined)}}>
          {keys.map(k=><option key={k} value={k}>{l.metrics[k]}</option>)}
        </select>
      </label>
      <div className="ep-stack compact ah-current" aria-live="polite">
        <h2>{selected.value} <small>{index>0?(diff>0?'+':'')+diff+' '+t('від першого','от первого','vs first','מהראשון'):''}</small></h2>
        <small>{stamp(selected.at)}</small>
      </div>
    </div>
    <svg viewBox="0 0 520 110" aria-hidden="true">
      {[12,54,96].map(v=><path key={v} d={'M9 '+v+'H511'} stroke="var(--ep-edge)" strokeDasharray="3 5"/>)}
      <polyline fill="none" stroke="var(--accent)" strokeLinejoin="round" strokeWidth="2.5" points={shape}/>
      <path d={'M'+x(index)+' 3V106'} stroke="var(--accent)" opacity=".7"/>
      {points.map((p,i)=><circle key={p.id} cx={x(i)} cy={y(p.value)} r={index===i?5.5:points.length>30?1.9:3}
        fill={index===i?'var(--ep-good)':'var(--accent)'}/>)}
    </svg>
    {points.length>1&&<input type="range" dir="ltr" min={0} max={points.length-1} step={1} value={index}
      onChange={e=>set(points[e.target.valueAsNumber].id)} aria-label={l.metrics[key]} aria-valuetext={stamp(selected.at)+' · '+selected.value}/>}
    <div className="ep-between" dir="ltr"><small>{stamp(points[0].at)}</small>
      <small>{index+1} / {points.length}</small><small>{stamp(points.at(-1)!.at)}</small>
    </div>
  </div>
}
