'use client'
import {useEffect,useState} from 'react'
import {CheckCircle2} from 'lucide-react'
import {ukText} from '../i18n/uk'
import {useI18n} from '../i18n'
import {jsonBody} from '../api'
import {amountToMinor} from '../../lib/sales-amounts'
import {date} from './ui'
import type {Api} from './types'

type View={
  state:'sold'|'ready'|'credit'|'appointment'|'cancelled'|'future'
  startsAt?:string|null;bookedBy?:string|null;bookedAt?:string|null;customerNumber?:number
  soldAt?:string|null;reportedBy?:string|null;leadRevision:number;resultRevision:number
  admin?:{managers:{id:string;name:string}[];totalMinor:number|null;finalPriceMinor:number|null
    payment:string|null;partsMinor:number|null;workReport:string|null;delivery:string|null}
}
type Props={
  apiClient:Api;url:string;admin:boolean;locked:boolean;onBusy:(busy:boolean)=>void
  resultRevision:number;leadRevision:number;onSaved:()=>void
}
const usd=(cents:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100)
export function SoldControl(props:Props){
  const [retry,refresh]=useState(0)
  return <Sale key={JSON.stringify([props.url,props.admin,props.resultRevision,props.leadRevision,retry])} {...props} reload={()=>refresh(n=>n+1)}/>
}
function Sale({apiClient,url,admin,locked,onBusy,onSaved,reload}:Props&{reload:()=>void}){
  const {locale}=useI18n(),t=(en:string,ru:string,he:string)=>locale==='uk'?ukText(ru):locale==='en'?en:locale==='ru'?ru:he
  const [record,set]=useState<View>(),[busy,setBusy]=useState(false)
  const [managerId,choose]=useState(''),[amount,write]=useState(''),[complete,check]=useState(false)
  const [error,warn]=useState('')
  const unavailable=t('Check the latest job details before retrying.','Обновите данные по заказу и проверьте ещё раз.','רעננו את פרטי העבודה לפני ניסיון נוסף.')
  useEffect(()=>{
    const c=new AbortController()
    apiClient<View>(url,{signal:c.signal}).then(r=>{if(!c.signal.aborted)set(r)})
      .catch(()=>{if(!c.signal.aborted)warn(unavailable)})
    return()=>c.abort()
  },[apiClient,url,unavailable])
  const s=record?.state,privateView=admin?record?.admin:undefined
  const deliveryText:Record<string,string>={
    awaiting_total:t('Waiting for total','Ждёт сумму продажи','ממתין לסכום'),
    pending:t('Queued','В очереди','בתור'),
    retry:t('Retry scheduled','Ожидает повторной отправки','ממתין לניסיון נוסף'),
    check_pixel:t('Check the pixel connection','Проверьте подключение пикселя','בדקו את חיבור הפיקסל'),
    sent:t('Accepted by Meta','Meta приняла событие','האירוע התקבל ב-Meta'),
    failed:t('Delivery failed','Ошибка доставки','השליחה נכשלה'),
    cancelled:t('Cancelled','Отменено','בוטל'),
    expired:t('The reporting window has closed','Истёк срок передачи покупки','חלון הדיווח נסגר'),
  }
  const credit=s==='credit'||(s==='future'&&!record?.bookedBy)
  const pricing=!!record?.soldAt&&privateView?.totalMinor===null
  const action=credit?'credit':pricing?'price':'close'
  const blocked=busy||locked
  async function save(){
    if(!record||blocked)return
    let totalMinor
    try{
      totalMinor=admin&&!credit?amountToMinor(amount):null
      if(totalMinor===0||pricing&&!totalMinor)throw Error()
    }catch{warn(t('Enter a positive amount in USD.','Введите сумму больше нуля в USD.','הזינו סכום חיובי בדולרים.'));return}
    if(credit&&(!managerId||!window.confirm(t('Confirm this manager booked the appointment? This credit will be locked.',
      'Подтверждаете, что этот менеджер назначил встречу? Изменить автора позже будет нельзя.',
      'לאשר את קביעת הפגישה על ידי המנהל? השיוך יינעל.'))))return
    if(action==='close'&&!complete)return
    warn('');setBusy(true);onBusy(true)
    try{
      await apiClient(url,{method:'POST',...jsonBody({action,leadRevision:record.leadRevision,resultRevision:record.resultRevision,
        ...(credit?{managerId}:action==='close'?{completed:true}:{}),...(totalMinor?{totalMinor}:{})})})
      reload();onSaved()
    }catch{warn(unavailable)}
    finally{setBusy(false);onBusy(false)}
  }
  return <section className="ym-sold-panel" aria-label="Sold" aria-busy={busy}>
    <header><CheckCircle2 size={19}/> <b>{s==='sold'?'Sold':t('Complete sale','Закрытие продажи','סגירת מכירה')}</b>
      {record?.customerNumber&&<bdi dir="ltr">#{record.customerNumber}</bdi>}</header>
    {error&&<p role="alert">{error} <button type="button" className="lr-secondary" disabled={busy} onClick={reload}>{t('Refresh','Обновить','רענון')}</button></p>}
    {record&&<>
      {record.bookedBy&&<p>{t('Appointment booked by','Встречу назначил','תיאום פגישה')} <strong>{record.bookedBy}</strong>
        {record.bookedAt&&<> · {date(record.bookedAt)}</>}</p>}
      {s==='sold'&&record.soldAt&&<p>{t('Reported by','Продажу отметил','הדיווח מאת')} <strong>{record.reportedBy}</strong> · {date(record.soldAt)}</p>}
      {s==='sold'&&privateView?.totalMinor!=null&&<>
        <p><strong>{usd(privateView.totalMinor)}</strong> {privateView.payment}
          {privateView.partsMinor!=null&&<> · {t('Parts','Запчасти','חלקים')} {usd(privateView.partsMinor)}</>}</p>
        {privateView.workReport&&<p dir="auto">{privateView.workReport}</p>}
      </>}
      {s==='sold'&&record.soldAt&&privateView&&<p>Meta Purchase · {privateView.delivery?
        deliveryText[privateView.delivery]??privateView.delivery:
        t('No eligible landing attribution','Нет подходящей привязки к лендингу','אין שיוך מתאים לדף נחיתה')}
        {privateView.delivery&&['pending','retry','check_pixel'].includes(privateView.delivery)&&
          <button type="button" className="lr-secondary" disabled={blocked||!!amount} onClick={reload}>
            {t('Check delivery','Проверить отправку','בדיקת סטטוס')}</button>}</p>}
      {s==='future'&&<small>{t('This visit is still scheduled for the future.','Дата встречи ещё не наступила.','הפגישה טרם התקיימה.')}</small>}
      {(s==='appointment'||s==='cancelled')&&<small>{t('Save the appointment first. Close the sale only after the work is done.',
        'Сначала сохраните встречу. Закрывайте продажу после выполнения работ.','שמרו את הפגישה תחילה. סגרו את המכירה רק בסיום העבודה.')}</small>}
      {credit&&<>{privateView?.managers.length?<div className="ym-sold-action">
        <label>{t('Confirm the original booking manager','Кто назначил встречу','מי תיאם את הפגישה')}
          <select value={managerId} onChange={e=>choose(e.target.value)} disabled={blocked}>
            <option value="">{t('Choose manager','Выберите менеджера','בחירת מנהל')}</option>
            {privateView.managers.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
          </select></label>
        <button type="button" className="lr-secondary" onClick={()=>void save()} disabled={blocked||!managerId}>{t('Confirm manager','Подтвердить автора','אישור מנהל')}</button>
      </div>:<small>{t('An administrator must confirm who booked this appointment.','Администратору нужно подтвердить, кто назначил встречу.','מנהל מערכת צריך לאשר מי תיאם את הפגישה.')}</small>}</>}
      {(s==='ready'||pricing)&&<>
        {s==='ready'&&<label className="ym-complete"><input type="checkbox" checked={complete} disabled={blocked} onChange={e=>check(e.currentTarget.checked)}/>
          {t('The appointment took place and the work is complete.','Встреча состоялась, работы выполнены.','הפגישה התקיימה והעבודה הושלמה.')}</label>}
        <div className="ym-sold-action">
          {privateView&&(privateView.finalPriceMinor!=null?<strong>{usd(privateView.finalPriceMinor)}</strong>:<label>{pricing?
            t('Add sale total, USD','Добавить сумму продажи, USD','סכום מכירה בדולרים'):
            t('Total, USD (optional)','Сумма, USD (необязательно)','סכום בדולרים (אופציונלי)')}
            <input dir="ltr" inputMode="decimal" autoComplete="off" disabled={blocked} maxLength={14} value={amount} onChange={e=>write(e.target.value)} placeholder="0.00"/></label>)}
          <button type="button" className="lr-primary" disabled={blocked||(pricing?!amount.trim():!complete)} onClick={()=>void save()}>
            {pricing?t('Add total','Сохранить сумму','שמירת סכום'):t('Mark as Sold','Отметить Sold','סימון Sold')}</button>
        </div>
        {locked&&!busy&&<small>{t('Save your changes first.','Сначала сохраните изменения.','שמרו שינויים תחילה.')}</small>}
      </>}
    </>}
  </section>
}
