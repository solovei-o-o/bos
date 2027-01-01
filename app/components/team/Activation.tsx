import {useEffect,useState} from 'react'
import {ArrowRight,CircleCheck,Clock3,ShieldAlert} from 'lucide-react'
import {words,type Language} from '../../lib/journey'
import {watchReads} from '../../lib/refresh-loop'
import {crewHome} from '../../lib/workspace-entry.mjs'

type Status='waiting'|'active'|'closed'|'unavailable'
export type Claim={code:string;expires:number;ticket?:string}
type Props={retire:(closed:boolean)=>void;lang:Language;track:string;claim:Claim;read:<T>(data:object,signal?:AbortSignal)=>Promise<T>}

export function Activation({lang,track,claim,read,retire}:Props){
  const t=words(lang),ticket=claim.ticket
  const [state,update]=useState<Status>(ticket?'waiting':'unavailable')
  const [paused,pause]=useState(false)
  const [confirmed,confirm]=useState(false)
  useEffect(()=>{
    if(!ticket||state!=='waiting')return
    const started=Date.now()
    const subscription=watchReads(async outer=>{
      try{
        const signal=AbortSignal.any([outer,AbortSignal.timeout(9000)])
        const result=await read<{state:Status}>({action:'watch',ticket},signal)
        if(outer.aborted)return
        if(!['active','closed','waiting','unavailable'].includes(result.state))throw Error()
        pause(false)
        update(result.state)
        if(result.state==='closed')retire(true)
      }catch{if(!outer.aborted)pause(true)}
    },()=>{
      const elapsed=Date.now()-started
      return elapsed<90000?2400:elapsed<360000?8000:25000
    },{delay:1200,focus:true,online:true})
    return subscription.stop
  },[ticket,read,state,retire])
  // A reload cannot restore the one-use link or the code. Warn while the
  // employee still needs it. Never write these values to client storage.
  const waiting=state==='waiting'||state==='unavailable'&&!confirmed
  useEffect(()=>{
    if(!waiting)return
    const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true}
    window.addEventListener('beforeunload',guard)
    return ()=>window.removeEventListener('beforeunload',guard)
  },[waiting])
  const ready=state==='active',closed=state==='closed'
  const Icon=ready?CircleCheck:closed?ShieldAlert:Clock3
  return <section className="bj-progress" data-activation={state}>
    <strong role="status"><Icon aria-hidden size={21}/>{ready?
      t('Власник підтвердив доступ','Владелец подтвердил доступ','Access approved','הגישה אושרה'):closed?
      t('Запрошення закрито','Приглашение закрыто','Invitation closed','ההזמנה נסגרה'):
      t('Чекаємо на підтвердження','Ожидаем подтверждения','Waiting for approval','ממתינים לאישור')}</strong>
    {closed?<p>{t('Попросіть у власника нове посилання.','Запросите у владельца новую ссылку.','Ask the owner for a new link.','בקשו קישור חדש מבעלי החברה.')}</p>:
    waiting?<><div className="bj-code" data-join="code" dir="ltr">{claim.code}</div>
      <p>{t('Назвіть цей код власнику приватно. Пароль залиште собі. Збережіть вкладку відкритою.',
        'Сообщите код владельцу лично. Пароль оставьте себе. Оставьте вкладку открытой.',
        'Tell the owner this code privately. Keep your password to yourself. Leave this tab open.',
        'מסרו את הקוד לבעלים בפרטיות. שמרו את הסיסמה לעצמכם והשאירו לשונית זו פתוחה.')}</p>
      {state==='waiting'?<small role="status">{paused?
        t('Зв’язок перервався. Повторимо перевірку автоматично.','Связь прервалась. Повторим проверку автоматически.',
          'Connection interrupted. We will check again automatically.','החיבור נותק. הבדיקה תתחדש אוטומטית.'):
        t('Вхід з’явиться тут після підтвердження.','Вход появится здесь после подтверждения.',
          'Sign-in will appear here after approval.','אפשרות הכניסה תופיע כאן לאחר האישור.')}</small>:<>
        <small>{t('Не вдалося перевірити стан. Уточніть у власника, чи доступ уже надано.',
          'Не удалось проверить статус. Уточните у владельца, открыт ли доступ.',
          'Status unavailable. Check with the owner before continuing.','הסטטוס אינו זמין. ודאו עם הבעלים לפני המשך.')}</small>
        <button type="button" onClick={()=>confirm(true)} data-join="confirm">
          {t('Я отримав підтвердження','У меня есть подтверждение','The owner confirmed','קיבלתי אישור')}</button>
      </>}
    </>:<>
      <p>{t('Увійдіть зі своєю адресою та паролем, який щойно створили.','Войдите со своим адресом и только что созданным паролем.',
        'Sign in with your email and the password you just created.','היכנסו עם כתובת הדוא״ל והסיסמה שיצרתם.')}</p>
      <button type="button" onClick={()=>location.assign('/work')} data-join="desk">
        {t('Увійти у вебпанель','Войти в веб-панель','Sign in to the web workspace','כניסה למרחב האינטרנטי')}<ArrowRight size={18}/></button>
      <a href={crewHome(track)}>{t('Класичний офіс','Классический офис','Classic office','משרד קלאסי')}</a>
      {!ready&&<button type="button" className="bj-restore" onClick={()=>confirm(false)}>
        {t('Показати код','Показать код','Show code','הצגת הקוד')}</button>}
    </>}
  </section>
}
