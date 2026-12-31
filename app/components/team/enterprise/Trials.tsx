import {useState,type FormEvent} from 'react'
import {Check,Play,RotateCcw,ShieldCheck} from 'lucide-react'
import {approvals,handles,type TestInput} from '../../../lib/enterprise/graph'
import {Btn,Currency,Amount,Tag,useApp} from './shared'
import {Warnings} from './Inspector'
import {dutiesFor} from './labels'
import {decimal,parseMoney,numeric,type Diagram,type Sample} from './model'
import {refFor} from './drawing'

type Props={body:Diagram;data:Sample[];active?:Sample;simulate:(v:TestInput|Record<string,never>)=>void;
  pick:(v:Sample)=>void;select:(id:string)=>void;currency:string;setCurrency:(v:string)=>void;editable:boolean;replay:()=>void}
export function Trials({body,data,active,simulate,pick,select,currency,setCurrency,editable,replay}:Props){
  const {t,stamp,busy,locale,home}=useApp()
  const labels=dutiesFor(t),seed=active?.input
  const [amount,write]=useState(seed?.amount!==undefined?decimal(seed.amount,currency):'1000')
  const [volume,set]=useState(String(seed?.volume??1000))
  const [decline,choose]=useState(seed?.decline??'')
  const [seats,assign]=useState<Record<string,string>>(seed?.seats??{})
  const org=body.cycle==='organization'
  const gates=org?[]:body.steps.filter(s=>approvals.includes(s.op))
  function submit(e:FormEvent){
    e.preventDefault()
    if(org){simulate({});return}
    const input={amount:parseMoney(amount,currency),volume:Number(volume),currency,
      decline:gates.some(s=>s.id===decline)?decline:'',
      seats:Object.fromEntries(Object.entries(seats).filter(([id,val])=>val&&body.steps.some(s=>s.id===id)))}
    simulate(input)
  }
  function load(v:Sample){
    pick(v)
    if(v.input.amount!==undefined){
      const a=v.input
      write(decimal(a.amount,a.currency));setCurrency(a.currency);set(String(a.volume))
      choose(a.decline);assign(a.seats??{})
    }
  }
  return <div className="ep-stack">
    <div className="ep-between"><strong>{t('Симуляція','Симуляция','Simulation','הדמיה')}</strong>
      <span className="ep-kicker">{t('Без проведень','Без проводок','No postings','ללא רישום')}</span></div>
    {editable&&<form className="ep-stack" onSubmit={submit}>
      {!org&&<>
        <div className="ep-two"><Amount value={amount} set={write} currency={currency} label={t('Сума','Сумма','Amount','סכום')}/>
          <Currency value={currency} set={setCurrency}/></div>
        <label>{t('Кількість входів','Входы','Initial volume','כמות כניסות')}<input type="number" dir="ltr" min={1} max={1000000000} required
          value={volume} onChange={e=>set(e.target.value)}/></label>
        {gates.length>0&&<label>{t('Змоделювати відмову','Имитировать отказ','Model rejection at','דחייה בשלב')}
          <select value={decline} onChange={e=>choose(e.target.value)}><option value="">{t('Без відмов','Без отказа','No rejection','ללא דחייה')}</option>
          {gates.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>}
        <details><summary>{t('Тестові виконавці','Тестовые исполнители','Test assignments','מבצעים לדוגמה')}</summary>
          {body.steps.map(s=><label key={s.id}>{s.title}<select value={seats[s.id]??''} onChange={e=>assign({...seats,[s.id]:e.target.value})}>
            <option value="">{home.roles.find(r=>r.id===s.role)?.title??labels[handles[s.op]]}</option>
            {['A','B','C','D'].map(name=><option value={'actor'+name} key={name}>{t('Людина','Участник','Person','מבצע')} {name}</option>)}
          </select></label>)}</details>
      </>}
      <Btn primary disabled={busy||!org&&!Number.isSafeInteger(parseMoney(amount,currency))} type="submit"><Play size={15}/>
        {t('Запустити симуляцію','Запустить симуляцию','Run simulation','הפעלת הדמיה')}</Btn>
    </form>}
    {active&&<>
      {data.length>1&&<select aria-label={t('Історія симуляцій','История симуляций','Simulation history','היסטוריית הדמיות')} value={active.id}
        onChange={e=>load(data.find(s=>s.id===Number(e.target.value))!)}>
        {data.map(sample=><option value={sample.id} key={sample.id}>#{sample.id} · {stamp(new Date(sample.at))}</option>)}</select>}
      <div className="ep-between"><Tag value={active.result.state}/>
        {'trace' in active.result&&active.result.trace.length>0&&<Btn quiet onClick={replay}><RotateCcw size={14}/>{t('Повтор','Повтор','Replay','שידור חוזר')}</Btn>}</div>
      {!active.current&&<small>{t('Права змінилися. Запустіть ще раз.','Права изменились. Повторите тест.','Permissions changed. Run again.','ההרשאות השתנו. יש להריץ שוב.')}</small>}
      <Warnings body={body} issues={active.result.issues} select={id=>{if(id)select(id)}}/>
      {'trace' in active.result&&<>
        {!!active.result.trace.length&&<div className="ep-yield" data-testid="trial-volume">
          <span>{t('На виході','На выходе','Output','תוצאה')}</span>
          <strong><bdi>{numeric(active.result.volume,locale)}</bdi> <small>/ {numeric(active.input.volume!,locale)}</small></strong>
          <span>{Number((100*active.result.volume/active.input.volume!).toFixed(2))}% · {active.result.minutes} {t('хв','мин','min','דק׳')}</span>
        </div>}
        {body.cycle!=='organization'&&active.result.trace.map(item=><button type="button" className="ep-trace" key={item.step}
          onClick={()=>select(item.step)}>
          <span><bdi>{body.steps.find(n=>n.id===item.step)?.title}</bdi><bdi>{numeric(item.after,locale)}</bdi></span>
          <span className="ep-rail"><i style={{width:100*item.after/active.input.volume!+'%'}}/></span></button>)}</>}
      {'access' in active.result&&active.result.access.map(a=><div key={a.member} className="ep-seat">
        <b><ShieldCheck size={14}/>{home.seats.find(s=>s.id===a.member)?.name??a.member.slice(0,6)}</b>
        <p>{a.member==='@owner'?t('Збережено доступ власника','Доступ владельца сохранён','Owner access retained','גישת בעלים נשמרת'):
          a.duties.map(g=>labels[g]).join(' · ')||t('Без ролі в ERP','Без роли в ERP','No ERP role','ללא תפקיד ERP')}</p>
      </div>)}
    </>}
    <small>{org?t('Модель перевіряє сумісність ролей. Права ERP зміняться тільки після публікації.',
      'Права ERP изменятся после публикации.','ERP grants change only when published.','הרשאות ERP מתעדכנות רק בפרסום.'):
      t('Зберігається лише версія та результат. Робочі записи не змінюються.','Сохраняются только версия и тест. Рабочие данные не меняются.',
      'Only the draft and test result are saved. Work records stay unchanged.','נשמרים רק טיוטה ותוצאה. נתוני העבודה לא ישתנו.')}</small>
  </div>
}
