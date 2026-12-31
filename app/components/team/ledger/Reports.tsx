import {useState} from 'react'
import {Banknote,Check,Download,FileText,Layers3,Plus,Scale,Target,TriangleAlert} from 'lucide-react'
import {Pagination,downloadCsv} from '../tools'
import {codes,kinds,name,decimal,type Props,type Kind} from './model'

export function Reports({d,t,f,date,start,interval,choose}:Props&{interval:string;choose:(s:string)=>void}){
  const [limit,show]=useState(12)
  const a=d.closing,p=d.profit,q=d.cashFlow,k=d.kpis,l=codes(t),core=d.core
  const period=[date(d.from),date(d.to)].join(' – ')
  const pl=[[l.revenue,p.income],[l.media,-p.media],[l.fees,-p.fees],[l.payroll,-p.payroll],[l.expense,-p.expense],[l.result,p.result]] as const
  const balance=[[l.cash,a.cash],[l.prepaid,a.prepaid],[l.transit,a.transit],[l.receivable,a.receivable],
    ...(a.nonCash?[[t('Інші активи','Прочие активы','Other assets','נכסים אחרים'),a.nonCash] as const]:[]),
    [t('Усього активів','Все активы','Total assets','סך הנכסים'),a.assets],[l.payable,a.payable],
    ...(a.liabilities!=null&&a.liabilities!==a.payable?[[t('Інші зобов’язання','Прочие обязательства','Other liabilities','התחייבויות אחרות'),a.liabilities-a.payable] as const]:[]),
    [l.capital,a.capital],
    [t('Накопичений результат','Накопленный результат','Retained result','תוצאה מצטברת'),a.result]] as const
  const cf=[[t('Початок','Начало','Opening','פתיחה'),q.opening],[t('Надійшло','Получено','Received','תקבולים'),q.incoming],
    [t('Сплачено','Оплачено','Paid','שולם'),-q.outgoing],[t('Чиста зміна','Изменение','Net cash flow','תזרים נטו'),q.net],
    [t('Кінець','Конец','Closing','סגירה'),q.closing]] as const
  const rows=(values:readonly (readonly [string,number])[])=>values.map(([label,v])=><div key={label} className="bosfin-line">
    <span>{label}</span><bdi>{f(v)}</bdi></div>)
  const exportReport=()=>downloadCsv('bOS-Finance-'+d.currency+'-'+d.to,[['report','from','to','line',d.currency],
    ...[['P&L',pl],['Cash flow',cf],['Balance',balance]].flatMap(([report,data])=>
      (data as typeof pl).map(([label,v])=>[String(report),report==='Balance'?'':d.from,d.to,label,decimal(v,d.currency)])),
    ...k.byPeriod.flatMap(r=>[['FIN-005',r.start,r.end,'FTD',String(r.ftd)],['FIN-005',r.start,r.end,'Media',decimal(r.media,d.currency)],
      ['FIN-005',r.start,r.end,'Other',decimal(r.other,d.currency)],['FIN-005',r.start,r.end,'Media CPA',r.mediaCPA===null?'':decimal(r.mediaCPA,d.currency)],
      ['FIN-005',r.start,r.end,'Full cost CPA',r.fullCPA===null?'':decimal(r.fullCPA,d.currency)]])])
  return <>
    <div className="bosfin-head"><bdi>{period} · UTC</bdi><button className="ym-btn" onClick={exportReport}><Download size={15}/> CSV</button></div>
    <div className="bosfin-pair">
      <section className="bosfin-card"><h3><Banknote/>P&amp;L</h3>{rows(pl)}</section>
      <section className="bosfin-card"><h3><Layers3/>{t('Рух грошей','Движение денег','Cash flow','תזרים מזומנים')}</h3>{rows(cf)}
        <small>{t('Початковий залишок включає відкриття рахунків. Внутрішні перекази виключені.','Начальный остаток включает открытие счетов. Внутренние переводы исключены.','Opening includes newly opened accounts. Internal transfers are excluded.','הפתיחה כוללת חשבונות חדשים. העברות פנימיות אינן נכללות.')}</small></section>
      <section className="bosfin-card"><h3><Scale/>{t('Баланс','Баланс','Balance sheet','מאזן')} · {date(d.to)}</h3>{rows(balance)}
        <p className={a.balanced?'bosfin-pos':'bosfin-neg'}>{a.balanced?t('Баланс сходиться','Баланс сходится','Books balance','המאזן תקין'):t('Потрібна перевірка','Нужна проверка','Check balance','נדרשת בדיקה')}</p></section>
      <section className="bosfin-card"><h3><FileText/>bOS Core</h3>
        {core.eligible?<>
          {rows([[l.cash,core.cash??0],[l.revenue,core.totals?.revenue??0],[l.media,core.totals?.media??0],
            [l.expense,core.totals?.expense??0],[t('Нарахування','Начисления','Accruals','צבירות'),core.totals?.accrued??0],[l.result,core.totals?.result??0]])}
          <small>{t('Core включає записи з інших модулів та витрати трекера. Баланс і звіти Finance охоплюють його власний журнал. Підсумки не додаються.','Core включает операции из других модулей и расходы трекера. Баланс и отчёты Finance охватывают его журнал. Итоги не складываются.','Core includes other modules and tracker costs. Finance reports cover its own journal. Never add these totals together.','Core כולל תנועות ממודולים אחרים ומהמעקב. דוחות Finance מתייחסים ליומן שלו בלבד. אין לחבר את הסכומים.')}</small>
        </>:<p>{t('USDT показано окремо в Core без перерахунку в USD.','USDT в Core показывается отдельно от USD.','Core reports USDT separately without conversion to USD.','Core מציג USDT בנפרד ללא המרה לדולר.')}</p>}</section>
    </div>
    <section className="bosfin-card">
      <div className="bosfin-head"><h3><Target/>FIN-005 · {t('Ефективність трафіку','Эффективность трафика','Traffic efficiency','יעילות תנועה')}</h3>
        <button className="ym-btn" onClick={()=>start({kind:'results'})}><Plus size={14}/>{kinds(t).results}</button></div>
      <div className="bosfin-stats">{[['FTD',String(k.ftd)],['Media CPA',f(k.mediaCPA)],['Full cost CPA',f(k.fullCPA)]].map(([l,n])=><span key={l}><small>{l}</small><bdi>{n}</bdi></span>)}</div>
      <small>{t('Media CPA ділить витрати на рекламу на перші депозити. Full cost CPA враховує також комісії, зарплати й інші витрати. Рядок нижче враховує лише витрати зі спільними ознаками.','Media CPA делит рекламные затраты на первые депозиты. Full cost CPA добавляет комиссии, зарплаты и другие затраты. Строки учитывают расходы с теми же признаками.','Media CPA divides ad spend by first deposits. Full cost CPA adds fees, payroll and other costs. Rows include only costs with those exact dimensions.','Media CPA מחלק הוצאות פרסום בהפקדות ראשונות. Full cost CPA כולל גם עמלות, שכר והוצאות נוספות. כל שורה כוללת רק עלויות המשויכות לה.')}</small>
      <div className="bosfin-head bosfin-divide">
        <strong>{t('Динаміка CPA','Динамика CPA','CPA trend','מגמת CPA')}</strong>
        <select value={interval} aria-label={t('Групувати за','Группировать по','Group by','קיבוץ לפי')} data-bf="interval" onChange={e=>{show(12);choose(e.target.value)}}>
          <option value="day">{t('За днями','По дням','Daily','לפי יום')}</option>
          <option value="week">{t('За тижнями від неділі','По неделям с воскресенья','Weekly from Sunday','לפי שבוע מיום ראשון')}</option>
          <option value="month">{t('За місяцями','По месяцам','Monthly','לפי חודש')}</option>
        </select>
      </div>
      {!k.byPeriod.length&&<small>{t('За цей період ще немає витрат або FTD.','В этот период нет расходов или FTD.','No costs or FTDs recorded in this period.','אין הוצאות או הפקדות ראשונות בתקופה זו.')}</small>}
      {k.byPeriod.slice(0,limit).map(row=><div key={row.start} className="bosfin-line" data-bf="bucket">
        <span>{date(row.start)}{row.end!==row.start?' – '+date(row.end):''}
          <small>{row.ftd} FTD · {l.media} {f(row.media)} · {l.expense} {f(row.other)}</small></span>
        <span><bdi>Media CPA {f(row.mediaCPA)}</bdi><small dir="ltr">Full cost CPA {f(row.fullCPA)}</small></span>
      </div>)}
      {k.byPeriod.length>limit&&<button type="button" className="ym-btn" onClick={()=>show(n=>n+24)}>{t('Раніше','Ранее','Earlier','תקופות קודמות')}</button>}
      {k.byTeam.length>0&&<strong className="bosfin-divide">{t('За командою, джерелом і GEO','По команде, источнику и GEO','By team, source and GEO','לפי צוות, מקור ואזור')}</strong>}
      {k.byTeam.map((row,i)=><div key={i} className="bosfin-line">
        <span>{[d.nodes.find(n=>n.id===row.node)?.title,row.source&&name(d.sources,row.source),row.buyer&&name(d.buyers,row.buyer),row.geo].filter(Boolean).join(' · ')}
          <small>{row.ftd} FTD · {l.media} {f(row.media)} · {l.expense} {f(row.other)}</small></span>
        <span><bdi>Media CPA {f(row.mediaCPA)}</bdi><small dir="ltr">Full cost CPA {f(row.fullCPA)}</small></span>
      </div>)}
    </section>
  </>
}
export function Budgets({d,t,f,date,start}:Props){
  return <>
    <section className="bosfin-card">
      <h3><Target/>{t('Бюджети за центрами','Бюджеты центров','Cost centre budgets','תקציב לפי מרכז')} · {d.month}</h3>
      <small>{t('У ліміт входять рахунки постачальників, зарплати та поповнення реклами з комісією. Погодження резервує суму. Оплата переносить її у використану.','Лимит включает счета поставщиков, зарплаты и пополнения с комиссией. Одобрение резервирует сумму. Оплата переносит её в расход.','Limits cover supplier bills, payroll and gross ad top-ups. Approval reserves the amount. Payment moves it into usage.','המגבלה כוללת חשבוניות ספק, שכר וטעינות עם עמלה. אישור שומר סכום ותשלום רושם שימוש.')}</small>
      {d.budgets.map(b=><div key={b.node} className="bosfin-row">
        <div><strong>{d.nodes.find(n=>n.id===b.node)?.title}</strong>
          <small>{b.limit==null?t('Без ліміту','Без лимита','No limit set','ללא מגבלה'):f(b.limit)+' '+d.currency}</small>
          {b.limit!==null&&<progress value={b.used+b.reserved} max={Math.max(b.limit,1)} aria-label={kinds(t).limit}/>}</div>
        <div><bdi>{t('Вільно','Свободно','Free','זמין')} · {f(b.free)}</bdi>
          <small>{t('Використано','Использовано','Used','נוצל')} {f(b.used)} · {t('Резерв','Резерв','Reserved','שמור')} {f(b.reserved)}</small></div>
        {d.owner&&<div className="bosfin-actions"><button className="ym-btn" onClick={()=>start({kind:'limit',budget:b})}>{kinds(t).limit}</button></div>}
      </div>)}
    </section>
    {d.forecast.plans.length>0&&<section className="bosfin-card"><h3><Check/>{t('Погоджені плани Core','Планы Core','Approved Core plans','תוכניות מאושרות ב־Core')}</h3>
      {d.forecast.plans.map(r=><div key={r.id} className="bosfin-line"><span>{r.title} · v{r.version}<small>{date(r.start)} – {date(r.end)}</small></span>
        <span>{codes(t).revenue} · {f(r.revenue)}<small>{codes(t).media} · {f(r.media)}</small></span></div>)}</section>}
  </>
}
export function Journal({d,t,f,date,setPage}:Props&{setPage:(page:number)=>void}){
  const rows=d.journal.items,l=codes(t),labels=kinds(t)
  const csv=()=>downloadCsv('bOS-Journal-'+d.currency+'-'+d.to+'-'+(d.journal.page+1),[
    ['event','date','action','reference','related','centre','role','author','amount','currency','code','debit','credit'],
    ...rows.flatMap(x=>(x.legs.length?x.legs:[{code:'',delta:0}]).map(y=>[x.id,x.day,x.kind,x.ref,x.related,x.node,x.role,x.author,
      decimal(x.amount,d.currency),d.currency,y.code,y.delta>0?decimal(y.delta,d.currency):'',y.delta<0?decimal(-y.delta,d.currency):'']))])
  return <section className="bosfin-card">
    <div className="bosfin-head"><h3><FileText/>{t('Журнал подій','Журнал операций','Journal','יומן')}</h3>
      <button className="ym-btn" disabled={!rows.length} onClick={csv}><Download size={15}/>CSV · {t('сторінка','страница','page','עמוד')} {d.journal.page+1}</button></div>
    {!rows.length&&<p>{t('За цей період записів немає.','За этот период нет записей.','No entries in this period.','אין רישומים בתקופה זו.')}</p>}
    {rows.map(r=><details key={r.id} className="bosfin-event">
      <summary><span>{labels[r.kind as Kind]} · <bdi>{['approve','decline','cancel'].includes(r.kind)?r.related:r.ref}</bdi>
        <small>{date(r.day)} · {r.author??r.role} · #{r.seq}</small></span>
        <bdi>{r.kind==='results'?r.qty+' FTD':r.kind==='import'?r.qty+' CSV':f(r.amount)}</bdi></summary>
      <small dir="auto">{[r.peer,r.note,r.related,r.geo,r.buyer&&name(d.buyers,r.buyer),r.source&&name(d.sources,r.source)].filter(Boolean).join(' · ')}</small>
      <small>{d.nodes.find(n=>n.id===r.node)?.title} · {r.at} · {r.id}</small>
      {r.kind==='payroll'&&<small>{t('Ставка + бонус','Ставка + бонус','Base + bonus','שכר ובונוס')} · {f(r.amount-r.fee)} + {f(r.fee)}</small>}
      {r.legs.length>0&&<div className="bosfin-legs"><small>{t('Стаття','Статья','Account','חשבון')}</small><small>{t('Дебет','Дебет','Debit','חובה')}</small><small>{t('Кредит','Кредит','Credit','זכות')}</small>
        {r.legs.flatMap((leg,i)=>[<span key={i+'l'}>{l[leg.code]} {leg.code==='cash'?name(d.accounts,leg.pocket):''}</span>,
          <bdi key={i+'d'}>{leg.delta>0?f(leg.delta):'—'}</bdi>,<bdi key={i+'c'}>{leg.delta<0?f(-leg.delta):'—'}</bdi>])}</div>}
    </details>)}
    <Pagination page={d.journal.page+1} more={d.journal.more} onPage={p=>setPage(p-1)}/>
  </section>
}
