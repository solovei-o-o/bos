'use client'
import {useEffect,useRef,useState} from 'react'
import {QRCodeSVG} from 'qrcode.react'
import {ArrowUpRight,Check,ShieldCheck} from 'lucide-react'
import {funds,type Order,type Orders,type Challenge,type Treasury,type Details} from '../../../lib/treasury'
import {money} from '../../../lib/team'
import {api} from '../../api'
import {say as s} from '../portrait/copy'
import {Modal,refresh,send,uid,useAction} from '../tools'
import {orderPath,warning,Summary} from './summary'
import type {Connection} from './connector'

const failed=()=>s('Гаманець не підтвердив дію. Перевірте підтримку TRON, адресу і строк запиту.',
  'Кошелёк не подтвердил действие. Проверьте поддержку TRON, адрес и срок запроса.',
  'No wallet confirmation. Check TRON support, the selected address and expiry.',
  'הארנק לא אישר. בדקו תמיכה ב־TRON, כתובת ותוקף הבקשה.')
const dropped=()=>s('Підключення закрито.','Подключение закрыто.','Connection closed.','החיבור נסגר.')
const scan=()=>s('Відскануйте в Trust Wallet або сумісному гаманці. Оберіть TRON Mainnet.',
  'Отсканируйте в Trust Wallet или совместимом кошельке. Выберите TRON Mainnet.',
  'Scan with Trust Wallet or a compatible wallet. Select TRON Mainnet.',
  'סרקו עם Trust Wallet או ארנק תואם. בחרו TRON Mainnet.')
export const secret=()=>s('Не вводьте тут слова відновлення або приватний ключ.',
  'Не вводите здесь слова восстановления или приватный ключ.',
  'Never enter a recovery phrase or private key here.','אין להזין כאן מילות שחזור או מפתח פרטי.')
export function QR({value,session=false}:{value:string;session?:boolean}){
  return <div className="ymw-qr">
    <QRCodeSVG value={value} marginSize={4} size={session?248:196} level="M" bgColor="#fff" fgColor="#090b19"
      title={session?'WalletConnect':'TRON · '+value}/>
  </div>
}
type Props={data:Treasury;order?:Order;close:()=>void;linked?:(id:string)=>void}
type Pair={wallet:Connection;admit?:{details:Details;challenge:Challenge};review?:Order}
export function Pairing({data,order,close,linked}:Props){
  const [uri,show]=useState(''),[error,fail]=useState(''),[pair,set]=useState<Pair>()
  const [name,label]=useState('Trust Wallet'),[ready,accept]=useState(false)
  const ref=useRef<AbortController|null>(null)
  const action=useAction()
  const pid=data.projectId
  useEffect(()=>{
    const controller=new AbortController(),signal=controller.signal
    const stop=()=>{controller.abort();show('');set(undefined);fail(dropped())}
    ref.current=controller
    window.addEventListener('pagehide',stop)
    const timer=setTimeout(stop,285_000)
    void (async()=>{
      if(!pid)return stop()
      const {connect}=await import('./connector')
      if(signal.aborted)return
      const wallet=await connect(pid,order,show,signal)
      if(!signal.aborted)set({wallet,review:order?.quote?order:undefined})
    })().catch(()=>{if(!signal.aborted){fail(failed());show('');controller.abort()}})
    return ()=>{clearTimeout(timer);window.removeEventListener('pagehide',stop);controller.abort()}
  },[order,pid])
  const next=async()=>{
    const signal=ref.current?.signal
    if(!pair||!signal||signal.aborted)throw Error(dropped())
    const {wallet,admit,review}=pair
    const address=wallet.address
    if(!order&&!admit){
      const details:Details={address,name:name.trim(),family:address,source:'connect',slot:0,since:new Date().toISOString().slice(0,10)}
      const challenge=await send<Challenge>(funds,{action:'challenge',details})
      if(!signal.aborted)set({wallet,admit:{details,challenge}})
      return
    }
    if(order&&!review){
      await send(orderPath,{action:'quote',id:order.id,revision:order.revision,nonce:uid()})
      const updated=await api<Orders>(orderPath+'?item='+order.request)
      const o=updated.orders.find(o=>o.id===order.id)
      if(!o?.canSign||!o.quote||o.quote.tx!==o.tx||o.recipient!==order.recipient||o.amount!==order.amount||
        o.fee!==order.fee||o.sender!==address)throw Error(failed())
      if(!signal.aborted)set({wallet,review:o})
      return
    }
    if(!ready)return
    try{
      if(admit&&!order){
        const {details,challenge}=admit
        const {nonce,token,expires}=challenge
        const signature=await wallet.verify(challenge,data.workspace)
        if(signal.aborted)throw Error(dropped())
        const result=await send<{id:string}>(funds,{action:'link',details,nonce,token,expires,signature})
        if(!signal.aborted)linked?.(result.id)
      }else if(order&&review){
        const signature=await wallet.sign(review)
        if(signal.aborted||!review.quote||review.quote.expiration<Date.now()+6500)throw Error(dropped())
        await send(orderPath,{action:'broadcast',id:review.id,revision:review.revision,nonce:uid(),tx:review.tx,signature,checked:true})
      }
      close()
    }catch{
      if(!signal.aborted){fail(order?s('Перевірте стан доручення та TxID у мережі перед будь-якими наступними діями.',
        'Проверьте статус поручения и TxID в сети до дальнейших действий.',
        'Check the order and on-chain TxID before taking any further action.',
        'יש לבדוק את מצב ההוראה ואת מזהה העסקה ברשת לפני פעולה נוספת.'):failed());set(undefined)}
    }finally{ref.current?.abort();refresh()}
  }
  const step=pair?.admit||pair?.review
  return <Modal title="WalletConnect · TRON" onClose={close}>
    <div className="ym-stack ymw-dialog">
      {error?<p className="ym-warning" role="alert">{error}</p>:!pair?<>{uri?<><QR value={uri} session/><p>{scan()}</p></>:
        <p className="ym-muted" role="status">{s('Створюю захищене підключення…','Создаю защищённое подключение…','Starting a secure connection…','פותחים חיבור מאובטח…')}</p>}</>:
        <>
          {order?<><Summary o={pair.review??order}/><p className="ym-warning">{warning()}</p></>:<>
            <code dir="ltr">{pair.wallet.address}</code>
            {pair.admit?<pre dir="ltr">{pair.admit.challenge.message}</pre>:
              <label>{s('Назва','Название','Name','שם')}<input maxLength={70} value={name} onChange={e=>label(e.target.value)}/></label>}
          </>}
          {step&&<label className="ym-checkbox"><input type="checkbox" checked={ready} onChange={e=>accept(e.target.checked)}/>
            {order?s('Я звірив реквізити й погоджую надсилання після підпису.','Я сверил реквизиты и согласен отправить перевод после подписи.',
              'I checked the details and authorize broadcasting after signature.','בדקתי את הפרטים ואני מאשר שידור לאחר חתימה.'):
              s('Підтверджую лише адресу для цього простору.','Подтверждаю только адрес для этого пространства.',
                'Verify this address for this workspace only.','אימות כתובת בלבד עבור מרחב זה.')}</label>}
          <button className="ym-btn ym-primary" disabled={action.busy||!!step&&!ready||!order&&!name.trim()} onClick={()=>void action.run(next)}>
            {step?order?<><ArrowUpRight size={16}/>{s('Підписати й надіслати','Подписать и отправить','Sign and send','חתימה ושליחה')} {money(order.amount)}</>:
              <><Check size={16}/>{s('Підписати підтвердження','Подписать подтверждение','Sign verification','חתימה על האימות')}</>:
              <><ShieldCheck size={16}/>{s('Переглянути перед підписом','Проверить перед подписью','Review before signing','בדיקה לפני חתימה')}</>}
          </button>
          {action.feedback}
        </>}
      <small>{secret()}</small>
      <details><summary>WalletConnect</summary><small>Portions © 2025 Reown, Inc. All Rights Reserved · <a href="/licenses/reown.txt" download>License</a></small></details>
    </div>
  </Modal>
}
