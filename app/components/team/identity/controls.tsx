import {useEffect,useId,useRef,useState,type ReactNode} from 'react'
import {Check,ChevronLeft,ChevronRight,Fingerprint,LoaderCircle,LaptopMinimalCheck,RefreshCw,X} from 'lucide-react'
import {Btn,Icon} from '../enterprise/shared'
import {register,type BrowserResult} from './browser'
import {labels,problem,type T} from './labels'
export {Icon,Btn}
export const codeLabel=(code:string)=>code.toUpperCase().match(/.{1,4}/g)?.join(' ')
export function Panel({t,title,close,children,busy=false,wide=false,dirty=false}:{
  t:T;title:string;close:()=>void;children:ReactNode;busy?:boolean;wide?:boolean;dirty?:boolean
}){
  const caption=useId(),ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const d=ref.current!
    d.showModal()
    return ()=>d.close()
  },[])
  const dismiss=()=>{
    if(!busy&&(!dirty||window.confirm(t('Скасувати зміни?','Отменить изменения?','Discard changes?','למחוק שינויים?'))))close()
  }
  return <dialog ref={ref} className={'ep-sheet ia-modal'+(wide?' wide':'')} aria-labelledby={caption}
    onCancel={e=>{e.preventDefault();dismiss()}}>
    <div className="ep-sheet-head"><h2 id={caption}>{title}</h2><Icon title={labels(t).close} quiet disabled={busy} onClick={dismiss}><X size={18}/></Icon></div>
    {children}
  </dialog>
}
export function Pager({page,pages,select,t}:{page:number;pages:number;select:(n:number)=>void;t:T}){
  if(pages<2)return null
  return <div className="ep-pager"><Icon quiet title={t('Назад','Назад','Previous','הקודם')} disabled={!page}
    onClick={()=>select(page-1)}><ChevronLeft className="ep-direction" size={16}/></Icon>
    <bdi>{page+1} / {pages}</bdi>
    <Icon quiet title={t('Далі','Далее','Next','הבא')} disabled={page+1>=pages} onClick={()=>select(page+1)}>
      <ChevronRight className="ep-direction" size={16}/></Icon></div>
}
export function AddBrowser({me,t,done,refresh}:{me:BrowserResult;t:T;done:(v:BrowserResult)=>void;refresh:()=>void}){
  const [name,edit]=useState(''),[error,fail]=useState(''),[busy,lock]=useState(false)
  const l=labels(t)
  const pending=!!me.pendingId
  return <div className="ep-stack ia-browser">
    {me.device?.status==='approved'?<>
      <div className="ep-row"><Check size={18}/><strong>{me.device.name}</strong><span className="ep-tag">{l.fronts[me.policy.front]}</span></div>
      <code>{codeLabel(me.device.code)}</code>
    </>:pending?<div className="ep-stack">
      <strong>{t('Очікуємо підтвердження власника','Ожидаем подтверждения владельца','Waiting for owner approval','ממתין לאישור הבעלים')}</strong>
      <p>{t('Покажіть цей код власнику для звірки.','Покажите код владельцу для сверки.','Show this code to your owner for verification.','יש להציג קוד זה לבעלים לאימות.')}</p>
      <code className="ia-code" dir="ltr">{codeLabel(me.deviceCode??'')}</code>
      <Btn onClick={refresh}><RefreshCw size={15}/>{l.check}</Btn>
    </div>:me.unsupported?<p>{t('Браузер заборонив локальне сховище ключів. Увімкніть його й оновіть сторінку.','Хранилище ключей недоступно. Разрешите его и обновите страницу.','Enable browser key storage and refresh.','יש לאפשר אחסון מקומי ולרענן.')}</p>:
    <form className="ep-stack" onSubmit={async e=>{
      e.preventDefault()
      if(busy||!name.trim())return
      fail('');lock(true)
      try{done(await register(me,name))}catch(err){fail(problem(t,err))}finally{lock(false)}
    }}>
      <p>{t('Прив’язка діє в цьому профілі браузера. В іншому профілі чи після очищення даних потрібне нове підтвердження.',
        'Привязка действует в этом профиле браузера. В другом профиле или после очистки данных потребуется подтверждение.',
        'This pairs the current browser profile. A new profile or clearing storage requires a new approval.',
        'השימוש משויך לפרופיל הדפדפן. ניקוי הנתונים יחייב אישור חדש.')}</p>
      <label>{t('Назва на карті доступу','Имя на карте доступа','Browser label','שם הדפדפן')}
        <input value={name} onChange={e=>edit(e.target.value)} autoComplete="off" disabled={busy} maxLength={56} required
          placeholder={t('Робочий ноутбук · Safari','Рабочий ноутбук · Safari','Work laptop · Safari','מחשב בעבודה · Safari')}/></label>
      {error&&<div role="alert" className="ep-notice">{error}</div>}
      <Btn primary type="submit" disabled={busy||!name.trim()}>{busy?<LoaderCircle className="ep-spin" size={16}/>:<LaptopMinimalCheck size={16}/>}{l.request}</Btn>
    </form>}
  </div>
}
export function MyProfile({me,t}:{me:BrowserResult;t:T}){
  const l=labels(t)
  return <div className="ep-row"><Fingerprint size={16}/>{l.methodsList[me.method]}<span className="ep-tag">{l.fronts[me.policy.front]}</span></div>
}
