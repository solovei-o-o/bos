import {useState,type FormEvent} from 'react'
import {Check,CornerUpLeft,FileCheck2,LockKeyhole,Plus,ShieldCheck,Trash2,Undo2} from 'lucide-react'
import {accounts} from '../../../lib/enterprise/chart'
import type {Monthly} from '../../../lib/payables'
import {Btn,Currency,Icon,Pick,Sheet,Tag,useApp,useRemote} from './shared'
import {clean,labelFor,month,newRef,parseMoney,printer,today,type Journal,type Period,type Posting} from './model'

export function accountName(code:string,locale:string){
  const entry=accounts.find(a=>a[0]===code)
  return entry?entry[1]+' · '+entry[locale==='uk'?4:5]:code
}
const manual=accounts.filter(a=>a[3])
export type DraftLine={code:string;debit:string;credit:string}
export const emptyLines=():DraftLine[]=>[{code:'adjustment',debit:'',credit:''},{code:'provisions',debit:'',credit:''}]
export function checkLines(lines:DraftLine[],currency:string){
  const entries:Posting[]=lines.map(i=>({code:i.code,debit:parseMoney(i.debit||'0',currency),credit:parseMoney(i.credit||'0',currency)}))
  const debit=entries.reduce((n,l)=>n+l.debit,0),credit=entries.reduce((n,l)=>n+l.credit,0)
  return {entries,debit,credit,ok:debit>0&&debit<=100000000000&&debit===credit&&entries.length>1&&entries.every(l=>(l.debit>0)!==(l.credit>0))
    &&new Set(entries.map(l=>l.code)).size===lines.length}
}
export function Lines({currency,lines,change}:{currency:string;lines:DraftLine[];change:(v:DraftLine[])=>void}){
  const {t,locale}=useApp()
  const labels=[t('Рахунок','Счёт','Account','חשבון'),t('Дебет','Дебет','Debit','חובה'),t('Кредит','Кредит','Credit','זכות')]
  const {debit,credit,ok}=checkLines(lines,currency)
  const fmt=printer(locale,currency)
  function edit(i:number,attrs:Partial<DraftLine>){change(lines.map((l,n)=>n===i?{...l,...attrs}:l))}
  return <div className="ep-entries">
    <div>{labels.map(label=><span key={label}>{label}</span>)}</div>
    {lines.map((l,i)=><div key={i}>
      <select aria-label={labels[0]+' '+(i+1)} value={l.code} onChange={e=>edit(i,{code:e.target.value})}>
        {manual.map(([code])=><option key={code} value={code} disabled={lines.some((row,j)=>row.code===code&&j!==i)}>
          {accountName(code,locale)}</option>)}
      </select>
      {(['debit','credit'] as const).map((field,k)=><input key={field} dir="ltr" aria-label={labels[k+1]+' '+(i+1)} type="text"
        inputMode="decimal" maxLength={14} placeholder="0.00" value={l[field]} aria-invalid={!!l[field]&&!(parseMoney(l[field],currency)>0)}
        onChange={e=>edit(i,{[field]:e.target.value,[k?'debit':'credit']:''})}/>)}
      <Icon title={t('Вилучити рядок','Убрать строку','Remove line','הסרת שורה')} quiet disabled={lines.length===2}
        onClick={()=>change(lines.filter((_,idx)=>idx!==i))}><Trash2 size={14}/></Icon>
    </div>)}
    <div><Btn quiet disabled={lines.length>=manual.length} onClick={()=>{
      const fresh=manual.find(([code])=>!lines.some(r=>r.code===code))
      if(fresh)change([...lines,{code:fresh[0],debit:'',credit:''}])
    }}><Plus size={14}/>{t('Рядок','Строка','Line','שורה')}</Btn>
    <bdi>{Number.isFinite(debit)?fmt(debit):'—'}</bdi><bdi>{Number.isFinite(credit)?fmt(credit):'—'}</bdi>
    {ok&&<Check size={16}/>}</div>
    {!ok&&<small>{t('По одному значенню в рядку. Підсумки обох сторін мають збігатися.','Одно значение в строке. Итоги должны совпадать.',
      'One amount per row. Both totals must match.','סכום אחד בכל שורה. שני הסכומים חייבים להיות שווים.')}</small>}
  </div>
}
export function PeriodControl({period:p}:{period:Period}){
  const {t,busy,post,home,clear}=useApp()
  const [dialog,open]=useState(false),[reason,set]=useState('')
  const endpoint='/api/bos/period'
  const {data,error}=useRemote<Monthly>(dialog?endpoint+'?month='+p.month:'')
  const actions={
    lock:t('Передати на закриття','Передать на закрытие','Request close','בקשת סגירה'),
    reopen:t('Запросити відкриття','Запросить открытие','Request reopening','בקשת פתיחה'),
    endorse:p.status==='checking'?t('Підтвердити закриття','Подтвердить закрытие','Confirm close','אישור סגירה'):t('Підтвердити відкриття','Подтвердить открытие','Confirm reopening','אישור פתיחה'),
    decline:t('Відхилити','Отклонить','Decline','דחייה')
  }
  const holds:Record<string,string>={
    draft:t('Чернетки на перевірці','Черновики','Pending journals','טיוטות ממתינות'),
    pending_order:t('Платежі на розгляді','Платежи на рассмотрении','Pending orders','תשלומים בהמתנה'),
    unbalanced:t('Незбалансовані записи','Нарушен баланс','Imbalance','חוסר איזון'),
    ap:t('Платежі на звірці','Сверка платежей','Unverified payments','תשלומים לא מאומתים')
  }
  const action=p.status==='open'?'lock':p.status==='closed'?'reopen':'endorse'
  const allowed=(action==='endorse'?p.canEndorse&&home.canReview:(!home.limits||home.limits.ledger===2)&&home.duties.includes('prepare')&&!p.blockedBy)&&p.month<=month()
  async function send(key:keyof typeof actions){
    if(!data||data.revision!==p.revision)return
    if(await post({action:key,month:p.month,revision:data.revision,hash:data.hash,reason:clean(reason)},
      t('Статус періоду змінено','Статус периода изменён','Period updated','התקופה עודכנה'),endpoint)){
      open(false);set('')
    }
  }
  const wait=p.status==='checking'||p.status==='reopening'
  return <div className="ep-period">
    <div className="ep-between"><div className="ep-row"><LockKeyhole size={15}/><bdi>{p.month}</bdi>
      <Tag value={p.status} label={p.status==='reopening'?t('На відкритті','На открытии','Reopening','פתיחה מחדש'):undefined}/></div>
      {allowed&&<Btn onClick={()=>{clear();open(true)}} disabled={busy||action==='lock'&&!!p.holds.length}>{actions[action]}</Btn>}</div>
    {p.holds.length>0&&<div className="ep-row">{p.holds.map(h=><span key={h.reason}>{holds[h.reason]??h.reason} · {h.n}</span>)}</div>}
    {p.blockedBy&&<p>{t('Спершу відкрийте пізніший період','Сначала откройте следующий период','Reopen the later period first','פתחו תחילה תקופה מאוחרת')} · {p.blockedBy}</p>}
    {wait&&!p.canEndorse&&<p>{t('Потрібне підтвердження іншої людини.','Нужно подтверждение другого человека.','Waiting for another reviewer.','ממתין לאישור אדם אחר.')}</p>}
    {dialog&&<Sheet title={actions[action]+' · '+p.month} close={()=>open(false)} dirty={!!reason}>
      <div className="ep-stack">
        <p>{t('Зміна стосується всіх валют та підрозділів і періодів до цієї дати включно.',
          'Действие затрагивает все валюты, подразделения и периоды по эту дату включительно.',
          'This changes the lock for every currency and unit through this month.','השינוי חל על כל המטבעות והיחידות עד לחודש זה.')}</p>
        {data&&<div className="ep-between"><b>{t('На звірці','На сверке','Pending checks','בבדיקה')} · {data.pending}</b><b>{data.proposedBy}</b></div>}
        {(error||data&&data.revision!==p.revision)&&<p role="alert">{t('Оновіть дані періоду','Обновите данные периода','Refresh this period','רעננו את התקופה')}</p>}
        <label>{t('Підстава','Основание','Reason','סיבה')}<input value={reason} onChange={e=>set(e.target.value)} maxLength={240}/></label>
        <div className="ep-end">{wait&&<Btn danger disabled={busy||!data?.canEndorse||!reason.trim()} onClick={()=>void send('decline')}>{actions.decline}</Btn>}
          <Btn primary disabled={busy||!data||data.revision!==p.revision||!reason.trim()||!!data?.pending&&p.status==='checking'}
           onClick={()=>void send(action)}>{actions[action]}</Btn></div>
      </div>
    </Sheet>}
  </div>
}
export function NewJournal({currency,initial,reversal,close}:{currency:string;initial:string;reversal?:Journal;close:()=>void}){
  const {t,post,busy}=useApp()
  const [day,date]=useState(month()===initial||reversal?today():initial+'-01')
  const [center,set]=useState(reversal?.dimensions.center??''),[project,select]=useState(reversal?.dimensions.project??'')
  const [ref,id]=useState(()=>newRef(reversal?'REV':'GL')),[note,write]=useState('')
  const [lines,edit]=useState(emptyLines),[dirty,mark]=useState(false)
  const verified=checkLines(lines,currency)
  async function submit(e:FormEvent){
    e.preventDefault()
    if(await post({action:'draftJournal',center,project:project||null,currency,ref:clean(ref),day,note:clean(note),
      reverses:reversal?.event??null,lines:reversal?null:verified.entries},
      t('Передано на незалежну перевірку','Передано на проверку','Submitted for independent review','נשלח לבדיקה עצמאית')))close()
  }
  return <Sheet title={(reversal?t('Сторно','Сторно','Reversal','ביטול'):t('Нова проводка','Новая проводка','New journal','פקודת יומן חדשה'))+' · '+currency}
    wide close={close} dirty={dirty}>
    <form className="ep-stack" onSubmit={submit} onChange={()=>mark(true)}>
      <div className="ep-two"><label>{t('Номер документа','Номер документа','Document reference','מספר מסמך')}<input required maxLength={100}
        value={ref} dir="auto" onChange={e=>id(e.target.value)}/></label>
        <label>{t('Дата','Дата','Date','תאריך')}<input type="date" required min={reversal?.day} max={today()} value={day} onChange={e=>date(e.target.value)}/></label>
        <Pick kinds={['cost','profit']} value={center} label={t('Центр','Центр','Center','מרכז')} disabled={!!reversal}
          set={v=>{set(v);select('')}}/>
        <Pick kinds={['project']} value={project} label={t('Проєкт','Проект','Project','פרויקט')} disabled={!!reversal}
          set={select} parent={center} optional/></div>
      {reversal?<><h3>{reversal.ref}</h3><JournalPreview j={reversal} reverse/></>:<Lines currency={currency} lines={lines} change={edit}/>}
      <label>{t('Підстава','Основание','Reason','סיבה')}<input maxLength={240} value={note} required onChange={e=>write(e.target.value)}/></label>
      <div className="ep-end"><Btn primary type="submit" disabled={busy||!reversal&&!verified.ok||!center||!note.trim()}>
        <FileCheck2 size={16}/>{t('На перевірку','На проверку','Submit for review','שליחה לבדיקה')}</Btn></div>
    </form>
  </Sheet>
}
function JournalPreview({j,reverse=false}:{j:Journal;reverse?:boolean}){
  const {t,locale}=useApp(),fmt=printer(locale,j.currency)
  return <div className="ep-table"><table><thead><tr>
    <th>{t('Рахунок','Счёт','Account','חשבון')}</th><th>{t('Дебет','Дебет','Debit','חובה')}</th><th>{t('Кредит','Кредит','Credit','זכות')}</th>
  </tr></thead><tbody>{j.lines.map(l=><tr key={l.code}><td>{accountName(l.code,locale)}</td>
    <td>{fmt(reverse?l.credit:l.debit)}</td><td>{fmt(reverse?l.debit:l.credit)}</td>
  </tr>)}</tbody></table></div>
}
export function Review({j,close,reverse}:{j:Journal;close:()=>void;reverse:()=>void}){
  const {t,post,busy,home,view}=useApp(),[reason,set]=useState('')
  async function submit(decision:'withdraw'|'approve'|'reject'){
    const cmd={id:j.id,reason:clean(reason)}
    if(await post(decision==='withdraw'?{action:'withdrawJournal',...cmd}:{action:'reviewJournal',...cmd,decision},
      t('Статус оновлено','Состояние обновлено','Journal updated','היומן עודכן')))close()
  }
  const disabled=busy||!reason.trim()
  return <Sheet wide title={j.ref+' · '+j.currency} close={close} dirty={!!reason}>
    <div className="ep-stack">
      <div className="ep-between"><bdi>{j.day} · {labelFor(home,j.dimensions.center)}</bdi><Tag value={j.state}/></div>
      <bdi>{j.note}</bdi><JournalPreview j={j}/>
      {j.reason&&<p dir="auto">{j.reason}</p>}
      {(j.canReview||j.canWithdraw)&&<label>{t('Підстава рішення','Комментарий к решению','Decision reason','נימוק')}<input value={reason} required maxLength={240} onChange={e=>set(e.target.value)}/></label>}
      <div className="ep-end">
        {j.run&&<Btn onClick={()=>{close();view({page:'activity',run:j.run!})}}>{t('До процесу','Открыть процесс','View process','לתהליך')}</Btn>}
        {j.state==='posted'&&!j.reverses&&(!home.limits||home.limits.ledger===2)&&home.duties.includes('prepare')&&<Btn onClick={reverse}><CornerUpLeft size={15}/>{t('Сторнувати','Сторнировать','Reverse','ביטול פקודה')}</Btn>}
        {j.canWithdraw&&<Btn disabled={disabled} onClick={()=>submit('withdraw')}><Undo2 size={16}/>{t('Відкликати','Отозвать','Withdraw','משיכה')}</Btn>}
        {j.canReview&&<><Btn disabled={disabled} danger onClick={()=>submit('reject')}>{t('Відхилити','Отклонить','Reject','דחייה')}</Btn>
          <Btn primary disabled={disabled} onClick={()=>submit('approve')}><ShieldCheck size={16}/>{t('Погодити й провести','Согласовать и провести','Approve & post','אישור ורישום')}</Btn></>}
      </div>
    </div>
  </Sheet>
}
