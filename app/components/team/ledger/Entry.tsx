import {useRef,useState,type FormEvent} from 'react'
import {ArrowRight,Check,ShieldCheck} from 'lucide-react'
import {Modal,send,uid} from '../tools'
import {type Props,type Draft,type ImportRow,type Label,decimal,kinds,endpoint,parseMoney,name} from './model'

function message(e:unknown,w:Label){
  const code=(e as {code?:string})?.code??''
  return ({
    duplicate_reference:w('Номер уже використано. Звірте з журналом.','Номер уже использован. Проверьте журнал.','Reference already posted. Check the journal.','המספר כבר נרשם. בדקו ביומן.'),
    pending_date:w('Спочатку погодьте або відхиліть зміну дати.','Сначала подтвердите или отклоните перенос.','Review the proposed date first.','ראשית יש לאשר או לדחות את השינוי.'),
    period_closed:w('Період закритий або на перевірці.','Период закрыт или на проверке.','Period closed or under review.','התקופה סגורה או בבדיקה.'),
    insufficient_balance:w('Недостатній залишок на дату проводки.','Недостаточно средств на дату записи.','Insufficient balance on the posting date.','יתרה לא מספקת בתאריך התנועה.'),
    over_budget:w('Буде перевищено ліміт цього центру.','Будет превышен лимит центра.','This exceeds the cost centre limit.','חריגה מהמגבלה של מרכז העלות.'),
    over_settlement:w('Сума перевищує вільний залишок рахунку.','Сумма больше остатка счёта.','Amount exceeds the unreserved balance.','הסכום חורג מהיתרה הפנויה.'),
    statement_mismatch:w('Сума або дата не збігаються з випискою.','Сумма или дата расходятся с выпиской.','The amount or date differs from the statement.','הסכום או התאריך אינם תואמים לדף החשבון.'),
    statement_conflict:w('Уже імпортовано з іншими даними.','Импортировано с другими данными.','Imported with different values.','כבר יובא עם נתונים שונים.'),
    invalid_reference:w('Перевірте текст. Не додавайте паролі чи ключі.','Проверьте текст. Не добавляйте пароли и ключи.','Check the text. Leave out passwords and keys.','בדקו את הטקסט והשמיטו סיסמאות ומפתחות.'),
    invalid_csv:w('Перевірте заголовки, суми та роздільник CSV.','Проверьте заголовки, суммы и разделитель CSV.','Check the CSV headers, amounts and separator.','בדקו כותרות, סכומים ומפרידים בקובץ.'),
  } as Record<string,string>)[code]??w('Операцію не записано. Перевірте суму, дату й актуальний стан.','Операция не записана. Проверьте сумму, дату и статус.','Not recorded. Check amount, dates and current status.','התנועה לא נרשמה. בדקו סכום, תאריך ומצב עדכני.')
}
// Accept a small, documented projection of the statement only. Other columns,
// attachments and the original bank file never enter the workspace database.
function parseSheet(raw:string,c:string){
  const fail=()=>{throw {code:'invalid_csv'}}
  const [header,...lines]=raw.trim().split(/\r?\n/)
  if(!header||!lines.length||lines.length>300||!['date,bank_id,amount,reference','date;bank_id;amount;reference'].includes(header))return fail()
  const split=header.includes(';')?';':','
  return lines.map((s):ImportRow=>{
    const [day,bankId,v,ref,...rest]=s.split(split).map(x=>x.trim().replace(/^"(.*)"$/,'$1'))
    if(rest.length||!ref||!bankId||!v||!/^\d{4}-\d{2}-\d{2}$/.test(day))return fail()
    const delta=parseMoney(v.replace(/^[+-]/,''),c)*(v.startsWith('-')?-1:1)
    if(!delta)return fail()
    return {day,bankId,delta,ref}
  })
}
export function Entry({d,t,f,date,draft,close,done}:Props&{draft:Draft;close:()=>void;done:()=>void}){
  const {kind:k,document:r,budget,movement:m,bank}=draft,c=d.currency
  const [busy,lock]=useState(false),[issue,error]=useState(''),[confirm,review]=useState<Record<string,unknown>>()
  const previous=useRef<{hash:string;id:string}|null>(null)
  const [node,setNode]=useState(budget?.node??d.nodes[0]?.id??'core'),[source,setSource]=useState('')
  const [gross,give]=useState(k==='receipt'||k==='settle'?decimal(r!.remaining,c):budget?.limit!=null?decimal(budget.limit,c):''),[rate,setRate]=useState('10')
  const [rows,load]=useState<ImportRow[]>([])
  const policy=k==='limit',isOrder=['approve','decline','cancel','reschedule'].includes(k),isAd=k==='topup',isCsv=k==='import'
  const scope=['invoice','topup','bill','payroll','results'].includes(k)
  const needsAccount=['topup','transfer','settle','receipt','import'].includes(k)
  const sum=['account','invoice','receipt','topup','transfer','settle','spend','payroll','bill','limit'].includes(k)
  const withPeer=['account','invoice','bill','payroll','topup'].includes(k)
  const due=['invoice','bill','payroll','topup','transfer','settle','reschedule'].includes(k)
  const choices=d.sources.filter(x=>x.node===node)
  const project=choices.find(s=>s.id===source)?.projectId
  const buyers=d.buyers.filter(b=>project&&b.sources.includes(source))
  const amount=parseMoney(gross,c),bps=parseMoney(rate,'USD')
  const net=Math.round(amount*10000/(10000+bps))
  const labels=kinds(t)
  const fields=(form:FormData)=>{
    const get=(s:string)=>String(form.get(s)??'').trim()
    const result:Record<string,unknown>={action:k,currency:c,day:get('day'),note:get('note')}
    if(!isOrder&&!isCsv)result.ref=get('ref')
    if(r)result.target=r.id
    if(withPeer)result.peer=get('peer')
    if(scope||k==='account'||policy)result.node=node
    if(scope){
      if(source)result.source=source
      if(get('buyer'))result.buyer=get('buyer')
      if(get('geo'))result.geo=get('geo').toUpperCase()
    }
    if(policy)Object.assign(result,{due:get('month')+'-01',version:budget?.version??null})
    if(isAd)result.bps=bps
    if(k==='transfer')result.counter=get('counter')
    if(needsAccount)result.account=get('account')
    if(k==='payroll')result.bonus=parseMoney(get('bonus')||'0',c)
    if(k==='results')result.qty=Number(get('qty'))
    if(sum)result.amount=amount
    if(due)result.due=get('due')
    if(isCsv)result.rows=rows
    if(m){
      const delta=parseMoney(get('check').replace(/^[+-]/,''),c)*(get('check').startsWith('-')?-1:1)
      if(delta!==m.delta)throw {code:'statement_mismatch'}
      Object.assign(result,{account:m.account,target:m.id,delta})
    }
    if(Object.values(result).some(v=>typeof v==='number'&&!Number.isSafeInteger(v))||isAd&&bps>10000||
      (sum&&!amount&&!['limit','account'].includes(k))||isCsv&&!rows.length)throw {code:'invalid_amount'}
    return result
  }
  const run=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault()
    if(busy)return
    error('')
    try{
      if(!confirm){review(fields(new FormData(event.currentTarget)));return}
      lock(true)
      const hash=JSON.stringify(confirm)
      if(previous.current?.hash!==hash)previous.current={hash,id:uid()}
      await send(endpoint,{...confirm,requestId:previous.current.id})
      done()
    }catch(e){error(message(e,t));review(undefined)}
    finally{lock(false)}
  }
  const bankLabel=t('Рахунок','Счёт','Account','חשבון')
  const options=d.accounts.map(a=><option value={a.id} key={a.id}>{a.name} · {f(a.balance)}</option>)
  const effective=confirm?Number(confirm.amount??(k==='credit'&&r?r.amount-r.fee:r?.amount??m?.delta??0))+Number(confirm.bonus??0):0
  return <Modal title={labels[k]+' · '+c} onClose={close} busy={busy}>
    <form className="bosfin-entry" onSubmit={run} autoComplete="off">
      {r&&<div className="bosfin-context"><bdi>{r.ref} · {r.peer}</bdi>
        <strong dir="ltr">{f(r.remaining??r.amount)} {c}</strong>
        {'note' in r&&r.note&&<span dir="auto">{r.note}</span>}
        {'previousDue' in r&&r.previousDue&&r.kind==='topup'&&<small>{r.previousRef} · {date(r.previousDue)} → {date(r.due)}</small>}
        {k==='reschedule'&&<small>{date(r.due)} · {t('До погодження іншою людиною діє попередня дата.','До согласования другим человеком действует прежняя дата.','The current date stands until a second person approves.','המועד הקודם יישאר בתוקף עד לאישור של אדם נוסף.')}</small>}
        {'available' in r&&k==='spend'&&<small>{t('Доступно','Доступно','Available','זמין')} · {f(r.available)}</small>}
        {'account' in r&&r.account&&<small>{name(d.accounts,r.account)} {r.counter?' → '+name(d.accounts,r.counter):''}</small>}
        {r.kind==='topup'&&<small>{t('Реклама + комісія','Реклама и комиссия','Media plus fee','פרסום ועמלה')} · {f(r.amount-r.fee)} + {f(r.fee)}</small>}
      </div>}
      {m&&<div className="bosfin-context"><bdi>{m.ref} · {name(d.accounts,m.account)}</bdi><strong dir="ltr">{f(m.delta)} {c}</strong></div>}
      <fieldset disabled={busy||!!confirm} className="bosfin-fields">
        {(scope||k==='account'||policy)&&<label>{t('Центр відповідальності','Центр ответственности','Cost centre','מרכז אחריות')}
          <select name="node" value={node} onChange={e=>{setNode(e.target.value);setSource('')}} required disabled={policy&&!!budget}>
            {d.nodes.map(n=><option key={n.id} value={n.id}>{n.title}</option>)}
          </select></label>}
        {withPeer&&<label>{k==='account'?t('Назва рахунку','Название счёта','Account name','שם החשבון'):
          k==='payroll'?t('Співробітник','Сотрудник','Employee','עובד'):t('Контрагент','Контрагент','Counterparty','צד נגדי')}
          <input name="peer" maxLength={100} required dir="auto"/></label>}
        {scope&&<><label>{t('Проєкт і джерело','Проект и источник','Project and source','פרויקט ומקור')}
          <select name="source" required={isAd||k==='results'} value={source} onChange={e=>setSource(e.target.value)}>
            <option value="">—</option>{choices.map(s=><option value={s.id} key={s.id}>{s.project} · {s.name}</option>)}
          </select></label>
          <label>GEO<input name="geo" placeholder="ID" dir="ltr" maxLength={2} pattern="[a-zA-Z]{2}"/></label>
          {buyers.length>0&&<label>{t('Баєр','Байер','Buyer','קניין מדיה')}<select name="buyer" key={source}><option value="">—</option>{buyers.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}</>}
        {needsAccount&&<label>{bankLabel}<select name="account" required>{options}</select></label>}
        {k==='transfer'&&<label>{t('На рахунок','На счёт','To account','לחשבון')}<select name="counter" required defaultValue={d.accounts[1]?.id}>{options}</select></label>}
        {policy&&<label>{t('Місяць','Месяц','Month','חודש')}<input type="month" name="month" value={budget?.month??d.month} readOnly/></label>}
        {sum&&<label>{k==='payroll'?t('Ставка','Ставка','Base pay','שכר בסיס'):isAd?t('Сума з комісією','Сумма с комиссией','Gross payment','סכום כולל'):
          k==='account'?t('Початковий залишок','Начальный остаток','Opening balance','יתרת פתיחה'):t('Сума','Сумма','Amount','סכום')} · {c}
          <input dir="ltr" name="amount" placeholder="0.00" inputMode="decimal" maxLength={20} required value={gross} onChange={e=>give(e.target.value)}/></label>}
        {k==='payroll'&&<label>{t('Бонус','Бонус','Bonus','בונוס')}<input dir="ltr" name="bonus" inputMode="decimal" placeholder="0.00" maxLength={20}/></label>}
        {isAd&&<label>{t('Комісія від бюджету','Комиссия от бюджета','Fee on net budget','עמלה על תקציב נטו')} %
          <input dir="ltr" name="rate" value={rate} onChange={e=>setRate(e.target.value)} inputMode="decimal" required maxLength={6}/></label>}
        {isAd&&Number.isSafeInteger(net)&&bps<=10000&&<div className="bosfin-context bosfin-full">
          <span>{t('Бюджет','Бюджет','Budget','תקציב')} · {f(net)}</span><span>{t('Комісія','Комиссия','Fee','עמלה')} · {f(amount-net)}</span></div>}
        {k==='results'&&<label>FTD<input dir="ltr" name="qty" type="number" min={1} max={10000000} required/></label>}
        {m&&<label>{t('Сума з виписки зі знаком','Сумма из выписки со знаком','Signed statement amount','סכום בדף החשבון כולל הסימן')}
          <input dir="ltr" required name="check" defaultValue={bank?decimal(bank.delta,c):''}/></label>}
        <label>{t('Дата запису','Дата записи','Posting date','תאריך רישום')} · UTC
          <input type="date" name="day" defaultValue={bank?.day??d.now} readOnly={k==='reschedule'} required min={m?.day??r?.day??'2000-01-01'} max={d.now}/></label>
        {due&&<label>{t('Дата оплати за планом','Дата оплаты по плану','Due date','מועד תשלום')}
          <input name="due" type="date" min={k==='reschedule'?d.now:undefined} defaultValue={draft.due??d.now} required/></label>}
        {!isOrder&&!isCsv&&<label className="bosfin-full">{m?t('ID операції у виписці','ID операции в выписке','Bank transaction ID','מזהה בבנק'):
          t('Унікальний номер документа або операції','Уникальный номер документа или операции','Unique document or transaction reference','מספר מסמך או פעולה ייחודי')}
          <input name="ref" dir="auto" maxLength={120} defaultValue={bank?.bankId} required/></label>}
        {isCsv&&<div className="bosfin-full"><label>CSV · {rows.length} / 300
          <input type="file" required accept=".csv,text/csv" onChange={async e=>{
            const file=e.target.files?.[0];load([]);error('')
            try{if(!file||file.size>100000)throw {code:'invalid_csv'}
              load(parseSheet(await file.text(),c))
            }catch(reason){error(message(reason,t))}
          }}/></label>
          <pre dir="ltr">date,bank_id,amount,reference{'\n'}{d.now},DEMO-01,-100.00,TEST</pre>
          <small>{t('Лише ці чотири колонки. До 100 КБ.','Только эти четыре столбца. До 100 КБ.','These four columns only. Up to 100 KB.','ארבע עמודות אלו בלבד. עד 100 ק״ב.')}</small></div>}
        <label className="bosfin-full">{t('Примітка','Примечание','Note','הערה')}
          <input dir="auto" name="note" maxLength={280} required={k==='decline'||k==='cancel'||k==='reschedule'}/></label>
      </fieldset>
      <p className="bosfin-note"><ShieldCheck/>{t('Цей запис змінює облік у bOS. Переказ коштів здійснюється окремо.','Запись меняет учёт в bOS. Перевод средств выполняется отдельно.','This updates the bOS ledger. Money transfers happen separately.','הרישום מעדכן את הספרים בלבד. העברת כסף מתבצעת בנפרד.')}</p>
      {confirm&&<strong className="bosfin-check" role="status">{labels[k]} · {k==='results'?String(confirm.qty)+' FTD':isCsv?String(rows.length):f(effective)+' '+c}{k==='reschedule'&&' · '+date(String(confirm.due))}</strong>}
      {issue&&<p className="ym-warning" role="alert">{issue}</p>}
      <div className="bosfin-actions">
        {confirm&&<button type="button" className="ym-btn" disabled={busy} onClick={()=>review(undefined)}>{t('Змінити','Изменить','Edit','עריכה')}</button>}
        <button type="submit" disabled={busy} className="ym-btn ym-primary" data-bf={confirm?'confirm':'review'}>
          {confirm?t('Підтвердити запис','Подтвердить запись','Confirm entry','אישור רישום'):t('Перевірити','Проверить','Review','בדיקה')}{confirm?<Check size={16}/>:<ArrowRight size={16}/>}</button>
      </div>
    </form>
  </Modal>
}
