import {useEffect,useRef,useState,type FormEvent} from 'react'
import {CirclePlus,Eye,EyeOff,History,KeyRound,LockKeyhole,RefreshCw,ShieldCheck,Trash2,X} from 'lucide-react'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
import {Passphrase} from '../server-panel'
import {serverSeat} from '../../../lib/server-seat'
import {officePost} from '../../work-activity'
import './private.css'

const apps={aio:'AIO',adspower:'AdsPower',meta:'Meta',google:'Google',github:'GitHub',cloudflare:'Cloudflare',registrar:'DNS',other:'…'}
type Item={id:string;revision:number;changed:number;app:keyof typeof apps;label:string}
type Action='create'|'rotate'|'reveal'|'remove'|'rebind'
type LockerInfo={items:Item[];available:boolean;changed:boolean;demo?:boolean;maximum:number;log:{action:Action;at:number}[]}
type Step={action:Action;item?:Item;provider?:Item['app']}
type Value={login:string;secret:string}
type Words=ReturnType<typeof words>
function verbs(w:Words){
  return {create:w('Додати запис','Добавить запись','Add entry','הוספת רשומה'),
    rotate:w('Оновити запис','Обновить запись','Replace credentials','עדכון פרטי גישה'),
    reveal:w('Показати на 15 с','Показать на 15 с','Show for 15s','הצגה ל־15 שניות'),
    remove:w('Видалити','Удалить','Delete','מחיקה'),
    rebind:w('Змінити ключ','Обновить ключ','Update key','עדכון המפתח')}
}
function explanation(w:Words,code?:string,status?:number){
  if(status===429)return w('Забагато спроб. Зачекайте 15 хв.','Слишком много попыток. Подождите 15 мин.','Too many attempts. Wait 15 min.','יותר מדי ניסיונות. המתינו 15 דקות.')
  if(code==='unlock_failed')return w('Попередній пароль не відкрив сховище.','Старый пароль не открыл хранилище.','The old password did not open this locker.','הסיסמה הקודמת לא פתחה את הכספת.')
  if(code==='confirmation_required')return w('Перевірте свій пароль bOS.','Проверьте свой пароль bOS.','Check your bOS password.','יש לבדוק את סיסמת bOS שלך.')
  if(status===409)return w('Дані змінились. Закрийте вікно й оновіть список.','Данные изменились. Закройте окно и обновите список.','The record changed. Close this dialog and refresh.','הנתונים השתנו. יש לסגור ולרענן.')
  if(status===422)return w('Перевірте поля.','Проверьте поля.','Check the fields.','נא לבדוק את השדות.')
  return w('Сховище недоступне. Перевірте вхід у bOS.','Хранилище недоступно. Проверьте вход в bOS.','Locker unavailable. Check your bOS session.','הכספת אינה זמינה. יש לבדוק את החיבור.')
}
function LockSheet({step,close}:{step:Step;close:()=>void}){
  const {locale,dir}=useI18n(),w=words(locale),text=verbs(w)
  const {action,item}=step
  const el=useRef<HTMLDialogElement>(null),form=useRef<HTMLFormElement>(null)
  const request=useRef<AbortController|undefined>(undefined)
  const [error,fail]=useState(''),[busy,wait]=useState(false),[display,show]=useState<Value>()
  const saving=action==='create'||action==='rotate'
  const proof=serverSeat?w('Пароль сховища','Пароль хранилища','Vault passphrase','סיסמה לכספת'):w('Ваш пароль bOS','Ваш пароль bOS','Your bOS password','סיסמת bOS שלך')
  const cancel=w('Закрити','Закрыть','Close','סגירה')
  const login=w('Логін','Логин','Login','שם משתמש')
  const secret=w('Пароль сервісу','Пароль сервиса','Service password','סיסמת השירות')
  useEffect(()=>{
    const sheet=el.current!
    sheet.showModal()
    const hide=()=>{request.current?.abort();form.current?.reset();close()}
    const inactive=()=>{if(document.visibilityState!=='visible')hide()}
    const leaving=()=>{if(display||request.current)hide()}
    window.addEventListener('pagehide',hide)
    window.addEventListener('blur',leaving)
    document.addEventListener('visibilitychange',inactive)
    const timeout=window.setTimeout(hide,display?15000:120000)
    return ()=>{
      clearTimeout(timeout)
      window.removeEventListener('blur',leaving)
      window.removeEventListener('pagehide',hide)
      document.removeEventListener('visibilitychange',inactive)
      sheet.close()
    }
  },[display])
  useEffect(()=>()=>request.current?.abort(),[])
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(request.current||display)return
    const ctrl=request.current=new AbortController()
    const data=Object.fromEntries(new FormData(event.currentTarget).entries())
    const fields=item?{id:item.id,revision:item.revision}:{}
    wait(true);fail('')
    for(const field of event.currentTarget.querySelectorAll<HTMLInputElement>('input[type=password]'))field.value=''
    try{
      const result=await officePost<Value>('locker',action,{...fields,...data},ctrl.signal)
      if(ctrl.signal.aborted||document.hidden)return
      if(action==='reveal')show(result)
      else close()
    }catch(e){
      if(!ctrl.signal.aborted)fail(explanation(w,(e as {code?:string}).code,(e as {status?:number}).status))
    }finally{request.current=undefined;if(!ctrl.signal.aborted)wait(false)}
  }
  return <dialog className="bp-sheet" ref={el} dir={dir} data-locked={action} aria-labelledby="bp-verb" onCancel={e=>{e.preventDefault();close()}}>
    <header><KeyRound/><h2 id="bp-verb">{text[action]}</h2><button type="button" data-lock="close" aria-label={cancel} onClick={close}><X/></button></header>
    {item&&<strong dir="auto">{item.label}</strong>}
    {display?<div data-lock="display">
      <label>{login}<input readOnly dir="auto" autoComplete="off" value={display.login}/></label>
      <label>{secret}<input readOnly dir="ltr" autoComplete="off" value={display.secret}/></label>
      <div className="bp-timer" aria-hidden/>
      <button type="button" data-lock="hide" onClick={close}><EyeOff/>{w('Сховати зараз','Скрыть сейчас','Hide now','הסתרה כעת')}</button>
    </div>:<form ref={form} onSubmit={submit} autoComplete="off">
      {saving&&<>
        <div className="bp-pair">
          <label>{w('Сервіс','Сервис','Service','שירות')}
            <select name="app" defaultValue={item?.app??step.provider??'other'}>{Object.entries(apps).map(([id,value])=>
              <option key={id} value={id}>{id==='other'?w('Інше','Другое','Other','אחר'):value}</option>)}</select>
          </label>
          <label>{w('Назва без секретів','Название без секретов','Non-secret label','שם ללא סודות')}
            <input name="label" autoComplete="off" spellCheck={false} defaultValue={item?.label} required maxLength={72}/></label>
        </div>
        <label>{login}<input name="login" autoCorrect="off" autoCapitalize="none" spellCheck={false} autoComplete="off" maxLength={254} required/></label>
        <label>{secret}<input type="password" name="secret" autoComplete="off" maxLength={1024} required/></label>
      </>}
      {action==='remove'&&<p>{w('Запис буде видалено зі сховища. Акаунт у сервісі залишиться активним.',
        'Запись будет удалена из хранилища. Аккаунт останется активным.','Removes this entry. Your service account stays active.',
        'הרשומה תימחק והחשבון בשירות יישאר פעיל.')}</p>}
      {action==='rebind'&&<label>{w('Попередній пароль bOS','Предыдущий пароль bOS','Previous bOS password','סיסמת bOS הקודמת')}
        <input name="previous" type="password" maxLength={128} autoComplete="off" required/></label>}
      <label className="bp-proof">{proof}<input name="proof" type="password" required maxLength={128} autoComplete="off"/></label>
      {error&&<p role="alert">{error}</p>}
      <button type="submit" data-lock="confirm" disabled={busy}>{busy?'…':text[action]}</button>
    </form>}
  </dialog>
}

export default function Locker({preferred}:{preferred?:string|null}){
  const provider=preferred==='aio'||preferred==='adspower'?preferred:undefined
  const {locale}=useI18n(),w=words(locale),text=verbs(w)
  const [info,save]=useState<LockerInfo>(),[failed,error]=useState(false),[revision,reload]=useState(0)
  const [step,edit]=useState<Step>()
  const date=(n:number)=>new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(n)
  const refresh=()=>reload(x=>x+1)
  const end=()=>{edit(undefined);refresh()}
  useEffect(()=>{
    const ctrl=new AbortController()
    error(false)
    officePost<LockerInfo>('locker','list',{},ctrl.signal).then(r=>{if(!ctrl.signal.aborted)save(r)},()=>{if(!ctrl.signal.aborted){save(undefined);error(true)}})
    return ()=>ctrl.abort()
  },[revision])
  const refreshText=w('Оновити','Обновить','Refresh','רענון')
  const log={create:w('Додано','Добавлено','Created','נוסף'),reveal:w('Перегляд','Просмотр','Viewed','צפייה'),
    remove:w('Видалено','Удалено','Deleted','נמחק'),rebind:w('Ключ змінено','Ключ изменён','Key updated','המפתח עודכן'),rotate:w('Оновлено','Обновлено','Updated','עודכן')}
  const allowed=info?.available&&!info.changed
  return <section className="bp" data-locker data-private>
    <header>
      <LockKeyhole/>
      <div><h2>{w('Особисте сховище','Личное хранилище','Private locker','כספת אישית')}</h2>
        <p>{w('Тільки для вашого профілю. Асистент не отримує паролі.','Только для вашего профиля. Пароли не передаются помощнику.',
          'Only your profile can use this locker. Passwords stay out of assistant chats.','לפרופיל שלך בלבד. הסיסמאות נשארות מחוץ לצ׳אט עם העוזר.')}</p></div>
      <button type="button" data-lock="reload" title={refreshText} aria-label={refreshText} onClick={refresh}><RefreshCw/></button>
    </header>
    {failed?<p role="alert">{explanation(w)}</p>:!info?<p>…</p>:<>
      {info.demo?<article><ShieldCheck/><div><b>DEMO · {apps[provider??'aio']} · ••••••••</b>
        <p>{w('У демо введення паролів вимкнено. В особистому просторі перегляд потребує пароля bOS і триває 15 секунд.',
          'В демо ввод паролей выключен. В личном пространстве просмотр требует пароль bOS и длится 15 секунд.',
          'Password input is disabled in this demo. In your own workspace your bOS password unlocks an entry for 15 seconds.',
          'הזנת סיסמאות אינה זמינה בהדגמה. במרחב האישי סיסמת bOS פותחת רשומה ל־15 שניות.')}</p></div></article>:
      !info.available&&serverSeat?<Passphrase saved={refresh}/>:
      !info.available?<p>{w('Спочатку налаштуйте пароль входу bOS.','Сначала настройте пароль bOS.','Set up a bOS login password first.','תחילה יש להגדיר סיסמת כניסה ל־bOS.')}</p>:
      info.changed?<article><div><b>{w('Пароль входу змінився','Пароль входа изменился','Your sign-in password changed','סיסמת הכניסה השתנתה')}</b>
        <p>{w('Для розблокування потрібні попередній і поточний паролі bOS.','Для разблокировки нужны предыдущий и текущий пароли bOS.',
          'Unlock with both your previous and current bOS passwords.','לפתיחה דרושות הסיסמה הקודמת והנוכחית.')}</p></div>
        <button type="button" data-lock="rebind" onClick={()=>edit({action:'rebind'})}>{text.rebind}</button></article>:
      <div className="bp-bar">
        <button type="button" data-lock="create" disabled={info.items.length>=info.maximum} onClick={()=>edit({action:'create',provider})}><CirclePlus/>{text.create}</button>
        <p>{w('Збережіть пароль bOS. Після скидання попередній пароль знадобиться для доступу до записів.',
          'Сохраните пароль bOS. После сброса для доступа к записям потребуется предыдущий пароль.',
          'Keep your bOS password. After a reset, your previous password is needed to recover entries.',
          'שמרו את סיסמת bOS. אחרי איפוס הסיסמה הקודמת נחוצה לגישה לרשומות.')}</p>
      </div>}
      {allowed&&[...info.items].sort((a,b)=>Number(b.app===provider)-Number(a.app===provider)).map(item=><article key={item.id}>
        <KeyRound/><div><bdi>{item.label}</bdi><p>{apps[item.app]} · {date(item.changed)}</p></div>
        <nav>
          {(['reveal','rotate','remove'] as const).map(action=>{
            const Icon={reveal:Eye,rotate:RefreshCw,remove:Trash2}[action]
            return <button type="button" key={action} data-lock={action} title={text[action]} aria-label={text[action]} onClick={()=>edit({action,item})}>
              <Icon/>{action==='reveal'&&text[action]}</button>
          })}
        </nav>
      </article>)}
      {!!info.log.length&&<details>
        <summary><History/>{w('Останні дії зі сховищем','Последние действия в хранилище','Recent locker activity','פעילות אחרונה בכספת')}</summary>
        {info.log.map(({at,action},i)=><div key={i}>{log[action]} <time>{date(at)}</time></div>)}
      </details>}
    </>}
    {step&&<LockSheet step={step} close={end}/>}
  </section>
}
