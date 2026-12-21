import {officeRoutes} from '../lib/server-seat.ts'
import {api,me,managedSubmission,local,lang,language,company,rolePath} from './client.mjs'
const l=language(),t=local(l)
lang(l)
const root=document.getElementById('root')
const signout='/signout-with-chatgpt?return_to=%2F'
const params=new URLSearchParams(location.hash.slice(1))
let code=params.get('join')
if(params.has('join'))history.replaceState(null,'','/join')
const el=(type,txt,cls)=>{
  const v=document.createElement(type)
  if(txt)v.textContent=txt
  if(cls)v.className=cls
  return v
}
function start(head,description,call,fn,identity){
  const main=el('main','','gate'),panel=el('section','','welcome')
  const mark=el('div','bOS 8.0 Infinity','wordmark')
  const emblem=el('img')
  emblem.src=document.querySelector('link[rel=icon]').href
  emblem.alt=''
  panel.append(mark,emblem,el('h1',company),el('h2',head))
  if(identity)panel.append(el('b',identity,'account-name'))
  panel.append(el('p',description))
  if(fn){
    const a=el(typeof fn==='string'?'a':'button',call,'cta')
    if(typeof fn==='string'){a.href=fn;a.target='_top'}else a.onclick=async()=>{
      a.disabled=true
      try{await fn()}catch(e){a.disabled=false;error(e)}
    }
    panel.append(a)
  }
  if(identity){
    const a=el('a',t('Змінити акаунт ChatGPT','Switch ChatGPT account','Сменить аккаунт ChatGPT','החלפת חשבון ChatGPT'),'switch-account')
    a.href=signout;a.target='_top';panel.append(a)
  }
  main.append(panel)
  root.replaceChildren(main)
}
function error(e){
  const gone=e?.message==='expired'
  start(gone?t('Посилання втратило чинність','That link is no longer valid','Ссылка недействительна','הקישור כבר אינו תקף'):t('Не вдалося відкрити простір','Couldn’t open the workspace','Не удалось открыть пространство','לא ניתן לפתוח את סביבת העבודה'),
    gone?t('Попроси власника про нове запрошення.','Ask the owner for a fresh invitation.','Попроси у владельца новое приглашение.','אפשר לבקש הזמנה חדשה מהבעלים.'):t('Перевір з’єднання й спробуй ще раз.','Check your connection and try again.','Проверь подключение и повтори попытку.','כדאי לבדוק את החיבור ולנסות שוב.'),
    t('Спробувати знову','Retry','Повторить','ניסיון נוסף'),()=>init())
}
async function init(){
  if(code){await api('stage',{code});code=null}
  const state=await me()
  if(state.status==='ready'){
    lang(state.prefs.language||l)
    const route=Object.keys(rolePath).find(k=>rolePath[k]===location.pathname)||state.prefs.start
    // Resolve office deep links before mounting the unrelated Dot shell.
    if(Object.hasOwn(officeRoutes,route)){location.replace(officeRoutes[route]);return}
    const {run}=await import('__APP__')
    return run(state,root)
  }
  if(state.status==='signin'){
    const join=location.pathname==='/join'
    start(t('Робочий простір команди','Team workspace','Рабочее пространство команды','סביבת העבודה של הצוות'),
      join?t('Увійди, щоб переглянути своє запрошення.','Sign in to review your invitation.','Войди, чтобы просмотреть приглашение.','כניסה להצגת ההזמנה שלך.'):t('Використовуй акаунт ChatGPT, з яким ти приєднався до команди.','Use the ChatGPT account you joined with.','Используй аккаунт ChatGPT, с которым ты присоединился к команде.','יש להיכנס באמצעות חשבון ChatGPT ששימש אותך בהצטרפות.'),
      t('Увійти через ChatGPT','Continue with ChatGPT','Войти через ChatGPT','כניסה עם ChatGPT'),'/signin-with-chatgpt?return_to='+encodeURIComponent(location.pathname))
    return
  }
  if(state.status==='enroll'||state.status==='join'){
    const submission=managedSubmission()
    const founder=state.status==='enroll'
    const title=founder?t('Власник','Owner','Владелец','בעלים'):state.role==='assistant'?t('Помічник власника','Owner’s assistant','Помощник владельца','עוזר הבעלים'):state.role==='buyer'?t('Баєр','Media buyer','Байер','רכישת מדיה'):t('Фінанси','Finance','Финансы','כספים')
    start(title,founder?t('Підтвердь свій профіль. Запрошення для команди будуть доступні тільки тобі.','Confirm your profile. Only you will see the team invitation links.','Подтверди профиль. Приглашения будут доступны только тебе.','אישור הפרופיל יאפשר לך לגשת להזמנות הצוות.'):
      t('Команда побачить твоє ім’я. Робочі дії фіксуються в журналі. Особисті розмови з Dot залишаються приватними.','The team sees your name. Work activity is logged. Your Dot conversation stays private.','Команда видит твоё имя. Рабочие действия фиксируются. Чат с Dot остаётся личным.','הצוות רואה את שמך. פעולות העבודה מתועדות. שיחות Dot נשארות פרטיות.'),
      founder?t('Відкрити простір','Open workspace','Открыть пространство','פתיחת סביבת העבודה'):t('Прийняти запрошення','Accept invitation','Принять приглашение','אישור ההזמנה'),
      async()=>{await submission.submit(state.status,{role:state.role});history.replaceState(null,'','/');await init()},state.name)
    return
  }
  start(t('Потрібне запрошення','Invitation required','Нужно приглашение','נדרשת הזמנה'),
    t('Відкрий персональне посилання від власника. Якщо ти вже у команді, перевір акаунт ChatGPT.','Open your invitation from the owner. Already joined? Check your ChatGPT account.','Открой личную ссылку от владельца. Если ты уже в команде, проверь аккаунт ChatGPT.','יש לפתוח את ההזמנה מבעלי המרחב או לבדוק שנכנסת לחשבון ChatGPT הנכון.'),null,null,state.name)
}
addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
init().catch(error)
