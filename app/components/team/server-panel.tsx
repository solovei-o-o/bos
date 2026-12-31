import {useEffect,useRef,useState} from 'react'
import {Expand,Minimize2,KeyRound,MessageCircle,ShieldCheck,X,UsersRound} from 'lucide-react'
import {words} from '../../lib/journey'
import {serverSeat,showSidecar,officeDestination} from '../../lib/server-seat'
import {useI18n} from '../i18n'
import {send} from './tools'
import './server-panel.css'

type Pane='dot'|'team'
type Choice={pane:Pane;draft?:string;wide?:boolean}
export function Sidecar({open}:{open:(href:string)=>unknown}){
  const {locale}=useI18n(),w=words(locale)
  const [pane,set]=useState<Pane>(),[active,show]=useState(false)
  const [wide,expand]=useState(false)
  const initial=useRef<string|undefined>(undefined)
  const ref=useRef<HTMLIFrameElement>(null),target=useRef<HTMLElement|null>(null)
  const address=useRef(open),pending=useRef<Choice|undefined>(undefined)
  address.current=open
  const post=(type:'bos:prepare'|'bos:suspend')=>{
    ref.current?.contentWindow?.postMessage({type,pane:pending.current?.pane??pane,locale,draft:type==='bos:prepare'?pending.current?.draft:undefined},location.origin)
  }
  const close=()=>{
    pending.current=undefined
    post('bos:suspend')
    show(false)
    target.current?.focus({preventScroll:true})
  }
  useEffect(()=>{
    function start(event:Event){
      if(!active)target.current=document.activeElement as HTMLElement
      const choice=(event as CustomEvent<Choice>).detail
      if(!['dot','team'].includes(choice?.pane))return
      pending.current=choice
      initial.current??=(choice.pane==='dot'?'/crm?view=dot':'/crm?view=workspace-team')+'&overlay=1&lang='+locale
      expand(!!choice.wide)
      show(true);set(choice.pane)
      if(ref.current)requestAnimationFrame(()=>{if(pending.current===choice)post('bos:prepare')})
    }
    const answer=(e:MessageEvent)=>{
      if(e.origin!==location.origin||e.source!==ref.current?.contentWindow||!e.data)return
      const {type,route}=e.data
      if(type==='bos:ready')post(active?'bos:prepare':'bos:suspend')
      if(type==='bos:signal'&&active&&pane==='dot')window.dispatchEvent(new Event('bos:signal'))
      if(type==='bos:prepared')pending.current=undefined
      if(type==='bos:close')close()
      if(type==='bos:office'&&active){
        const href=officeDestination(route,e.data.detail)
        if(href&&address.current(href))close()
      }
    }
    const key=(e:KeyboardEvent)=>{
      if(e.isComposing||document.querySelector('dialog[open]'))return
      if(active&&e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return}
      if((e.metaKey||e.ctrlKey)&&e.code==='KeyJ'&&!e.altKey&&!e.shiftKey){
        e.preventDefault();e.stopImmediatePropagation()
        if(active&&pane==='dot')close()
        else showSidecar()
      }
    }
    window.addEventListener('bos:sidebar',start)
    window.addEventListener('message',answer)
    document.addEventListener('keydown',key,true)
    return ()=>{
      window.removeEventListener('bos:sidebar',start)
      window.removeEventListener('message',answer)
      document.removeEventListener('keydown',key,true)
    }
  },[active,pane,locale])
  useEffect(()=>{
    // Keep the frame alive on language changes. Reloading it would lose the
    // current draft and interrupt the user's selected private exchange.
    if(active)ref.current?.contentWindow?.postMessage({type:'bos:locale',locale},location.origin)
  },[locale,active])
  if(!pane)return null
  const resize=wide?w('Повернути вікно','Вернуть окно','Restore panel','שחזור חלונית'):
    w('На весь екран','На весь экран','Full screen','מסך מלא')
  const title=pane==='dot'?'Dot · ChatGPT':w('Команда','Команда','Team','צוות')
  return <aside hidden={!active} data-wide={wide} className="bos-sidecar" data-pane={pane} aria-label={title} role="dialog">
    <header>{pane==='dot'?<MessageCircle size={17}/>:<UsersRound size={17}/>}<b>{title}</b>
      <button type="button" title={resize} aria-label={resize} aria-pressed={wide} data-bos="resize-chat"
        onClick={()=>expand(v=>!v)}>{wide?<Minimize2 size={17}/>:<Expand size={17}/>}</button>
      <button type="button" onClick={close} data-bos="minimize" aria-label={w('Згорнути','Свернуть','Minimize','מזעור')}><X size={18}/></button>
    </header>
    <iframe ref={ref} title={title} allow="clipboard-write 'self'" src={initial.current}/>
  </aside>
}
export function SeatLink(){
  const w=words(useI18n().locale)
  return <button type="button" className="ym-btn bos-seat-link" data-bos="invite" onClick={()=>showSidecar('team')}>
    <UsersRound size={16}/>
    <span>{w('Команда й запрошення','Команда и приглашения','Team & invitations','צוות והזמנות')}</span>
  </button>
}
export function Passphrase({saved}:{saved:()=>void}){
  const w=words(useI18n().locale)
  const [busy,wait]=useState(false),[error,warn]=useState('')
  const label=w('Створити пароль сховища','Создать пароль хранилища','Create vault passphrase','יצירת סיסמה לכספת')
  return <form className="bos-vault" autoComplete="off" onSubmit={async event=>{
    event.preventDefault()
    if(busy)return
    const form=event.currentTarget,first=form.elements.namedItem('phrase') as HTMLInputElement
    const second=form.elements.namedItem('repeat') as HTMLInputElement
    if(first.value.trim().length<16||first.value!==second.value){warn(w('Введіть однакові паролі від 16 символів.','Введите одинаковые пароли от 16 знаков.','Enter matching passphrases of at least 16 characters.','הסיסמאות צריכות להיות זהות ולכלול לפחות 16 תווים.'));return}
    try{
      wait(true);warn('')
      await send('/api/bos/step-up',{proof:first.value,confirm:true})
      saved()
    }catch{warn(w('Не вдалося зберегти. Оновіть сторінку.','Не удалось сохранить. Обновите страницу.','Could not save. Refresh the page.','השמירה נכשלה. יש לרענן את הדף.'))}
    finally{form.reset();wait(false)}
  }}>
    <KeyRound size={18}/><b>{label}</b>
    <p>{w('Для паролів і ключів сервісів. Вхід до офісу залишається через ChatGPT. Збережіть цей пароль у своєму менеджері паролів.',
    'Для паролей и ключей сервисов. Вход в офис остаётся через ChatGPT. Сохраните пароль в менеджере паролей.',
    'For saved passwords and service keys. Keep signing in with ChatGPT. Store this passphrase in your password manager.',
    'לסיסמאות ולמפתחות שירות. הכניסה נשארת דרך ChatGPT. יש לשמור את הסיסמה במנהל סיסמאות.')}</p>
    <label>{w('Пароль від 16 символів','Пароль от 16 символов','Passphrase, 16+ characters','סיסמה בת 16 תווים ומעלה')}<input type="password" name="phrase" required minLength={16} maxLength={128} dir="ltr" autoComplete="new-password"/></label>
    <label>{w('Повторіть пароль','Повторите пароль','Confirm passphrase','אימות סיסמה')}<input type="password" name="repeat" required minLength={16} maxLength={128} dir="ltr" autoComplete="new-password"/></label>
    {error&&<p role="alert">{error}</p>}
    <button className="ym-btn ym-primary" type="submit" disabled={busy}><ShieldCheck size={16}/>{busy?'…':label}</button>
  </form>
}
