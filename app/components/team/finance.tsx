'use client'
import {utcDay} from '../../lib/utc-day.ts'
import {lazy} from 'react'
import {caseLink,type Phase} from '../../lib/payables'
import {title as documents,stageNames} from './payables/copy'
import {openLink} from './tools'
import {funds,type Treasury} from '../../lib/treasury'
import {WalletBar,WalletTools} from './treasury/accounts'
import {FinanceReports} from './ad-reports'
import {usePrepared} from './messenger-state'
import {WorkMenuButton} from '../work-menu/context'
import {useCopyText} from './feedback'
import {ui} from '../i18n/interface'
import {useState,type FormEvent} from 'react'
import {ArrowDownLeft,ArrowRightLeft,ArrowUpRight,Check,Copy,Download,Link2,Pause,Play,Plus,RefreshCw,Search,ShieldCheck,X} from 'lucide-react'
import {api} from '../api'
import {categories,currencies,dayOffset,decisionLabels,kyivDay,money,formatAsset,usdtContract,roomNames,units,type Currency} from '../../lib/team'
import type {requests} from '../../server/team/requests'
import type {wallets} from '../../server/team/tron'
import {dateText,downloadCsv,f,Modal,Pagination,send,stamp,State,team,uid,useAction,useLoad,type Desk} from './tools'

import {BuyerFinance} from './ledger/pulse'
const Ledger=lazy(()=>import('./ledger'))
const Payables=lazy(()=>import('./payables'))
type Requests=Extract<Awaited<ReturnType<typeof requests>>,{rows:unknown}>
type Expense=Requests['rows'][number]
type WalletData=Extract<Awaited<ReturnType<typeof wallets>>,{list:unknown}>
const flows={internal:'Внутрішній',incoming:'Надходження',outgoing:'Витрата'} as const
type Movement=WalletData['rows'][number]
const compact=(s:string)=>s.slice(0,7)+'…'+s.slice(-6)
const iso=(time:number)=>new Date(time).toISOString()
const addressUrl='https://tronscan.org/#/transaction/'
const assetMoney=(asset:WalletData['asset'],amount:string)=>asset.decimals===null?'—':formatAsset(amount,asset.decimals,asset.symbol)

export default function Finance({view,desk,reports,payables,ledger,delegated=false}:{delegated?:boolean;ledger?:boolean;view:'finance'|'wallets';desk:Desk;reports:boolean;payables?:boolean}){
  const allowed=desk.full||desk.role==='finance'
  return <div className="ym-stack">
    {view==='wallets'?<Wallets/>:ledger&&(desk.owner||desk.role==='finance')?<Ledger/>:payables?<Payables finance={allowed}/>:allowed&&reports?<FinanceReports full={desk.full}/>:<>{['buying_head','affiliate'].includes(desk.role)&&<BuyerFinance/>}<RequestsPanel desk={desk} delegated={delegated}/></>}
  </div>
}
function RequestsPanel({desk,delegated}:{desk:Desk;delegated:boolean}){
  const [revision,revise]=useState<Expense>()
  const [page,setPage]=useState(1),[filter,setFilter]=useState(()=>{
    const filter=new URLSearchParams(location.search).get('filter')||''
    return ['all','mine','unpaid','matched','pending','approved','declined','cancelled',...(desk.approver||delegated)?['review']:[]].includes(filter)?filter:'all'
  })
  const [create,setCreate]=useState(()=>new URLSearchParams(location.search).get('create')==='expense'),[decision,setDecision]=useState<{item:Expense;state:'approved'|'declined'|'cancelled'}>()
  const [match,setMatch]=useState<Expense>(),[undo,setUndo]=useState<Expense>()
  const [focus,select]=useState(()=>new URLSearchParams(location.search).get('request'))
  const copy=useCopyText()
  function all(){
    if(focus){
      select(null)
      const url=new URL(location.href)
      url.searchParams.delete('request')
      history.replaceState(history.state,'',url)
      window.dispatchEvent(new Event('ym:section'))
    }
  }
  const query=useLoad<Requests>(team+'finance?page='+page+'&filter='+filter+(focus?'&request='+encodeURIComponent(focus):''),10000)
  const action=useAction()
  const rows=query.data?.rows??[]
  function decide(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const comment=f(new FormData(e.currentTarget),'comment')
    if(!decision)return
    const {item,state}=decision
    void action.run(async()=>{
      await send(team+'finance',{action:'decide',id:item.id,revision:item.revision,state,comment:comment||undefined});setDecision(undefined)
    },ui('Рішення збережено.'))
  }
  return <>
    <div className="ym-between ym-wrap">
      <select aria-label={ui("Відбір запитів")} value={filter} onChange={e=>{all();setFilter(e.target.value);setPage(1)}}>
        <option value="all">{ui("Усі доступні запити")}</option><option value="mine">{ui("Мої запити")}</option>
        {(desk.approver||delegated)&&<option value="review">{ui("Очікують мого рішення")}</option>}
        <option value="unpaid">{ui("Погоджено · без звірки")}</option><option value="matched">{ui("Звірено з переказом")}</option>
        {Object.entries(decisionLabels).map(([id,name])=><option value={id} key={id}>{ui(name)}</option>)}
      </select>
      <button data-orbit="finance" className="ym-btn ym-primary" onClick={()=>setCreate(true)}><Plus size={16}/>{ui("Новий запит")}</button>
    </div>
    {focus&&<button type="button" className="ym-link" onClick={all}>{ui('Показати всі запити')}</button>}
    <State query={query}/>
    {!decision&&!undo&&action.feedback}
    {query.data&&!rows.length&&<p className="ym-empty">{ui("Запитів за цим фільтром немає.")}</p>}
    {rows.map(item=><section className="ym-card ym-stack ym-expense" key={item.id} data-work-record data-work-record-label={item.purpose} data-selected={item.id===focus}>
      <div className="ym-between ym-wrap"><div className="ym-row ym-wrap"><span className="ym-tag" data-state={item.state}>{ui(decisionLabels[item.state])}</span>
        <span>{ui(roomNames[item.department])} · {ui(item.category)}</span></div><div className="ym-row"><strong>{money(item.amount,item.currency)}</strong>
        <WorkMenuButton record name={item.purpose.slice(0,72)} items={[
          item.review&&{label:ui('Погодити запит'),icon:Check,run:()=>{action.clear();setDecision({item,state:'approved'})}},
          item.review&&{label:ui('Відхилити запит'),icon:X,destructive:true,run:()=>{action.clear();setDecision({item,state:'declined'})}},
          item.state==='pending'&&item.mine&&{label:ui('Скасувати запит'),icon:X,destructive:true,run:()=>{action.clear();setDecision({item,state:'cancelled'})}},
          item.state==='approved'&&desk.wallets&&!item.stage&&!item.mine&&item.currency==='USDT'&&!item.transfer&&{label:ui('Звірити з переказом'),icon:Link2,run:()=>setMatch(item)},
          {label:ui('Скопіювати посилання'),icon:Link2,run:()=>void copy(new URL('/crm?view=finance&request='+encodeURIComponent(item.id),location.origin).href)},
        ]}/></div></div>
      <div><h2>{item.purpose}</h2>
        <small>{item.requester} · {stamp(item.created)}{ui(" · потрібно до ")}{dateText(item.due,true)}</small></div>
      {item.reviewedAt&&<div className="ym-decision"><b>{item.reviewerName} · {stamp(item.reviewedAt)}</b>{item.comment&&<p>{item.comment}</p>}</div>}
      {item.review&&<div className="ym-row ym-wrap">
        <button className="ym-btn ym-primary" onClick={()=>{action.clear();setDecision({item,state:'approved'})}}><Check size={16}/>{ui("Погодити")}</button>
        <button className="ym-btn" onClick={()=>{action.clear();setDecision({item,state:'declined'})}}><X size={16}/>{ui("Відхилити")}</button>
      </div>}
      {delegated&&item.state==='pending'&&item.mine&&<button className="ym-btn" data-request-edit onClick={()=>revise(item)}>{ui('Редагувати')}</button>}
      {item.state==='pending'&&item.mine&&<button className="ym-link" onClick={()=>{action.clear();setDecision({item,state:'cancelled'})}}>{ui("Скасувати запит")}</button>}
      {item.state==='approved'&&<div className="ym-between ym-wrap"><small>{item.matchedAt?ui('Звірено з переказом · ')+stamp(item.matchedAt):ui('Оплата не підтверджена')}</small>
        {(desk.wallets||delegated||item.mine)&&(!item.matchedAt||item.stage)&&<button type="button" data-ap-open={item.id} className="ym-btn" onClick={()=>openLink(caseLink(item.id))}>
          <ShieldCheck size={15}/>{item.stage?stageNames()[item.stage as Phase]:documents()}</button>}
        {!item.stage&&(item.transfer?<div className="ym-row ym-wrap">
          <a className="ym-link" href={addressUrl+item.transfer.split('-')[0]} target="_blank" rel="noreferrer">TronScan · {compact(item.transfer.split('-')[0])}<ArrowUpRight size={14}/></a>
          <button className="ym-link" onClick={()=>{action.clear();setUndo(item)}}>{ui("Скасувати звірку")}</button></div>:
          desk.wallets&&!item.mine&&item.currency==='USDT'&&<button className="ym-btn" onClick={()=>setMatch(item)}><Link2 size={16}/>{ui("Звірити з переказом")}</button>)}</div>}
    </section>)}
    <Pagination page={page} more={!!query.data?.more} onPage={setPage}/>
    {revision&&<CreateRequest item={revision} close={()=>revise(undefined)} complete={()=>revise(undefined)}/>}
    {create&&<CreateRequest close={()=>setCreate(false)} complete={()=>{all();setPage(1);setFilter('all');setCreate(false)}}/>}
    {decision&&<Modal title={{approved:ui('Погодити запит'),declined:ui('Відхилити запит'),cancelled:ui('Скасувати запит')}[decision.state]} onClose={()=>setDecision(undefined)} busy={action.busy}>
      <form className="ym-form" onSubmit={decide}>
        <p>{decision.item.purpose} · <b>{money(decision.item.amount,decision.item.currency)}</b></p>
        {decision.state==='approved'&&<small>{ui("Погодження не створює платіж чи фінансову проводку.")}</small>}
        <label>{decision.state==='declined'?ui('Причина відмови'):ui('Коментар')}<textarea name="comment" required={decision.state==='declined'} maxLength={500}/></label>
        {action.feedback}<button className="ym-btn ym-primary" disabled={action.busy}>{ui("Підтвердити рішення")}</button>
      </form>
    </Modal>}
    {match&&desk.wallets&&<Match item={match} close={()=>setMatch(undefined)}/>}
    {undo&&desk.wallets&&<Modal title={ui("Скасувати звірку")} busy={action.busy} onClose={()=>setUndo(undefined)}>
      <form className="ym-form" onSubmit={e=>{
        e.preventDefault()
        const reason=f(new FormData(e.currentTarget),'reason')
        void action.run(async()=>{
          await send(team+'finance',{action:'unmatch',id:undo.id,revision:undo.revision,transfer:undo.transfer,reason});setUndo(undefined)
        },ui('Звірку скасовано. Запит залишився погодженим.'))
      }}>
        <p>{undo.purpose} · <b>{money(undo.amount,undo.currency)}</b></p><code>{undo.transfer}</code>
        <small>{ui("Переказ залишиться в історії гаманця, а запит можна буде звірити повторно.")}</small>
        <label>{ui("Причина скасування")}<textarea name="reason" required maxLength={500}/></label>
        {action.feedback}<button disabled={action.busy} className="ym-btn ym-primary">{ui("Підтвердити скасування")}</button>
      </form>
    </Modal>}
  </>
}
function CreateRequest({complete,close,item}:{item?:Expense;complete:()=>void;close:()=>void}){
  const brief=usePrepared('finance')
  const [id]=useState(uid),[currency,setCurrency]=useState<Currency>(item?.currency??brief?.currency??'USDT'),[amount,setAmount]=useState(item?formatAsset(item.amount,item.currency==='USDT'?6:2,'').replace(/\s/g,'').replace(',','.'):brief?.amount??'')
  const action=useAction()
  const value=units(amount,currency)
  const submit=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault()
    const data=new FormData(e.currentTarget)
    void action.run(async()=>{await send(team+'finance',{...(item?{action:'revise',id:item.id,revision:item.revision}:{action:'request',id}),amount,currency,category:f(data,'category'),
      purpose:f(data,'purpose'),due:f(data,'due')});complete()},'','sent')
  }
  return <Modal hint="finance" title={ui("Запит на витрати")} onClose={close} busy={action.busy}><form className="ym-form" data-orbit-form="finance" onSubmit={submit}>
    <label>{ui("Мета витрати")}<textarea name="purpose" defaultValue={item?.purpose??brief?.title} required maxLength={800} placeholder={ui("Що потрібно оплатити й навіщо")} rows={3}/></label>
    <div className="ym-pair">
      <label>{ui("Сума")}<input name="amount" required inputMode="decimal" placeholder="0,00" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
      <label>{ui("Валюта")}<select value={currency} onChange={e=>setCurrency(e.target.value as Currency)}>{currencies.map(c=><option key={c} value={c}>{ui(c)}</option>)}</select></label>
    </div>
    {amount&&(!value||value==='0')&&<small>{ui("Введіть додатну суму, до ")}{currency==='USDT'?6:2}{ui(" знаків після коми.")}</small>}
    <div className="ym-pair">
      <label>{ui("Категорія")}<select name="category" defaultValue={item?.category}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
      <label>{ui("Потрібно до")}<input type="date" name="due" required defaultValue={item?.due??brief?.day??kyivDay()}/></label>
    </div>
    {action.feedback}<button className="ym-btn ym-primary" disabled={!value||value==='0'||action.busy}>{ui("На погодження")}</button>
  </form></Modal>
}
function Match({item,close}:{item:Expense;close:()=>void}){
  const [page,setPage]=useState(1),[from,setFrom]=useState(dayOffset(item.created.slice(0,10),-3))
  const query=useLoad<WalletData>(team+'wallets?from='+from+'&to='+utcDay()+'&page='+page+'&unmatched='+item.amount)
  const matches=query.data?.rows.filter(r=>r.amount===item.amount&&r.direction==='outgoing'&&!r.requestId)
  const action=useAction()
  return <Modal title={ui("Звірка оплати")} onClose={close} busy={action.busy}><div className="ym-form">
    <p>{ui("Вихідні перекази на ")}{money(item.amount)}{ui(". Перевірте адресу отримувача перед підтвердженням.")}</p>
    <label>{ui("Початок пошуку")}<input type="date" value={from} onChange={e=>{setFrom(e.target.value);setPage(1)}}/></label>
    <State query={query}/>
    {matches?.map(r=><div className="ym-stack ym-decision" key={r.id}><b>{stamp(iso(r.time))}</b><small>{r.sender} → {r.recipient}</small>
      <a className="ym-link" href={addressUrl+r.tx} target="_blank" rel="noreferrer">{compact(r.tx)} <ArrowUpRight size={14}/></a>
      <button className="ym-btn" disabled={action.busy} onClick={()=>void action.run(async()=>{
        await send(team+'finance',{action:'match',id:item.id,revision:item.revision,transfer:r.id});close()
      })}>{ui("Підтвердити звірку")}</button></div>)}
    {matches&&!matches.length&&<small>{ui("За період немає незвірених вихідних переказів на цю суму.")}</small>}
    <Pagination page={page} more={(query.data?.count??0)>page*50} onPage={setPage}/>
    {action.feedback}
  </div></Modal>
}

function Details({row,asset,close}:{row:Movement;asset:WalletData['asset'];close:()=>void}){
  const copy=useAction()
  return <Modal title={ui("Деталі переказу")} onClose={close}><div className="ym-form">
    <div><h2>{ui(flows[row.direction])} · {assetMoney(asset,row.amount)}</h2>
      <small>{iso(row.time).replace('T',' ').slice(0,19)} UTC</small></div>
    {row.requestId&&<div className="ym-decision"><b>{ui("Звірено · ")}{row.requester}</b><p>{row.purpose}</p></div>}
    {[[ui('Відправник'),row.sender],[ui('Отримувач'),row.recipient],['TxID',row.tx],[ui('Контракт'),asset.contract]].map(([label,value])=>
      <div className="ym-between" key={label}><div><small>{label}</small><code>{value}</code></div>
        <button className="ym-icon" aria-label={ui('Копіювати · ')+label} onClick={()=>void copy.run(()=>navigator.clipboard.writeText(value),ui('Скопійовано · ')+label)}><Copy size={15}/></button></div>)}
    <small>{ui("Номер події в транзакції · ")}{row.id.split('-')[1]}</small>
    {copy.feedback}
    <a className="ym-link" href={addressUrl+row.tx} target="_blank" rel="noreferrer">{ui("Відкрити в TronScan ")}<ArrowUpRight size={14}/></a>
  </div></Modal>
}

function Wallets(){
  const [from,setFrom]=useState(dayOffset(utcDay(),-29)),[to,setTo]=useState(utcDay()),[wallet,setWallet]=useState('')
  const [page,setPage]=useState(1),[add,setAdd]=useState(false)
  const [contract,setContract]=useState<string>(usdtContract),[custom,setCustom]=useState(false)
  const [direction,setDirection]=useState(''),[search,setSearch]=useState(''),[q,setQuery]=useState('')
  const [details,setDetails]=useState('')
  function clearFilters(){setDirection('');setSearch('');setQuery('');setPage(1)}
  const path=team+'wallets?'+new URLSearchParams({from,to,contract,page:String(page),...(wallet?{wallet}:{}),...(direction?{direction}:{}),...(q?{q}:{})})
  const treasury=useLoad<Treasury>(funds)
  const verified=new Map(treasury.data?.wallets.map(w=>[w.address,w]))
  const query=useLoad<WalletData>(from&&to&&from<=to?path:null,30000)
  const data=query.data,action=useAction(),adding=useAction()
  function sync(id:string){
    void action.run(()=>send(team+'wallets',{action:'sync',id}),ui('Дані оновлено. Якщо історія неповна, продовжте завантаження.'))
  }
  function create(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const form=new FormData(e.currentTarget)
    void adding.run(async()=>{
      const asset=custom?f(form,'contract'):usdtContract
      const {id}=await send<{id:string}>(team+'wallets',{action:'add',address:f(form,'address'),contract:asset,name:f(form,'name'),since:f(form,'since')})
      setAdd(false);setContract(asset);setWallet(id);clearFilters();sync(id)
    })
  }
  const selected=data?.rows.find(row=>row.id===details)
  async function csv(){
    const report=await api<WalletData>(path+'&download=all')
    const value=(amount:string)=>assetMoney(report.asset,amount).split(' ')[0].replaceAll('\u202f','').replace(',','.')
    downloadCsv(report.asset.symbol+'-'+from+'-'+to,[
      ['UTC',ui('Напрям'),ui('Токен'),ui('Контракт'),ui('Сума'),ui('Від'),ui('Кому'),'TxID',ui('Подія'),ui('Запит')],
      ...report.rows.map(r=>[iso(r.time),ui(flows[r.direction]),report.asset.symbol,contract,value(r.amount),r.sender,r.recipient,r.tx,r.id,r.requestId])])
  }
  return <>
    <div className="ym-between ym-wrap"><span className="ym-row ym-muted"><ShieldCheck size={16}/>TRON Mainnet · TRC20</span>
      <div className="ym-row ym-wrap">
      <WalletBar data={treasury.data} observe={()=>{adding.clear();setCustom(false);setAdd(true)}} linked={id=>{setContract(usdtContract);setWallet(id);clearFilters();sync(id)}}/>
      <button data-orbit="wallets" className="ym-btn ym-primary" onClick={()=>{adding.clear();setCustom(false);setAdd(true)}}><Plus size={16}/>{ui("Додати гаманець")}</button>
      </div>
    </div>
    {treasury.error&&<State query={treasury}/>}
    {from&&to&&from<=to?<State query={query}/>:<p role="alert" className="ym-warning">{ui("Перевірте період.")}</p>}{action.feedback}
    {data&&<div className="ym-row ym-wrap">
      <select aria-label={ui("Токен TRC20")} value={contract} onChange={e=>{action.clear();setContract(e.target.value);setWallet('');clearFilters()}}>
        {data.assets.map(asset=><option value={asset.contract} key={asset.contract}>{asset.symbol} · {compact(asset.contract)}</option>)}</select>
      <small>{contract===usdtContract?'USDT · Tether':ui('Окремий токен · перевірте контракт')}</small>
      {contract!==usdtContract&&<code>{contract}</code>}
      {data.asset.decimals===null&&<small>{ui("Точність токена ще не підтверджена. Вона з’явиться після першого переказу за обраним контрактом.")}</small>}
    </div>}
    {data?.list.map(w=><section key={w.id} className="ym-card ym-stack">
      <div className="ym-between ym-wrap"><h2>{w.name}</h2><strong>{w.balance===null?ui('Баланс не отримано'):assetMoney(data.asset,w.balance)}</strong></div>
      <div className="ym-row ym-wrap"><code>{w.address}</code><button className="ym-icon" aria-label={ui("Копіювати адресу")} onClick={()=>void action.run(()=>navigator.clipboard.writeText(w.address),ui('Адресу скопійовано.'))}><Copy size={15}/></button></div>
      <WalletTools w={w} symbol={data.asset.symbol} link={verified.get(w.address)?.link}
        parent={verified.get(verified.get(w.address)?.link?.family??'')?.name}/>
      <div className="ym-between ym-wrap"><small>{ui("З ")}{dateText(iso(w.since),true)} · {w.through?ui('звірено до ')+stamp(iso(w.through)):ui('історія завантажується')}{w.error==='rate'?ui(' · ліміт TronGrid, спробуйте пізніше'):w.error?ui(' · помилка синхронізації'):''}{w.more?ui(' · часткові дані'):''}{!w.active?ui(' · призупинено'):''}</small>
        <div className="ym-row">
          {!!w.active&&<button className="ym-btn" disabled={action.busy} onClick={()=>sync(w.id)}><RefreshCw size={14}/>{w.more?ui('Довантажити'):ui('Оновити')}</button>}
          <button className="ym-icon" aria-label={w.active?ui('Призупинити'):ui('Відновити')} disabled={action.busy} onClick={()=>void action.run(()=>send(team+'wallets',{action:'active',id:w.id,active:!w.active}))}>
            {w.active?<Pause size={16}/>:<Play size={16}/>}</button>
        </div></div>
    </section>)}
    {data&&!data.list.length&&<p className="ym-empty">{ui("Додайте публічну адресу TRON, щоб читати підтверджені перекази USDT.")}</p>}
    <div className="ym-filters">
      <label>{ui("Гаманець")}<select value={wallet} onChange={e=>{setWallet(e.target.value);setPage(1)}}><option value="">{ui("Усі гаманці")}</option>
        {data?.list.map(w=><option value={w.id} key={w.id}>{w.name}</option>)}</select></label>
      <label>{ui("З · UTC")}<input type="date" value={from} max={to} onChange={e=>{setFrom(e.target.value);setPage(1)}}/></label>
      <label>{ui("До · UTC")}<input type="date" value={to} min={from} max={utcDay()} onChange={e=>{setTo(e.target.value);setPage(1)}}/></label>
    </div>
    <form className="ym-filters ym-search" onSubmit={e=>{e.preventDefault();setQuery(search.trim());setPage(1)}}>
      <label>{ui("Напрям")}<select value={direction} onChange={e=>{setDirection(e.target.value);setPage(1)}}>
        <option value="">{ui("Усі перекази")}</option>{Object.entries(flows).map(([key,label])=><option value={key} key={key}>{ui(label)}</option>)}
      </select></label>
      <label>{ui("Адреса або TxID")}<input type="search" name="transfer" value={search} maxLength={80} placeholder={ui("Повний номер або фрагмент")}
        onChange={e=>{setSearch(e.target.value);if(!e.target.value){setQuery('');setPage(1)}}}/></label>
      <div className="ym-row ym-wrap"><button type="submit" className="ym-btn"><Search size={16}/>{ui("Знайти")}</button>
        {(q||direction)&&<button type="button" className="ym-link" onClick={clearFilters}>{ui("Скинути пошук")}</button>}</div>
    </form>
    {data&&<>
      <div className="ym-stats ym-turnover">{[[ui('Надійшло'),data.incoming],[ui('Витрачено'),data.outgoing],[ui('Чистий рух'),data.net],[ui('Між своїми'),data.internal]].map(([label,val])=>
        <div key={label}><small>{label}</small><strong>{assetMoney(data.asset,val)}</strong></div>)}</div>
      <small>{q||direction?ui('Підсумок і CSV за фільтром')+(q?' «'+q+'»':'')+'.':ui('Підсумок за завантаженими операціями.')}{ui(" Внутрішні перекази враховані окремо. Час у списку за Києвом.")}</small>
      <section className="ym-card">
        <div className="ym-between ym-wrap"><h2>{ui("Перекази · ")}{data.count}</h2><button className="ym-btn" disabled={action.busy||!data.rows.length} onClick={()=>void action.run(csv)}>
          <Download size={15}/>{q||direction?ui('CSV за фільтром'):ui('CSV за період')}</button></div>
        {!data.rows.length&&<p className="ym-empty">{ui("За цими умовами переказів немає.")}</p>}
        {data.rows.map(r=><div key={r.id} className="ym-transfer"><div className="ym-row">
          {r.direction==='incoming'?<ArrowDownLeft size={18}/>:r.direction==='outgoing'?<ArrowUpRight size={18}/>:<ArrowRightLeft size={18}/>}
          <div><b>{ui(flows[r.direction])}</b><small>{stamp(iso(r.time))}{r.requestId?ui(' · звірено'):''}</small></div></div>
          <button className="ym-link" onClick={()=>setDetails(r.id)} title={r.tx}>{compact(r.tx)} <Search size={14}/></button>
          <b>{assetMoney(data.asset,r.amount)}</b></div>)}
        <Pagination page={page} more={data.count>page*50} onPage={setPage}/>
      </section>
    </>}
    {selected&&data&&<Details asset={data.asset} row={selected} close={()=>setDetails('')}/>}
    {add&&<Modal hint="wallets" title={ui("Відстеження гаманця")} onClose={()=>setAdd(false)} busy={adding.busy}><form className="ym-form" data-orbit-form="wallets" onSubmit={create}>
      <label>{ui("Назва")}<input name="name" maxLength={70} required/></label>
      <label>{ui("Публічна адреса TRON")}<input name="address" required autoComplete="off" pattern="T[1-9A-HJ-NP-Za-km-z]{33}" maxLength={34} placeholder="T…"/></label>
      <label>{ui("Токен TRC20")}<select value={custom?'custom':'usdt'} onChange={e=>setCustom(e.target.value==='custom')}>
        <option value="usdt">USDT · Tether</option><option value="custom">{ui("Інший контракт TRC20")}</option>
      </select></label>
      {custom&&<label>{ui("Адреса контракту токена")}<input name="contract" required autoComplete="off" pattern="T[1-9A-HJ-NP-Za-km-z]{33}" maxLength={34} placeholder="T…"/></label>}
      <label>{ui("Початок історії · UTC")}<input name="since" type="date" defaultValue={from} min="2019-01-01" max={utcDay()} required/></label>
      <small>{ui("Використовуйте лише публічну адресу. Ключі й фраза відновлення не потрібні.")}</small>
      {adding.feedback}<button className="ym-btn ym-primary" disabled={adding.busy}>{ui("Додати й оновити")}</button>
    </form></Modal>}
  </>
}
