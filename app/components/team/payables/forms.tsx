'use client'
import {useState,type ReactNode} from 'react'
import {Check,FileCheck2,ShieldCheck} from 'lucide-react'
import {currencies,kyivDay,money} from '../../../lib/team'
import {pre,type Dossier} from '../../../lib/payables'
import {ui} from '../../i18n/interface'
import {f,send,uid,useAction,useDraftGuard} from '../tools'
import {say as s,cancel} from '../portrait/copy'
import * as copy from './copy'
import {Upload} from './documents'

type Save={d:Dossier;action:string;children:ReactNode;label:string;build:(form:FormData)=>object;close?:()=>void}
function ReviewForm({d,action,children,label,build,close}:Save){
  const [dirty,mark]=useState(false)
  const task=useAction()
  useDraftGuard(dirty||task.busy)
  return <form className="ym-form ymap-form" autoComplete="off" onInput={()=>mark(true)} data-ap-form={action} onSubmit={e=>{
    e.preventDefault()
    if(e.currentTarget.querySelector('input[type=file]:disabled'))return
    const form=new FormData(e.currentTarget)
    void task.run(async()=>{
      await send(pre,{action,id:d.id,revision:d.revision,askRevision:d.askRevision,nonce:uid(),...build(form)})
      mark(false)
      close?.()
    },s('Зміни збережено','Изменения сохранены','Changes saved','השינויים נשמרו'))
  }}>
    {children}
    {task.feedback}
    <div className="ym-row ym-wrap">
      <button className="ym-btn ym-primary" type="submit" disabled={task.busy} data-ap-submit={action}><Check size={15}/>{label}</button>
      {close&&<button type="button" className="ym-btn" onClick={close} disabled={task.busy}>{cancel()}</button>}
    </div>
  </form>
}
function number(name:string,label:string,amount:string,hint:string){
  return <label>{label}<input name={name} required defaultValue={amount} placeholder={hint} inputMode="decimal" maxLength={22} dir="ltr"/></label>
}
function currency(d:Dossier,code=d.currency){
  return <label>{ui('Валюта')}<select name="currency" required defaultValue={code}>{currencies.map(c=><option key={c}>{c}</option>)}</select></label>
}
function date(name:string,label:string,value?:string,min?:string){
  return <label>{label}<input name={name} type="date" min={min||'2000-01-01'} required defaultValue={value} max={kyivDay()}/></label>
}
function text(name:string,label:string,value?:string,max=100){
  return <label>{label}<input name={name} required defaultValue={value||''} maxLength={max}/></label>
}
function check(what:string){
  return <label className="ym-checkbox"><input required type="checkbox" name="confirmed"/>{what}</label>
}
function Submit({d}:{d:Dossier}){
  const b=d.invoice,hint=copy.exact(d.amount,d.currency)
  return <ReviewForm d={d} action="submit" label={s('Перевірити й передати','Проверить и передать','Check and submit','בדיקה והגשה')}
    build={data=>({bill:{
      vendor:f(data,'vendor'),order:f(data,'order'),invoice:f(data,'invoice'),issued:f(data,'issued'),received:f(data,'received'),receipt:f(data,'receipt'),
      currency:f(data,'currency'),receivedAmount:f(data,'receivedAmount'),invoiceAmount:f(data,'invoiceAmount'),beneficiary:f(data,'beneficiary'),
      invoiceFile:f(data,'invoiceFile')||null,receiptFile:f(data,'receiptFile')||null,costCenter:f(data,'costCenter'),memo:f(data,'memo')
    }})}>
    <h3>{s('Підстава витрати','Основание расхода','Purchase authorization','אישור רכישה')}</h3>
    <div className="ymap-fields">{text('vendor',copy.supplier(),b?.vendor)}{text('order',copy.purchase(),b?.order)}
      {text('costCenter',copy.center(),b?.costCenter??ui(d.category),80)}
      {text('beneficiary',d.currency==='USDT'?s('Адреса отримувача TRON','Адрес получателя TRON','Recipient TRON address','כתובת נמען TRON'):copy.account(),b?.beneficiary,120)}</div>
    <h3>{copy.files().invoice}</h3>
    <div className="ymap-fields">{text('invoice',copy.refNo(),b?.invoice)}{date('issued',copy.issued(),b?.issued)}
      {number('invoiceAmount',copy.amount(),b?.invoiceAmount||'',hint)}{currency(d,b?.currency)}</div>
    <Upload d={d} kind="invoice" initial={b?.invoiceFile}/>
    <h3>{s('Отримані товари чи послуги','Полученные товары или услуги','Goods or services received','טובין או שירותים שהתקבלו')}</h3>
    <div className="ymap-fields">{text('receipt',copy.receipt(),b?.receipt)}{date('received',copy.received(),b?.received)}
      {number('receivedAmount',s('Вартість отриманого','Стоимость полученного','Value received','ערך שהתקבל'),b?.receivedAmount||'',hint)}</div>
    <Upload d={d} kind="receipt" initial={b?.receiptFile}/>
    <small>{s('PDF, JPG або PNG до 5 МБ. Без обох документів рахунок залишиться на уточненні.',
      'PDF, JPG или PNG до 5 МБ. Без обоих документов счёт останется на уточнении.',
      'PDF, JPG or PNG up to 5 MB. Both files are needed for approval.','PDF, JPG או PNG עד 5 MB. נדרשים שני הקבצים לאישור.')}</small>
    <label>{ui('Коментар')}<textarea name="memo" maxLength={480} defaultValue={b?.memo}/></label>
  </ReviewForm>
}
function Payment({d}:{d:Dossier}){
  const crypto=d.currency==='USDT'
  if(crypto&&!d.transactions.length)return <p className="ym-warning">{s('Серед підтверджених вихідних TRC20 немає збігу за сумою й адресою. Перевірте обіг гаманця.',
    'Среди подтверждённых исходящих TRC20 нет совпадения по сумме и адресу. Проверьте оборот кошелька.',
    'No confirmed outbound TRC20 event matches the amount and recipient. Check wallet activity.',
    'לא נמצא תשלום TRC20 יוצא תואם בסכום ובכתובת. בדקו את פעילות הארנק.')}</p>
  return <ReviewForm d={d} action="attach" label={s('Передати оплату на звірку','Передать платёж на сверку','Submit payment for review','הגשת תשלום לבדיקה')}
    build={data=>({proof:crypto?{method:'tron',transfer:f(data,'transfer')}:
      {method:'bank',beneficiary:f(data,'beneficiary'),amount:f(data,'amount'),currency:f(data,'currency'),reference:f(data,'reference'),day:f(data,'day'),file:f(data,'paymentFile')}})}>
    <h3>{s('Підтвердження здійсненої оплати','Подтверждение проведённого платежа','Evidence of completed payment','אסמכתה לתשלום שבוצע')}</h3>
    {crypto?d.transactions.map(v=><label key={v.id} className="ym-checkbox ymap-tx">
      <input type="radio" name="transfer" required value={v.id}/>
      <span><b>{money(v.amount,d.currency)} · {new Date(v.time).toISOString().slice(0,10)} UTC</b>
        <small dir="ltr">{v.sender} → {v.recipient}</small><small dir="ltr">{v.id}</small></span></label>):<>
      <div className="ymap-fields">{text('reference',copy.reference())}{text('beneficiary',copy.account(),undefined,120)}{date('day',copy.paid(),undefined,d.invoice?.booked??undefined)}
        {number('amount',copy.amount(),'',copy.exact(d.amount,d.currency))}{currency(d)}</div>
      <Upload d={d} kind="payment" required/>
    </>}
    <small>{s('Ця дія лише додає підтвердження вже здійсненої оплати.','Здесь добавляется подтверждение уже проведённого платежа.',
      'This records evidence of a payment that has already been made.','פעולה זו מתעדת תשלום שכבר בוצע.')}</small>
  </ReviewForm>
}
type Explanation='clarify'|'return'|'reverse'|'cancel'
function exceptions(){
  return {clarify:s('На уточнення','На уточнение','Request clarification','בקשת הבהרה'),
    return:s('Повернути на перевірку','Вернуть на проверку','Return for review','החזרה לבדיקה'),
    reverse:s('Сторнувати звірку','Сторнировать сверку','Reverse settlement','ביטול התאמה'),
    cancel:s('Сторнувати зобов’язання','Сторнировать обязательство','Reverse payable','ביטול התחייבות')}
}
export function ActionPanel({d}:{d:Dossier}){
  const [ask,open]=useState<Explanation>()
  const actions=exceptions()
  function option(a:Explanation){
    return <button type="button" className="ym-link" onClick={()=>open(a)}>{actions[a]}</button>
  }
  const b=d.invoice
  const decision=d.canDecide||d.canVerify
  if(!(d.canFile||decision||d.canPay||d.canReverse||d.canCancel))return null
  if(ask){
    const reverse=ask==='reverse'||ask==='cancel'
    return <section className="ym-card">
      <h3>{actions[ask]}</h3>
      <ReviewForm d={d} action={ask} label={actions[ask]} close={()=>open(undefined)}
        build={data=>({reason:f(data,'reason'),...(reverse?{day:f(data,'day')}:{})})}>
        {reverse&&<><p>{s('Додасться зворотний запис. Початковий запис залишиться в історії.','Добавится обратная запись. Исходная запись останется в истории.',
          'A reversing entry will be added. The original stays in the history.','תתווסף תנועה נגדית. הרישום המקורי יישמר.')}</p>{date('day',copy.day(),kyivDay(),d.entries.at(-1)?.day)}</>}
        <label>{copy.reason()}<textarea required name="reason" maxLength={500}/></label>
      </ReviewForm>
    </section>
  }
  return <section className="ym-card ym-stack ymap-action">
    {d.canFile&&<Submit d={d}/>}
    {decision&&b&&<>
      <h3 className="ym-row">{d.canDecide?<FileCheck2 size={16}/>:<ShieldCheck size={16}/>}{copy.stageNames()[d.stage]}</h3>
      <ReviewForm d={d} action={d.canDecide?'accept':'confirm'}
        label={d.canDecide?s('Прийняти рахунок','Принять счёт','Accept invoice','אישור חשבונית'):s('Підтвердити звірку','Подтвердить сверку','Confirm reconciliation','אישור התאמה')}
        build={data=>({confirmed:true,...(d.canDecide?{booked:f(data,'booked')}:{})})}>
        {d.canDecide&&date('booked',copy.day(),kyivDay(),[b.received,b.issued].sort().at(-1))}
        {check(d.canDecide?s('Звірено замовлення, рахунок, отримання та реквізити.','Сверены заказ, счёт, получение и реквизиты.',
          'I checked the order, invoice, receipt and payment destination.','בדקתי את ההזמנה, החשבונית, הקבלה ופרטי היעד.'):
          s('Звірено суму, валюту, отримувача та підтвердження оплати.','Сверены сумма, валюта, получатель и подтверждение оплаты.',
            'I checked the amount, currency, recipient and proof of payment.','בדקתי את הסכום, המטבע, הנמען ואסמכתת התשלום.'))}
      </ReviewForm>
      {option(d.canDecide?'clarify':'return')}
    </>}
    {d.canPay&&<Payment d={d}/>}
    {d.canCancel&&option('cancel')}
    {d.canReverse&&option('reverse')}
  </section>
}
