import {useCallback,useEffect,useMemo,useState,type FormEvent} from 'react'
import {ArrowDownRight,ArrowUpRight,Bell,BookOpen,ChartCandlestick,CheckCheck,ChevronRight,Clock3,Download,FlaskConical,ListFilter,Plus,Settings2,Star,Wallet,X} from 'lucide-react'
import {errorMessage,Loading,Notice,usePolling,useTask,useTerms} from './common'
import type {Input,Run,Send,Topic} from './types'
import './trading.css'

type Book={id:string;label:string;cash:number;fee:number;slip:number;revision:number}
type Market={symbol:string;name:string;country:string;group:string;previous:number;price:number;pinned:boolean;scenario:boolean;alert:number|null;direction:string|null;hit?:string}
type Holding={symbol:string;units:number;average:number;price:number;value:number;basis:number;free:number;pnl:number}
type Side='buy'|'sell'
type Kind='market'|'limit'|'stop'
type Order={id:string;symbol:string;side:Side;kind:Kind;units:number;price:number;status:string;fill?:number;expires:number;created:string;reserve:number}
type Quote={id:string;expires:number;estimate:{gross:number;delta:number;fee:number;price:number};terms:Pick<Order,'side'|'kind'|'units'|'price'|'symbol'>}
type Entry={seq:number;operation:string;kind:string;symbol?:string;units:number;delta:number;fee:number;balance:number;basis:number;gain:number;capital:number;created:string}
type Summary={capital:number;cash:number;value:number;net:number;unrealized:number;gain:number;fees:number;free:number;equity:number;balanced:boolean;postings:number}
type Screen={books:Book[];markets:Market[];active?:string;asOf:number;chart:number[][];symbol:string;holdings?:Holding[];totals?:Summary;orders?:Order[];journal?:Entry[]}
type Page={send:Send;initial:Topic;onSurface?:(to:Topic)=>void;onSupport?:(to:'accounts'|'payments'|'bonds'|'lab')=>void;bookId?:string;onBook?:(id:string)=>void;instrument?:string;onInstrument?:(symbol:string)=>void}
type State={d:Screen;book?:Book;m:Market;choose:(id:string)=>void;pick:(s:string)=>void;go:(s:Topic)=>void;busy:boolean;
  op:<T=unknown>(name:string,args?:Input)=>Promise<T|undefined>;open:()=>void;trade:(symbol:string,sell?:boolean)=>void}
const readable=(n:number,den=1e6)=>String(n/den)
const parse=(value:string,digits=6)=>{
  const v=value.trim().replace(',','.')
  if(digits===0)return /^[0-9]{1,6}$/.test(v)?Number(v):undefined
  if(!new RegExp('^([0-9]{1,11})(?:[.][0-9]{1,'+digits+'})?$').test(v))return
  const [whole,tail='']=v.split('.')
  const scaled=Number(whole+tail.padEnd(digits,'0'))
  return Number.isSafeInteger(scaled)?scaled:undefined
}
function useNumbers(){
  const {w,locale,...rest}=useTerms()
  const fmt=useMemo(()=>{
    const money=new Intl.NumberFormat(locale,{currency:'USD',style:'currency',minimumFractionDigits:2,maximumFractionDigits:2})
    const price=new Intl.NumberFormat(locale,{minimumFractionDigits:2,maximumFractionDigits:6})
    const unit=new Intl.NumberFormat(locale,{maximumFractionDigits:6})
    return {usd:(v:number)=>money.format(v/100),px:(v:number)=>price.format(v/1e6),qty:(v:number)=>unit.format(v/1e6)}
  },[locale])
  const tradeName:Record<string,string>={
    buy:w('Купівля','Покупка','Buy','קנייה'),sell:w('Продаж','Продажа','Sell','מכירה'),market:w('Ринкова','Рыночная','Market','שוק'),
    limit:w('Лімітна','Лимитная','Limit','לימיט'),stop:w('Стоп','Стоп','Stop','סטופ'),open:w('Початкові кошти','Начальные средства','Opening balance','יתרת פתיחה'),
    deposit:w('Поповнення · DEMO','Пополнение · DEMO','Deposit · DEMO','הפקדה · DEMO'),withdraw:w('Виведення · DEMO','Вывод · DEMO','Withdrawal · DEMO','משיכה · DEMO'),
    subscribe:w('Придбання облігацій','Покупка облигаций','Bond purchase','רכישת אג"ח'),redeem:w('Погашення облігацій','Погашение облигаций','Redemption','פדיון'),
    add:w('Поповнення','Пополнение','Add funds','הוספת יתרה'),remove:w('Списання','Списание','Remove funds','הפחתת יתרה'),
    transfer:w('Переказ','Перевод','Transfer','העברה'),out:w('Переказ з рахунку','Перевод с баланса','Transfer out','העברה יוצאת'),in:w('Зарахування','Зачисление','Transfer in','העברה נכנסת')}
  const labels={
    cash:w('Кошти','Средства','Cash','מזומן'),free:w('Доступно','Доступно','Available','זמין'),value:w('Вартість','Стоимость','Value','שווי'),
    equity:w('Вартість рахунку','Стоимость счёта','Account value','שווי חשבון'),pnl:w('Результат','Результат','Net result','תוצאה נטו'),
    price:w('Ціна','Цена','Price','מחיר'),size:w('Кількість','Количество','Units','כמות'),fee:w('Комісія','Комиссия','Fee','עמלה'),
    account:w('Рахунок','Счёт','Account','חשבון'),choose:w('Створити навчальний рахунок','Создать учебный счёт','Create a practice account','יצירת חשבון תרגול'),
    trigger:w('Поріг','Порог','Trigger','סף'),sum:w('Сума','Сумма','Amount','סכום'),
    virtual:w('Навчальні кошти та умовні ціни. Усі операції виконуються лише в симуляторі.','Учебные средства и условные цены. Операции выполняются только в симуляторе.','Practice funds and simulated prices. All actions stay in the simulator.','יתרות ומחירים להמחשה בלבד. כל הפעולות נשארות בסימולטור.'),
    confirm:w('Підтвердити','Подтвердить','Confirm','אישור'),when:w('Час','Время','Time','זמן'),symbol:w('Інструмент','Инструмент','Instrument','נכס')}
  return {...fmt,...rest,w,locale,tradeName,labels}
}
const sign=(n:number)=>n>=0?'bs-good':'bs-bad'
const delta=(m:Market)=>100*(m.price/m.previous-1)
const pct=(m:Market)=>(delta(m)>0?'+':'')+delta(m).toFixed(2)+'%'
export default function Trading({send,initial,onSurface,onSupport,bookId,instrument,onBook,onInstrument}:Page){
  const {w,c,title,brief,labels,date,usd}=useNumbers()
  const [symbol,pick]=useState(instrument||'AAPL'),[period,scale]=useState('1m'),[selected,choose]=useState<string|undefined>(bookId)
  const [current,set]=useState<Topic>(initial),[manage,settings]=useState(false)
  const [type,view]=useState<'line'|'candle'>('candle')
  const [q,search]=useState(''),[filter,select]=useState('all')
  const [side,direction]=useState<Side>('buy')
  const request=useCallback((signal:AbortSignal)=>send<Screen>('market',{op:'screen',symbol,book:selected,period},signal),[send,symbol,selected,period])
  const {data:d,error,refresh}=usePolling(request,7000)
  const {run,loading,error:issue,warn}=useTask(send,refresh)
  const book=d?.books.find(b=>b.id===d.active)
  useEffect(()=>{if(!selected&&d?.books.length)choose(d.books[0].id)},[selected,d])
  useEffect(()=>{set(initial);settings(false)},[initial])
  useEffect(()=>{if(selected)onBook?.(selected)},[selected,onBook])
  useEffect(()=>{onInstrument?.(symbol)},[symbol,onInstrument])
  const go=(s:Topic)=>{set(s);onSurface?.(s);settings(false)}
  const trade=(s:string,sell=false)=>{pick(s);direction(sell?'sell':'buy');go('terminal')}
  const op:State['op']=(name,body)=>run('market',{op:name,book:selected,revision:book?.revision,...body})
  const m=d?.markets.find(q=>q.symbol===symbol)
  const totals=d?.totals
  const tabs=[['terminal',ChartCandlestick],['portfolio',Wallet],['orders',ListFilter],['alerts',Bell],['ledger',BookOpen]] as const
  const states=d&&m?{book,d,m,op,open:()=>settings(true),choose,pick,trade,go,busy:loading}:null
  return <section className="bt" data-bs="terminal-panel">
    <div className="bt-head bs-between">
      <div className="bs-compact"><div className="bs-row"><b dir="ltr">bOS Trading</b><span className="bs-badge"><FlaskConical size={13}/>{c.paper}</span></div>
        <small>{labels.virtual}</small></div>
      <div className="bs-row">
        {!!d?.books.length&&<select aria-label={labels.account} value={selected??''} onChange={e=>{choose(e.target.value);settings(false)}} data-bs="books">
          {d.books.map(b=><option key={b.id} value={b.id}>{b.label}</option>)}</select>}
        <button type="button" data-bs="settings" aria-label={book?labels.account:labels.choose} className={book?'bs-icon':'bs-primary'} onClick={()=>settings(v=>!v)}>
          {manage?<X size={17}/>:book?<Settings2 size={17}/>:<><Plus size={16}/>{labels.account}</>}</button>
      </div>
    </div>
    {onSupport&&<nav className="bs-tabs" aria-label={title.accounts}>
      <button data-bs="tab-watchlist" data-guide="watchlist" type="button" aria-pressed={current==='watchlist'} onClick={()=>go('watchlist')}><Star size={13}/>{title.watchlist}</button>
      {(['accounts','payments','bonds','lab'] as const).map(key=><button className="bs-text" key={key} data-bs={'trade-'+key} data-guide={key} type="button" onClick={()=>onSupport(key)}>{title[key]}</button>)}
    </nav>}
    <Notice message={error?errorMessage(w,error):issue} retry={refresh} dismiss={()=>warn('')}/>
    {totals&&!manage&&<div className="bt-totals">
      {[[labels.equity,totals.equity],[labels.free,totals.free],[labels.value,totals.value],[labels.pnl,totals.net]].map(([label,n],i)=>
        <div key={i}><small>{label}</small><b dir="auto" data-total={i} className={i===3?sign(Number(n)):''}>{usd(Number(n))}</b></div>)}
    </div>}
    <div className="bs-between bt-subnav"><nav className="bs-tabs bs-switch">{tabs.map(([key,Icon])=><button type="button" data-bs={'tab-'+key} data-guide={key} key={key} className="bs-text"
        aria-current={!manage&&current===key?'page':undefined} aria-label={title[key]} onClick={()=>go(key)}><Icon size={16}/><span>{title[key]}</span><span aria-hidden="true">{brief[key]}</span></button>)}</nav>
      {d&&<small className="bs-row"><i className="bs-dot on"/>{c.paper} · {date(d.asOf,true)}</small>}</div>
    {!states?!error&&<Loading/>:manage?<Settings key={book?.id} {...states} close={()=>settings(false)}/>:
      current==='terminal'||current==='watchlist'?<div className="bt-layout">
        <MarketList {...states} selection={{q,search,filter:current==='watchlist'?'watch':filter,select:v=>{select(v);go(v==='watch'&&onSupport?'watchlist':'terminal')}}}/>
        <div className="bt-primary bs-block">
          <Chart {...states} period={period} scale={scale} type={type} view={view}/>
          {book?<Ticket key={symbol+book.id+side} {...states} initial={side}/>:<Start {...states}/>}
        </div>
      </div>:!book?<Start {...states}/>:current==='ledger'?<Ledger key={book.id} {...states}/>:current==='orders'?<Orders {...states}/>:current==='alerts'?<Alerts {...states}/>:<Portfolio {...states}/>}
  </section>
}
function Start({open}:State){
  const {labels}=useNumbers()
  return <div className="bs-inset bs-block"><button type="button" className="bs-primary" data-bs="first-book" onClick={open}><Plus size={16}/>{labels.choose}</button></div>
}

type Selection={q:string;search:(s:string)=>void;filter:string;select:(s:string)=>void}
function MarketList({d,m,pick,selection}:State&{selection:Selection}){
  const {c,w,px}=useNumbers()
  const {q,search,filter,select}=selection
  const all={all:c.all,watch:w('Обрані','Избранное','Watchlist','מעקב'),stocks:w('Акції','Акции','Stocks','מניות'),forex:'Forex',
    crypto:w('Крипто','Крипто','Crypto','קריפטו'),indices:w('Індекси','Индексы','Indices','מדדים'),commodities:w('Сировина','Сырьё','Commodities','סחורות'),etfs:'ETF'}
  const matches=d.markets.filter(o=>(filter==='all'||filter==='watch'&&o.pinned||o.group===filter)&&
    (o.name+' '+o.symbol+' '+o.country).toLowerCase().includes(q.toLowerCase().trim()))
  return <section className="bs-panel bs-block bt-symbols">
    <div className="bs-row"><input type="search" aria-label={w('Пошук','Поиск','Search','חיפוש')} value={q} data-bs="find-symbol"
      placeholder={w('Пошук','Поиск','Search','חיפוש')+' · '+d.markets.length} onChange={e=>search(e.target.value)}/>
      <select value={filter} aria-label={w('Категорія','Категория','Category','קטגוריה')} onChange={e=>select(e.target.value)}>{Object.entries(all).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
    <div className="bt-market-list bs-scroll">
      {matches.map(k=><button key={k.symbol} type="button" aria-pressed={k.symbol===m.symbol} data-symbol={k.symbol} onClick={()=>pick(k.symbol)}>
        <span className="bs-compact"><b dir="ltr">{k.symbol} {k.pinned&&<Star fill="currentColor" size={10}/>}</b>
          <small dir="auto" className="bs-line">{k.name}</small></span>
        <span dir="ltr" className="bs-compact"><b>{px(k.price)}</b><small className={sign(delta(k))}>{pct(k)}</small></span></button>)}
      {!matches.length&&<small>{w('Не знайдено','Не найдено','No matches','אין תוצאות')}</small>}
    </div>
  </section>
}
function Chart({d,m,op,period,scale,book,go,type,view}:State&{period:string;scale:(s:string)=>void;type:'line'|'candle';view:(s:'line'|'candle')=>void}){
  const {w,c,px,title,labels,date}=useNumbers()
  const [pin,point]=useState<number>()
  const data=d.chart,n=data.length,W=760,H=282
  const max=Math.max(...data.map(v=>v[2])),min=Math.min(...data.map(v=>v[3]))
  const Y=(p:number)=>16+(max-p)/Math.max(max-min,1)*(H-32),X=(i:number)=>(i+.5)*W/n
  const line=data.map((v,i)=>(i?'L':'M')+X(i)+' '+Y(v[4])).join(' ')
  const hit=pin===undefined?null:data[pin]
  return <section className="bs-panel bs-block bt-chart">
    <div className="bs-between">
      <div className="bs-compact"><span className="bs-eyebrow" dir="ltr">{m.name} · {m.country}</span><div className="bs-row">
        <h3 dir="ltr">{m.symbol}</h3>{book&&<button type="button" className="bs-icon" aria-label={w('Стежити','Следить','Watch','מעקב')} aria-pressed={m.pinned} data-bs="watch" onClick={()=>void op('watch',{symbol:m.symbol,watch:!m.pinned})}><Star size={16} fill={m.pinned?'currentColor':'none'}/></button>}
        {m.scenario&&<span className="bs-badge">{w('Сценарій','Сценарий','Scenario','תרחיש')}</span>}
      </div></div>
      <div className="bt-price bs-compact" dir="ltr"><b>{px(m.price)}</b><small className={sign(delta(m))}>{pct(m)} · 24h</small></div>
    </div>
    <div className="bs-between">
      <div className="bs-tabs" dir="ltr">{['1m','15m','1h','1d'].map(v=><button type="button" className="bs-text" key={v} aria-pressed={period===v} onClick={()=>scale(v)}>{v}</button>)}</div>
      <div className="bs-row"><button type="button" className="bs-text" data-bs="chart-type" onClick={()=>view(type==='line'?'candle':'line')}>{type==='line'?w('Свічки','Свечи','Candles','נרות'):w('Лінія','Линия','Line','קו')}</button>
        <button type="button" className="bs-icon" aria-label={title.alerts} onClick={()=>go('alerts')}><Bell size={16}/></button></div>
    </div>
    <div dir="ltr" className="bt-plot">
      <svg aria-label={m.symbol+' · '+c.paper+' · '+px(m.price)} role="img" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"
        onPointerLeave={()=>point(undefined)} onPointerMove={e=>{const r=e.currentTarget.getBoundingClientRect();point(Math.max(0,Math.min(n-1,Math.floor((e.clientX-r.left)*n/r.width))))}}>
        <defs><linearGradient id="bt-rise" x2="0" y2="1"><stop stopColor="var(--bs-accent)" stopOpacity=".3"/><stop offset="1" stopColor="var(--bs-accent)" stopOpacity="0"/></linearGradient></defs>
        {[0,1,2,3,4].map(i=><path key={i} d={'M0 '+Y(max-(max-min)*i/4)+' h'+W} stroke="var(--bs-line)" strokeDasharray="5 5"/>)}
        {type==='line'?<><path d={line+' V'+H+' H0Z'} fill="url(#bt-rise)"/><path d={line} fill="none" stroke="var(--bs-accent)" strokeWidth={2.2}/></>:
          data.map(([,o,h,l,v],i)=><g key={i} fill={v>=o?'var(--bs-good)':'var(--bs-bad)'} stroke={v>=o?'var(--bs-good)':'var(--bs-bad)'}>
            <path d={'M'+X(i)+' '+Y(h)+'V'+Y(l)} strokeWidth="1.25"/>
            <rect x={X(i)-2.5} y={Y(Math.max(o,v))} width={5} height={Math.max(1,Math.abs(Y(o)-Y(v)))} rx=".6"/>
          </g>)}
        {pin!==undefined&&hit&&<g><path d={'M'+X(pin)+' 0 V'+H+' M0 '+Y(hit[4])+'H'+W} stroke="var(--bs-mid)" strokeDasharray="4 4"/>
          <circle fill="var(--bs-ink)" cx={X(pin)} cy={Y(hit[4])} r={4}/></g>}
      </svg>
      <div>{[0,1,2,3,4].map(i=><small key={i}>{px(max-(max-min)*i/4)}</small>)}</div>
    </div>
    <div className="bt-legend" dir="ltr">{hit?<small>{date(hit[0])} · O {px(hit[1])} · H {px(hit[2])} · L {px(hit[3])} · C {px(hit[4])}</small>:
      <><small>{date(data[0][0])}</small><small>{labels.price} · USD</small><small>{date(data[n-1][0])}</small></>}</div>
  </section>
}

function Ticket({d,m,op,busy,initial}:State&{initial:Side}){
  const {labels,tradeName,w,c,px,usd,qty}=useNumbers()
  const [side,set]=useState<Side>(initial),[kind,order]=useState<Kind>('market'),[units,unit]=useState('1'),[price,value]=useState('')
  const [seconds,expires]=useState(86400),[quote,view]=useState<Quote>(),[message,note]=useState(''),[now,tick]=useState(Date.now)
  const free=d.holdings?.find(item=>item.symbol===m.symbol)?.free??0
  const preview=async(e:FormEvent)=>{
    e.preventDefault()
    note('');tick(Date.now())
    const r=await op<Quote>('preview',{symbol:m.symbol,side,kind,units:parse(units),price:kind==='market'?undefined:parse(price),seconds})
    if(r)view(r)
  }
  const confirm=async()=>{
    if(!quote)return
    const r=await op<{id:string;state:string}>('confirm',{quote:quote.id,paper:true,confirm:true})
    if(r){
      note(r.state==='filled'?w('Виконано в симуляторі','Исполнено в симуляторе','Filled in the simulator','בוצע בסימולטור'):w('Навчальну заявку відкрито','Учебная заявка открыта','Practice order placed','נפתחה הוראת תרגול'))
      view(undefined)
    }
  }
  useEffect(()=>{
    if(!quote)return
    const timer=setInterval(()=>tick(Date.now()),250)
    return ()=>clearInterval(timer)
  },[quote])
  const left=quote?Math.max(0,Math.ceil((quote.expires-now)/1000)):0
  return <section className="bs-panel bt-ticket bs-block">
    <div className="bs-between">
      <b className="bs-row"><FlaskConical size={15}/>{w('Навчальна заявка','Учебная заявка','Practice ticket','הוראת תרגול')} · {m.symbol}</b>
      <small dir="auto">{labels.free} · {side==='sell'?qty(free):usd(d.totals!.free)}</small>
    </div>
    {quote?<div className="bs-inset bs-block" data-bs="trade-preview">
      <div className="bs-between"><b>{tradeName[quote.terms.side]} · {tradeName[quote.terms.kind]}</b><span className="bs-badge" data-bs="time"><Clock3 size={13}/>{left}s</span></div>
      <div className="bt-info">
        <span>{labels.size}<b>{qty(quote.terms.units)}</b></span>
        <span>{labels.price}<b>{px(quote.estimate.price)}</b></span>
        <span>{labels.fee}<b>{usd(quote.estimate.fee)}</b></span>
        <span>{labels.sum}<b>{usd(quote.estimate.delta)}</b></span>
      </div>
      <small>{kind==='market'?labels.virtual:w('Оцінка на момент активації. Сума може змінитися. Резерв діє до виконання чи скасування.','Примерная оценка. Резерв действует до исполнения или отмены.','Estimated at the trigger. Amounts can change. Cash or units stay reserved while the order is open.','אומדן במחיר היעד. הסכום עשוי להשתנות. הכסף או היחידות נשמרים עד לביצוע או ביטול.')}</small>
      <div className="bs-row"><button type="button" onClick={()=>view(undefined)}>{left?c.cancel:c.retry}</button>
        <button type="button" data-bs="confirm-trade" className="bs-primary" disabled={left===0||busy} onClick={()=>void confirm()}>{labels.confirm} · {c.paper}</button>
      </div>
    </div>:<form className="bs-block" onSubmit={e=>void preview(e)}>
      <div className="bs-between">
        <div className="bs-tabs">{(['buy','sell'] as const).map(v=><button type="button" key={v} data-bs={v} aria-pressed={side===v} onClick={()=>{set(v);note('')}}>{tradeName[v]}</button>)}</div>
        <div className="bs-tabs">{(['market','limit','stop'] as const).map(v=><button type="button" className="bs-text" key={v} aria-pressed={kind===v} onClick={()=>{order(v);note('')}}>{tradeName[v]}</button>)}</div>
      </div>
      <div className="bt-ticket-line">
        <label>{labels.size}<input data-bs="units" dir="ltr" inputMode="decimal" type="text" required value={units} onChange={e=>unit(e.target.value)}/></label>
        {kind!=='market'&&<>
          <label>{labels.trigger}<input aria-label={labels.trigger} dir="ltr" inputMode="decimal" type="text" required value={price} onChange={e=>value(e.target.value)}/></label>
          <label>{w('Строк','Срок','Expires in','תוקף')}<select value={seconds} onChange={e=>expires(+e.target.value)}><option value={3600}>1h</option><option value={86400}>24h</option><option value={604800}>7d</option></select></label></>}
        {side==='sell'&&<button type="button" disabled={!free} onClick={()=>unit(readable(free))}>{c.all}</button>}
        <button type="submit" data-bs="preview-trade" disabled={!parse(units)||kind!=='market'&&!parse(price)||busy} className="bs-primary">{w('Перевірити','Проверить','Preview','בדיקה')}<ChevronRight size={15}/></button>
      </div>
      {message&&<small role="status" className="bs-good">{message}</small>}
    </form>}
  </section>
}
function Settings(p:State&{close:()=>void}){
  const {d,book:b,op,busy,m,close,choose}=p
  const {c,w,labels,tradeName,usd,px}=useNumbers()
  const options=[['create',labels.choose],['account',labels.account],['funds',w('Баланс','Баланс','Balance','יתרה')],['scenario',w('Сценарій','Сценарий','Scenario','תרחיש')]]
  const [mode,set]=useState(b?'account':'create'),[label,name]=useState(b?.label??w('Практика','Практика','Practice','תרגול'))
  const [opening,cash]=useState('10000'),[fee,commission]=useState(String(b?.fee??0)),[slip,spread]=useState(String(b?.slip??0))
  const [price,level]=useState(readable(m.price)),[amount,value]=useState('100'),[kind,way]=useState('add'),[to,target]=useState('')
  const [checked,check]=useState(false)
  const form=async(e:FormEvent)=>{
    e.preventDefault()
    if(mode==='create'){
      const row=await op<{id:string}>('createBook',{label:label.trim(),opening:parse(opening,2),paper:true})
      if(row){choose(row.id);close()}
    }else if(mode==='account'){
      if(await op('settings',{label:label.trim(),fee:parse(fee,0),slip:parse(slip,0)}))close()
    }else if(mode==='funds'&&checked){
      if(await op('funds',{kind,to,cents:parse(amount,2),paper:true,confirm:true}))close()
    }else if(checked&&mode==='scenario'&&parse(price)){
      if(await op('scenario',{symbol:m.symbol,price:parse(price),paper:true,confirm:true}))close()
    }
  }
  return <section className="bs-panel bs-block">
    <nav className="bs-tabs">{options.filter(([k])=>k==='create'||!!b).map(([k,n])=><button key={k} className="bs-text" type="button" data-bs={'settings-'+k} aria-pressed={mode===k} onClick={()=>{
      name(k==='create'?'':b?.label??'');set(k);check(false)
    }}>{n}</button>)}</nav>
    <form className="bs-block" onSubmit={e=>void form(e)}>
      {(mode==='account'||mode==='create')&&<label>{c.title}<input value={label} required maxLength={40} onChange={e=>name(e.target.value)} data-bs="book-label"/></label>}
      {mode==='create'?<label>{tradeName.open} · USD<input value={opening} inputMode="decimal" dir="ltr" required onChange={e=>cash(e.target.value)}/></label>:
        mode==='account'?<><div className="bs-pair">
          <label>{labels.fee} · bp<input type="number" min={0} max={500} value={fee} onChange={e=>commission(e.target.value)}/></label>
          <label>{w('Прослизання','Проскальзывание','Slippage','החלקה')} · bp<input type="number" min={0} max={500} value={slip} onChange={e=>spread(e.target.value)}/></label>
        </div><small dir="ltr">100 bp = 1%</small></>:
        mode==='funds'?<>
          <div className="bs-tabs">{['add','remove','transfer'].map(k=><button type="button" className="bs-text" key={k} aria-pressed={kind===k} onClick={()=>{way(k);check(false)}}>{tradeName[k]}</button>)}</div>
          {kind==='transfer'&&<label>{w('Куди','Куда','To','אל')}<select required value={to} onChange={e=>{target(e.target.value);check(false)}}>
            <option value="">—</option>{d.books.filter(item=>item.id!==b?.id).map(item=><option value={item.id} key={item.id}>{item.label}</option>)}</select></label>}
          <label>{labels.sum} · USD<input dir="ltr" inputMode="decimal" value={amount} onChange={e=>{value(e.target.value);check(false)}}/></label>
          <label className="bs-tick"><input type="checkbox" checked={checked} onChange={e=>check(e.target.checked)}/>{c.paper} · {tradeName[kind]} · {usd(parse(amount,2)??0)}</label>
        </>:<>
          <label>{m.symbol} · {labels.price} · USD<input data-bs="scenario-price" dir="ltr" value={price} inputMode="decimal" onChange={e=>{level(e.target.value);check(false)}}/></label>
          <small>{w('Ціна зміниться тільки на цьому навчальному рахунку. Можуть спрацювати відкриті заявки й сповіщення.','Цена изменится только для этого учебного счёта. Могут сработать заявки и уведомления.','This price applies to this practice account only. Pending orders and alerts may trigger.','השינוי חל רק בחשבון תרגול זה. הוראות והתראות עשויות לפעול.')}</small>
          <label className="bs-tick"><input type="checkbox" data-bs="scenario-allow" checked={checked} onChange={e=>check(e.target.checked)}/>{c.paper} · {m.symbol} · {px(parse(price)??0)}</label>
          {m.scenario&&<button type="button" disabled={busy||!checked} onClick={async()=>{if(await op('scenario',{symbol:m.symbol,price:null,paper:true,confirm:true}))close()}}>{w('Повернути рухому ціну','Вернуть генератор','Resume simulated quotes','חזרה להדמיה משתנה')}</button>}
        </>}
      <div className="bs-row"><button type="button" onClick={close}>{c.cancel}</button><button className="bs-primary" type="submit" data-bs="save-book"
        disabled={busy||mode==='funds'&&(!checked||!parse(amount,2))||mode==='scenario'&&(!checked||!parse(price))}>{mode==='create'?labels.choose:labels.confirm}</button></div>
    </form>
  </section>
}

function Portfolio({d,trade}:State){
  const {w,c,px,qty,usd,title,labels,tradeName}=useNumbers()
  const total=d.totals!,rows=d.holdings??[]
  return <section className="bs-panel bs-block">
    <h3>{title.portfolio}</h3>
    <div className="bt-info">
      <span>{labels.cash}<b>{usd(total.cash)}</b></span>
      <span>{w('Резерв','Резерв','Reserved','שמור')}<b>{usd(total.cash-total.free)}</b></span>
      <span>{w('Собівартість','Себестоимость','Cost basis','עלות')}<b>{usd(total.value-total.unrealized)}</b></span>
      <span>{w('Відкриті позиції','Открытые позиции','Open P&L','תוצאה פתוחה')}<b className={sign(total.unrealized)}>{usd(total.unrealized)}</b></span>
    </div>
    {!rows.length?<button type="button" onClick={()=>trade(d.symbol)}>{w('Відкрити ринок','Открыть рынок','Explore markets','לשווקים')}<ChevronRight size={16}/></button>:
      rows.map((h,i)=><div className="bs-block bs-inset bt-position" key={h.symbol}>
        <div className="bs-between"><b>{h.symbol} · {qty(h.units)}</b><b className={sign(h.pnl)}>{usd(h.pnl)}</b></div>
        <div className="bt-weight"><i style={{width:Math.max(0,Math.min(100,100*h.value/Math.max(1,total.value)))+'%'}}/></div>
        <div className="bt-info">
          <span>{w('Середня','Средняя','Average','ממוצע')}<b>{px(h.average)}</b></span>
          <span>{labels.price}<b>{px(h.price)}</b></span>
          <span>{labels.value}<b>{usd(h.value)}</b></span>
          <span>{labels.free}<b>{qty(h.free)}</b></span>
        </div>
        <div className="bs-row"><button type="button" onClick={()=>trade(h.symbol)}>{tradeName.buy}</button>
          <button type="button" data-bs="sell-position" disabled={!h.free} onClick={()=>trade(h.symbol,true)}>{tradeName.sell}</button></div>
      </div>)}
  </section>
}
function Orders({d,op,busy}:State){
  const {w,c,px,qty,usd,title,labels,tradeName,date}=useNumbers()
  const names:Record<string,string>={open:w('Відкрита','Открыта','Open','פתוחה'),filled:w('Виконана','Исполнена','Filled','בוצעה'),canceled:w('Скасована','Отменена','Canceled','בוטלה'),
    expired:w('Строк минув','Истёк срок','Expired','התוקף פג'),restored:w('Зупинено після відновлення','Остановлена после восстановления','Stopped on restore','נעצרה בשחזור')}
  return <section className="bs-panel bs-block"><h3>{title.orders}</h3>
    <p className="bs-hint">{w('Лімітні та стоп-заявки. Виконані ринкові угоди є в обліку.','Лимитные и стоп-заявки. Рыночные сделки в учёте.','Limit and stop orders. Market fills appear in the ledger.','הוראות לימיט וסטופ. ביצועים במחיר שוק מופיעים ביומן.')}</p>
    {!d.orders?.length&&<small>{w('Ще немає заявок.','Заявок пока нет.','No orders yet.','עדיין אין הוראות.')}</small>}
    {d.orders?.map(q=><div className="bs-inset bs-between" key={q.id}>
      <div className="bs-compact"><b>{q.symbol} · {tradeName[q.side]} · {tradeName[q.kind]}</b>
        <small>{qty(q.units)} × {px(q.fill??q.price)} · {date(q.created)}</small>
        {q.status==='open'&&<small>{labels.trigger} · {px(q.price)} · {date(q.expires)} · {q.reserve?usd(q.reserve):qty(q.units)}</small>}</div>
      <div className="bs-row"><span className="bs-badge">{names[q.status]||w('Не виконано','Не исполнено','Not filled','לא בוצעה')}</span>
        {q.status==='open'&&<button type="button" disabled={busy} onClick={()=>void op('cancel',{id:q.id})}>{c.cancel}</button>}</div>
    </div>)}
  </section>
}
function Alerts({d,m,pick,op,busy}:State){
  const {w,c,title,labels,date,px}=useNumbers()
  const [side,set]=useState('above'),[price,edit]=useState('')
  return <section className="bs-panel bs-block">
    <h3>{title.alerts}</h3>
    <form className="bt-ticket-line" onSubmit={async e=>{e.preventDefault();if(await op('alert',{symbol:m.symbol,direction:side,price:parse(price)}))edit('')}}>
      <label>{labels.symbol}<select value={m.symbol} onChange={e=>pick(e.target.value)}>{d.markets.map(v=><option key={v.symbol}>{v.symbol}</option>)}</select></label>
      <label>{labels.price} · {px(m.price)}<select value={side} onChange={e=>set(e.target.value)}><option value="above">≥</option><option value="below">≤</option></select></label>
      <label>{labels.trigger}<input dir="ltr" inputMode="decimal" required value={price} onChange={e=>edit(e.target.value)}/></label>
      <button type="submit" disabled={busy||!parse(price)}><Bell size={15}/>{c.save}</button>
    </form>
    {d.markets.filter(q=>q.alert).map(q=><div key={q.symbol} className="bs-between bs-inset">
      <b dir="ltr">{q.symbol} {q.direction==='above'?'≥':'≤'} {px(q.alert!)}</b>
      <span className="bs-row"><small>{q.hit?date(q.hit):w('Очікуємо','Ожидание','Waiting','בהמתנה')}</small>
        <button className="bs-icon" type="button" aria-label={c.cancel} disabled={busy} onClick={()=>void op('alert',{symbol:q.symbol,price:null})}><X size={14}/></button></span>
    </div>)}
  </section>
}
function Ledger({d,book,busy,op}:State){
  const {w,c,labels,tradeName,usd,qty,title,date}=useNumbers(),sum=d.totals!
  const [older,add]=useState<Entry[]>([])
  const page=d.journal??[]
  // Keep a contiguous window. A new page without overlap must start afresh.
  const all=older.some(e=>e.seq===page.at(-1)?.seq)?[...page,...older]:page
  const rows=Array.from(new Map(all.map(e=>[e.seq,e])).values()).sort((a,b)=>b.seq-a.seq)
  useEffect(()=>{
    if(older.length&&rows[0]?.seq!==older[0].seq)add(rows)
  },[d.journal,older])
  const low=rows.at(-1)?.seq
  const fields=['seq','created','kind','symbol','units','delta','basis','capital','gain','fee','balance','operation'] as const
  const save=()=>{
    const columns=['entry','UTC','event','instrument','millionths','cashCents','costCents','capitalCents','gainCents','feeCents','balanceCents','operation']
    const csv=[columns.join(','),...rows.map(e=>fields.map(k=>e[k]??'').join(','))].join('\r\n')
    const a=document.createElement('a');a.download='practice-ledger-'+rows.length+'.csv';a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}))
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000)
  }
  return <section className="bs-panel bs-block">
    <div className="bs-between"><h3>{title.ledger}</h3>
      <span className={sum.balanced?'bs-row bs-good':'bs-row bs-bad'}><CheckCheck size={16}/>{sum.balanced?w('Звірено','Сверено','Balanced','מאוזן'):w('Потребує перевірки','Нужна проверка','Review needed','נדרשת בדיקה')}</span>
    </div>
    <div className="bt-info">
      <span>{w('Капітал','Капитал','Practice capital','הון תרגול')}<b>{usd(sum.capital)}</b></span>
      <span>{w('Реалізовано','Реализовано','Realized','מומש')}<b>{usd(sum.gain)}</b></span>
      <span>{labels.fee}<b>{usd(sum.fees)}</b></span>
      <span>{w('Проводки','Проводки','Postings','רשומות')}<b>{sum.postings}</b></span>
    </div>
    <div className="bs-between"><small>{c.paper} · USD · {rows.length} / {sum.postings}</small>
      <button type="button" onClick={save} data-bs="export-ledger"><Download size={15}/> CSV · {rows.length}</button></div>
    {rows.map(e=><div className="bt-post" key={e.seq}>
      <span className="bs-compact"><b>{tradeName[e.kind]} {e.symbol||''}</b>
        <small>{date(e.created)}{e.units?' · '+qty(e.units):''}</small></span>
      <span dir="auto" className={sign(e.delta)}>{usd(e.delta)}</span>
      <span dir="auto">{usd(e.balance)}</span>
    </div>)}
    {rows.length<sum.postings&&<button type="button" disabled={busy} onClick={async()=>{const v=await op<{journal:Entry[]}>('ledger',{before:low});if(v)add([...rows,...v.journal])}}>{c.next}</button>}
  </section>
}
