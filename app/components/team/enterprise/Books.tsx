import {useState} from 'react'
import {ArrowUpRight,CheckCircle2,ChevronRight,FileCheck2,Plus,Scale,SlidersHorizontal} from 'lucide-react'
import {accounts} from '../../../lib/enterprise/chart'
import {Btn,Currency,Empty,Pages,Pending,Pick,Tag,useApp,useDebounce,useRemote} from './shared'
import {active,labelFor,month,printer,route,type Ledger,type Journal,type Statement,type Target,type Trend} from './model'
import {accountName,PeriodControl,NewJournal,Review} from './Journal'
import {Structure} from './Master'
export function Month({value,onChange}:{value:string;onChange:(v:string)=>void}){
  const {t}=useApp()
  return <label>{t('Період','Период','Period','תקופה')}<input type="month" pattern="20[0-9]{2}-(0[1-9]|1[012])" required
    max="2099-12" min="2000-01" value={value} onChange={e=>onChange(e.target.value)}/></label>
}
export function Books({initial}:{initial:Target}){
  const {t,home,locale,clear,view,has,open}=useApp()
  const [m,period]=useState(initial.month??month()),[currency,unit]=useState(initial.currency??'USD')
  const [center,choose]=useState(initial.center??''),[entity,business]=useState(''),[project,select]=useState('')
  const [account,filter]=useState(initial.account??''),[scope,limit]=useState('all')
  const [page,jump]=useState(0),[options,expand]=useState(!!initial.center)
  const [tab,pick]=useState<'balance'|'items'|'review'>(home.canReport?initial.account?'items':'balance':'review')
  const [journal,set]=useState<string>(),[reverse,setReverse]=useState<Journal>()
  const args=tab==='review'?{}:{center,entity,project,account:tab==='items'?account:'',scope,page}
  const {data,error}=useRemote<Ledger>(m?route('ledger',{currency,month:m,...args}):'')
  const fmt=printer(locale,currency)
  const gl=data?.statement
  const headers=[t('Рахунок','Счёт','Account','חשבון'),t('Вхідне сальдо','Начальное сальдо','Opening','פתיחה'),
    t('Дебет','Дебет','Debit','חובה'),t('Кредит','Кредит','Credit','זכות'),t('Сальдо','Сальдо','Closing','סגירה')]
  function change(fn:(v:string)=>void){
    return (v:string)=>{jump(0);fn(v)}
  }
  function load(code:string){filter(code);jump(0);pick('items')}
  const pending=data?.journals.filter(j=>j.state==='pending')??[]
  const item=data?.journals.find(j=>j.id===journal)
  function close(){set(undefined);setReverse(undefined)}
  return <section className="ep-stack">
    <div className="ep-between">
      <h2><Scale size={23}/>{t('Головна книга','Главная книга','General ledger','ספר ראשי')}</h2>
      <div className="ep-row">
        {has('finance')&&<Btn onClick={()=>open('finance',{show:'ledger'})}>{t('Фінанси','Финансы','Finance','כספים')}<ArrowUpRight size={15}/></Btn>}
        {(!home.limits||home.limits.ledger===2)&&home.duties.includes('prepare')&&<Btn primary onClick={()=>{clear();set('new')}}><Plus size={16}/>{t('Нова проводка','Новая проводка','New journal','פקודת יומן חדשה')}</Btn>}
      </div>
    </div>
    <div className="ep-between">
      <div className="ep-tabs">
        {home.canReport&&<><button type="button" aria-pressed={tab==='balance'} onClick={()=>pick('balance')}>{t('Обороти','Обороты','Trial balance','מאזן בוחן')}</button>
          <button type="button" aria-pressed={tab==='items'} onClick={()=>pick('items')}>{t('Проведення','Проводки','Transactions','תנועות')}</button></>}
        <button type="button" aria-pressed={tab==='review'} onClick={()=>pick('review')}>{t('Загальний журнал','Общий журнал','Journals','יומנים')}{pending.length?' · '+pending.length:''}</button>
      </div>
      <div className="ep-row ep-inline"><Month value={m} onChange={change(period)}/><Currency value={currency} set={change(unit)}/>
        {tab!=='review'&&<Btn aria-pressed={options} onClick={()=>expand(!options)}><SlidersHorizontal size={15}/>{t('Фільтри','Фильтры','Filters','סינון')}</Btn>}</div>
    </div>
    {options&&tab!=='review'&&<div className="ep-selects">
      <label>{t('Джерела','Источники','Source','מקור')}<select value={scope} onChange={e=>change(limit)(e.target.value)}>
        <option value="all">{t('Усі','Все','All','הכול')}</option><option value="operating">{t('Операції','Операции','Operating','תפעול')}</option>
        <option value="ap">AP</option></select></label>
      <Pick optional kinds={['legal']} value={entity} set={change(business)} label={t('Юридична особа','Организация','Legal entity','ישות משפטית')}/>
      <Pick optional kinds={['cost','profit']} value={center} set={v=>{change(choose)(v);select('')}} label={t('Центр','Центр','Center','מרכז')}/>
      <Pick optional kinds={['project']} value={project} set={change(select)} parent={center} label={t('Проєкт','Проект','Project','פרויקט')}/>
      <Btn onClick={()=>{choose('');business('');select('');filter('');limit('all');jump(0)}}>{t('Скинути','Сбросить','Reset','איפוס')}</Btn>
    </div>}
    {!data?<Pending error={error}/>:<>
      <PeriodControl period={data.period}/>
      {tab==='review'?<>
        <p>{t('Незавершені записи за всі дати й останні проводки обраного місяця.','Все открытые записи и последние проводки за месяц.',
          'Pending journals across all dates and the latest entries for this month.','רשומות ממתינות מכל התאריכים ורישומים אחרונים מהחודש.')}</p>
        {!data.journals.length?<Empty heading={t('Немає записів','Нет записей','No entries','אין רשומות')}/>:<div className="ep-table">
          <table><thead><tr><th>{t('Документ','Документ','Reference','מסמך')}</th><th>{t('Дата','Дата','Date','תאריך')}</th>
            <th>{t('Центр','Центр','Center','מרכז')}</th><th>{t('Сума','Сумма','Amount','סכום')}</th><th>{t('Статус','Статус','Status','מצב')}</th></tr></thead>
          <tbody>{data.journals.map(j=><tr key={j.id} className="ep-openable" onClick={()=>{clear();set(j.id)}}><td>
            <button type="button" className="ep-link"><bdi>{j.ref}</bdi></button><small>{j.note}</small></td>
            <td>{j.day}</td><td>{labelFor(home,j.dimensions.center)}</td><td><bdi>{fmt(j.lines.reduce((a,b)=>a+b.debit,0))}</bdi></td>
            <td><Tag value={j.state}/>{j.canReview&&<FileCheck2 size={16}/>}</td></tr>)}</tbody></table>
        </div>}
      </>:gl&&<>
        <div className="ep-summary">
          {[[t('Дохід','Доход','Income','הכנסה'),gl.revenue],[t('Витрати','Расходы','Costs','הוצאות'),gl.cost],
            [t('Результат','Результат','Net result','תוצאה'),gl.profit]].map(([label,v])=>
            <div key={label}><span>{label} · {currency}</span><bdi>{fmt(Number(v))}</bdi></div>)}
          <div><span>{t('Різниця','Разница','Difference','הפרש')}</span><bdi>{gl.balanced&&<CheckCircle2 size={17}/>} {fmt(gl.totals.debit-gl.totals.credit)}</bdi></div>
        </div>
        {(center||entity||project)&&<small>{t('Показано тільки операції з вибраними вимірами.','Только записи с выбранными измерениями.',
          'Only tagged transactions matching these filters are shown.','מוצגות רק תנועות עם התיוג המתאים.')}</small>}
        {tab==='balance'?<div className="ep-table"><table className="ep-numbers"><thead><tr>{headers.map(n=><th key={n}>{n}</th>)}</tr></thead>
          <tbody>{gl.rows.map(r=><tr key={r.code}><td><button className="ep-link" type="button" onClick={()=>load(r.code)}>{accountName(r.code,locale)}<ChevronRight size={14} className="ep-direction"/></button></td>
            {[r.opening,r.debit,r.credit,r.closing].map((v,i)=><td key={i}><bdi>{fmt(v)}</bdi></td>)}</tr>)}</tbody>
          <tfoot><tr><th>{t('Разом','Итого','Total','סך הכול')}</th>
            {[gl.totals.opening,gl.totals.debit,gl.totals.credit,gl.totals.closing].map((v,i)=><th key={i}><bdi>{fmt(v)}</bdi></th>)}</tr></tfoot>
        </table></div>:<>
          <div className="ep-between"><select value={account} onChange={e=>load(e.target.value)} aria-label={headers[0]}>
            <option value="">{t('Усі рахунки','Все счета','All accounts','כל החשבונות')}</option>
            {accounts.map(([c])=><option key={c} value={c}>{accountName(c,locale)}</option>)}</select><small>{gl.count}</small></div>
          <div className="ep-table"><table><thead><tr><th>{t('Дата','Дата','Date','תאריך')}</th><th>{t('Документ','Документ','Document','מסמך')}</th>
            <th>{headers[0]}</th><th>{t('Центр','Центр','Center','מרכז')}</th><th>{headers[2]}</th><th>{headers[3]}</th></tr></thead><tbody>
            {gl.lines.map(line=><tr key={line.kind+line.id+'-'+line.line}><td>{line.day}</td>
              <td>{line.run?<button type="button" className="ep-link" onClick={()=>view({page:'activity',run:line.run!})}><bdi>{line.ref}</bdi></button>:<bdi>{line.ref}</bdi>}</td>
              <td>{accountName(line.code,locale)}</td><td>{labelFor(home,line.center)}</td>
              <td><bdi>{line.delta>0?fmt(line.delta):'—'}</bdi></td><td><bdi>{line.delta<0?fmt(-line.delta):'—'}</bdi></td></tr>)}
          </tbody></table></div>
          <Pages count={gl.count} page={gl.page} limit={80} onPage={jump}/>
        </>}
      </>}
    </>}
    {journal==='new'&&<NewJournal currency={currency} initial={m} reversal={reverse} close={()=>{close();pick('review')}}/>}
    {item&&<Review j={item} close={close} reverse={()=>{setReverse(item);set('new')}}/>}
  </section>
}

export function Forecast({initial}:{initial:Target}){
  const {t,home,locale,view,design,has}=useApp()
  const [m,period]=useState(initial.month??month()),[currency,unit]=useState(initial.currency??'USD')
  const [center,set]=useState(initial.center??active(home,['cost','profit'])[0]?.id??'')
  const [change,grow]=useState('0'),growth=Number(useDebounce(change))
  const valid=!!center&&!!m&&growth>=-100&&growth<=500
  const f=useRemote<Trend>(valid?route('forecast',{center,month:m,currency,growth:Math.round(growth*100)}):'')
  const plans=useRemote<Ledger>(m&&home.canReport?route('ledger',{currency,month:m}):'')
  const fmt=printer(locale,currency)
  const selection=home.designs.find(d=>d.kind==='forecast'&&d.canStart)
  const predicted=f.data
  const points=predicted?[...predicted.points,{month:m,revenue:predicted.revenue,cost:predicted.cost,observed:true}]:[]
  const max=Math.max(1,...points.flatMap(i=>[Math.abs(i.revenue),Math.abs(i.cost)]))
  const income=t('Дохід','Доход','Revenue','הכנסה'),cost=t('Витрати','Расходы','Cost','עלויות')
  const metric=t('Центр','Центр','Center','מרכז')
  return <section className="ep-stack">
    <div className="ep-between"><h2>{t('Прогноз і план','Прогноз и план','Forecast & plan','תחזית ותוכנית')}</h2>
      {selection&&predicted&&m>=month()?<Btn primary disabled={Number(change)!==growth} onClick={()=>view({page:'activity',launch:selection.id,
        growth:Math.round(growth*100),center,currency,month:m,revenue:predicted.revenue,cost:predicted.cost})}>
        <Plus size={16}/>{t('Підготувати план','Подготовить план','Draft plan','יצירת תוכנית')}</Btn>:
      !selection&&home.canDesign&&has('processStudio')&&<Btn onClick={()=>design('forecast')}>Studio · {t('План','План','Plan','תכנון')}</Btn>}</div>
    <Structure/>
    <div className="ep-selects">
      <Pick kinds={['cost','profit']} value={center} set={set} label={metric}/>
      <Month value={m} onChange={period}/><Currency value={currency} set={unit} plan/>
      <label>{t('Зміна, %','Изменение, %','Change %','שינוי %')}<input type="number" dir="ltr" value={change} min="-100" step=".01" max="500" onChange={e=>grow(e.target.value)}/></label>
    </div>
    <p>{t('Середнє за три попередні повні місяці з поправкою на відсоток зміни. Місяць без проведень рахується як нуль.',
      'Среднее за три полных месяца с поправкой на изменение. Месяцы без записей считаются нулевыми.',
      'Average of the prior three full months, adjusted by your rate. A month without entries counts as zero.',
      'ממוצע של שלושת החודשים המלאים האחרונים, מותאם לשינוי. חודש ללא רישום נחשב אפס.')}</p>
    {valid&&!predicted?<Pending error={f.error}/>:!predicted?<Empty heading={t('Оберіть центр і період','Выберите центр и период','Choose a center and month','בחרו מרכז וחודש')}/>:
      <div className="ep-trend">
        <div className="ep-between"><b>{t('Місяців із даними','Месяцев с данными','Months with entries','חודשים עם נתונים')} · {predicted.observations}/3</b>
          <small>{income} / {cost} · {currency}</small></div>
        {points.map((row,i)=><div className="ep-trend-row" data-forecast={i===3} key={row.month+i.toString()}>
          <strong><bdi>{row.month}</bdi>{i===3&&<small>{t('Прогноз','Прогноз','Forecast','תחזית')}</small>}</strong>
          <span><i style={{width:Math.abs(row.revenue)/max*100+'%'}}/><i style={{width:Math.abs(row.cost)/max*100+'%'}}/></span>
          <bdi>{row.observed?fmt(row.revenue):'—'} / {row.observed?fmt(row.cost):'—'}</bdi></div>)}
      </div>}
    {home.canReport&&<>
      <h3>{t('Затверджені плани та факт','Утверждённые планы и факт','Approved plans vs actuals','תכנון מול ביצוע')}</h3>
      {plans.data?.plans.length?<div className="ep-table"><table><thead><tr><th>{metric}</th><th>{t('План','План','Plan','תוכנית')}</th>
        <th>{t('Факт','Факт','Actual','בפועל')}</th><th>{t('Відхилення','Отклонение','Variance','פער')}</th></tr></thead><tbody>
        {plans.data.plans.map(p=><tr key={p.id}><td><button className="ep-link" type="button" onClick={()=>view({page:'activity',run:p.id})}>
          {labelFor(home,p.center)} · v{p.revision}</button></td>
          <td>{fmt(p.revenue-p.cost)}</td><td>{fmt(p.actual.revenue-p.actual.cost)}</td><td>{fmt(p.variance)}</td></tr>)}</tbody></table></div>:
        plans.error?<Pending error={plans.error}/>:<p>{t('У цьому місяці немає планів.','В этом месяце нет планов.','No plans for this month.','עדיין אין תוכניות החודש.')}</p>}
    </>}
  </section>
}
