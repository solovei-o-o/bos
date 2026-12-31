import {ArrowDownLeft,ArrowUpRight,Check,Clock3,Layers3,ReceiptText,Wallet,Plus} from 'lucide-react'
import {kinds,name,type Props,type Order,type Kind,type Draft} from './model'
export function Queue({d,t,f,date,start}:Props){
  const labels=kinds(t)
  const state:Record<string,string>={
    requested:t('На погодженні','На согласовании','Awaiting review','ממתין לאישור'),
    approved:t('Очікує оплати','Ожидает оплаты','Awaiting payment','ממתין לתשלום'),
    credited:t('На рекламі','В рекламе','Available for ads','זמין לפרסום'),
    paid:t('У дорозі','В пути','In transit','בדרך')
  }
  const pending=new Set(d.orders.filter(x=>x.kind==='topup'&&x.state==='requested'&&x.target).map(x=>x.target))
  const act=(k:Kind,o:Order,primary=false)=><button data-action={k} className={'ym-btn'+(primary?' ym-primary':'')} onClick={()=>start({kind:k,document:o})}>{labels[k]}</button>
  return <>
    <section className="bosfin-card">
      <div className="bosfin-head"><h3><Layers3/>{t('Погодження та поповнення','Согласования и пополнения','Approvals and ad funding','אישורים וטעינות')} · {d.orders.length}</h3>
        <button className="ym-btn" disabled={!d.accounts.length} onClick={()=>start({kind:'topup'})}><Plus size={15}/>{labels.topup}</button></div>
      {!d.orders.length&&<p>{t('Немає відкритих запитів.','Нет открытых запросов.','No open requests.','אין בקשות פתוחות.')}</p>}
      {d.orders.map(o=><div className="bosfin-row" key={o.id}>
        <div><bdi>{o.ref}</bdi>
          {o.previousDue&&<small><bdi>{o.previousRef}</bdi> · {date(o.previousDue)} → {date(o.due)}</small>}
          <small>{[labels[o.kind as Kind],o.peer,name(d.accounts,o.account),date(o.due)].filter(Boolean).join(' · ')}</small>
          {o.note&&<small dir="auto">{o.note}</small>}</div>
        <div><strong dir="ltr">{f(o.state==='credited'?o.available:o.state==='paid'?o.amount-o.fee:o.amount)}</strong>
          <small>{state[o.state]}</small></div>
        <div className="bosfin-actions">
          {o.state==='requested'&&(o.mine?<small>{t('Чекає на іншу людину','Нужен другой участник','Needs another reviewer','נדרש בודק נוסף')}</small>:<>{act('approve',o,true)}{act('decline',o)}</>)}
          {o.state==='approved'&&(pending.has(o.id)
            ?<small>{t('Зміна дати на розгляді','Перенос на рассмотрении','New date pending review','מועד חדש ממתין לאישור')}</small>
            :<>{act('paid',o,true)}{o.kind==='topup'&&act('reschedule',o)}</>)}
          {o.state==='paid'&&act('credit',o,true)}
          {o.state==='credited'&&act('spend',o,true)}
          {['requested','approved'].includes(o.state)&&!pending.has(o.id)&&(o.mine||d.owner)?act('cancel',o):null}
        </div>
      </div>)}
    </section>
    <section className="bosfin-card">
      <div className="bosfin-head"><h3><ReceiptText/>{t('До оплати','К оплате','Open invoices','חשבוניות פתוחות')} · {d.invoices.length}</h3>
        <button className="ym-btn" onClick={()=>start({kind:'invoice'})}><Plus size={15}/>{labels.invoice}</button></div>
      {!d.invoices.length&&<p>{t('Немає незакритих рахунків.','Все счета закрыты.','No unpaid invoices.','אין חשבוניות פתוחות.')}</p>}
      {d.invoices.map(r=>{
        const incoming=r.kind==='invoice',reserved=d.orders.filter(o=>o.target===r.id).reduce((n,o)=>n+o.amount,0)
        return <div className="bosfin-row" key={r.id}><div><bdi>{r.peer} · {r.ref}</bdi>
          <small className={r.due<d.now?'bosfin-neg':''}>{labels[r.kind as Kind]} · {date(r.due)}</small></div>
          <div><strong dir="ltr" className={incoming?'bosfin-pos':''}>{incoming?'+':'−'}{f(r.remaining)}</strong>
            <small>{t('із','из','of','מתוך')} {f(r.amount)} {reserved>0?' · '+t('у запитах','в запросах','requested','בבקשות')+' '+f(reserved):''}</small></div>
          <div className="bosfin-actions"><button className="ym-btn" disabled={reserved>=r.remaining||!d.accounts.length} onClick={()=>start({kind:incoming?'receipt':'settle',document:{...r,remaining:r.remaining-reserved}})}>
            {incoming?<ArrowDownLeft size={16}/>:<ArrowUpRight size={16}/>}{incoming?labels.receipt:labels.settle}</button></div>
        </div>
      })}
    </section>
  </>
}
export function Accounts({d,t,f,start}:Props){
  const labels=kinds(t)
  return <section className="bosfin-card">
    <div className="bosfin-head"><h3><Wallet/>{t('Рахунки','Счета','Accounts','חשבונות')}</h3>
      <div className="bosfin-actions">
        {d.accounts.length>1&&<button className="ym-btn" onClick={()=>start({kind:'transfer'})}>{labels.transfer}</button>}
        {d.owner&&<button className="ym-btn" onClick={()=>start({kind:'account'})}><Plus size={15}/>{labels.account}</button>}
      </div></div>
    {!d.accounts.length&&<p>{t('Додати рахунок може власник.','Счёт может добавить владелец.','The owner can add an account.','בעלים יכולים להוסיף חשבון.')}</p>}
    {d.accounts.map(a=><div className="bosfin-line" key={a.id}><bdi>{a.name}</bdi><strong dir="ltr">{f(a.balance)} {d.currency}</strong></div>)}
  </section>
}
export function Calendar({d,t,f,date}:Props){
  const items=d.forecast.scheduled
  return <section className="bosfin-card">
    <h3><Clock3/>{t('Календар платежів','Календарь платежей','Payment calendar','לוח תשלומים')} · {items.length}</h3>
    {!items.length&&<p>{t('На 30 днів платежів немає.','Платежей на 30 дней нет.','Nothing due in the next 30 days.','אין תשלומים ב־30 הימים הקרובים.')}</p>}
    {items.map(r=><div className="bosfin-line" key={r.id}>
      <span><bdi>{r.ref}</bdi><small className={r.overdue?'bosfin-neg':''}>{date(r.due)}
        {r.tentative?' · '+t('Без погодження','Не согласовано','Pending review','ממתין לאישור'):''}
        {['plan','request'].includes(r.kind)?' · Core':''}</small></span>
      <strong className={r.inbound?'bosfin-pos':''} dir="ltr">{r.inbound?'+':'−'}{f(r.amount)}</strong></div>)}
  </section>
}
export function Match({d,t,f,date,start}:Props){
  const {open,feed}=d.reconciliation
  return <>
    <Accounts {...{d,t,f,date,start}}/>
    <section className="bosfin-card">
      <div className="bosfin-head"><h3><Check/>{t('Потребують звірки','Ждут сверки','To reconcile','ממתין להתאמה')} · {open.length}</h3>
        <button className="ym-btn" disabled={!d.accounts.length} onClick={()=>start({kind:'import'})}>{kinds(t).import}</button></div>
      {!open.length&&<p>{t('Немає незвірених рухів.','Нет несверенных операций.','No unreconciled movements.','אין תנועות ללא התאמה.')}</p>}
      {open.map(r=>{
        const possible=feed.filter(b=>b.account===r.account&&b.delta===r.delta&&b.day>=r.day)
        const direct=possible.filter(b=>b.ref===r.ref)
        const bank=direct.length===1?direct[0]:undefined
        return <div key={r.id+r.account} className="bosfin-row">
          <div><bdi>{r.ref}</bdi><small>{name(d.accounts,r.account)} · {date(r.day)}</small></div><bdi>{f(r.delta)}</bdi>
          <div className="bosfin-actions">
            {bank&&<small>{bank.bankId}</small>}{!d.delegated&&<button className="ym-btn" onClick={()=>start({kind:'match',movement:r,bank})}>{kinds(t).match}</button>}
          </div>
        </div>
      })}
    </section>
    {feed.length>0&&<section className="bosfin-card"><h3>{t('Рядки виписки без пари','Строки без пары','Unmatched statement lines','שורות ללא התאמה')} · {feed.length}</h3>
      {feed.map(row=><div className="bosfin-line" key={row.account+row.bankId}><span><bdi>{row.bankId} · {row.ref}</bdi><small>{name(d.accounts,row.account)} · {date(row.day)}</small></span><strong>{f(row.delta)}</strong></div>)}</section>}
  </>
}
