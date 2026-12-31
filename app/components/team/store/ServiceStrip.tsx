import {ArrowUpRight,Plug} from 'lucide-react'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
import {useLoad} from '../tools'
import type {Setup} from '../connections'
import {Waiting} from '../space/desk/elements'
import {serviceDetails} from './labels'
import {reading,type Metric} from './receipts'

function change(locale:string,value?:Metric,previous?:Metric){
  if(!value||!previous||!['visits','members','clicks'].includes(value.kind)||value.kind!==previous.kind||
     typeof value.value!=='number'||typeof previous.value!=='number'||previous.value===value.value)return ''
  return new Intl.NumberFormat(locale,{signDisplay:'always'}).format(value.value-previous.value)
}

// Only read the office's authenticated receipts. Visiting a dashboard must
// never send a provider request or suggest a live feed for a saved reading.
export function ServiceStrip({select}:{select:(id:string)=>void}){
  const {locale}=useI18n(),w=words(locale)
  const {data,error,retry}=useLoad<Setup>('/api/bos/connectors',30000)
  if(error)return <Waiting retry={retry}/>
  if(!data)return null
  const rows=data.providers.filter(p=>serviceDetails(p.id))
  if(!rows.length)return null
  const time=new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'medium'})
  const title=w('Сервіси','Сервисы','Services','שירותים')
  const before=w('Раніше','Ранее','Previous','קודם')
  const checked=w('Перевірено','Проверено','Checked','נבדק')
  return <section className="wd-svc" aria-label={title}>
    <h3><Plug size={18}/>{title}</h3>
    <div>{rows.map(({id,checked:receipt,configured})=>{
      const metric=receipt?.metric,prev=receipt?.prior
      const delta=change(locale,metric,prev?.metric)
      return <button type="button" key={id} data-receipt={id} onClick={()=>select(id)}>
        <span><bdi>{serviceDetails(id)?.name}</bdi><ArrowUpRight size={15}/></span>
        {receipt&&metric?<><strong>{reading(locale,id,metric)} {delta&&<bdi dir="ltr">({delta})</bdi>}</strong>
          <small>{checked} · <time dateTime={receipt.at}>{time.format(new Date(receipt.at))}</time></small>
          {prev&&prev.metric.value!==metric.value&&<small className="wd-svc-prior">
            {before} · {reading(locale,id,prev.metric,true)}
            <time dateTime={prev.at}>{time.format(new Date(prev.at))}</time>
          </small>}</>:
          <strong>{configured?w('Перевірити доступ','Проверить доступ','Check access','בדיקת גישה'):
            w('Підключити','Подключить','Connect','חיבור')}</strong>}
      </button>
    })}</div>
  </section>
}
