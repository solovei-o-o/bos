import {useEffect,useState} from 'react'
import {ArrowDownLeft,ArrowUpRight,Check,Eye,EyeOff,Landmark,LockKeyhole,Wallet} from 'lucide-react'
import {useTerms} from './common'
import {amount,type CareState,type Practice} from './care-model'

const label=(b:Practice)=>b.which==='main'?'Main':'Virtual'
const paper={paper:true,confirm:true}
export function BookPicker({screen,active,choose,usd}:CareState){
  return <div className="bs-pair">{screen.accounts.map(b=><button type="button" className="bc-amount" key={b.which} data-bs={'select-'+b.which}
    aria-pressed={active?.id===b.id} onClick={()=>choose(b.id!)}>
    <span dir="ltr"><Wallet size={14}/> {label(b)} · DEMO</span>
    <strong dir="auto">{usd(b.totals.equity+b.invested)}</strong></button>)}</div>
}
export function Accounts(p:CareState){
  const {w,title,c,date}=useTerms()
  const {screen,d,perform,loading,show,active,usd,route,choose}=p
  const [grant,check]=useState<string>()
  const [closed,stop]=useState(false)
  useEffect(()=>{
    stop(false)
    if(!screen.until)return
    const timer=setTimeout(()=>stop(true),Math.max(0,screen.until-Date.now()))
    return ()=>clearTimeout(timer)
  },[screen.until])
  if(!active)return <div className="bs-inset bs-block bc-accounts">
    <strong className="bs-row"><Landmark size={17}/> bOS Trading · {c.paper}</strong>
    <div className="bs-pair"><span>Main · {usd(0)}</span><span>Virtual · {usd(1_000_000)}</span></div>
    <small>{w('Окремі навчальні баланси. Реальні кошти не приймаються.','Отдельные учебные балансы. Реальные средства не принимаются.','Separate practice balances. No real money is accepted.','יתרות נפרדות לתרגול בלבד. אין קבלה של כסף אמיתי.')}</small>
    <button type="button" data-bs="enable-books" className="bs-primary" disabled={loading} onClick={()=>void perform('enrol')}>
      <Wallet size={16}/>{w('Створити навчальні рахунки','Создать учебные счета','Create practice accounts','יצירת חשבונות לתרגול')}</button>
  </div>
  const who=d.case.manager??d.brand.company
  const consent=[screen.revision,screen.seatRevision,active.id,who].join('/')
  const shared=screen.shared&&!closed
  return <section className="bs-block bc-accounts">
    <BookPicker {...p}/>
    {route==='accounts'&&<div className="bs-inset bs-block">
      <div className="bs-between"><span>{w('Вільні кошти','Доступные средства','Available cash','יתרה זמינה')}</span><strong>{usd(active.totals.free)}</strong></div>
      <div className="bs-between"><span>{title.portfolio}</span><strong>{usd(active.totals.equity-active.cash)}</strong></div>
      <div className="bs-between"><span>{title.bonds}</span><strong>{usd(active.invested)}</strong></div>
      <div className="bs-row">{(['terminal','portfolio','orders','watchlist','alerts','ledger'] as const).map(key=><button type="button" key={key} data-guide={key} data-bs={'book-'+key} onClick={()=>{choose(active.id!);show(key)}}>{title[key]}</button>)}</div>
    </div>}
    <div className="bs-inset bs-compact" data-bs="sharing">
      {shared&&screen.until?<div className="bs-between">
        <div className="bs-compact">
          <strong className="bs-row"><Eye size={16}/>{who} · {screen.shared==='trial'?'Virtual':'Main'}</strong>
          <small>{w('Перегляд до','Просмотр до','View until','צפייה עד')} {date(screen.until,true)}</small>
        </div>
        <button type="button" disabled={loading} data-bs="care-stop" onClick={async()=>{
          if(await perform('unshare',{revision:screen.revision})){stop(true);check(undefined)}
        }}><EyeOff size={14}/>{c.stop}</button>
      </div>:grant===consent?<>
        <strong><bdi>{who}</bdi> · {label(active)} · 15 min</strong>
        <small>{w('Дозволити перегляд балансу, позицій, облігацій та відкритих заявок цього рахунку? Керувати ним можете тільки ви.',
          'Разрешить просмотр баланса, позиций, облигаций и открытых заявок этого счёта? Управлять им можете только вы.',
          'Share this balance, holdings, bonds and open orders for viewing? Only you can place orders.',
          'לשתף יתרה, החזקות, איגרות חוב והוראות פתוחות לצפייה? רק לכם מותר לשלוח הוראות.')}</small>
        <div className="bs-row"><button type="button" className="bs-primary" disabled={loading} data-bs="care-share" onClick={async()=>{
          if(await perform('share',{which:active.which,revision:screen.revision,seatRevision:screen.seatRevision,confirm:true}))check(undefined)
        }}>{c.accept}</button><button type="button" onClick={()=>check(undefined)}>{c.cancel}</button></div>
      </>:<div className="bs-between">
        <small className="bs-row"><LockKeyhole size={14}/>{c.private} · {label(active)}</small>
        <button type="button" className="bs-text" data-bs="care-grant" onClick={()=>check(consent)}><Eye size={14}/>
          {w('Показати фахівцю','Показать специалисту','Show to adviser','הצגה ליועץ')}</button></div>}
    </div>
  </section>
}

export function Watch({screen,active,usd}:CareState){
  const {w,title,date}=useTerms()
  const [hidden,hide]=useState(document.hidden)
  const until=screen.until
  useEffect(()=>{
    const sync=()=>hide(document.hidden||!until||Date.now()>=until)
    sync()
    const timer=window.setTimeout(sync,Math.max(0,(until??0)-Date.now()))
    document.addEventListener('visibilitychange',sync)
    return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',sync)}
  },[until])
  if(!active||!until||hidden||Date.now()>=until)return null
  return <div className="bs-inset bs-block bc-watch" data-bs="client-view">
    <div className="bs-between"><strong className="bs-row"><Eye size={14}/>{label(active)} · DEMO</strong>
      <small>{w('Тільки перегляд до','Только просмотр до','Read only until','צפייה בלבד עד')} {date(until,true)}</small></div>
    <div className="bs-pair"><div className="bs-compact"><small>{w('Вартість','Стоимость','Total value','שווי')}</small><strong>{usd(active.totals.equity+active.invested)}</strong></div>
      <div className="bs-compact"><small>{w('Доступно','Доступно','Available','זמין')}</small><strong>{usd(active.totals.free)}</strong></div></div>
    <div className="bs-compact"><small>{title.portfolio} · {active.holdings.length}</small>
      {active.holdings.map(h=><div className="bs-between" key={h.symbol}><bdi>{h.symbol} × {h.units/1e6}</bdi><span>{usd(h.value)} ({usd(h.pnl)})</span></div>)}</div>
    <div className="bs-compact"><small>{title.orders} · {active.openOrders.length}</small>
      {active.openOrders.map((o,i)=><bdi key={i}>{o.symbol} · {o.side} × {o.units/1e6}</bdi>)}</div>
    <div className="bs-between"><small>{title.bonds}</small><strong>{usd(active.invested)}</strong></div>
  </div>
}
export function Payment({screen,loading,usd,perform}:CareState){
  const {w,c}=useTerms()
  const main=screen.accounts.find(b=>b.which==='main')!
  const [kind,toggle]=useState('deposit'),[v,edit]=useState(''),[channel,via]=useState('bank'),[choice,review]=useState('')
  const cents=amount(v),valid=cents>0&&cents<=1e8&&(kind==='deposit'||cents<=main.totals.free)
  const key=[main.revision,channel,kind,cents].join('-')
  const label=kind==='deposit'?w('Поповнити','Пополнить','Deposit','הפקדה'):w('Вивести','Вывести','Withdraw','משיכה')
  return <form className="bs-inset bs-block" onSubmit={async e=>{
    e.preventDefault();if(!valid||loading)return
    if(choice!==key){review(key);return}
    if(await perform(kind,{...paper,revision:main.revision,channel,cents})){edit('');review('')}
  }}>
    <div className="bs-between"><strong>Main · {usd(main.totals.free)}</strong><span className="bs-badge">DEMO</span></div>
    <div className="bs-tabs">
      <button type="button" aria-pressed={kind==='deposit'} onClick={()=>{toggle('deposit');review('')}} data-bs="deposit"><ArrowDownLeft size={15}/>{w('Поповнення','Пополнение','Deposit','הפקדה')}</button>
      <button type="button" aria-pressed={kind==='withdraw'} onClick={()=>{toggle('withdraw');review('')}} data-bs="withdraw"><ArrowUpRight size={15}/>{w('Виведення','Вывод','Withdraw','משיכה')}</button>
    </div>
    <div className="bs-pair"><label>{w('Канал · DEMO','Канал · DEMO','Channel · DEMO','ערוץ · DEMO')}
      <select value={channel} data-bs="payment-channel" onChange={e=>{via(e.target.value);review('')}}><option value="bank">Bank</option><option value="crypto">Crypto</option></select></label>
      <label>{w('Сума','Сумма','Amount','סכום')} · USD<input inputMode="decimal" autoComplete="off" data-bs="payment-amount" maxLength={10} required value={v} onChange={e=>{edit(e.target.value);review('')}}/></label></div>
    <small>{w('Симуляція. Заявку перевірить керівник. Баланс зміниться після підтвердження.',
      'Симуляция. Заявку проверит руководитель. Баланс изменится после подтверждения.',
      'Simulation. Your balance changes after a supervisor approves your request.',
      'הדמיה. היתרה תשתנה לאחר אישור הבקשה על ידי הממונה.')}</small>
    {choice===key&&<strong>{label} · {usd(cents)} · {channel} · DEMO</strong>}
    <button type="submit" disabled={!valid||loading} data-bs="payment-submit" className="bs-primary">{choice===key?c.send:c.next}</button>
  </form>
}

export function Bonds({active,perform,usd,screen,loading}:CareState){
  const {w,c,date}=useTerms()
  const [v,edit]=useState('100'),[code,pick]=useState('SIM-30'),[review,ask]=useState('')
  if(!active)return null
  const term=screen.terms.find(t=>t.code===code)!
  const cents=amount(v),valid=cents>=10000&&cents<=Math.min(1e8,active.totals.free)&&cents%10000===0
  const coupon=Math.round(cents*term.days*term.bps/3650000)
  const params={...paper,which:active.which,revision:active.revision}
  const key=[active.id,active.revision,code,cents].join('-')
  return <>
    <form className="bs-inset bs-block" onSubmit={async e=>{
      e.preventDefault();if(!valid||loading)return
      if(review!==key){ask(key);return}
      if(await perform('subscribe',{...params,cents,code}))ask('')
    }}>
      <div className="bs-between"><strong>{label(active)} · {usd(active.totals.free)}</strong><span className="bs-badge">DEMO</span></div>
      <div className="bs-pair"><label>{w('Строк і річна ставка','Срок и годовая ставка','Term and annual rate','תקופה וריבית שנתית')}
        <select data-bs="bond-term" value={code} onChange={e=>{pick(e.target.value);ask('')}}>
          {screen.terms.map(t=><option key={t.code} value={t.code}>{t.days} {w('дн.','дн.','days','ימים')} · {t.bps/100}%</option>)}
        </select></label>
        <label>{w('Сума, кратна 100 USD','Сумма, кратная 100 USD','Amount in multiples of USD 100','סכום בכפולות של 100 דולר')}
          <input value={v} inputMode="decimal" data-bs="bond-sum" maxLength={10} onChange={e=>{edit(e.target.value);ask('')}}/></label></div>
      <small>{w('Навчальна модель. До закінчення строку повертається лише внесок.','Учебная модель. До конца срока возвращается только взнос.',
        'Training model. Redeeming early returns only the principal.','סימולציה. פדיון מוקדם מחזיר את הקרן בלבד.')}</small>
      {valid&&<div className="bs-between"><span>{w('Купон наприкінці','Купон в конце срока','Coupon at maturity','קופון במועד הפדיון')}</span><strong>{usd(coupon)}</strong></div>}
      <button type="submit" disabled={loading||!valid} className="bs-primary" data-bs="bond-subscribe">{review===key?<><Check size={14}/>{c.accept} · {usd(cents)} · DEMO</>:c.next}</button>
    </form>
    {active.bonds.map(b=>{
      const early=b.matures>screen.now,token=b.id+'-'+active.revision
      return <article key={b.id} className="bs-inset bs-compact" data-bs="bond-row">
        <div className="bs-between"><bdi>{b.code} · {usd(b.principal)}</bdi><small>{date(b.matures)}</small></div>
        {b.closed?<small>{date(b.closed)} · {usd(b.paid!)}</small>:<>
          <small>{w('Купон','Купон','Coupon','קופון')} · {usd(b.coupon)}</small>
          <div className="bs-row"><button type="button" data-bs="bond-redeem" disabled={loading} onClick={async()=>{
            if(review!==token){ask(token);return}
            if(await perform('redeem',{...params,id:b.id}))ask('')
          }}>{review!==token?(early?w('Погасити без купона','Погасить без купона','Redeem without coupon','פדיון ללא קופון'):w('Погасити','Погасить','Redeem','פדיון')):c.accept} · {usd(b.principal+(early?0:b.coupon))}</button>
          {review===token&&<button type="button" onClick={()=>ask('')}>{c.cancel}</button>}</div>
        </>}
      </article>
    })}
  </>
}
