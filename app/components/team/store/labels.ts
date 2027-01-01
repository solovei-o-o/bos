import {appPackages,languages,pairs,servicePackages,type Caption,type Product,type Service} from '../../../lib/package-catalog.ts'
type Localized=Record<string,Caption>
const copy={
  title:['Склад офісу','Office setup','Состав офиса','הרכב המשרד'],
  invalidLink:['Не вдалося прочитати набір з посилання. Виберіть компоненти в каталозі.','This link does not describe an available set. Choose items in the catalog.','Не удалось прочитать набор из ссылки. Выберите компоненты в каталоге.','לא ניתן לקרוא את הערכה מהקישור. בחרו רכיבים בקטלוג.'],
  share:['Скопіювати посилання','Copy setup link','Скопировать ссылку','העתקת קישור לערכה'],
  shareHint:['У посиланні лише вибрані компоненти. Відкриття покаже склад для перевірки.','The link contains only your choices. Opening it shows a preview.','В ссылке только выбранные компоненты. При открытии появится предпросмотр.','הקישור כולל רק את הבחירה שלך. פתיחה תציג תצוגה מקדימה.'],
  browse:['Обрати застосунки','Choose apps','Выбрать приложения','בחירת יישומים'],
  exit:['Закрити','Close','Закрыть','סגירה'],
  back:['Назад','Back','Назад','חזרה'],
  workflow:['За процесом','By workflow','По процессу','לפי תהליך'],
  workflowTitle:['Застосунки для процесу','Apps for this workflow','Приложения для процесса','יישומים לתהליך'],
  modules:['Модулі','Modules','Модули','מודולים'],
  apps:['Застосунки','Apps','Приложения','יישומים'],
  connectors:['Конектори','Connectors','Коннекторы','מחברים'],
  filter:['Знайти застосунок або сервіс','Find an app or service','Найти приложение или сервис','חיפוש יישום או שירות'],
  select:['Обрати','Select','Выбрать','בחירה'],
  selected:['Обрано','Selected','Выбрано','נבחר'],
  ready:['Уже встановлено','Already installed','Уже установлено','כבר הותקן'],
  added:['Додати','Add','Добавить','הוספה'],
  removed:['Прибрати','Remove','Убрать','הסרה'],
  keep:['Залишається','Stays installed','Остаётся','נשאר מותקן'],
  review:['Перевірити вибір','Review selection','Проверить выбор','בדיקת הבחירה'],
  install:['Застосувати зміни','Apply changes','Применить изменения','החלת השינויים'],
  choose:['Використати цей набір','Use this setup','Использовать набор','שימוש בהרכב זה'],
  plan:['Передати в майстер','Use in installer','Передать в мастер','העברה להתקנה'],
  duplicate:['Усе з файлу вже обрано.','All items in the file are selected.','Всё из файла уже выбрано.','כל הפריטים בקובץ כבר נבחרו.'],
  save:['Завантажити набір','Download setup','Скачать набор','הורדת ההרכב'],
  file:['Зберегти окремо','Download separately','Сохранить отдельно','הורדה נפרדת'],
  load:['З файлу','From file','Из файла','מקובץ'],
  loaded:['Вибір з файлу','Selection from file','Выбор из файла','בחירה מקובץ'],
  replace:['Лише з файлу','Only these items','Только из файла','רק הפריטים האלה'],
  invalid:['Виберіть файл .bos.json, створений у цьому каталозі.','Use a .bos.json file from this catalog.','Выберите файл .bos.json из этого каталога.','יש לבחור קובץ ‎.bos.json מקטלוג זה.'],
  profile:['Швидкий вибір','Presets','Быстрый выбор','בחירה מהירה'],
  all:['Увесь офіс','Full office','Весь офис','משרד מלא'],
  base:['Тільки основа','Essentials only','Только основа','רק הבסיס'],
  team:['Співпраця','Teamwork','Совместная работа','עבודת צוות'],
  sales:['Продажі','Sales','Продажи','מכירות'],
  traffic:['Маркетинг','Marketing','Маркетинг','שיווק'],
  any:['Усі модулі','All modules','Все модули','כל המודולים'],
  entire:['Весь модуль','Whole module','Весь модуль','כל המודול'],
  list:['Вибрати окремо','Pick individual apps','Выбрать отдельно','בחירת יישומים'],
  always:['Завжди доступні','Always included','Всегда доступны','תמיד זמינים'],
  reset:['Скасувати зміни','Reset changes','Отменить изменения','ביטול שינויים'],
  empty:['Нічого не знайдено','No matches','Ничего не найдено','אין תוצאות'],
  clear:['Скинути пошук','Clear search','Сбросить поиск','איפוס החיפוש'],
  busy:['Зберігаю…','Saving…','Сохраняю…','בשמירה…'],
  finished:['Склад офісу оновлено','Office updated','Состав офиса обновлён','המשרד עודכן'],
  pass:['Пароль власника bOS','bOS owner password','Пароль владельца bOS','סיסמת הבעלים של bOS'],
  auth:['Перевірте пароль власника.','Check the owner password.','Проверьте пароль владельца.','יש לבדוק את סיסמת הבעלים.'],
  stale:['Налаштування вже змінилися. Оновіть список і звірте вибір.','Settings changed. Reload the list and review your selection.','Настройки изменились. Обновите список и проверьте выбор.','ההגדרות השתנו. יש לרענן ולבדוק את הבחירה.'],
  failed:['Не вдалося підтвердити зміни. Оновіть список.','Could not confirm changes. Reload the list.','Не удалось подтвердить изменения. Обновите список.','לא ניתן לאשר שינויים. יש לרענן.'],
  reload:['Оновити список','Reload list','Обновить список','רענון הרשימה'],
  manage:['Налаштувати','Set up','Настроить','הגדרה'],
  check:['Перевірити доступ','Check access','Проверить доступ','בדיקת גישה'],
  linked:['Доступ збережено','Credentials saved','Доступ сохранён','פרטי גישה נשמרו'],
  disconnect:['Спершу від’єднайте цей сервіс у підключеннях.','Disconnect this service in Connections first.','Сначала отключите этот сервис в подключениях.','יש לנתק תחילה את השירות במסך החיבורים.'],
  noServices:['Без додаткових сервісів','No additional services','Без дополнительных сервисов','ללא שירותים נוספים'],
  pending:['Дозвіл на читання ви надаєте окремо в офісі.','You grant read access separately in your office.','Доступ на чтение выдаётся отдельно в офисе.','גישת קריאה מאושרת בנפרד מתוך המשרד.'],
  info:['Зовнішні сервіси працюють через конектори. Потрібен ваш акаунт або власний сервер сервісу.','External services use connectors. Bring your own account or server for the service.','Внешние сервисы работают через коннекторы. Нужен ваш аккаунт или собственный сервер сервиса.','שירותים חיצוניים פועלים באמצעות מחברים. נדרש חשבון או שרת משלכם עבור השירות.'],
  rights:['Вибір діє для всього офісу. Права кожного учасника зберігаються.','This selection applies to the whole office. Members keep their own permissions.','Выбор действует для всего офиса. Права каждого участника сохраняются.','הבחירה חלה על כל המשרד. ההרשאות של כל חבר נשמרות.'],
  retain:['Вилучені застосунки можна повернути разом із записами. Налаштовані серверні інтеграції продовжать працювати.','You can restore removed apps with their records. Existing server integrations keep running.','Удалённые приложения можно вернуть с записями. Настроенные серверные интеграции продолжат работу.','ניתן להחזיר יישומים שהוסרו יחד עם הרשומות. חיבורים קיימים לשרת ימשיכו לפעול.'],
  saved:['Файл містить лише вибрані компоненти. Відкрийте його на кроці «Склад офісу».','The file lists only your chosen components. Import it in Office setup.','В файле только выбранные компоненты. Откройте его на шаге «Состав офиса».','הקובץ מכיל רק את רשימת הרכיבים שבחרתם. פתחו אותו בהרכב המשרד.'],
  handoff:['У майстрі BitLaunch вибір перейде до кроку активації офісу. Для інших способів встановлення завантажте набір.','For BitLaunch, the selection follows you to office activation. For other setups, download it.','В мастере BitLaunch выбор появится при активации офиса. Для других способов скачайте набор.','בחירתכם עוברת להפעלה בהתקנת BitLaunch. בהתקנות אחרות יש להוריד את הקובץ.'],
  inspect:['Перевірте склад перед запуском.','Review these items before launch.','Проверьте состав перед запуском.','בדקו את הפריטים לפני ההפעלה.'],
  need:['Разом із','Includes','Вместе с','כולל'],
  native:['Вбудовано в bOS','Built into bOS','Встроено в bOS','מובנה ב־bOS'],
  pro:['Пропрієтарний','Proprietary','Проприетарный','קנייני'],
  oss:['Відкритий код','Open source','Открытый код','קוד פתוח'],
  external:['API сервісу','Service API','API сервиса','ממשק השירות'],
  preview:['Переглянути вибір','View selection','Проверить выбор','צפייה בבחירה'],
  undo:['Повернутися до вибору','Back to catalog','Вернуться к выбору','חזרה לקטלוג'],
  protected:['Вхід, профіль, 3D, мій день і керування офісом залишаються доступними.','Sign-in, profile, 3D, My day and office setup stay available.','Вход, профиль, 3D, мой день и управление офисом доступны всегда.','הכניסה, הפרופיל, תצוגת התלת־ממד, היום שלי וניהול המשרד זמינים תמיד.'],
} satisfies Localized
const captions={
  Workspace:['Завдання та час','Tasks & time','Задачи и время','משימות וזמן'],
  CRM:['Продажі та клієнти','Sales & clients','Продажи и клиенты','מכירות ולקוחות'],
  Tracker:['Трафік і кампанії','Traffic & campaigns','Трафик и кампании','תנועה וקמפיינים'],
  Finance:['Гроші та звіти','Money & reports','Деньги и отчёты','כספים ודוחות'],
  Team:['Люди й комунікації','People & conversations','Люди и общение','אנשים ותקשורת'],
  Operations:['Операційна робота','Operations','Операционная работа','תפעול'],
  Trading:['Навчальний термінал','Practice terminal','Учебный терминал','מסוף תרגול'],
  Core:['Керування й інструменти','Controls & tools','Управление и инструменты','ניהול וכלים'],
} satisfies Record<Product,Caption>
export const serviceDetails=(id:string)=>servicePackages.find(s=>s.id===id)
export function labels(lang:string){
  const pos=languages.findIndex(l=>l===lang)
  const index=pos<0?1:pos
  const word=(key:keyof typeof copy)=>copy[key][index]
  const product=(id:Product)=>captions[id][index]
  const name=(id:string)=>appPackages.find(row=>row[0]===id)?.[index+2]??serviceDetails(id)?.name??id
  const metric=(service:Service)=>service.id==='listmonk'
    ?['Підтверджені підписки','Confirmed subscriptions','Подтверждённые подписки','הרשמות מאושרות'][index]
    :pairs.find(p=>p.paid.id===service.id||p.open.id===service.id)?.metric[index]
  return {word,product,index,name,metric}
}
export type Notice='invalidLink'|'invalid'|'duplicate'|'saved'|'disconnect'|'stale'|'auth'|'failed'|'finished'
export type Text=ReturnType<typeof labels>
