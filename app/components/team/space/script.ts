import {BarChart3,BookmarkCheck,CalendarClock,ChartCandlestick,ContactRound,Globe2,
  Layers3,Network,PanelsTopLeft,UserRound,Users} from 'lucide-react'
import type {words} from '../../../lib/journey'
import type {WorkEvent,Source} from '../../work-activity'
import type {Orbit} from './crew'

type Words=ReturnType<typeof words>
type Event=WorkEvent['event']
export function script(w:Words){
  const apps={
    home:[0,'bOS',Layers3],
    tasks:[1,w('Завдання','Задачи','Tasks','משימות'),BookmarkCheck],
    client:[2,w('Клієнт','Клиент','Customer','לקוח'),UserRound],
    crm:[3,'CRM',ContactRound],
    ads:[4,'AdsPower',PanelsTopLeft],
    aio:[5,'AIO',Network],
    tracker:[6,'Tracker',BarChart3],
    calendar:[1,w('Календар','Календарь','Calendar','לוח שנה'),CalendarClock],
    team:[2,w('Команда','Команда','Team','צוות'),Users],
    finance:[1,'bOS Finance',BarChart3],
    trading:[3,'Trading',ChartCandlestick],
  } as const
  type App=keyof typeof apps
  type Line=[App,string,string?]
  const opened=w('Відкрито','Открыто','Opened','פתיחה')
  const actions:Record<Event,Line>={
    'agent.received':['home',w('Dot отримав запит','Dot получил запрос','Dot received a question','Dot קיבל בקשה')],
    'agent.returned':['home',w('Відповідь Dot прийнято в чаті','Ответ Dot принят в чате','Dot draft received in chat','תשובת Dot התקבלה בצ׳אט')],
    'agent.reply':['home',w('Збережено відповідь Dot','Ответ Dot сохранён','Dot reply saved','התשובה של Dot נשמרה')],
    'agent.check':['home',w('Dot звірив пріоритети','Dot сверил приоритеты','Dot checked priorities','Dot בדק סדרי עדיפויות')],
    'finance.open':['finance',w('Перегляд фінансів і витрат','Просмотр финансов и расходов','Viewed finances and expenses','צפייה בכספים ובהוצאות')],
    'standards.open':['home',w('Перегляд стандартів','Просмотр стандартов','Read the standards','צפייה בנהלים')],
    'finance.posted':['finance',w('Подія в обліку','Операция учёта','Recorded a finance event','רישום אירוע כספי')],
    'finance.reviewed':['finance',w('Перегляд запиту','Решение по запросу','Reviewed a request','בדיקת בקשה')],
    'finance.matched':['finance',w('Звірка виписки','Сверка выписки','Reconciled statement','התאמת דף חשבון')],
    'work.open':['home',w('Вхід у 3D-простір','Вход в 3D-пространство','Entered the 3D workspace','כניסה למרחב התלת ממדי')],
    'team.open':['team',w('Відкрито команду','Открыта команда','Opened team directory','פתיחת רשימת הצוות')],
    'calendar.open':['calendar',w('Перегляд календаря','Просмотр календаря','Viewed calendar','צפייה בלוח השנה')],
    'planning.open':['tasks',w('Перегляд плану','Просмотр плана','Viewed plan','צפייה בתכנית')],
    'trading.open':['trading',opened+' Trading'],
    'task.created':['tasks',w('Створено завдання','Создана задача','Created a task','יצירת משימה')],
    'task.started':['tasks',w('Робота над завданням','Работа над задачей','Task in progress','משימה בביצוע')],
    'task.changed':['tasks',w('Змінено чекліст','Изменён чек-лист','Checklist changed','רשימת המשימה השתנתה')],
    'task.checked':['tasks',w('Виконано крок завдання','Выполнен шаг задачи','Completed a checklist step','הושלם שלב במשימה')],
    'task.unchecked':['tasks',w('Крок знову в роботі','Шаг снова в работе','Reopened a checklist step','שלב במשימה נפתח מחדש')],
    'task.done':['tasks',w('Завдання виконано','Задача выполнена','Completed a task','המשימה הושלמה')],
    'crm.open':['crm',opened+' CRM'],
    'lead.open':['client',w('Відкрито заявку','Открыта заявка','Opened a lead','פתיחת ליד')],
    'lead.started':['client',w('Заявку взято в роботу','Заявка в работе','Started working a lead','תחילת טיפול בליד')],
    'lead.qualified':['crm',w('Збережено кваліфікацію','Сохранена квалификация','Saved qualification','שמירת סיווג')],
    'lead.call':['client',w('Записано результат дзвінка','Записан результат звонка','Logged a call outcome','תיעוד תוצאת שיחה')],
    'lead.assigned':['crm',w('Змінено відповідального','Изменён ответственный','Updated lead assignment','עדכון אחראי')],
    'lead.updated':['crm',w('Оновлено заявку','Заявка обновлена','Updated a lead','עדכון ליד')],
    'lead.comment':['client',w('Додано коментар до заявки','Добавлен комментарий к заявке','Added a lead note','הוספת הערה לליד')],
    'customer.open':['client',w('Відкрито картку клієнта','Открыта карточка клиента','Opened customer record','פתיחת כרטיס לקוח')],
    'customer.reply':['client',w('Відповідь клієнту','Ответ клиенту','Replied to customer','מענה ללקוח')],
    'customer.lesson':['client',w('Надіслано вправу','Отправлено упражнение','Shared an exercise','נשלח תרגיל')],
    'customer.guide':['client',w('Надіслано підказку','Отправлена подсказка','Shared a tip','נשלחה הנחיה')],
    'customer.follow':['client',w('Додано наступний крок','Добавлен следующий шаг','Logged follow-up','תיעוד מעקב')],
    'customer.document':['client',w('Надіслано документ','Отправлен документ','Sent a document','שליחת מסמך')],
    'customer.date':['client',w('Запропоновано час','Предложено время','Proposed a meeting time','הוצע זמן לפגישה')],
    'customer.point':['client',w('Вказано на елемент сторінки','Отмечен элемент страницы','Pointed out a page element','הצבעה על רכיב בדף')],
    'customer.offer':['client',w('Запрошення до перегляду','Приглашение к просмотру','Offered a shared view','הזמנה לצפייה משותפת')],
    'tracker.open':['tracker',opened+' Tracker'],
    'campaigns.open':['tracker',w('Перегляд кампаній','Просмотр кампаний','Viewed campaigns','צפייה בקמפיינים')],
    'tracker.copied':['tracker',w('Скопійовано посилання кампанії','Скопирована ссылка кампании','Copied campaign link','הועתק קישור לקמפיין')],
    'aio.open':['aio',opened+' AIO'],
    'aio.link':['aio',w('Скопійовано посилання з AIO','Скопирована ссылка из AIO','Copied a link from AIO','הועתק קישור מ־AIO')],
    'aio.dashboard':['aio',w('Огляд AIO','Обзор AIO','AIO overview','סקירת AIO')],
    'aio.campaigns':['aio',w('Кампанії AIO','Кампании AIO','AIO campaigns','קמפיינים ב־AIO')],
    'aio.sources':['aio',w('Джерела трафіку AIO','Источники трафика AIO','AIO traffic sources','מקורות תנועה ב־AIO')],
    'aio.destinations':['aio',w('Напрямки AIO','Направления AIO','AIO destinations','יעדים ב־AIO')],
    'aio.return':['home',w('Повернення з AIO','Возврат из AIO','Returned from AIO','חזרה מ־AIO')],
    'adspower.open':['ads',opened+' AdsPower'],
    'adspower.start':['ads',w('Запит запуску профілю','Запрос запуска профиля','Requested a profile launch','בקשה להפעלת פרופיל')],
    'adspower.active':['ads',w('Профіль AdsPower активний','Профиль AdsPower активен','AdsPower profile active','פרופיל AdsPower פעיל')],
    'adspower.desktop':['ads',w('Запущено AdsPower на Mac','Запущен AdsPower на Mac','Opened AdsPower on Mac','פתיחת AdsPower ב־Mac')],
    'adspower.return':['home',w('Повернення з AdsPower','Возврат из AdsPower','Returned from AdsPower','חזרה מ־AdsPower')],
    'ads.google':['ads','Google Ads','Google Ads'],
    'ads.meta':['ads','Meta Ads','Meta Ads'],
    'ads.reddit':['ads','Reddit Ads','Reddit Ads'],
    'ads.tiktok':['ads','TikTok Ads','TikTok Ads'],
    'ads.snap':['ads','Snapchat Ads','Snapchat Ads'],
    'ads.other':['ads',w('Інша рекламна платформа','Другая рекламная платформа','Other ad platform','פלטפורמת פרסום אחרת'),'Ads'],
  }
  const sources:Record<Source,string>={
    app:w('Інтерфейс bOS','Интерфейс bOS','bOS interface','ממשק bOS'),
    server:w('Підтверджено сервером','Подтверждено сервером','Server confirmed','אישור השרת'),
    declared:w('Позначка співробітника','Отметка сотрудника','Team member’s note','דיווח עובד'),
    demo:w('Сценарій демо','Сценарий демо','Demo scenario','תרחיש הדגמה'),
  }
  const seats=[apps.home,apps.tasks,apps.client,apps.crm,apps.ads,apps.aio,apps.tracker]
  const speaker=(e:Pick<WorkEvent,'label'>)=>e.label??w('Колишній учасник','Бывший участник','Former member','חבר צוות לשעבר')
  const line=(e:WorkEvent)=>{
    const [key,message,alt]=actions[e.event]??actions['work.open']
    const [slot,app,Icon]=apps[key]
    const name=speaker(e)
    const role=e.role==='manager'?'Sales':['affiliate','buying_head'].includes(e.role)?'Buying':e.role==='owner'?'Owner':null
    return {name,role,Icon:alt?Globe2:Icon,app:alt??app,slot,message,origin:sources[e.source]}
  }
  return {line,seats,speaker,describe:(e:Event)=>actions[e]?.[1]}
}
export type Script=ReturnType<typeof script>
const shades=['#92f7e2','#ffc78e','#beacff','#85d6ff','#ffacf5','#fbef9a','#91b9ff']
export function actors(script:Script,steps:WorkEvent[],index:number){
  const ids=[...new Set(steps.map(e=>e.person))],occupied=new Map<number,number>(),team=new Set<string>()
  const orbits:Orbit[]=[]
  let prior:WorkEvent|undefined
  const current=steps[index]
  if(current){
    for(let i=index-1;i>=0;i--)if(steps[i].person===current.person){prior=steps[i];break}
    for(let i=index;i>=0&&orbits.length<6;i--){
      const e=steps[i]
      if(team.has(e.person)||current.at-e.at>30*60000)continue
      team.add(e.person)
      const slot=script.line(e).slot,lane=occupied.get(slot)??0
      occupied.set(slot,lane+1)
      orbits.push({slot,color:shades[ids.indexOf(e.person)%shades.length],highlight:i===index,active:true,send:[],
        route:{from:i===index&&prior&&current.at-prior.at<=30*60000?script.line(prior).slot:slot,lane}})
    }
  }
  return {orbits,prior,team:[...team]}
}
