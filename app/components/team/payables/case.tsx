'use client'
import {useState} from 'react'
import {ArrowLeft,Check,CheckCheck,FileClock,Link2,ShieldCheck} from 'lucide-react'
import {money,units} from '../../../lib/team'
import {pre,type Dossier,type Support} from '../../../lib/payables'
import {ui} from '../../i18n/interface'
import {dateText,openLink,stamp,State,useLoad} from '../tools'
import {useCopyText} from '../feedback'
import {say as s} from '../portrait/copy'
import * as copy from './copy'
import {PaymentWorkflow} from '../treasury/orders'
import {ActionPanel} from './forms'
import {Documents,Preview} from './documents'
import {Lines} from './register'

function Comparison({d}:{d:Dossier}){
  const b=d.invoice
  if(!b)return null
  const parts=[
    [s('Погоджено','Согласовано','Authorized','אושר'),money(d.amount,d.currency),copy.documentId(d.id)],
    [copy.files().invoice,money(units(b.invoiceAmount,b.currency)!,b.currency),b.invoice],
    [s('Отримано','Получено','Received','התקבל'),money(units(b.receivedAmount,b.currency)!,b.currency),b.receipt]
  ]
  const values=[
    [copy.supplier(),b.vendor],[copy.purchase(),b.order],[copy.issued(),b.issued],[copy.received(),b.received],
    [copy.center(),b.costCenter],[copy.account(),b.beneficiary],
    [s('Підготував','Подготовил','Prepared by','הוכן על ידי'),b.maker.name],
    [s('Перевірив','Проверил','Checked by','נבדק על ידי'),b.controller?.name],
    [copy.day(),b.booked],[ui('Коментар'),b.memo]
  ]
  const transfer=b.proof
  if(transfer)values.push([copy.paid(),transfer.day],[transfer.transfer?'TRC20':copy.reference(),transfer.reference],
    [copy.amount(),money(units(transfer.amount,transfer.currency)!,transfer.currency)],
    [s('Передав на звірку','Передал на сверку','Payment submitted by','נמסר להתאמה על ידי'),b.submittedBy?.name],
    [s('Звірив','Сверил','Reconciled by','הותאם על ידי'),b.verifier?.name])
  return <section className="ym-card ym-stack">
    <div className="ymap-compare">{parts.map(([k,v,id],i)=><div key={k} data-issue={i>0&&v!==parts[0][1]}>
      <small>{k}</small><strong dir="ltr">{v}</strong><small>{id}</small>
    </div>)}</div>
    <dl className="ymap-data">{values.map(([k,v])=>v&&<div key={k}>
      <dt>{k}</dt><dd dir="auto">{v}</dd></div>)}</dl>
  </section>
}
function Audit({d}:{d:Dossier}){
  return <section className="ym-card ym-stack ymap-history">
    <h3 className="ym-row"><ShieldCheck size={16}/>{ui('Історія змін')}</h3>
    {d.trail.map(r=><div className="ymap-audit" key={r.revision}>
      <small>{stamp(r.at)} · {r.person}</small><b>{copy.events()[r.action]}</b>
      {r.reason&&<p>{r.reason}</p>}
      {d.full&&<details><summary>№ {r.revision} · {r.digest.slice(0,12)}</summary><code className="ymap-hash">{r.digest}</code></details>}
    </div>)}
    <div className="ymap-audit"><small>{d.name}</small><button className="ym-link" onClick={()=>openLink('/crm?view=finance&request='+encodeURIComponent(d.id))}>
      {s('Початковий запит','Исходный запрос','Original request','בקשה מקורית')} · {copy.documentId(d.id)}</button></div>
  </section>
}
function Header({d}:{d:Dossier}){
  const step={missing:0,hold:0,review:1,approved:2,verify:3,settled:4}[d.stage]
  const names=copy.stageNames(),phases=[copy.files().invoice,names.review,s('Оплата','Оплата','Payment','תשלום'),names.verify]
  return <section className="ym-card ym-stack">
    <div className="ym-between ym-wrap">
      <div><h2>{d.purpose}</h2><small>{d.name} · {ui(d.category)} · {dateText(d.due,true)} · {copy.documentId(d.id)}</small></div>
      <strong className="ymap-total" dir="ltr">{money(d.amount,d.currency)}</strong>
    </div>
    <ol className="ymap-steps">{phases.map((label,i)=><li key={i} aria-current={i===step?'step':undefined} data-done={step>i}>
      <span>{step>i?<Check size={14}/>:i+1}</span>{label}</li>)}</ol>
    <div className="ym-row ym-wrap">
      <span className="ymap-status" data-stage={d.stage}>{step===4?<CheckCheck size={15}/>:<FileClock size={15}/>}{names[d.stage]}</span>
      {step!==4&&!d.canFile&&!d.canDecide&&!d.canPay&&!d.canVerify&&<small>{s('Черга іншого фахівця','Очередь другого специалиста','Waiting for another team member','ממתינים לחבר צוות אחר')}</small>}
    </div>
    {(!!d.issues.length||d.reason)&&<div className="ym-warning" role="status">
      {d.reason&&<p>{d.reason}</p>}{d.issues.map(i=><div key={i}>{copy.issues()[i]}</div>)}
    </div>}
  </section>
}
export function Case({id,finance}:{id:string;finance:boolean}){
  const [preview,open]=useState<Support>()
  const copyText=useCopyText()
  const query=useLoad<Dossier>(pre+'?item='+encodeURIComponent(id))
  const d=query.data
  return <div className="ymap-root ym-stack">
    <div className="ym-between ym-wrap">
      <button className="ym-link ymap-back" onClick={()=>openLink('/crm?view=finance'+(finance?'&show=payables':''))}>
        <ArrowLeft size={15}/>{finance?copy.queueName():ui('Запити')}</button>
      <button className="ym-link" onClick={()=>void copyText(location.href)}><Link2 size={15}/>{ui('Скопіювати посилання')}</button>
    </div>
    <State query={query}/>
    {d&&<div data-ap-stage={d.stage} className="ym-stack">
      <Header d={d}/>
      <div className="ymap-columns">
        <div className="ym-stack">
          <Comparison d={d}/>
          {d.full&&d.currency==='USDT'&&d.stage==='approved'&&(d.canPay||d.canCancel)?
            <PaymentWorkflow d={d} key={d.revision}/>:<ActionPanel d={d} key={d.revision}/>}
          {d.entries.length>0&&<div className="ym-card ym-stack"><h3>{s('Дебет → Кредит','Дебет → Кредит','Debit → Credit','חובה ← זכות')}</h3><Lines entries={d.entries}/></div>}
        </div>
        <aside className="ym-stack">
          <Documents d={d} preview={open}/>
          <Audit d={d}/>
        </aside>
      </div>
      {preview&&d.documents.some(v=>v.id===preview.id)&&<Preview id={id} file={preview} close={()=>open(undefined)}/>}
    </div>}
  </div>
}
