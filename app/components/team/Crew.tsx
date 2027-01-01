import {useState,useRef} from 'react'
import {Check,Copy,RefreshCw,UserPlus} from 'lucide-react'
import {words} from '../../lib/journey'
import {useI18n} from '../i18n'
import {Modal,State,send,useLoad} from './tools'
import './crew.css'

const endpoint='/api/bos/crew'
type Scope={track:string;label:string;title:string;source:string|null;project:string|null}
type Pending=Pick<Scope,'track'|'project'|'source'>&{id:string;name:string;login:string;expires:number;claimed:number}
type List={pending:Pending[];demo:boolean;options:Scope[];local:boolean;openai:boolean}
type Result={id:string;link?:string;demo?:boolean;code?:string;expires?:number;track?:string}
const describe=(s:Scope)=>[s.label,s.title].filter(Boolean).join(' · ')
const scopeKey=(s:Pick<Scope,'project'|'track'|'source'>)=>JSON.stringify([s.track,s.project,s.source])

export default function Crew({update,returnToDesk}:{update:()=>void;returnToDesk?:()=>void}){
  const {locale}=useI18n(),t=words(locale)
  const [open,toggle]=useState(!!returnToDesk),[busy,set]=useState(false),lock=useRef(false)
  const query=useLoad<List>(open?endpoint:null,8500),d=query.data
  const [option,pick]=useState(''),[result,show]=useState<Result>(),[note,notify]=useState(''),[err,error]=useState('')
  const [copied,mark]=useState(false)
  const [name,setName]=useState(''),[email,change]=useState(''),[consent,confirm]=useState(false)
  const selected=option?d?.options.find(x=>scopeKey(x)===option):d?.options[0]
  const title=t('Запросити в команду','Пригласить в команду','Invite a teammate','הזמנה לצוות')
  const create=t('Створити посилання','Создать ссылку','Create invitation link','יצירת קישור להזמנה')
  const code=t('Код від співробітника','Код сотрудника','Code from teammate','קוד מחבר צוות')
  const copy=async()=>{
    try{await navigator.clipboard.writeText(result!.link!);mark(true)}
    catch{document.querySelector<HTMLInputElement>('[data-crew-link]')?.select()}
  }
  const clear=()=>{error('');mark(false);show(undefined);notify('');setName('');change('');confirm(false);pick('')}
  async function run(action:string,data:object){
    if(lock.current)return
    lock.current=true;set(true);error('');notify('')
    try{
      const r=await send<Result>(endpoint,{action,...data})
      if(action==='invite'){
        clear();show(r)
      }else{
        if((data as {id:string}).id===result?.id)show(undefined)
        notify(action==='activate'?(r.demo?t('Тестовий профіль активовано. Перемкніть роль у DEMO, щоб перевірити права.',
          'Тестовый профиль активирован. Переключите роль в DEMO для проверки прав.',
          'Sample seat activated. Switch roles in DEMO to try these permissions.',
          'פרופיל הניסיון הופעל. החליפו תפקיד בהדגמה לבדיקת ההרשאות.'):
          t('Доступ активовано','Доступ активирован','Access granted','הגישה אושרה')):t('Запрошення відкликано','Приглашение отозвано','Invitation revoked','ההזמנה בוטלה'))
        update()
      }
    }catch(e){
      const key=(e as {code?:string}).code
      const reason:Record<string,string>={
        seat_exists:t('Адреса вже в команді або має запрошення.','У адреса уже есть доступ или приглашение.','This address already has a seat or invitation.','כבר קיימים גישה או הזמנה לכתובת.'),
        recent:t('Для зміни доступу увійдіть знову.','Для изменения доступа войдите снова.','Sign in again to manage access.','התחברו מחדש כדי לנהל גישה.'),
        invalid_confirmation:t('Невірний код. Після п’яти помилок запрошення анулюється.','Неверный код. Пять ошибок аннулируют приглашение.','Incorrect code. Five errors revoke the invitation.','קוד שגוי. חמש טעויות יבטלו את ההזמנה.'),
        invalid_contact:t('Перевірте ім’я та адресу.','Проверьте имя и адрес.','Check name and email.','בדקו את השם ואת הכתובת.')
      }
      error(reason[key??'']??t('Перевірте дані та актуальність запрошення.','Проверьте данные и срок приглашения.','Check the details and invitation status.','בדקו את הפרטים ואת תוקף ההזמנה.'))
    }finally{set(false);lock.current=false;query.revalidate()}
  }
  return <>
    {!returnToDesk&&<button className="ym-btn" data-bos="invite" type="button" onClick={()=>{clear();toggle(true);query.retry()}}><UserPlus size={16}/>{title}</button>}
    {open&&<Modal title={title} busy={busy} onClose={()=>{clear();toggle(false);returnToDesk?.()}}>
      <section className="bc-crew">
        <State query={query}/>
        {d&&<>
          {d.demo?<p>{t('Демо використовує вигадані профілі. Листів і посилань назовні не буде.','Демо использует вымышленные профили. Письма и ссылки наружу не отправляются.','The demo uses sample profiles. Nothing is sent outside.','ההדגמה משתמשת בפרופילים לדוגמה. דבר לא נשלח החוצה.')}</p>:
            d.local?<p>{t('Посилання діє лише на цьому комп’ютері. Для команди відкрийте bOS на домені компанії.',
              'Ссылка работает только на этом компьютере. Для команды откройте bOS на домене компании.',
              'This link only works on this computer. Use the company domain for other devices.',
              'הקישור פועל רק במחשב זה. השתמשו בדומיין החברה עבור מכשירים נוספים.')}</p>:null}
          {!result&&<form onSubmit={e=>{
            e.preventDefault()
            if(!selected||!consent)return
            void run('invite',{login:email.trim().toLowerCase(),name:name.trim(),project:selected.project,source:selected.source,track:selected.track})
          }} autoComplete="off">
            {!d.demo&&<>
              <label>{t('Ім’я','Имя','Name','שם')}<input data-crew-name value={name} onChange={e=>setName(e.target.value)} required maxLength={80}/></label>
              <label>{d.openai?'Email · ChatGPT':'Email'}<input data-crew-email dir="ltr" type="email" required maxLength={100} value={email} onChange={e=>change(e.target.value)}/></label>
            </>}
            <label>{t('Доступ','Доступ','Access','גישה')}
              <select data-crew-scope value={selected?scopeKey(selected):''} onChange={e=>{pick(e.target.value);confirm(false)}}>
                {d.options.map(o=><option key={scopeKey(o)} value={scopeKey(o)}>{describe(o)}</option>)}
              </select>
            </label>
            <label className="bc-confirm"><input type="checkbox" data-crew-accept checked={consent} required onChange={e=>confirm(e.target.checked)}/>
              {selected?.track==='assistant'?t('Надаю доступ до командної роботи й контролю завдань у ролі менеджера проєкту.',
                'Даю доступ к командной работе и контролю задач в роли менеджера проекта.',
                'Allow team work and task tracking as project manager.',
                'מתן גישה לעבודת הצוות ולמעקב אחר משימות כמנהל פרויקט.'):selected?.track==='finance'?t('Надаю доступ до всіх фінансових записів, зарплат і погодження чужих заявок.',
                'Даю доступ ко всем финансовым записям, зарплатам и согласованию чужих заявок.',
                'Allow all finance records, payroll and review of requests by others.',
                'מתן גישה לכל הרישומים הכספיים, לשכר ולאישור בקשות של אחרים.'):
                t('Надаю доступ до спільного рекламного каналу цього проєкту, його заявок і кампаній, AIO та AdsPower.',
                  'Даю доступ к общему рекламному каналу проекта, заявкам и кампаниям, AIO и AdsPower.',
                  'Share the project’s ad channel, its leads and campaigns, AIO and AdsPower.',
                  'מתן גישה לערוץ הפרסום של הפרויקט, ללידים, לקמפיינים, ל־AIO ול־AdsPower.')}
            </label>
            <button type="submit" className="ym-btn ym-primary" disabled={busy||!consent||!selected} data-crew-create>{d.demo?t('Запросити тестового учасника','Пригласить тестового участника','Invite a sample teammate','הזמנת עמית לדוגמה'):create}</button>
          </form>}
          {result?.link&&<div className="bc-join-link">
            <p>{t('Покажемо один раз. Діє 24 години. Надішліть особисто адресату.',
              'Покажем один раз. Действует 24 часа. Отправьте лично адресату.',
              'Shown once. Valid for 24 hours. Share it directly with the invitee.',
              'מוצג פעם אחת. בתוקף ל־24 שעות. שתפו ישירות עם המוזמן.')}</p>
            <input aria-label={title} data-crew-link dir="ltr" readOnly value={result.link} onFocus={e=>e.target.select()}/>
            <button className="ym-btn" onClick={()=>void copy()}>{copied?<Check size={16}/>:<Copy size={16}/>}{copied?t('Скопійовано','Скопировано','Copied','הועתק'):t('Копіювати посилання','Скопировать ссылку','Copy link','העתקת קישור')}</button>
          </div>}
          {result?.demo&&<strong>{code} · <bdi data-crew-sample>{result.code}</bdi></strong>}
          {result&&<button className="ym-link" onClick={clear}>{t('Ще одне запрошення','Ещё одно приглашение','New invitation','הזמנה נוספת')}</button>}
          {note&&<p role="status" data-crew-status>{note}</p>}
          <div className="bc-join-head"><strong>{t('Очікують на вхід','Ожидают входа','Pending invitations','הזמנות ממתינות')} · {d.pending.length}</strong>
            <button className="ym-icon" type="button" data-crew-refresh aria-label={t('Оновити','Обновить','Refresh','רענון')} onClick={query.revalidate}><RefreshCw size={16}/></button></div>
          {d.pending.map(row=><div key={row.id} className="bc-join-person" data-crew-pending>
            <strong dir="auto">{row.name} · {row.track.toUpperCase()}</strong>
            <small><bdi dir="ltr">{row.login}</bdi> · {new Date(row.expires).toLocaleString(locale)}</small>
            {!!row.claimed&&<form onSubmit={e=>{
              e.preventDefault()
              void run('activate',{id:row.id,code:String(new FormData(e.currentTarget).get('code'))})
            }}>
              <label>{code}<input name="code" dir="ltr" data-crew-code autoComplete="off" inputMode="numeric" pattern="[0-9]{8}" required maxLength={8} defaultValue={d.demo&&result?.id===row.id?result.code:''}/></label>
              <button type="submit" disabled={busy} className="ym-btn" data-crew-activate>{t('Активувати доступ','Активировать доступ','Activate access','הפעלת גישה')}</button>
            </form>}
            <button className="ym-link" data-crew-revoke type="button" disabled={busy} onClick={()=>void run('revoke',{id:row.id})}>{t('Відкликати','Отозвать','Revoke','ביטול')}</button>
          </div>)}
        </>}
        {err&&<p role="alert">{err}</p>}
      </section>
    </Modal>}
  </>
}
