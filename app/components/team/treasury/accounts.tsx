'use client'
import {useState} from 'react'
import {ArrowDownLeft,CheckCheck,Copy,Eye,GitBranch,ShieldCheck,WalletCards} from 'lucide-react'
import {accountPath,type Treasury,type WalletProof} from '../../../lib/treasury'
import {say as s} from '../portrait/copy'
import {useCopyText} from '../feedback'
import {Modal} from '../tools'
import {Native,onMac} from './summary'
import {Pairing,QR,secret} from './pairing'

const receive=()=>s('Отримати','Получить','Receive','קבלה')
const watch=()=>s('Спостереження','Наблюдение','Watch only','צפייה בלבד')
const native=()=>s('Підгаманці й підпис','Субкошельки и подпись','Subwallets and signing','תתי־ארנקים וחתימה')
export function WalletBar({data,observe,linked}:{data?:Treasury;observe:()=>void;linked:(id:string)=>void}){
  const [step,open]=useState<'select'|'connect'>()
  const close=()=>open(undefined)
  return <>
    <div className="ym-row ym-wrap">
      <button type="button" className="ym-btn" onClick={()=>open('select')}><WalletCards size={16}/> Trust Wallet</button>
      <Native label={native()}/>
    </div>
    {step==='select'&&<Modal title="Trust Wallet · TRON" onClose={close}>
      <div className="ym-stack ymw-dialog">
        <div className="ymw-method">
          <h3 className="ym-row"><Eye size={16}/>{watch()}</h3>
          <p>{s('У Trust Wallet оберіть «Отримати» → USDT → TRON. Скопіюйте публічну адресу для балансу та історії операцій.',
            'В Trust Wallet выберите «Получить» → USDT → TRON. Скопируйте публичный адрес для баланса и истории.',
            'In Trust Wallet choose Receive → USDT → TRON. Copy the public address to track balances and activity.',
            'ב־Trust Wallet בחרו קבלה ← USDT ← TRON. העתיקו את הכתובת הציבורית לבדיקת יתרה ותנועות.')}</p>
          <button type="button" className="ym-btn" onClick={()=>{close();observe()}}>
            {s('Додати адресу','Добавить адрес','Add address','הוספת כתובת')}</button>
        </div>
        {data?.projectId&&<div className="ymw-method">
          <h3 className="ym-row"><ShieldCheck size={16}/> WalletConnect</h3>
          <p>{s('Підтвердіть TRON-адресу підписом у сумісному гаманці. Кожна наступна операція потребує нового підпису.',
            'Подтвердите адрес TRON подписью в совместимом кошельке. На каждое действие нужна новая подпись.',
            'Verify your TRON address in a compatible wallet. Each operation requires a new signature.',
            'אמתו את כתובת ה־TRON עם ארנק תואם. כל פעולה מחייבת חתימה חדשה.')}</p>
          <button type="button" className="ym-btn ym-primary" onClick={()=>open('connect')}>
            {s('Створити QR підключення','Создать QR подключения','Pair by QR','חיבור עם QR')}</button>
        </div>}
        <div className="ymw-method">
          <h3 className="ym-row"><GitBranch size={16}/> {native()}</h3>
          <p>{s('У застосунку для Mac можна створити окремий HD-гаманець на Trust Wallet Core, резервну копію та власні адреси для кожного напряму.',
            'В приложении для Mac можно создать отдельный HD-кошелёк на Trust Wallet Core, резервную копию и адреса для каждого направления.',
            'Use the Mac app to create a separate HD wallet with Trust Wallet Core, back it up and derive addresses per business unit.',
            'ביישום Mac ניתן ליצור ארנק HD נפרד עם Trust Wallet Core, לגבות אותו וליצור כתובת לכל תחום.')}</p>
          {onMac()&&<Native/>}
        </div>
        {!data?.projectId&&<small>{s('Для підтвердження в зовнішньому застосунку адміністратору потрібно підключити WalletConnect.',
          'Для подтверждения во внешнем приложении администратору нужно подключить WalletConnect.',
          'An administrator must configure WalletConnect to enable external signatures.',
          'מנהל המערכת צריך לחבר WalletConnect לחתימה באפליקציה חיצונית.')}</small>}
        <small>{secret()}</small>
      </div>
    </Modal>}
    {step==='connect'&&data?.projectId&&<Pairing data={data} close={close} linked={linked}/>}
  </>
}
type Address={address:string;name:string;active:number|boolean}
export function WalletTools({w,link,parent,symbol}:{w:Address;link?:WalletProof|null;parent?:string;symbol:string}){
  const [show,toggle]=useState(false)
  const copy=useCopyText()
  return <>
    <div className="ym-between ym-wrap ymw-proof">
      {link?<div className="ym-stack">
        <small className="ym-row"><CheckCheck size={15}/>{link.source==='connect'?'WalletConnect':'Trust Wallet Core'}
          {link.slot>0&&<> · {parent??link.family} / {link.slot}</>}</small>
        {link.source==='core'&&<code dir="ltr">{accountPath(link.slot)}</code>}
      </div>:<small className="ym-row"><Eye size={15}/>{watch()}</small>}
      {Boolean(w.active)&&<button type="button" className="ym-btn" onClick={()=>toggle(true)}><ArrowDownLeft size={14}/>{receive()}</button>}
    </div>
    {show&&<Modal title={receive()+' · '+symbol} onClose={()=>toggle(false)}>
      <div className="ym-stack ymw-dialog">
        <h3 dir="auto">{w.name}</h3><QR value={w.address}/>
        <strong>TRON Mainnet · TRC20</strong>
        <code dir="ltr">{w.address}</code>
        <small>{link?s('Звірте адресу з гаманцем, перш ніж передати її платнику.',
          'Сверьте адрес с кошельком, прежде чем передать его плательщику.',
          'Check this address in your wallet before sharing it with a payer.',
          'יש להשוות את הכתובת לארנק לפני שיתוף עם משלם.'):s('Право підпису для цієї адреси не перевірено. Звірте її в гаманці отримувача.',
          'Право подписи для этого адреса не проверено. Сверьте адрес в кошельке получателя.',
          'Signing authority is unverified. Cross-check this address in the recipient’s wallet.',
          'סמכות החתימה לא אומתה. בדקו את הכתובת בארנק הנמען.')}</small>
        <button type="button" className="ym-btn" onClick={()=>void copy(w.address)}><Copy size={15}/>{s('Копіювати адресу','Копировать адрес','Copy address','העתקת כתובת')}</button>
      </div>
    </Modal>}
  </>
}
