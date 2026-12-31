'use client'
import {useState} from 'react'
import {ArrowRight,CornerDownLeft,Download,LockKeyhole,LockKeyholeOpen,ShieldCheck} from 'lucide-react'
import {caseLink,type Monthly,type Posting} from '../../../lib/payables'
import {kyivDay,money} from '../../../lib/team'
import {api} from '../../api'
import {ui} from '../../i18n/interface'
import {dateText,downloadCsv,f,Modal,openLink,Pagination,send,stamp,State,team,uid,useAction,useLoad} from '../tools'
import {say as s} from '../portrait/copy'
import {accounts,book,documentId,exact,moves,reason,states} from './copy'
const url=team+'ap-period'
const statement=(month:string,page:number)=>url+'?month='+encodeURIComponent(month)+'&page='+page
type Decision=Monthly['events'][number]['action']
export function Lines({entries,linked=false}:{entries:Posting[];linked?:boolean}){
  const labels=accounts()
  return <div className="ymap-ledger">{entries.map(v=><div key={v.id}>
    <span>{dateText(v.day,true)}{linked&&<button className="ym-link" onClick={()=>openLink(caseLink(v.request))}>{documentId(v.request)}</button>}</span>
    <span>{v.reverses&&<CornerDownLeft size={14} aria-label={s('Сторно','Сторно','Reversal','ביטול')}/>}
      {labels[v.debit]} <ArrowRight size={14}/> {labels[v.credit]}</span>
    <strong dir="ltr">{money(v.amount,v.currency)}</strong></div>)}</div>
}
async function exportRegister(d:Monthly){
  const entries:Posting[]=[]
  for(let page=1;page<=Math.ceil(d.count/60);page++){
    const part=await api<Monthly>(statement(d.month,page))
    if(part.hash!==d.hash||part.revision!==d.revision||part.count!==d.count)throw Error(s('Реєстр змінився','Реестр изменился','Register changed','הרישום השתנה'))
    entries.push(...part.entries)
  }
  if(entries.length!==d.count||new Set(entries.map(v=>v.id)).size!==d.count)throw Error(ui('Спробуйте ще раз'))
  downloadCsv('AP-'+d.month,[
    ['period','state','fingerprint','day','entry','request','revision','currency','debit','credit','amount','reverses','posted_utc'],
    ...entries.map(v=>[d.month,d.state,d.hash,v.day,v.id,v.request,v.revision,v.currency,v.debit,v.credit,exact(v.amount,v.currency),v.reverses,v.at])
  ])
}
export function Register(){
  const max=kyivDay().slice(0,7)
  const preset=new URLSearchParams(location.search).get('month')||''
  const [month,select]=useState(/^20\d\d-(?:0[1-9]|1[0-2])$/u.test(preset)&&preset<=max?preset:max),[page,go]=useState(1)
  const query=useLoad<Monthly>(month?statement(month,page):null)
  const [change,decide]=useState<{target:Monthly;action:Decision}>()
  const action=useAction()
  const d=query.data,closed=d?.state==='closed',open=d?.state==='open',pending=d?.state==='checking'||d?.state==='reopening'
  function button(key:Decision,main=true){
    if(!d)return null
    return <button type="button" data-ap-period={key} key={key} disabled={action.busy||key==='lock'&&d.pending>0} className={'ym-btn'+(main?' ym-primary':'')}
      onClick={()=>{action.clear();decide({target:d,action:key})}}>{moves()[key]}</button>
  }
  return <section className="ymap-book ym-stack">
    <div className="ym-between ym-wrap">
      <label className="ym-row"><h2>{book()}</h2><input aria-label={book()} type="month" min="2000-01" max={max} value={month}
        onChange={e=>{select(e.target.value);go(1);action.clear()}}/></label>
      {d&&!!d.count&&<button className="ym-btn" disabled={action.busy} onClick={()=>void action.run(()=>exportRegister(d))}><Download size={15}/> CSV</button>}
    </div>
    <State query={query}/>
    {!change&&action.feedback}
    {d&&<>
      <section className="ym-card ym-stack">
        <div className="ym-between ym-wrap"><h3 className="ym-row">{open?<LockKeyholeOpen size={17}/>:<LockKeyhole size={17}/>}{states()[d.state]}</h3>
          {d.lockedByLater?<small>{s('Спочатку відкрийте пізніший період.','Сначала откройте более поздний период.','Reopen the later period first.','יש לפתוח תחילה את התקופה המאוחרת יותר.')}</small>:
           <div className="ym-row ym-wrap">{closed?button('reopen',false):open?button('lock'):d.canEndorse?<>{button('decline',false)}{button('endorse')}</>:null}</div>}
        </div>
        {pending&&<p>{d.proposedBy} · {d.events[0].reason} · {s('Потрібне рішення іншого фахівця','Нужно решение другого специалиста','Awaiting independent review','בהמתנה לבדיקה עצמאית')}</p>}
        {d.pending>0&&<p className="ym-warning">{s('Очікують звірки до кінця періоду','Ждут сверки до конца периода','Payments pending verification through month end','תשלומים שטרם נבדקו עד סוף התקופה')} · {d.pending}</p>}
        {d.totals.map(n=><div key={n.code} className="ymap-amounts">
          {[[s('На початок','На начало','Opening','פתיחה'),n.opening],[s('Нараховано','Начислено','Booked','נרשם'),n.booked],
            [s('Сплачено','Оплачено','Settled','שולם'),n.settled],[s('До сплати на кінець','К оплате на конец','Closing payable','יתרה בסוף'),n.balance]].map(([k,v])=>
            <div key={k}><small>{k}</small><bdi>{money(v,n.code)}</bdi></div>)}
          <small>{s('Дебет і кредит','Дебет и кредит','Debit and credit','חובה וזכות')} · {money(n.debit,n.code)} = {money(n.credit,n.code)}</small>
        </div>)}
        <small className="ym-row"><ShieldCheck size={15}/>{s('Контрольний реєстр витрат. Банківські перекази й головна книга ведуться окремо.','Контрольный реестр расходов. Банковские переводы и главная книга ведутся отдельно.','Expense control register. Bank transfers and general ledger are separate.','רישום בקרת הוצאות. העברות בנקאיות והספר הראשי מנוהלים בנפרד.')}</small>
        <code className="ymap-hash" title={d.hash}>{d.hash}</code>
      </section>
      <section className="ym-card ym-stack">
        <h3>{s('Записи','Записи','Entries','רישומים')} · {d.count}</h3>
        {d.entries.length>0?<><small>{s('Дебет → Кредит','Дебет → Кредит','Debit → Credit','חובה ← זכות')}</small>
          <Lines entries={d.entries} linked/></>:<p>{s('У цьому місяці руху немає','В этом месяце движения нет','No movements in this month','אין תנועות בחודש זה')}</p>}
        <Pagination page={page} more={d.more} onPage={go}/>
      </section>
      {!!d.events.length&&<section className="ym-card ym-stack">
        <h3>{ui('Історія змін')}</h3>
        {d.events.map((e,i)=><div className="ymap-audit" key={d.revision-i}><small>{stamp(e.at)} · {e.by}</small><b>{moves()[e.action]}</b><p>{e.reason}</p></div>)}
      </section>}
    </>}
    {change&&<Modal title={moves()[change.action]} onClose={()=>{action.clear();decide(undefined)}} busy={action.busy}>
      <form className="ym-form" onSubmit={e=>{
        e.preventDefault()
        const {revision,hash,month}=change.target,note=f(new FormData(e.currentTarget),'reason')
        void action.run(async()=>{
          await send(url,{month,action:change.action,revision,hash,nonce:uid(),reason:note})
          decide(undefined)
        },s('Стан періоду оновлено','Состояние периода обновлено','Period updated','התקופה עודכנה'))
      }}>
        <p>{change.target.month} · {states()[change.target.state]} · {change.target.hash.slice(0,12)}</p>
        {change.action==='lock'&&<small>{s('Записи за цей і попередні місяці блокуються до рішення іншого фахівця.','Записи за этот и прошлые месяцы блокируются до решения другого специалиста.','This and earlier months will be locked pending independent review.','החודש הזה וקודמיו יינעלו עד להחלטת בודק נוסף.')}</small>}
        <label>{reason()}<textarea autoComplete="off" name="reason" maxLength={500} required/></label>
        {action.feedback}<button className="ym-btn ym-primary" disabled={action.busy}>{moves()[change.action]}</button>
      </form></Modal>}
  </section>
}
