'use client'
import {Fingerprint} from 'lucide-react'
import {money,usdtContract} from '../../../lib/team'
import type {Order} from '../../../lib/treasury'
import {say as s} from '../portrait/copy'
import './treasury.css'
export const orderPath='/api/team/payment-orders'
export const onMac=()=>typeof navigator!=='undefined'&&navigator.userAgent.includes('BOSWindow/6.4')
export const signInApp=()=>s('Відкрити в гаманці Mac','Открыть в кошельке Mac','Open in Mac wallet','פתיחה בארנק ב־Mac')
export function Native({label=signInApp()}:{label?:string}){
  if(!onMac())return null
  return <button className="ym-btn ym-primary" type="button" data-bos-wallet-native=""><Fingerprint size={16}/>{label}</button>
}
export const warning=()=>s('Звірте мережу, суму та повну адресу отримувача. Підтверджений переказ не можна відкликати.',
  'Проверьте сеть, сумму и полный адрес получателя. Подтверждённый перевод нельзя отозвать.',
  'Check the network, amount and full recipient address. A confirmed transfer is irreversible.',
  'בדקו את הרשת, הסכום וכתובת היעד המלאה. אי אפשר לבטל העברה שאושרה.')
export const energy=()=>s('Ліміт Energy · TRX','Лимит Energy · TRX','Energy limit · TRX','תקרת Energy · TRX')
export const bandwidth=()=>s('За Bandwidth мережа може додатково списати TRX.','За Bandwidth сеть может дополнительно списать TRX.',
  'Bandwidth may cost additional TRX.','ייתכן חיוב נוסף ב־TRX עבור רוחב פס.')
export function Summary({o}:{o:Order}){
  const values=[
    [s('Відправник','Отправитель','From','שולח'),o.sender],
    [s('Отримувач','Получатель','Recipient','נמען'),o.recipient],
    ['USDT · TRC20',usdtContract],
    [energy(),String(o.fee/1e6)],
    ['TxID',o.tx]
  ]
  return <div className="ym-stack ymw-summary">
    <div className="ym-between ym-wrap"><b dir="auto">{o.vendor} · {o.invoice}</b><strong dir="ltr">{money(o.amount,'USDT')}</strong></div>
    {values.map(([k,v])=>v&&<div key={k}><small>{k}</small><code dir="ltr">{v}</code></div>)}
    <small>{bandwidth()}</small>
  </div>
}
