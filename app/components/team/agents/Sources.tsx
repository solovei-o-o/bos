import {ArrowDownToLine,Database} from 'lucide-react'
import type {Facts,Step} from '../../../lib/agents/catalog'
import {Icon,useHub} from './shared'
import {useCopy} from './Answer'

type Names=ReturnType<typeof useHub>['l']
// No model text, prompt, employee name or credentials in a metric export.
// Use only the captured packet so reviewing a run never fetches newer data.
export function sourceText(f:Facts,l:Names){
  return l.names[f.area]+' · '+f.items.map(p=>l.metrics[p.key]+' '+p.value).join(' · ')
}
function jump(id:string){
  const step=document.getElementById(id)
  if(!(step instanceof HTMLDetailsElement))return
  step.open=true
  step.querySelector('summary')?.focus({preventScroll:true})
  step.scrollIntoView({block:'center',inline:'nearest'})
}
export function Sources({steps,prefix}:{steps:Step[];prefix:string}){
  const {t,l,stamp}=useHub()
  const {ref,status,copy,icon}=useCopy()
  const items=steps.flatMap(s=>s.facts&&(s.facts.area!=='core'||steps.length===1)?
    [{f:s.facts,id:prefix+s.ordinal}]:[])
  if(!items.length)return null
  const label=t('Дані модулів','Данные модулей','Module data','נתוני הרכיבים')
  const copyTitle=t('Копіювати показники','Копировать показатели','Copy figures','העתקת מדדים')
  const detail=t('Перейти до етапу','Перейти к этапу','Go to step','מעבר לשלב')
  const content=()=>items.map(({f})=>sourceText(f,l)+' · '+stamp(f.at)).join('\n')
  return <section className="ah-source" aria-label={label} data-agent-evidence>
    <div className="ep-between">
      <div className="ep-row"><Database size={15}/><strong>{label}</strong>{status}</div>
      <Icon title={copyTitle} quiet data-figures-copy onClick={()=>copy(content())}>{icon}</Icon>
    </div>
    <div ref={ref} className="ah-source-list">
      {items.map(({f,id})=><button type="button" className="ah-source-link" key={id}
        title={detail+' · '+stamp(f.at)} data-source={f.area} aria-controls={id} onClick={()=>jump(id)}>
        <strong>{l.names[f.area]}</strong>
        <span className="ah-source-values">{f.items.map(({key,value})=><span key={key} data-metric={key}>
          {l.metrics[key]} <bdi>{value}</bdi>
        </span>)}</span>
        <ArrowDownToLine size={14} aria-hidden="true"/>
      </button>)}
    </div>
  </section>
}
