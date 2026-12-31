// Same four locales as the private first-run screen. Server rendering
// keeps the entry links usable before the interaction module loads.
export const locales=['uk','en','ru','he']
export const base=l=>l==='uk'?'/':'/'+l+'/'
const lines={
  nav:['Можливості','Features','Возможности','יכולות'],
  catalog:['Каталог','Catalog','Каталог','קטלוג'],
  packages:['Усі пакети','All packages','Все пакеты','כל החבילות'],
  flows:['Процеси','Workflows','Процессы','תהליכים'],
  prices:['Вартість','Pricing','Стоимость','מחיר'],
  docs:['Довідка','Help','Справка','עזרה'],
  language:['Мова','Language','Язык','שפה'],
  menu:['Меню','Menu','Меню','תפריט'],
  launch:['Встановити','Install','Установить','התקנה'],
  infra:['Власна інфраструктура','Your infrastructure','Своя инфраструктура','תשתית משלכם'],
  top:['Ваш офіс','Your office','Ваш офис','המשרד שלכם'],
  bottom:['із власним','with private','со своим','עם'],
  ai:['ШІ','AI','ИИ','AI פרטי'],
  product:['Чат, завдання й агенти в одному просторі.','Chat, tasks and agents in one place.','Чат, задачи и агенты в одном месте.','צ׳אט, משימות וסוכנים במקום אחד.'],
  storage:['База даних на вашому сервері.','Your database stays on your server.','База данных на вашем сервере.','מסד הנתונים נשאר בשרת שלכם.'],
  start:['Налаштувати bOS','Set up bOS','Настроить bOS','הגדרת bOS'],
  demo:['Демо','Demo','Демо','הדגמה'],
  title:['Де запустити bOS?','Where will bOS run?','Где запустить bOS?','איפה יפעל bOS?'],
  cloud:['У хмарі','In the cloud','В облаке','בענן'],
  local:['На комп’ютері','On a computer','На компьютере','במחשב'],
  server:['На сервері','On your server','На сервере','בשרת שלכם'],
  first:['Від повідомлення до результату','From message to result','От сообщения до результата','מהודעה לתוצאה'],
  action:['Подивіться, як агент виконує завдання, перевірте звіт і поверніть його на уточнення. У демо всі дані вигадані.','Watch an agent work on a task, review the report and send it back for changes. The demo uses fictional data.','Посмотрите, как агент выполняет задачу, проверьте отчёт и верните его на доработку. В демо все данные вымышлены.','עקבו אחרי משימה של סוכן, בדקו את הדוח והחזירו אותו לתיקון. כל הנתונים בהדגמה בדויים.'],
  orbit:['Пройти сценарій у 3D','Try the 3D walkthrough','Пройти сценарий в 3D','לסיור בתלת־ממד'],
  play:['Перший день у команді','First day in a team','Первый день в команде','יום ראשון בצוות'],
  finance:['Спробувати фінанси','Explore finance','Попробовать финансы','סיור בכספים'],
  launchpad:['Встановлення','Installation','Установка','התקנה'],
  lead:['Оберіть місце для даних і спосіб роботи з ШІ. Ключі на цьому кроці не потрібні.','Choose where to store your data and how to run AI. No keys needed yet.','Выберите, где хранить данные и как запускать ИИ. На этом шаге ключи не нужны.','בחרו היכן לאחסן נתונים ואיך להפעיל את הבינה המלאכותית. בשלב זה לא צריך מפתחות.'],
  needs:['Що потрібно','What you need','Что нужно','מה נדרש'],
  compute:['Обчислення','Compute','Вычисления','ביצוע חישובים'],
  laptop:['Особистий офіс','Personal office','Личный офис','משרד אישי'],
  fresh:['Власний сервер','Your server','Свой сервер','שרת משלכם'],
  gpuInfo:['Офіс працює постійно. GPU прокидається на запит і може зупинятися після відповіді.','The office stays online. A request can wake the GPU, which can pause again after a reply.','Офис работает постоянно. GPU запускается по запросу и может останавливаться после ответа.','המשרד נשאר זמין. בקשה יכולה להעיר את המעבד הגרפי והוא יכול לחזור להשהיה לאחר התשובה.'],
  cpuInfo:['Офіс і модель на одній машині. Окремий GPU не потрібен, відповіді можуть тривати довше.','The office and model share one machine. No GPU rental. Replies may take longer.','Офис и модель на одной машине. Аренда GPU не нужна, ответы могут занять больше времени.','המשרד והמודל פועלים באותה מכונה. אין צורך בשכירת GPU. התשובות עשויות לקחת יותר זמן.'],
  webInfo:['Тільки вебофіс для команди. Завдання, чати й доступ до даних без завантаження моделі.','Team web office only. Tasks, chat and data access without downloading a model.','Только веб-офис для команды. Задачи, чаты и доступ к данным без загрузки модели.','משרד אינטרנטי בלבד. משימות, צ׳אט וגישה לנתונים בלי הורדת מודל.'],
  localInfo:['Виберіть пакет для свого комп’ютера. Після першого завантаження моделі можна працювати офлайн.','Choose your desktop kit. Work offline after the first model download.','Выберите пакет для своего компьютера. После первой загрузки модели можно работать офлайн.','בחרו חבילה למחשב שלכם. לאחר הורדת המודל הראשונית אפשר לעבוד ללא רשת.'],
  ownInfo:['Майстер підготує команду для чистого сервера з публічною IPv4.','Get a setup command for a clean server with a public IPv4 address.','Мастер подготовит команду для чистого сервера с публичным IPv4.','האשף יכין פקודת התקנה עבור שרת נקי עם כתובת IPv4 ציבורית.'],
  noAI:['Без ШІ','No AI','Без ИИ','ללא AI'],
  onlyOffice:['Вебофіс','Web office','Веб-офис','משרד אינטרנטי'],
  calc:['Розрахувати вартість','Estimate cost','Рассчитать стоимость','חישוב מחיר'],
  next:['Продовжити','Continue','Продолжить','המשך'],
  model:['Модель','Model','Модель','מודל'],
  machine:['Вибрати пакет','Choose package','Выбрать пакет','בחירת חבילה'],
  receive:['Підготувати команду','Get command','Получить команду','הכנת פקודה'],
  see:['Переглянути тарифи','Show plans','Показать тарифы','הצגת מחירים'],
  limit:['Орієнтир за календарний місяць','Calendar month estimate','Ориентир за календарный месяц','הערכה לחודש קלנדרי'],
  estimate:['Точна ціна у вашому кабінеті до оплати.','Confirm current rates in your account before payment.','Точная цена в вашем аккаунте до оплаты.','בדקו מחיר עדכני בחשבון לפני תשלום.'],
  localCost:['Без оренди сервера','No server rental','Без аренды сервера','אין צורך בשכירת שרת'],
  command:['Команда для Ubuntu','Ubuntu command','Команда для Ubuntu','פקודה עבור Ubuntu'],
  join:['Маєте запрошення?','Have an invitation?','Есть приглашение?','קיבלתם הזמנה?'],
  team:['Приєднатися до команди','Join a team','Присоединиться к команде','הצטרפות לצוות'],
  invite:['Відкрийте особисте посилання від власника команди в браузері. Звірте адресу офісу й роль. Якщо запрошення прострочене, попросіть нове. Власний сервер не потрібен.','Open the private invitation from your team owner in a browser. Check the office address and your role. If the link expired, request a fresh one. You do not need a server.','Откройте в браузере личную ссылку от владельца команды. Проверьте адрес офиса и роль. Если приглашение устарело, запросите новое. Свой сервер не нужен.','פתחו בדפדפן את ההזמנה האישית מבעלי הצוות. ודאו שכתובת המשרד והתפקיד נכונים. אם התוקף פג, בקשו הזמנה חדשה. אין צורך בשרת משלכם.'],
  old:['Архів Mac 8.0','Mac 8.0 archive','Архив Mac 8.0','ארכיון Mac 8.0'],
  dev:['Код і пакети агентів','Source and agent kits','Код и пакеты агентов','קוד וחבילות סוכנים'],
  care:['Резервні копії та оновлення','Backups and updates','Копии и обновления','גיבויים ועדכונים'],
  principles:['Принципи','Principles','Принципы','עקרונות'],
  skip:['До вмісту','Skip to content','К содержанию','דילוג לתוכן'],
  disk:['Диск','Disk','Диск','דיסק'],
  ownGpu:['ШІ працює на окремому GPU у Vast.ai.','AI runs on a separate Vast.ai GPU.','ИИ работает на отдельном GPU в Vast.ai.','המודל פועל על מעבד גרפי נפרד ב־Vast.ai.'],
  resume:['Повернутися до замовлення','Resume order','Вернуться к заказу','חזרה להזמנה'],
  download:['Завантаження','Download','Загрузка','הורדה']
}
export function content(lang){
  const i=locales.indexOf(lang)
  if(i<0)throw Error('Unsupported language')
  return Object.fromEntries(Object.entries(lines).map(([k,row])=>{
    if(row.length!==locales.length||!row[i])throw Error('Missing translation for '+k)
    return [k,row[i]]
  }))
}
