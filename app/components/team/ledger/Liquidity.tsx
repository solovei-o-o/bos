import {useState} from 'react'
import Decision from './Decision'
import {ArrowRight,CalendarClock,Info,CheckCircle2,TriangleAlert} from 'lucide-react'
import {digits,type Props,type Alert,type Order} from './model'

type Mode='plan'|'delay'|'collect'
export default function Liquidity({d,t,f,date,start}:Props){
  const r=d.forecast,items=r.days
  const [choice,choose]=useState<Mode>('plan'),[hover,point]=useState<number|null>(null)
  const funding=d.orders.filter(x=>x.kind==='topup'&&x.state==='approved'&&x.due<=items[30].date)
  const receipts=d.invoices.filter(x=>x.kind==='invoice'&&x.due<d.now)
  const mode=choice==='delay'&&!funding.length||choice==='collect'&&!receipts.length?'plan':choice
  const nextDate=(o:Order)=>new Date(Date.parse(o.due<d.now?d.now:o.due)+3*86400000).toISOString().slice(0,10)
  const plan=items.map(i=>i.balance),values=mode==='plan'?plan:r.alternate[mode]
  const index=hover??values.indexOf(Math.min(...values))
  const min=Math.min(...values,...plan,0),max=Math.max(...values,...plan,0),span=Math.max(1,max-min)
  const axis=new Intl.NumberFormat(document.documentElement.lang||'uk',{notation:'compact',maximumSignificantDigits:3})
  const net=values[index]-(index?values[index-1]:d.balance.cash)
  const x=(i:number)=>12+576*i/(values.length-1),y=(n:number)=>12+(max-n)/span*138
  const trace=(line:number[])=>line.map((v,i)=>(i?'H'+x(i)+' V':'M12 ')+y(v)).join(' ')
  const risk=(value:Alert)=>value?<bdi className="bosfin-neg">−{f(value.amount)} {d.currency} · {date(value.date)}</bdi>
    :<span className="bosfin-pos">{t('Без розриву','Без разрыва','No gap','ללא גירעון')}</span>
  const selected=mode==='delay'?r.delay3:mode==='collect'?r.collect:r.shortfall
  const choices:[Mode,string,Alert][]=[['plan',t('За планом','По плану','Current plan','לפי התכנון'),r.shortfall]]
  if(r.scheduled.some(x=>x.kind==='topup'&&!x.tentative))choices.push(['delay',t('Поповнення на 3 дні пізніше','Пополнение на 3 дня позже','Delay top-ups by 3 days','דחיית הטעינות בשלושה ימים'),r.delay3])
  if(r.overdue)choices.push(['collect',t('Отримати прострочені кошти сьогодні','Получить просроченные платежи сегодня','Collect overdue invoices today','גביית חובות באיחור היום'),r.collect])
  return <div className="bosfin-pair">
    <section className="bosfin-card bosfin-forecast">
      <div className="bosfin-head"><h3><CalendarClock/> {t('Прогноз ліквідності','Прогноз ликвидности','Cash forecast','תחזית נזילות')}</h3><small>30 {t('днів','дней','days','יום')}</small></div>
      <div className="bosfin-balance"><bdi className={values[index]<0?'bosfin-neg':''}>{f(values[index])} {d.currency}</bdi>
        <small>{date(items[index].date)} · {hover===null?t('найменший залишок','минимальный остаток','lowest balance','יתרה מזערית'):t('на кінець дня','на конец дня','closing balance','יתרת סגירה')}</small></div>
      <div className="bosfin-plot" dir="ltr">
        <div className="bosfin-scale" aria-hidden="true">{[0,1,2,3].map(i=>
          <span key={i}>{max===min&&i?'':axis.format((max-i*span/3)/10**digits(d.currency))}</span>)}</div>
        <div className="bosfin-chart" onPointerMove={event=>{
        const bounds=event.currentTarget.getBoundingClientRect()
        point(Math.max(0,Math.min(30,Math.round(((event.clientX-bounds.left)*600/bounds.width-12)/576*30))))
      }} onPointerLeave={()=>point(null)}>
        <svg viewBox="0 0 600 164" preserveAspectRatio="none" role="img" aria-label={t('Баланс за днями','Баланс по дням','Daily balance','יתרה יומית')}>
          <defs><linearGradient id="bosfin-fill" x1="0" x2="0" y1="0" y2="1"><stop stopColor="currentColor" stopOpacity=".21"/><stop offset="1" stopColor="currentColor" stopOpacity=".01"/></linearGradient></defs>
          {[12,58,104,150].map(v=><path key={v} d={'M12 '+v+' H588'} stroke="var(--edge)" fill="none"/>)}
          {min<0&&<path d={'M12 '+y(0)+' H588'} stroke="var(--red)" strokeDasharray="4 4"/>}
          <path d={trace(values)+' V150 H12 Z'} fill="url(#bosfin-fill)"/>
          {mode!=='plan'&&<path d={trace(plan)} fill="none" stroke="var(--muted)" strokeWidth="1.75" strokeDasharray="5 5"/>}
          <path d={trace(values)} fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
          <path d={'M'+x(index)+' 6 V154'} stroke="var(--muted)" strokeDasharray="2 3"/>
        </svg>
        <span aria-hidden="true" className="bosfin-dot" style={{left:(x(index)/6)+'%',top:(100*y(values[index])/164)+'%',background:values[index]<0?'var(--red)':'currentColor'}}/>
        <input type="range" value={index} min={0} max={30} aria-label={t('День прогнозу','День прогноза','Forecast day','יום תחזית')} aria-valuetext={date(items[index].date)+' · '+f(values[index])} onChange={e=>point(+e.target.value)}/>
        </div>
      </div>
      <div className="bosfin-head" dir="ltr"><small>{date(items[0].date)}</small><small>{date(items[30].date)}</small></div>
      <div className="bosfin-head bosfin-net"><small>{t('Зміна за вибраний день','Изменение за выбранный день','Selected day change','שינוי ביום שנבחר')}</small>
        <bdi dir="ltr" className={net<0?'bosfin-neg':net>0?'bosfin-pos':''}>{net>0?'+':''}{f(net)} {d.currency}</bdi></div>
      <div className="bosfin-head"><span>{t('На кінець періоду','На конец периода','End of period','סוף התקופה')}</span><strong dir="ltr">{f(values[30])} {d.currency}</strong></div>
    </section>
    <section className="bosfin-card">
      <h3>{selected?<TriangleAlert className="bosfin-neg"/>:<CheckCircle2 className="bosfin-pos"/>}
        {selected?t('Ризик нестачі коштів','Риск нехватки средств','Cash at risk','סיכון למחסור במזומן'):t('Запас ліквідності','Запас ликвидности','Liquidity outlook','תחזית נזילות')}</h3>
      <div className="bosfin-choices">{choices.map(([key,label,value])=><button type="button" key={key} aria-pressed={key===mode} onClick={()=>{choose(key);point(null)}}>
        <span>{label}</span><strong>{risk(value)}</strong></button>)}</div>
      {r.overdue>0&&<div className="bosfin-head"><small>{t('Прострочені надходження','Просроченные поступления','Overdue invoices','חשבוניות באיחור')}</small><strong dir="ltr">{f(r.overdue)}</strong></div>}
      <p className="bosfin-note"><Info/>{t('Сценарії не змінюють платежі. Прострочені надходження й непогоджені запити не входять до базового прогнозу.','Сценарии не меняют платежи. Базовый прогноз исключает просроченные поступления и несогласованные запросы.','Scenarios leave payments unchanged. The base case excludes overdue receipts and unapproved requests.','התרחישים אינם משנים תשלומים. התחזית הבסיסית אינה כוללת תקבולים באיחור ובקשות שטרם אושרו.')}</p>
      {mode==='delay'&&funding.map(o=><div key={o.id} className="bosfin-change">
        <small><bdi>{o.ref}</bdi> · <bdi>{f(o.amount)} {d.currency}</bdi></small>
        <div className="bosfin-head"><span>{date(o.due)} → {date(nextDate(o))}</span>
          {d.orders.some(x=>x.state==='requested'&&x.target===o.id)
            ?<small>{t('Очікує погодження','Ждёт согласования','Under review','ממתין לאישור')}</small>
            :<button className="ym-btn" data-bf="propose" onClick={()=>start({kind:'reschedule',document:o,due:nextDate(o)})}>
              {t('Запропонувати перенос','Предложить перенос','Propose new date','הצעת שינוי')} <ArrowRight size={15}/></button>}
        </div>
      </div>)}
      {mode==='collect'&&receipts.map(o=><div key={o.id} className="bosfin-change">
        <small><bdi>{o.ref}</bdi> · {date(o.due)}</small>
        <div className="bosfin-head"><span><bdi>{o.peer}</bdi> · <bdi>{f(o.remaining)} {d.currency}</bdi></span>
          <button className="ym-btn" disabled={!d.accounts.length} data-bf="collect" onClick={()=>start({kind:'receipt',document:o})}>
            {t('Кошти вже надійшли','Платёж получен','Payment received','התשלום התקבל')} <ArrowRight size={15}/></button>
        </div>
      </div>)}
      <Decision {...{d,t,f,date,start}}/>
      {selected&&<small>{t('Перевірте дати нижче','Проверьте даты ниже','Review the due dates below','בדקו את התאריכים להלן')}</small>}
    </section>
  </div>
}
