'use client'
import {useState} from 'react'
import {ArrowRight,CheckCheck,Clock,FileKey2,ShieldCheck} from 'lucide-react'
import {funds,type Order,type Orders,type OrderStage,type Treasury} from '../../../lib/treasury'
import type {Dossier} from '../../../lib/payables'
import {money} from '../../../lib/team'
import {say as s} from '../portrait/copy'
import {f,openLink,send,stamp,State,team,uid,useAction,useLoad} from '../tools'
import {ActionPanel} from '../payables/forms'
import {Pairing} from './pairing'
import {bandwidth,energy,Native,onMac,orderPath,Summary} from './summary'

const title=()=>s('Платіжне доручення','Платёжное поручение','Payment order','הוראת תשלום')
const walletName=()=>s('Гаманець списання','Кошелёк списания','Funding wallet','ארנק לחיוב')
const link=()=>s('Відкрити гаманці','Открыть кошельки','Open wallets','פתיחת ארנקים')
const evidence=()=>s('Звірте отримувача, суму та мережу з первинними документами.',
  'Сверьте получателя, сумму и сеть с первичными документами.',
  'Compare the recipient, amount and network against the source documents.',
  'השוו את הנמען, הסכום והרשת למסמכי המקור.')
const state=():Record<OrderStage,string>=>({
  proposed:s('На другій перевірці','На второй проверке','Awaiting independent review','ממתין לבדיקה נוספת'),
  cleared:s('Можна підписати','Можно подписать','Ready to sign','מוכן לחתימה'),
  quoted:s('Зарезервовано для підпису','Зарезервировано для подписи','Reserved for signing','שמור לחתימה'),
  dispatch:s('Перевірте відправлення','Проверьте отправку','Check submission','בדקו שידור'),
  sent:s('Передано у TRON','Передано в TRON','Submitted to TRON','שודר ל־TRON'),
  uncertain:s('Потрібна звірка з TRON','Нужна сверка с TRON','Check against TRON','נדרשת התאמה ל־TRON'),
  rejected:s('Відхилено','Отклонено','Rejected','נדחה'),
  checking:s('Повторна перевірка відсутності переказу','Повторная проверка отсутствия перевода',
    'Independent non-payment check','אימות נוסף להעדר העברה'),
  void:s('Скасовано','Отменено','Cancelled','בוטל')
})
const goWallet=()=><button className="ym-link" type="button" onClick={()=>openLink('/crm?view=wallets')}>{link()} <ArrowRight size={14}/></button>

function Propose({d,data}:{d:Dossier;data:Treasury}){
  const eligible=data.wallets.filter(w=>w.active&&w.link)
  const [wallet,select]=useState('')
  const from=eligible.find(c=>c.id===wallet)
  const action=useAction()
  return <details className="ym-card ymw-order">
    <summary>{s('Підготувати переказ USDT','Подготовить перевод USDT','Prepare a USDT transfer','הכנת העברת USDT')}</summary>
    {eligible.length?<form className="ym-stack" data-bos-propose="" onSubmit={e=>{
      e.preventDefault()
      const form=new FormData(e.currentTarget)
      if(!from)return
      void action.run(()=>send(orderPath,{action:'propose',id:uid(),nonce:uid(),request:d.id,
        caseRevision:d.revision,wallet:from.id,fee:Number(f(form,'fee'))*1_000_000}))
    }}>
      <strong dir="ltr">{money(d.amount,'USDT')} · TRC20</strong>
      <code dir="ltr">{d.invoice?.beneficiary}</code>
      <label>{walletName()}<select name="source" required value={wallet} onChange={e=>select(e.target.value)}>
        <option value="" disabled>{s('Виберіть адресу','Выберите адрес','Choose an address','בחרו כתובת')}</option>
        {eligible.map(w=><option key={w.id} value={w.id}>{w.name} · {w.address.slice(-6)}</option>)}
      </select></label>
      {from&&<><code dir="ltr">{from.address}</code>
        {from.checked&&from.balance!==null&&<small dir="ltr">{money(from.balance)} · {stamp(from.checked)}</small>}</>}
      <label>{energy()}<input name="fee" type="number" required min={1} max={100} step={1} inputMode="numeric" placeholder="1 – 100"/></label>
      <small>{bandwidth()}</small>
      <small>{s('Після незалежної перевірки надіслати кошти зможе лише власник ключа у гаманці.',
        'После независимой проверки отправить средства сможет только владелец ключа в кошельке.',
        'Only the key holder can submit funds in the wallet after independent review.',
        'רק בעל המפתח יוכל לשדר את ההעברה בארנק לאחר בדיקה עצמאית.')}</small>
      {action.feedback}
      <button type="submit" disabled={action.busy||!from} className="ym-btn ym-primary"><FileKey2 size={16}/>
        {s('Передати на перевірку','Передать на проверку','Request review','שליחה לבדיקה')}</button>
    </form>:<div className="ym-stack">
      <p>{s('Підключіть гаманець із підтвердженим правом підпису.','Подключите кошелёк с подтверждённым правом подписи.',
        'Connect a wallet with verified signing authority.','חברו ארנק עם סמכות חתימה מאומתת.')}</p>
      {goWallet()}
    </div>}
  </details>
}
const choices=()=>({
  approve:s('Погодити реквізити','Согласовать реквизиты','Approve details','אישור פרטים'),
  cancel:s('Скасувати доручення','Отменить поручение','Cancel order','ביטול הוראה'),
  review:s('Запросити повторну перевірку','Запросить повторную проверку','Request second check','בקשת בדיקה נוספת'),
  release:s('Зняти резерв після звірки','Снять резерв после сверки','Release after review','שחרור לאחר אימות')
})
function Decisions({o}:{o:Order}){
  const action=useAction(),labels=choices()
  const [operation,choose]=useState<keyof typeof labels>()
  const allowed={approve:o.canApprove,cancel:o.canCancel,review:o.canReview,release:o.canRelease}
  return <>
    {!operation?<div className="ym-row ym-wrap">
      {(Object.keys(labels) as (keyof typeof allowed)[]).map(k=>allowed[k]&&
        <button key={k} className="ym-btn" data-bos-action={k} type="button" aria-expanded={false}
          onClick={()=>{action.clear();choose(k)}}>{labels[k]}</button>)}
    </div>:<button type="button" className="ym-link" onClick={()=>choose(undefined)}>
      {s('Повернутися до дій','Вернуться к действиям','Back to actions','חזרה לפעולות')}</button>}
    {operation&&allowed[operation]&&<form className="ym-stack" key={operation} onSubmit={e=>{
      e.preventDefault()
      const form=new FormData(e.currentTarget)
      void action.run(()=>send(orderPath,{action:operation,id:o.id,revision:o.revision,nonce:uid(),
        ...(operation==='approve'?{}:{reason:f(form,'comment')}),...(operation==='cancel'?{}:{checked:true})}))
    }}>
      {operation!=='approve'&&<label>{s('Причина','Причина','Reason','סיבה')}<textarea required name="comment" maxLength={300} minLength={3}/></label>}
      {operation!=='cancel'&&<label className="ym-checkbox"><input type="checkbox" name="orderCheck" required/>
        <span>{operation==='approve'?s('Реквізити та ліміт звірено. Кошти залишаться на гаманці до підпису.',
          'Реквизиты и лимит сверены. Средства останутся в кошельке до подписи.',
          'I checked all details and the limit. Funds stay in the wallet until signed.',
          'בדקתי את הפרטים והתקרה. הכסף יישאר בארנק עד לחתימה.'):
          s('Перевірено обидві адреси та TxID у TRON. Успішного списання немає.',
            'Проверены оба адреса и TxID в TRON. Успешного списания нет.',
            'I checked both addresses and TxID on TRON. No successful debit was found.',
            'בדקתי את שתי הכתובות ואת מזהה העסקה ב־TRON. לא בוצע חיוב מוצלח.')}</span></label>}
      {action.feedback}
      <button className="ym-btn ym-primary" data-bos-confirm={operation} disabled={action.busy}>{labels[operation]}</button>
    </form>}
  </>
}

function Instruction({o,data}:{o:Order;data:Treasury}){
  const [pair,begin]=useState<Order>()
  const action=useAction()
  const source=data.wallets.find(w=>w.id===o.wallet)
  return <section className="ym-card ym-stack ymw-order" data-bos-order={o.state}>
    <div className="ym-between ym-wrap">
      <h3 className="ym-row"><ShieldCheck size={17}/>{title()}</h3>
      <small>{o.onChain?s('Знайдено в TRON','Найдено в TRON','Found on TRON','נמצא ב־TRON'):state()[o.state]}</small>
    </div>
    <Summary o={o}/>
    <small>{o.proposed.name}{o.reviewer&&<> · {o.reviewer.name}</>} · {stamp(o.updated)}</small>
    {o.reason&&<p dir="auto">{o.reason}</p>}
    {o.canApprove&&<p>{evidence()}</p>}
    {!o.tx&&<small className="ym-row"><Clock size={14}/>{s('Діє до','Действует до','Valid until','בתוקף עד')} {stamp(new Date(o.expires).toISOString())}</small>}
    {o.canSign&&<>
      {o.quote&&<small>{s('Підпис до','Подпись до','Sign before','חתימה עד')} {new Date(o.quote.expiration).toLocaleTimeString()}</small>}
      {source?.link?.source==='core'?(onMac()?<Native/>:
        <small>{s('Для підпису відкрийте це доручення у застосунку Mac з відповідним гаманцем.',
          'Для подписи откройте это поручение в приложении Mac с нужным кошельком.',
          'Open this order in the Mac app with its wallet to sign.',
          'לחתימה פתחו את ההוראה ביישום Mac עם הארנק המתאים.')}</small>):
        data.projectId?<button className="ym-btn ym-primary" onClick={()=>begin(o)}>WalletConnect · {s('Перевірити','Проверить','Review','בדיקה')}</button>:
          <small>{s('WalletConnect не підключено','WalletConnect не подключён','WalletConnect unavailable','WalletConnect לא מחובר')}</small>}
    </>}
    {o.tx&&!o.onChain&&<>
      <p className="ym-warning">{s('До підтвердження події TRC20 оплата не зарахована. Не надсилайте повторно. Якщо підпис не відбувся, через 30 хв після завершення строку підпису двоє контролерів зможуть перевірити списання.',
        'До подтверждения события TRC20 оплата не зачтена. Не отправляйте повторно. Если подписи не было, через 30 мин после истечения срока подписи два контролёра смогут проверить списание.',
        'Payment awaits a confirmed TRC20 event. Do not send twice. Two controllers may check for an absent payment 30 minutes after signing expires.',
        'התשלום ממתין לאירוע TRC20 מאושר. אין לשלוח שוב. שני בקרים יוכלו לבדוק העדר חיוב 30 דקות אחרי פקיעת החתימה.')}</p>
      <div className="ym-row ym-wrap">
        <button className="ym-btn" disabled={!source?.active||action.busy} onClick={()=>void action.run(()=>send(team+'wallets',{action:'sync',id:o.wallet}))}>
          <CheckCheck size={15}/>{s('Перевірити TRON','Проверить TRON','Check TRON','בדיקת TRON')}</button>
        {goWallet()}
      </div>
      {action.feedback}
    </>}
    <Decisions key={o.id+'-'+o.revision} o={o}/>
    {pair&&data.projectId&&<Pairing data={data} order={pair} close={()=>begin(undefined)}/>}
  </section>
}
export function PaymentWorkflow({d}:{d:Dossier}){
  const orders=useLoad<Orders>(orderPath+'?item='+encodeURIComponent(d.id),18000)
  const wallets=useLoad<Treasury>(funds)
  const o=orders.data?.orders.find(i=>i.state!=='void')
  const data=wallets.data
  const tx=o?d.transactions.filter(t=>t.tx===o.tx):d.transactions
  return <>
    <State query={orders}/><State query={wallets}/>
    {orders.data&&data&&(o?<Instruction o={o} data={data}/>:d.canPay&&!tx.length&&orders.data.enabled&&<Propose d={d} data={data}/>)}
    {orders.data&&(!o?<ActionPanel d={d}/>:o.onChain&&tx.length>0&&<ActionPanel d={{...d,transactions:tx,canCancel:false}}/>)}
    {orders.data?.orders.filter(i=>i.state==='void').map(v=><details className="ym-card ymw-order" key={v.id}>
      <summary>{state().void} · {stamp(v.updated)}</summary><Summary o={v}/><p dir="auto">{v.reason}</p>
    </details>)}
  </>
}
