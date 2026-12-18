import {ukText} from '../i18n/uk.ts'
import type { Locale } from '../i18n/core'

export {productionRelease} from '../../lib/production-release'
import {productionRelease} from '../../lib/production-release'

type DeskRole = 'manager' | 'worker'
type LocalizedNote = Record<Locale, string>
type DeskRelease = {
  channel: 'demo' | 'production'
  version: number
  date: string
  changes: Record<DeskRole, LocalizedNote[]>
}


const signInNote = {uk:ukText('Экран входа Workspace bOS теперь использует палитру Obsidian и Platinum.'),
  en: 'The Workspace bOS sign-in now uses the Obsidian and Platinum palette.',
  ru: 'Экран входа Workspace bOS теперь использует палитру Obsidian и Platinum.',
  he: 'מסך הכניסה של Workspace bOS משתמש כעת בגוני Obsidian ו-Platinum.',
}

const releases: DeskRelease[] = [
  {
    channel:'production',version:166,date:'2026-12-16',
    changes:{
      manager:[{
        uk:'Шукайте клієнта за символом # і його номером. Зберігайте номер та напрям у копіях нарядів. Червоний ZIP для Group B означає, що адреса поза зонами обох партнерів.',
        en:'Find a customer by typing # and their numeric ID. Keep the ID and desk in copied work orders. A red Group B ZIP is outside both partner areas.',
        ru:'Для поиска клиента введите # и его номер. Сохраните ID и деск в копии заявки. Красный ZIP в Group B означает, что адрес вне зон обоих партнёров.',
        he:'כדי למצוא לקוח הקלידו # ואת מספר הלקוח. שמרו את המזהה והצוות בהעתק ההזמנה. מיקוד אדום ב־Group B נמצא מחוץ לאזורי שני השותפים.',
      },{
        uk:'Якщо клієнт 14 днів не відповідає, шукайте його у черзі холодних заявок. Спочатку опрацюйте основну чергу.',
        en:'After 14 days of No Answer, look in Cold Leads. Work through your regular queue first.',
        ru:'После 14 дней без ответа заявка переходит в Cold Leads. Сначала обработайте основную очередь.',
        he:'אחרי 14 ימים ללא מענה הליד עובר אל Cold Leads. טפלו קודם בתור הרגיל.',
      },{
        uk:'Після виїзду й завершення роботи відкрийте результат продажу та позначте угоду як продану. Продаж зарахується менеджеру, який узгодив зустріч.',
        en:'Once the appointment has taken place and the work is complete, open Sales result and select Mark as Sold. The sale goes to the manager who booked the appointment.',
        ru:'Когда встреча состоялась и работы выполнены, откройте результат продажи и нажмите «Отметить Sold». Продажа засчитается менеджеру, назначившему встречу.',
        he:'לאחר קיום הפגישה וסיום העבודה פתחו את תוצאת המכירה ובחרו בסימון Sold. המכירה תיזקף לזכות מי שקבע את הפגישה.',
      }],
      worker:[{
        uk:'Вкажіть у звіті про завершення роботи номер клієнта з наряду.',
        en:'When reporting a completed job, include the customer ID shown in the work order.',
        ru:'В отчёте о выполненной работе укажите ID клиента из заявки.',
        he:'בדיווח על עבודה שהושלמה ציינו את מזהה הלקוח שמופיע בהזמנה.',
      }],
    },
  },
  {
    channel:'production',version:165,date:'2026-12-16',
    changes:{
      manager:[{
        uk:'У телефонії можна перевірити мелодію дзвінка без виклику. Щоб передзвонити з тієї самої лінії, відкрийте пропущені дзвінки та виберіть відповідний запис.',
        en:'In Phone, select Test ringtone to check sound without calling anyone. To call back a missed caller on the same line, open Calls → Missed → Call back.',
        ru:'Для проверки звука без звонка откройте «Телефон» и нажмите «Проверить звонок». Для ответа с исходного номера откройте «Звонки» → «Пропущенные» → «Перезвонить».',
        he:'בטלפון אפשר לבדוק את הצלצול בלי לחייג. כדי לחזור באותו קו, פתחו שיחות, בחרו שיחות שלא נענו ולחצו על שיחה חוזרת.',
      },{
        uk:'Денний ліміт Telnyx залежить від активності кожного номера. Якщо закріплена лінія вичерпала ліміт, дочекайтеся її доступності.',
        en:'The daily Telnyx limit now depends on each number’s activity. When all eligible lines are full, look for the VoiceMOM option in the call panel.',
        ru:'Дневной лимит Telnyx теперь зависит от активности каждого номера. Когда доступные линии исчерпаны, проверьте, появился ли в окне звонка вариант VoiceMOM.',
        he:'המגבלה היומית של Telnyx תלויה בפעילות של כל מספר. כשהקווים הזמינים הגיעו למגבלה, בדקו בחלונית השיחה אם VoiceMOM זמין.',
      }],
      worker:[{
        uk:'Щоб очистити ненадісланий звіт про роботу, виберіть «Видалити чернетку» й підтвердьте дію.',
        en:'Use Discard draft to clear an unsent job report. You will be asked to confirm before losing the text.',
        ru:'Нажмите «Отменить ввод», чтобы очистить черновик отчёта. Перед удалением текста появится запрос на подтверждение.',
        he:'כדי לנקות טיוטה של דוח שטרם נשלח, בחרו בביטול הטיוטה ואשרו את מחיקת הטקסט.',
      }],
    },
  },
  {
    channel: 'production', version: 154, date: '2026-12-15',
    changes: {
      manager: [{
        uk: 'У пошуку можна вставляти номери з пробілами або дефісами. На панелі дзвінка видно, якого ліміту досягнуто — для лінії чи для клієнта.',
        en: 'Phone search accepts pasted numbers with spaces or dashes. The call panel explains whether a limit applies to the line or to this customer.',
        ru: 'Поиск принимает телефон с пробелами и дефисами. В окне звонка видно, какой лимит сработал — по линии или по клиенту.',
        he: 'אפשר להדביק בחיפוש מספר טלפון עם רווחים או מקפים. בחלון השיחה מופיע אם המגבלה חלה על הקו או על הלקוח.',
      }, {
        uk: 'У звітах за змінами враховано й дзвінки працівників, які забули відкрити зміну. Дзвінки та підтвердження поза зміною виділено окремо й уже включено в підсумки. Подробиці у журналі дзвінків.',
        en: 'Team → Shift reports includes calls even if an agent forgot to clock in. Outside shift shows the calls and confirmations already included in the totals. Use Call log to review them.',
        ru: 'В разделе «Команда» → «Отчёты по сменам» учитываются звонки даже без отметки о начале смены. Звонки и подтверждения вне смены выделены отдельно и уже входят в итог. Подробности есть в журнале звонков.',
        he: 'דוחות המשמרות כוללים שיחות גם אם הנציג שכח לדווח על תחילת המשמרת. שיחות ואישורים מחוץ למשמרת מוצגים בנפרד וכבר כלולים בסיכום. הפירוט מופיע ביומן השיחות.',
      }, {
        uk: 'Керівник може задати тижневий графік у журналі змін. Після пільгового періоду система закриє відкриту зміну за графіком. Додатковий час можна переглянути, а всі зміни зберігаються в історії.',
        en: 'Supervisors can set weekly schedules in Team → Shift log. After the grace period, an open shift closes at its scheduled end. Supervisors can review extra time and see who changed the hours.',
        ru: 'Супервизоры могут задать недельный график в журнале смен. После льготного периода система закроет смену по плановому времени. Переработки можно проверить, а все правки видны в истории.',
        he: 'מנהלי צוות יכולים להגדיר לוח שבועי ביומן המשמרות. בתום זמן החסד המשמרת תיסגר לפי שעת הסיום המתוכננת. ניתן לבדוק שעות נוספות ולראות מי שינה את השעות.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 66, date: '2026-12-02',
    changes: {
      manager: [{uk:ukText('Во вкладке «Команда» супервайзер видит, кто на смене в его деске. Операторы отмечают начало и конец смены в своих кабинетах.'),
        en: 'Team shows who is on shift in each supervisor’s desk. Agents clock in and out from their own workspaces.',
        ru: 'Во вкладке «Команда» супервайзер видит, кто на смене в его деске. Операторы отмечают начало и конец смены в своих кабинетах.',
        he: 'בלשונית ״צוות״ מנהלי דסק רואים מי במשמרת בדסק שלהם. נציגים מתחילים ומסיימים משמרות בסביבת העבודה שלהם.',
      }, signInNote],
      worker: [signInNote],
    },
  },
  {
    channel: 'production', version: 65, date: '2026-12-02',
    changes: {
      manager: [{uk:ukText('Супервайзеры работают в кабинете продаж. Во вкладке «Команда деска» доступны активные смены, точное время начала и окончания смен, отчёты и записи.'),
        en: 'Desk supervisors work in the sales workspace. Team shows their desk’s live shifts, exact clock-in and clock-out times, reports and recordings.',
        ru: 'Супервайзеры работают в кабинете продаж. Во вкладке «Команда деска» доступны активные смены, точное время начала и окончания смен, отчёты и записи.',
        he: 'מנהלי דסק עובדים בסביבת המכירות. בלשונית ״צוות״ מופיעים זמני התחלה וסיום של משמרות, דוחות והקלטות של הדסק.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 64, date: '2026-12-02',
    changes: {
      manager: [{uk:ukText('Контактные данные на странице лида теперь отображаются на общем фоне панели в светлой и тёмной темах.'),
        en: 'Contact details now sit directly on the lead page panel in light and dark themes.',
        ru: 'Контактные данные на странице лида теперь отображаются на общем фоне панели в светлой и тёмной темах.',
        he: 'פרטי הקשר בכרטיס הליד מוצגים על רקע החלונית גם בערכת הנושא הבהירה וגם בכהה.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 63, date: '2026-12-02',
    changes: {
      manager: [{uk:ukText('В квалификации Service A появился календарь, двухчасовые окна по Лос-Анджелесу и кнопка копирования данных лида.'),
        en: 'Service A qualification now has a visit calendar, two-hour Pacific Time windows and a button to copy the lead details.',
        ru: 'В квалификации Service A появился календарь, двухчасовые окна по Лос-Анджелесу и кнопка копирования данных лида.',
        he: 'בסינון הלידים של Service A אפשר לבחור תאריך וחלון של שעתיים לפי שעון לוס אנג׳לס ולהעתיק את פרטי הליד.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 62, date: '2026-12-02',
    changes: {
      manager: [{uk:ukText('В блоке «Моя смена» можно начать смену, отметить перерыв и закончить работу. После звонка в смене выберите его результат. Руководителю доступны часы, звонки и назначенные встречи по деску.'),
        en: 'Use My shift to clock in, take breaks and clock out. Choose an outcome after each shift call. Your shift lead can review hours, calls and booked appointments for your desk.',
        ru: 'В блоке «Моя смена» можно начать смену, отметить перерыв и закончить работу. После звонка в смене выберите его результат. Руководителю доступны часы, звонки и назначенные встречи по деску.',
        he: 'ב״המשמרת שלי״ אפשר להתחיל משמרת, לצאת להפסקה ולסיים משמרת. בחרו תוצאה לאחר שיחה במשמרת. מנהל המשמרת יכול לראות את שעות העבודה, השיחות והפגישות שנקבעו בדסק.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 61, date: '2026-12-02',
    changes: {
      manager: [{uk:ukText('В таблице лидов нажмите «Анкета» рядом с именем, чтобы прочитать сообщение клиента и его ответы на вопросы формы.'),
        en: 'In Desk leads, select Form beside a lead to read the customer’s message and form answers.',
        ru: 'В таблице лидов нажмите «Анкета» рядом с именем, чтобы прочитать сообщение клиента и его ответы на вопросы формы.',
        he: 'בטבלת הלידים, לחצו על ״טופס״ לצד שם הליד כדי לקרוא את הודעת הלקוח ואת התשובות שמילא.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 60, date: '2026-12-02',
    changes: {
      manager: [{uk:ukText('В лидах деска фильтры всегда открыты и показывают количество лидов в каждом статусе. Нажмите на статус в таблице, чтобы его сменить. Комментарии и квалификация открываются рядом со строкой.'),
        en: 'Desk leads keeps filters open and shows totals by status. Click a status in the table to change it. Add comments and edit qualification beside the row while keeping the list in view.',
        ru: 'В лидах деска фильтры всегда открыты и показывают количество лидов в каждом статусе. Нажмите на статус в таблице, чтобы его сменить. Комментарии и квалификация открываются рядом со строкой.',
        he: 'המסננים במסך הלידים של הדסק פתוחים תמיד ומציגים כמה לידים יש בכל סטטוס. לחצו על הסטטוס בשורה כדי לשנות אותו. הערות ושאלות סינון נפתחות לצד השורה.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 59, date: '2026-12-02',
    changes: {
      manager: [{uk:ukText('Если вы кладёте трубку во время гудков, окно звонка теперь показывает, что вы завершили вызов.'),
        en: 'When you hang up while a lead’s phone is ringing, the call window now shows that you ended the call.',
        ru: 'Если вы кладёте трубку во время гудков, окно звонка теперь показывает, что вы завершили вызов.',
        he: 'כשמנתקים בזמן שהטלפון של הליד מצלצל, חלון השיחה מציג כעת שסיימתם את השיחה.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 58, date: '2026-12-02',
    changes: {
      manager: [{uk:ukText('В разделе «Лиды деска» можно оставить комментарий или заполнить квалификацию прямо из строки. Чтобы сменить статус, нажмите на него.'),
        en: 'In Desk leads, add a comment or edit qualification answers directly from a row. Click the current status to change it.',
        ru: 'В разделе «Лиды деска» можно оставить комментарий или заполнить квалификацию прямо из строки. Чтобы сменить статус, нажмите на него.',
        he: 'ברשימת הלידים של הדסק אפשר להוסיף הערה או לערוך את תשובות ההסמכה ישירות מהשורה. כדי לשנות סטטוס, לחצו על הסטטוס הנוכחי.',
      }, {uk:ukText('Заголовок и счётчик таблицы лидов следуют выбранному языку. Во вкладке «Звонки» для проверки линии остаётся кнопка «Проверить звук · 333».'),
        en: 'The Leads table shows the lead count in your language. In Calls, use Test audio · 333 to check your line.',
        ru: 'Заголовок и счётчик таблицы лидов следуют выбранному языку. Во вкладке «Звонки» для проверки линии остаётся кнопка «Проверить звук · 333».',
        he: 'כותרת טבלת הלידים ומספר הלידים מוצגים בשפה שבחרתם. בלשונית השיחות אפשר לבדוק את הקו בלחיצה על ״בדיקת קול · 333״.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 57, date: '2026-12-01',
    changes: {
      manager: [{uk:ukText('Исправлена загрузка записей VoiceMOM на странице лида и во вкладке «Звонки» супервизора.'),
        en: 'Fixed loading VoiceMOM recordings on lead pages and in the supervisor’s Calls tab.',
        ru: 'Исправлена загрузка записей VoiceMOM на странице лида и во вкладке «Звонки» супервизора.',
        he: 'תוקנה טעינת הקלטות VoiceMOM בכרטיס הליד ובלשונית השיחות של המפקח.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 56, date: '2026-12-01',
    changes: {
      manager: [{uk:ukText('Можно редактировать лиды коллег своего деска. У звонков и комментариев видно автора. Для массовой смены статуса выберите строки в лидах деска и откройте «Действия».'),
        en: 'Edit leads assigned to colleagues on your desk. Calls and comments show who made them. To change several statuses, select rows in Desk leads and open Actions.',
        ru: 'Можно редактировать лиды коллег своего деска. У звонков и комментариев видно автора. Для массовой смены статуса выберите строки в лидах деска и откройте «Действия».',
        he: 'אפשר לערוך לידים של עמיתים באותו דסק. ליד שיחות ותגובות מופיע שם העובד. לשינוי סטטוס של כמה לידים, סמנו שורות ברשימת הלידים ובחרו בפעולות.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 55, date: '2026-12-01',
    changes: {
      manager: [{uk:ukText('Записи разговоров по лидам Group B и Service A доступны на странице лида в разделе «Звонки».'),
        en: 'Open Calls on an Group B or Service A lead to listen to recorded conversations.',
        ru: 'Записи разговоров по лидам Group B и Service A доступны на странице лида в разделе «Звонки».',
        he: 'אפשר להאזין להקלטות שיחה בכרטיס ליד של Group B או Service A בלשונית השיחות.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 54, date: '2026-12-01',
    changes: {
      manager: [{uk:ukText('Чтобы войти в другой аккаунт CRM в отдельной вкладке, нажмите «Добавить аккаунт» в профиле.'),
        en: 'Use Add account in your profile to sign in to another CRM account in a separate tab.',
        ru: 'Чтобы войти в другой аккаунт CRM в отдельной вкладке, нажмите «Добавить аккаунт» в профиле.',
        he: 'בחרו ״הוספת חשבון״ בפרופיל כדי להיכנס לחשבון CRM נוסף בלשונית נפרדת.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 53, date: '2026-12-01',
    changes: {
      manager: [{uk:ukText('В окне браузерного звонка можно отдельно настроить громкость микрофона и динамика. По умолчанию оба уровня стоят на 100%.'),
        en: 'In the browser call window, adjust the microphone and speaker volume separately. Both start at 100%.',
        ru: 'В окне браузерного звонка можно отдельно настроить громкость микрофона и динамика. По умолчанию оба уровня стоят на 100%.',
        he: 'בחלון השיחה בדפדפן אפשר לכוון בנפרד את עוצמת המיקרופון והרמקול. ברירת המחדל לשניהם היא 100%.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 52, date: '2026-12-01',
    changes: {
      manager: [{uk:ukText('В разделе «Лиды деска» видны заявки всех менеджеров этого деска. В истории звонков указано, кто набирал, а рядом с комментарием видно его автора.'),
        en: 'Desk leads shows everyone’s leads in your desks. Call history identifies the manager who dialed, and each comment shows its author.',
        ru: 'В разделе «Лиды деска» видны заявки всех менеджеров этого деска. В истории звонков указано, кто набирал, а рядом с комментарием видно его автора.',
        he: 'במסך הלידים בדסק רואים את הלידים של כל מנהלי הדסק. ביומן השיחות מופיע מי חייג, ולצד כל הערה מופיע שם הכותב.',
      }],
      worker: [],
    },
  },
  {
    channel: 'production', version: 51, date: '2026-11-30',
    changes: {
      manager: [{uk:ukText('Нажмите на имя лида, чтобы открыть его страницу в той же вкладке. Во время звонка можно свериться с анкетой, прочитать комментарии и обновить квалификацию.'),
        en: 'Select a lead’s name to open their page in the same tab. You can check the form answers, read comments and update qualification while a call is in progress.',
        ru: 'Нажмите на имя лида, чтобы открыть его страницу в той же вкладке. Во время звонка можно свериться с анкетой, прочитать комментарии и обновить квалификацию.',
        he: 'לחצו על שם הליד כדי לפתוח את העמוד שלו באותה לשונית. במהלך שיחה אפשר לעיין בתשובות לשאלון, לקרוא הערות ולעדכן את סטטוס הליד.',
      }],
      worker: [],
    },
  },
  {
    channel:'production', version:49, date:'2026-11-27',
    changes:{
      manager:[{uk:ukText('На линиях с подключённой браузерной телефонией кнопка «Позвонить» включает микрофон в CRM. Проверка звука использует ту же линию и внутренний номер 333.'), en:'On lines connected for browser calling, Call opens the microphone in the CRM. Test audio uses the same line and keeps customer numbers out of the check.',ru:'На линиях с подключённой браузерной телефонией кнопка «Позвонить» включает микрофон в CRM. Проверка звука использует ту же линию и внутренний номер 333.',he:'בקווים המחוברים לחיוג בדפדפן, כפתור החיוג מפעיל את המיקרופון בתוך מערכת ה־CRM. בדיקת השמע משתמשת באותו קו ובשלוחה הפנימית 333.'}],
      worker:[],
    },
  },
  {
    channel:'production', version:48, date:'2026-11-26',
    changes:{
      manager:[{uk:ukText('У свежей заявки до первого контакта в таблице и очереди один короткий статус «Новый».'), ru:'У свежей заявки до первого контакта в таблице и очереди один короткий статус «Новый».',en:'Fresh leads show a short New status in both the table and the work queue until first contact.',he:'עד ליצירת הקשר הראשון, לידים חדשים מסומנים כ״חדש״ בטבלה ובתור העבודה.'}],
      worker:[],
    },
  },
  {
    channel:'production', version:47, date:'2026-11-26',
    changes:{
      manager:[
        {uk:ukText('Новые заявки из форм Facebook для Group B и Service A появляются в рабочей очереди. Если в форме нет отдельного поля согласия, менеджер может звонить и передавать подтверждённые заявки исполнителю вручную. Отказ клиента блокирует эти действия.'), ru:'Новые заявки из форм Facebook для Group B и Service A появляются в рабочей очереди. Если в форме нет отдельного поля согласия, менеджер может звонить и передавать подтверждённые заявки исполнителю вручную. Отказ клиента блокирует эти действия.',en:'New leads from the Group B and Service A Facebook forms appear in your work queue. When the form has no separate consent field, you can call manually and hand confirmed leads to a worker. An explicit opt-out blocks these actions.',he:'לידים חדשים מטופסי פייסבוק של Group B ושל Service A מופיעים בתור העבודה. אם אין בטופס שדה הסכמה נפרד, אפשר להתקשר ידנית ולהעביר ליד מאושר לבעל מקצוע. סירוב מפורש של הלקוח חוסם פעולות אלו.'},
        {uk:ukText('Сводка по лидам всегда открыта на рабочем столе. Если вы ещё не выбирали цвет кабинета, теперь используется синий «Океан».'), ru:'Сводка по лидам всегда открыта на рабочем столе. Если вы ещё не выбирали цвет кабинета, теперь используется синий «Океан».',en:'The lead summary is always visible in Workspace. Ocean blue is the default for people who have not picked an accent color.',he:'סיכום הלידים מוצג תמיד במרחב העבודה. אם עדיין לא בחרתם צבע, צבע ברירת המחדל הוא כחול אוקיינוס.'},
      ],
      worker:[{uk:ukText('Если вы ещё не выбирали цвет кабинета, теперь используется синий «Океан».'), ru:'Если вы ещё не выбирали цвет кабинета, теперь используется синий «Океан».',en:'Ocean blue is the default for people who have not picked an accent color.',he:'אם עדיין לא בחרתם צבע, צבע ברירת המחדל הוא כחול אוקיינוס.'}],
    },
  },
  {
    channel:'production', version:46, date:'2026-11-26',
    changes:{
      manager:[{uk:ukText('У заявок из формы Group B UNI нажмите «Анкета» рядом с именем лида, чтобы прочитать ответы клиента перед обработкой.'),
        ru:'У заявок из формы Group B UNI нажмите «Анкета» рядом с именем лида, чтобы прочитать ответы клиента перед обработкой.',
        en:'For a lead from the Group B UNI form, select Form answers next to the name to read the customer’s responses.',
        he:'בליד שהגיע מטופס Group B UNI, לחצו על ״תשובות לטופס״ ליד השם כדי לקרוא את תשובות הלקוח.',
      }],
      worker:[],
    },
  },
  {
    channel:'production', version:45, date:'2026-11-26',
    changes:{
      manager:[{uk:ukText('Владелец может выбрать менеджера для новых заявок проекта. Уже полученную заявку со статусом «На проверке» можно переназначить отдельно. Звонок и передача исполнителю остаются заблокированы.'), ru:'Владелец может выбрать менеджера для новых заявок проекта. Уже полученную заявку со статусом «На проверке» можно переназначить отдельно. Звонок и передача исполнителю остаются заблокированы.',en:'The owner can set the manager for future leads in a project. Existing leads that need review can be reassigned individually. Calling and worker handoff remain blocked.',he:'הבעלים יכולים לבחור את המנהל שיקבל לידים חדשים בפרויקט. אפשר לשייך בנפרד ליד קיים שממתין לבדיקה. החיוג וההעברה לבעל מקצוע נשארים חסומים.'}],
      worker:[],
    },
  },
  {
    channel:'production', version:44, date:'2026-11-26',
    changes:{
      manager:[{uk:ukText('У лидов Service A с ответами из длинной формы нажмите «Анкета» рядом с именем. Та же анкета доступна в карточке клиента.'), ru:'У лидов Service A с ответами из длинной формы нажмите «Анкета» рядом с именем. Та же анкета доступна в карточке клиента.',en:'For Service A leads with long-form responses, select Form answers next to the name or open Client questionnaire in the lead card.',he:'בלידים של Service A עם תשובות מהטופס הארוך, לחצו על תשובות לטופס ליד השם או על שאלון הלקוח בכרטיס הליד.'},{uk:ukText('В теме «Оникс» фон стал нейтральным графитовым, а акцент — мягким золотым. Выбранные вручную цвета сохраняются.'), ru:'В теме «Оникс» фон стал нейтральным графитовым, а акцент — мягким золотым. Выбранные вручную цвета сохраняются.',en:'Onyx now pairs a neutral charcoal background with a softer gold accent. Your selected color stays in place.',he:'ערכת אוניקס משלבת כעת רקע פחם ניטרלי עם זהב רך. הצבע שבחרתם נשמר.'}],
      worker:[{uk:ukText('В теме «Оникс» фон стал нейтральным графитовым, а акцент — мягким золотым. Выбранные вручную цвета сохраняются.'), ru:'В теме «Оникс» фон стал нейтральным графитовым, а акцент — мягким золотым. Выбранные вручную цвета сохраняются.',en:'Onyx now pairs a neutral charcoal background with a softer gold accent. Your selected color stays in place.',he:'ערכת אוניקס משלבת כעת רקע פחם ניטרלי עם זהב רך. הצבע שבחרתם נשמר.'}],
    },
  },
  {
    channel: 'production', version: 43, date: '2026-11-26',
    changes: {
      manager: [
        {uk:ukText('Заявки Service A из формы ASAP с неполными данными можно проверить в CRM. Перед звонком или передачей заявки уточните ZIP и подтвердите разрешение на связь.'), ru:'Заявки Service A из формы ASAP с неполными данными можно проверить в CRM. Перед звонком или передачей заявки уточните ZIP и подтвердите разрешение на связь.',en:'Service A submissions from the ASAP form can now be reviewed when information is missing. Verify the ZIP code and permission to contact before calling or handing off a lead.',he:'אפשר לבדוק ב־CRM פניות Service A מטופס ASAP גם אם חסרים פרטים. לפני חיוג או העברה יש לאמת את המיקוד ואת ההסכמה ליצירת קשר.'},
      ],
      worker: [],
    },
  },
  {
    channel: 'production', version: 42, date: '2026-11-26',
    changes: {
      manager: [
        {uk:ukText('Откройте «Мои лиды», чтобы позвонить, изменить статус или добавить комментарий прямо в таблице. На компьютере разделы расположены сверху, на телефоне — снизу.'), ru:'Откройте «Мои лиды», чтобы позвонить, изменить статус или добавить комментарий прямо в таблице. На компьютере разделы расположены сверху, на телефоне — снизу.', en:'Open My leads to call, change a status or add a comment from the table. Use the tabs at the top on desktop or the bar at the bottom on your phone.', he:'פתחו את הלידים שלי כדי לחייג, לעדכן סטטוס או להוסיף הערה ישירות מהטבלה. במחשב הלשוניות למעלה ובטלפון הן למטה.'},
        {uk:ukText('В меню со своим именем можно выбрать язык, оформление и цвет. По умолчанию кабинет использует палитру «Оникс и золото».'), ru:'В меню со своим именем можно выбрать язык, оформление и цвет. По умолчанию кабинет использует палитру «Оникс и золото».',en:'Open your name menu to choose a language, theme and accent. Onyx & gold is the default palette.',he:'בתפריט עם שמכם אפשר לבחור שפה, ערכת נושא וצבע הדגשה. ברירת המחדל היא אוניקס וזהב.'},
      ],
      worker: [
        {uk:ukText('В карточке назначенного выезда собраны время, адрес, заявка менеджера и действия по заказу. Откройте своё имя, чтобы поменять язык или цвет кабинета.'), ru:'В карточке назначенного выезда собраны время, адрес, заявка менеджера и действия по заказу. Откройте своё имя, чтобы поменять язык или цвет кабинета.',en:'Each assigned visit shows the appointment time, address, work order and available actions. Open your name menu to change your language or colors.',he:'בכל ביקור משויך מוצגים מועד הביקור, הכתובת, פרטי ההזמנה והפעולות הזמינות. לשינוי שפה או צבעים פתחו את תפריט השם.'},
      ],
    },
  },
  {
    channel: 'production', version: 41, date: '2026-11-26',
    changes: {
      manager: [
        {uk:ukText('В строке лида можно открыть карточку, изменить статус и оставить комментарий. Для обещанного звонка укажите время в разделе перезвонов.'),  ru: 'В строке лида можно открыть карточку, изменить статус и оставить комментарий. Для обещанного звонка укажите время в разделе перезвонов.', en: 'From a lead row you can open the record, change its status and add a comment. Use callbacks to schedule a follow-up.', he: 'משורת הליד אפשר לפתוח את הכרטיס, לשנות סטטוס ולהוסיף הערה. קבעו שיחת המשך באזור השיחות החוזרות.' },
        {uk:ukText('После подтверждения лида заполните заявку на выезд. Её данные можно скопировать и передать исполнителю.'),  ru: 'После подтверждения лида заполните заявку на выезд. Её данные можно скопировать и передать исполнителю.', en: 'After confirming a lead, complete the work order. You can copy its details and share them with the worker.', he: 'לאחר אישור הליד מלאו הזמנת עבודה. אפשר להעתיק את פרטיה ולהעביר אותם לעובד השטח.' },
      ],
      worker: [
        {uk:ukText('Откройте назначенный выезд, чтобы увидеть данные заявки и заметки менеджера. Начните выполнение, а после визита сохраните отчёт.'),  ru: 'Откройте назначенный выезд, чтобы увидеть данные заявки и заметки менеджера. Начните выполнение, а после визита сохраните отчёт.', en: 'Open an assigned visit for the order details and manager’s notes. Start the job and save your report after the visit.', he: 'פתחו ביקור שהוקצה לכם כדי לראות את פרטי ההזמנה ואת הערות המנהל. התחילו את העבודה ושמרו דוח לאחר הביקור.' },
      ],
    },
  },
]

export const latestDemoRelease = releases.find(release => release.channel === 'demo')

export function deskReleases(preview: boolean, role: DeskRole, locale: Locale, productionVersion = productionRelease.version) {
  return releases
    .filter(release => release.changes[role].length > 0 && (release.channel === 'demo' ? preview : release.version <= productionVersion))
    .map(({ channel, version, date, changes }) => ({ channel, version, date, notes: changes[role].map(note => note[locale]) }))
}
