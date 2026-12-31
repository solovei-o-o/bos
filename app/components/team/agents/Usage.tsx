import {useState} from 'react'
import {ChartColumn,RotateCcw} from 'lucide-react'
import type {UsageReport} from '../../../lib/agents/catalog'
import {Btn,Wait,useHub,useResource} from './shared'

const width=640
const modelCalls=(r:UsageReport['total'])=>r.local+r.remote
export function Usage(){
  const {t,l,locale,data}=useHub()
  const [window,period]=useState(7),[picked,choose]=useState('')
  const daily=data.providers.reduce((sum,p)=>sum+p.used+p.reported+p.priced,0)
  const {payload:r,error}=useResource<UsageReport>('?view=usage&days='+window,daily)
  const title=t('Використання моделей','Использование моделей','Model usage','שימוש במודלים')
  const format=(day:string)=>new Date(day+'T00:00:00Z').toLocaleDateString(locale,{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'})
  const selected=r?.days.find(day=>day.date===picked)
  const row=selected??r?.total,rate=r?width/r.days.length:0,max=r?Math.max(1,...r.days.map(modelCalls)):1
  const days=t('Днів','Дней','Days','ימים')
  const number=(n:number)=>n.toLocaleString(locale)
  const calls=row?modelCalls(row):0
  return <section className="ep-stack ah-util" data-agent-usage={window} aria-label={title}>
    <div className="ep-between">
      <h3><ChartColumn size={17}/> {title}</h3>
      <nav className="ep-tabs" aria-label={days}>
        <small>{days}</small>
        {[7,30,90].map(n=><Btn quiet key={n} aria-pressed={window===n} onClick={()=>{choose('');period(n)}}>{n}</Btn>)}
      </nav>
    </div>
    {error?<small role="alert">{error}</small>:!r||!row?<Wait/>:<>
      <div className="ah-days">
        <div>
          <div className="ep-between">
            <small>{format(r.start)} – {format(r.end)} · UTC</small>
            <small>{t('Пік за день','Пик за день','Peak per day','שיא יומי')} · {number(Math.max(...r.days.map(modelCalls)))}</small>
          </div>
          <div className="ah-series" dir="ltr">
            <svg viewBox="0 0 640 95" preserveAspectRatio="none" aria-hidden="true">
              {r.days.map((v,i)=>{
                const local=v.local/max*84,remote=v.remote/max*84
                return <g key={v.date} transform={'translate('+(i+.12)*rate+' 0)'} opacity={selected&&selected!==v?0.5:1}>
                  <rect width={rate*.76} height="2" y="89" fill="var(--ep-edge)"/>
                  {!!v.local&&<rect width={rate*.76} height={local} y={89-local} fill="var(--ep-good)"/>}
                  {!!v.remote&&<rect width={rate*.76} height={remote} y={89-local-remote} fill="var(--accent)"/>}
                  {selected===v&&<rect width={rate*.76} height="3" y="92" fill="var(--ink)"/>}
                </g>
              })}
            </svg>
            <input type="range" min={0} max={r.days.length-1} aria-label={title+' · UTC'}
              aria-valuetext={selected?format(selected.date)+' · '+number(calls):format(r.end)+' · '+number(modelCalls(r.days.at(-1)!))}
              value={selected?r.days.indexOf(selected):r.days.length-1}
              onChange={e=>choose(r.days[Number(e.target.value)].date)}
              onClick={e=>{
                if(!e.detail)return
                const box=e.currentTarget.getBoundingClientRect()
                const i=Math.floor((e.clientX-box.left)*r.days.length/box.width)
                choose(r.days[Math.max(0,Math.min(r.days.length-1,i))].date)
              }}/>
          </div>
          <div className="ep-between">
            <div className="ep-row">
              <small data-local>{l.local} · {number(row.local)}</small>
              <small data-remote>{t('Зовнішні','Внешние','External','חיצוני')} · {number(row.remote)}</small>
              {!!row.vast&&<small data-vast>{t('з них Vast.ai','из них Vast.ai','including Vast.ai','מתוכם Vast.ai')} · {number(row.vast)}</small>}
            </div>
            {selected?<Btn quiet onClick={()=>choose('')}><RotateCcw size={14}/>{format(selected.date)}</Btn>:
              <small>{t('Оберіть день на графіку','Выберите день на графике','Select a day on the chart','בחירת יום בגרף')}</small>}
          </div>
        </div>
        <dl aria-live="polite">
          <div><dt>{l.calls}</dt><dd>{number(calls)}</dd></div>
          <div><dt>{l.tokens}</dt><dd>{row.reported?number(row.tokens):'—'}</dd>
            <small>{t('З даними','С данными','Reported','מדווח')} · {row.reported}/{calls}</small></div>
          <div><dt>OpenRouter · {t('кредити','кредиты','credits','קרדיטים')}</dt>
            <dd dir="ltr" data-credits>{row.credits===null?'—':row.credits.replace(/0+$/,'').replace(/\.$/,'')}</dd>
            <small>{t('З ціною','С ценой','Priced','עם מחיר')} · {row.priced}{!row.retired&&'/'+row.router}</small>
          </div>
        </dl>
      </div>
      <small>{l.counters} · {number(row.counters)}. {t(
        'Виклики включають невдалі спроби. Токени й кредити підсумовано лише за отриманими від провайдерів даними.',
        'Вызовы включают неудачные попытки. Токены и кредиты только по данным провайдеров.',
        'Calls include failed attempts. Token and credit totals include only reported usage.',
        'הקריאות כוללות גם ניסיונות כושלים. סכומי האסימונים והקרדיטים כוללים רק דיווחי ספקים.')}</small>
    </>}
  </section>
}
