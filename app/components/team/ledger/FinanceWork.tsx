import {useState} from 'react'
import {ui} from '../../i18n/interface'
import {State,send,useLoad,useAction,useDraftGuard} from '../tools'
import {ReportEditor} from '../ad-reports'
import {financeDay,financeTimeZone} from '../../../lib/traffic-report-view'
import type {TrafficReportInput} from '../../../lib/traffic-reports'
import Ledger from './index'
import Payables from '../payables'

const path='/api/bos/finance-records'
type RecordData<T>={id:string;revision:number;data:T}
type Report=RecordData<TrafficReportInput>
type Catalog={funding:{id:string;name:string}[];sources:{id:string;name:string;project:string}[];rows:Report[]}

export function ReportReview({id,event,refresh}:{id:string;event:string;refresh:()=>void}){
  const task=useAction(refresh)
  const [confirm,check]=useState(false)
  return <div>{task.feedback}
    <button className="ym-btn" disabled={task.busy} data-atr="review" onClick={()=>confirm?
      void task.run(()=>send(path,{action:'review',reportId:id,expectedId:event,requestId:crypto.randomUUID()})):check(true)}>
      {ui(confirm?'Підтвердити звірку':'Звірити звіт')}</button>
    {confirm&&<button className="ym-link" onClick={()=>check(false)}>{ui('Скасувати')}</button>}
  </div>
}

export function CardLabel({id}:{id:string}){
  const q=useLoad<RecordData<{category:string}>>(path+'?card='+encodeURIComponent(id))
  const action=useAction(q.retry)
  return <div><State query={q}/>{q.data&&<form key={q.data.revision} className="ym-form" data-card-label
    onSubmit={e=>{
      e.preventDefault()
      const category=new FormData(e.currentTarget).get('category')
      void action.run(()=>send(path,{kind:'card',id,revision:q.data!.revision,data:{category}}),ui('Збережено'))
    }}>
    <label>{ui('Категорія')} · bOS<select name="category" defaultValue={q.data.data.category}>
      <option value="other">{ui('Інше')}</option><option value="media">{ui('Реклама')}</option>
      <option value="software">{ui('Підписки')}</option><option value="operations">{ui('Операційні витрати')}</option>
    </select></label>
    <button className="ym-btn" disabled={action.busy}>{ui('Зберегти')}</button>{action.feedback}
  </form>}</div>
}

function Reports(){
  const q=useLoad<Catalog>(path)
  const [record,edit]=useState<Report>()
  const action=useAction(q.retry)
  useDraftGuard(!!record)
  const day=financeDay(Date.now())
  const catalog=q.data
  return <section className="atr-reports ym-card ym-stack">
    <h3>{ui('Внутрішні звіти про рекламу')}</h3>
    <small>{ui('Зміни зберігаються у bOS без публікації й руху коштів.')}</small>
    <State query={q}/>{action.feedback}
    {catalog&&(record?<ReportEditor key={record.id} initial={record.data} sources={catalog.sources} funding={catalog.funding}
      topups={[]} editing={false} busy={action.busy} close={()=>edit(undefined)} saveLabel={ui('Зберегти')}
      onSave={data=>void action.run(async()=>{
        await send(path,{...record,kind:'report',data})
        edit(undefined)
      },ui('Збережено'))}/>:<>
      <button className="ym-btn" data-report-new onClick={()=>edit({id:crypto.randomUUID(),revision:0,data:{
        from:day,to:day,timeZone:financeTimeZone,fundingId:catalog.funding[0].id,topupDay:day,
        topupMinor:0,feeMinor:0,setupMinor:0,lines:[],
      }})}>{ui('Новий звіт')}</button>
      {catalog.rows.map(row=><button key={row.id} className="ym-btn" data-report-edit onClick={()=>edit(row)}>
        <bdi>{row.data.from} — {row.data.to} · USD {(row.data.topupMinor/100).toFixed(2)}</bdi> · {ui('Редагувати')}
      </button>)}
    </>)}
  </section>
}

export function FinanceWork({section,overview}:{section:string;overview:React.ReactNode}){
  const [summary,show]=useState(false)
  if(section==='reports')return <div className="ym-stack"><Reports/>{overview}</div>
  if(section!=='ledger'&&section!=='payables')return overview
  const item=section==='payables'&&new URLSearchParams(location.search).has('item')
  return <div className="ym-stack">
    {!item&&<div className="ym-row"><button type="button" className="ym-btn" data-finance-mode onClick={()=>show(!summary)}>
      {ui(summary?'Робочі форми':'Огляди')}</button></div>}
    {summary&&!item?overview:section==='ledger'?<Ledger delegated/>:<Payables finance delegated/>}
  </div>
}
