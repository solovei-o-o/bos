'use client'
import {useEffect,useState} from 'react'
import {ArrowUpRight,BookOpen,CheckCheck,ChevronRight,ClipboardCheck,FileClock,Filter,Inbox,RefreshCw,Search,X} from 'lucide-react'
import {currencies,money} from '../../../lib/team'
import {caseLink,pre,stages,type Phase,type Queue} from '../../../lib/payables'
import {dateText,openLink,Pagination,State,useLoad} from '../tools'
import {say as s} from '../portrait/copy'
import {ui} from '../../i18n/interface'
import {book,documentId,queueName,stageNames} from './copy'
import {Case} from './case'
import {Register} from './register'
import './payables.css'

export default function Payables({finance,delegated=false}:{finance:boolean;delegated?:boolean}){
  const params=new URLSearchParams(location.search)
  const id=params.get('item')
  if(id)return <Case id={id} finance={finance}/>
  if(!finance)return null
  return <FinanceQueue delegated={delegated}/>
}
const filters=['open','mine','late',...stages,'all'] as const
type FilterId=typeof filters[number]
function FinanceQueue({delegated}:{delegated:boolean}){
  const [period,bookView]=useState(()=>!delegated&&new URLSearchParams(location.search).get('period')==='1')
  const [q,search]=useState(''),[term,find]=useState(''),[currency,choose]=useState('')
  const [stage,show]=useState<FilterId>('open'),[page,go]=useState(1)
  useEffect(()=>{
    const handle=setTimeout(()=>{find(q.trim());go(1)},240)
    return ()=>clearTimeout(handle)
  },[q])
  const query=useLoad<Queue>(period?null:pre+'?'+new URLSearchParams({stage,page:String(page),...(term?{q:term}:{}),...(currency?{currency}:{})}),30000)
  const d=query.data,counts=d?.counts
  const names:Record<FilterId,string>={...stageNames(),open:s('У роботі','В работе','Open','בטיפול'),
    all:s('Усі','Все','All','הכול'),mine:s('Моя дія','Моё действие','My turn','בטיפולי'),
    late:s('Прострочено','Просрочено','Overdue','באיחור')}
  const count=(k:FilterId)=>!d||!counts?null:k==='late'?d.late:k==='mine'?d.next:k==='open'||k==='all'?
    stages.reduce((n,g)=>n+(k==='open'&&g==='settled'?0:counts[g]),0):counts[k]
  function pick(g:FilterId){show(g);go(1)}
  return <div className="ymap-root ym-stack">
    <div className="ym-between ym-wrap">
      <div className="ymap-switch" role="group" aria-label={queueName()}>
        <button type="button" data-ap="queue" aria-pressed={!period} onClick={()=>bookView(false)}><Inbox size={16}/>{s('Черга','Очередь','Queue','תור')}</button>
        <button hidden={delegated} type="button" data-ap="register" aria-pressed={period} onClick={()=>bookView(true)}><BookOpen size={16}/>{book()}</button>
      </div>
      {!period&&<button className="ym-icon" aria-label={ui('Оновити')} onClick={query.retry}><RefreshCw size={16}/></button>}
    </div>
    {period?<Register/>:<>
      <div className="ymap-overview">
        {(['mine','late','review','verify'] as const).map((key,i)=>{
          const Icon=[ClipboardCheck,FileClock,Search,CheckCheck][i]
          return <button key={key} data-ap={key} aria-pressed={stage===key} onClick={()=>pick(stage===key?'open':key)}>
            <Icon size={17}/><span>{names[key]}</span><strong>{count(key)??'—'}</strong></button>
        })}
      </div>
      {d&&d.totals.length>0&&<section className="ymap-balances">
        {d.totals.map(t=><button key={t.code} onClick={()=>{choose(t.code===currency?'':t.code);go(1)}} aria-pressed={t.code===currency}>
          <span>{s('Без звірки','Без сверки','Unreconciled','טרם הותאם')} <bdi>{money(t.outstanding,t.code)}</bdi></span>
          <span>{s('Готово до оплати','Готово к оплате','Ready to pay','מוכן לתשלום')} <bdi>{money(t.ready,t.code)}</bdi></span>
          <span>{names.late} <bdi>{money(t.late,t.code)}</bdi></span>
        </button>)}
      </section>}
      <section className="ymap-queue ym-card">
        <div className="ymap-filters">
          <div className="ymap-search"><Search size={16}/><input type="search" maxLength={80} placeholder={s('Постачальник, рахунок, запит…','Поставщик, счёт, запрос…','Supplier, invoice, request…','ספק, חשבונית, בקשה…')}
            aria-label={ui('Пошук')} value={q} onChange={e=>search(e.target.value)}/></div>
          <div className="ymap-select"><Filter size={14}/><select aria-label={ui('Статус')} value={stage} onChange={e=>pick(e.target.value as FilterId)}>
            {filters.map(k=><option key={k} value={k}>{names[k]} {count(k)??''}</option>)}
          </select></div>
          <select value={currency} aria-label={ui('Валюта')} onChange={e=>{choose(e.target.value);go(1)}}>
            <option value="">{s('Усі валюти','Все валюты','All currencies','כל המטבעות')}</option>
            {currencies.map(code=><option key={code}>{code}</option>)}</select>
        </div>
        <State query={query}/>
        {d&&!d.rows.length&&<div className="ymap-empty"><Inbox size={26}/>
          <p>{s('За цими умовами немає запитів. Тут з’являться погоджені витрати.','По этим условиям нет запросов. Здесь появятся согласованные расходы.','No matching requests. Approved expenses appear here.','אין בקשות מתאימות. הוצאות מאושרות יוצגו כאן.')}</p>
          {(term||currency||stage!=='open')&&<button className="ym-link" onClick={()=>{search('');choose('');pick('open')}}><X size={14}/>{ui('Скинути фільтри')}</button>}
        </div>}
        {d?.rows.map(r=><button key={r.id} className="ymap-queue-row" data-ap-request={r.id} onClick={()=>openLink(caseLink(r.id))}>
          <span className="ymap-main"><b>{r.purpose}</b><small>{r.account||r.name} · <bdi>{r.reference||documentId(r.id)}</bdi></small></span>
          <span className="ymap-when" data-late={r.late}>{r.late&&<FileClock size={14}/>} {dateText(r.due,true)}</span>
          <span className="ymap-status" data-stage={r.stage}>{names[r.stage as Phase]}{(r.canDecide||r.canFile||r.canVerify||r.canPay)&&<ArrowUpRight size={13}/>}</span>
          <strong dir="ltr">{money(r.amount,r.currency)}</strong><ChevronRight className="ymap-forward" size={16}/>
        </button>)}
        <Pagination page={page} more={!!d?.more} onPage={go}/>
      </section>
    </>}
  </div>
}
