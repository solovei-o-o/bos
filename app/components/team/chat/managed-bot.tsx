import {Check,ExternalLink} from 'lucide-react'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
export type Manager={stage:'available'|'verify'|'create'|'ready'|'expired'|'held'|'unavailable';url?:string;handle?:string;until?:number}

export function Setup({slot,busy,run}:{slot:Manager;busy:boolean;run:(command:Record<string,unknown>)=>Promise<void>}){
  const {locale}=useI18n(),w=words(locale),{stage,url,handle}=slot
  const verify=stage==='verify',create=stage==='create',ready=stage==='ready'
  const allowed=url&&(verify?/^https:\/\/t\.me\/\w{4,32}\?start=bx_[0-9a-f]{48}$/.test(url):/^https:\/\/t\.me\/newbot\/\w{4,32}\/\w{4,32}\?name=bOS$/.test(url))
  return <section className="bt-manager" data-bot-stage={stage} aria-live="polite">
    <strong>{w('Бот компанії','Бот компании','Company bot','בוט ארגוני')}</strong>
    <p>{w('Один бот на компанію. Особисті профілі підключаються окремо.','Один бот на компанию. Личные профили подключаются отдельно.','One bot per company. Each member links their own profile.','בוט אחד לארגון. כל חבר מחבר פרופיל אישי.')}</p>
    {(verify||create||ready)&&<div className="bt-steps" aria-hidden>{[verify,create,ready].map((current,i)=><i key={i} data-now={current} data-done={ready||create&&i===0}/>)}</div>}
    {(stage==='available'||stage==='expired')&&<button type="button" className="ym-btn ym-primary" disabled={busy} onClick={()=>void run({action:'managed_start'})}>
      {stage==='expired'?w('Поновити посилання','Обновить ссылку','Renew link','חידוש הקישור'):w('Створити через Telegram','Создать через Telegram','Create with Telegram','יצירה דרך Telegram')}</button>}
    {verify&&<p>{w('1 із 3 · Відкрий Telegram і натисни Start зі свого акаунта. Тримай посилання при собі.','1 из 3 · Открой Telegram и нажми Start со своего аккаунта. Не пересылай ссылку.','1 of 3 · Open Telegram and press Start from your account. Keep this link private.','1 מתוך 3 · פתחו את Telegram ולחצו על Start מהחשבון שלכם. שמרו את הקישור פרטי.')}</p>}
    {create&&<p>{w('2 із 3 · Підтвердь створення у тому самому Telegram. Залиш запропонований username, назву можна змінити.','2 из 3 · Подтверди создание в том же Telegram. Сохрани предложенный username, имя можно изменить.','2 of 3 · Confirm creation in the same Telegram account. Keep the suggested username. The display name can change.','2 מתוך 3 · אשרו יצירה באותו חשבון Telegram. שמרו את שם המשתמש המוצע. אפשר לשנות את שם התצוגה.')}</p>}
    {handle&&<bdi dir="ltr">@{handle}</bdi>}
    {allowed&&(verify||create)&&<a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="ym-btn ym-primary">
      {verify?w('Підтвердити Telegram','Подтвердить Telegram','Verify Telegram','אימות Telegram'):w('Створити бота','Создать бота','Create bot','יצירת בוט')} <ExternalLink size={16}/></a>}
    {allowed&&slot.until&&<small>{w('До','До','Until','עד')} {new Date(slot.until).toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit'})}</small>}
    {ready&&<button type="button" className="ym-btn ym-primary" disabled={busy} onClick={()=>void run({action:'managed_accept',handle})}><Check size={16}/>{w('3 із 3 · Підключити бота','3 из 3 · Подключить бота','3 of 3 · Connect bot','3 מתוך 3 · חיבור הבוט')}</button>}
    {stage==='held'&&<p>{w('Власник або ім’я бота змінилися. Синхронізацію призупинено до перевірки.','Сменился владелец или имя бота. Синхронизация приостановлена.','Bot ownership or username changed. Sync is paused for review.','הבעלות או שם המשתמש השתנו. הסנכרון הושהה לבדיקה.')}</p>}
    {stage==='unavailable'&&<p>{w('Сервіс тимчасово недоступний.','Сервис временно недоступен.','Service temporarily unavailable.','השירות לא זמין כעת.')}</p>}
  </section>
}
