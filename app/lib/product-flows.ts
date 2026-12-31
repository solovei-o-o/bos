import {words,type Language} from './journey.ts'

import type {Product} from './product-suite.ts'

export type WorkFlow={id:string;product:Product;name:string;steps:{app:string;label:string}[]}
export type WorkRun={id:string;flow:string;title:string;day:string;status:string;revision:number;
  steps:{id:string;label:string;done:number;revision:number;app?:string}[]}
export type WorkRuns={runs:WorkRun[];more:boolean}

// Only named, permitted pages. No host names, credentials or side effects.
// A flow ID fixes the sequence of its slots. Start a new ID if the order changes.
export function productFlows(lang:Language,visible:Iterable<string>):WorkFlow[]{
  const allow=new Set(visible)
  if(!allow.has('plan'))return []
  return workflowCatalog(lang).filter(f=>f.steps.every(step=>allow.has(step.app)))
}

// Public descriptions only. Never use directly for an authenticated action.
export function workflowCatalog(lang:Language):WorkFlow[]{
  const w=words(lang)
  return [
    {id:'daily',product:'Workspace',name:w('Почати день','Начать день','Start the day','פתיחת יום העבודה'),steps:[
      {app:'overview',label:w('Переглянути зміни за час відсутності','Просмотреть изменения за время отсутствия','Catch up on changes','סקירת שינויים אחרונים')},
      {app:'plan',label:w('Обрати пріоритетні завдання','Выбрать приоритетные задачи','Pick the top priorities','בחירת משימות בעדיפות גבוהה')},
      {app:'calendar',label:w('Виділити час у календарі','Выделить время в календаре','Set aside time in the calendar','הקצאת זמן ביומן')},
      {app:'chat',label:w('Узгодити план з командою','Согласовать план с командой','Confirm the plan with the team','תיאום התוכנית עם הצוות')},
    ]},

    {id:'setup',product:'Core',name:w('Підготувати свій офіс','Подготовить свой офис','Set up my office','הכנת סביבת העבודה שלי'),steps:[
      {app:'profile',label:w('Перевірити профіль, мову й графік','Проверить профиль, язык и график','Check my profile, language and hours','בדיקת פרופיל, שפה ושעות עבודה')},
      {app:'core-onboarding',label:w('Пройти етапи адаптації','Пройти этапы адаптации','Review the onboarding checklist','מעבר על שלבי הקליטה')},
      {app:'resources',label:w('Ознайомитися зі стандартами','Ознакомиться со стандартами','Read the team standards','קריאת נוהלי הצוות')},
      {app:'chat',label:w('Знайти робочий чат','Найти рабочий чат','Find my team conversation','איתור שיחת הצוות')},
    ]},

    {id:'campaign',product:'Tracker',name:w('Перевірити результат кампанії','Проверить результат кампании','Review a campaign','בדיקת תוצאות קמפיין'),steps:[
      {app:'campaigns',label:w('Вибрати кампанію й період','Выбрать кампанию и период','Choose the campaign and dates','בחירת קמפיין וטווח תאריכים')},
      {app:'traffic',label:w('Звірити переходи й конверсії','Сверить переходы и конверсии','Compare visits and conversions','השוואת כניסות והמרות')},
      {app:'quality',label:w('Перевірити якість заявок','Проверить качество заявок','Check lead quality','בדיקת איכות הפניות')},
      {app:'adTasks',label:w('Зафіксувати наступний крок для баїнгу','Зафиксировать следующий шаг для баинга','Record the next action for the buyer','תיעוד הצעד הבא לקניין המדיה')},
    ]},

    {id:'funnel',product:'Tracker',name:w('Підготувати воронку','Подготовить воронку','Prepare a funnel','הכנת משפך שיווקי'),steps:[
      {app:'core-materials',label:w('Перевірити вихідні матеріали','Проверить исходные материалы','Check the source material','בדיקת חומרי המקור')},
      {app:'studio',label:w('Зібрати й переглянути форму','Собрать и просмотреть форму','Build and preview the form','בניית טופס ותצוגה מקדימה')},
      {app:'campaigns',label:w('Перевірити прив’язку до кампанії','Проверить привязку к кампании','Check the campaign assignment','בדיקת השיוך לקמפיין')},
      {app:'adLeads',label:w('Знайти тестову заявку','Найти тестовую заявку','Locate the test lead','איתור פניית הבדיקה')},
    ]},

    {id:'spend',product:'Finance',name:w('Звірити рекламні витрати','Сверить рекламные расходы','Reconcile ad spend','התאמת הוצאות פרסום'),steps:[
      {app:'insights',label:w('Визначити період і джерело','Выбрать период и источник','Select a period and source','בחירת תקופה ומקור')},
      {app:'spend',label:w('Порівняти витрати за цей період','Сравнить расходы за этот период','Compare spend for the same dates','השוואת הוצאות לתקופה')},
      {app:'finance',label:w('Перевірити відповідні запити','Проверить соответствующие заявки','Review the matching requests','בדיקת הבקשות התואמות')},
    ]},

    {id:'followup',product:'CRM',name:w('Підготувати повторний дзвінок','Подготовить повторный звонок','Prepare a follow-up call','הכנת שיחת המשך'),steps:[
      {app:'leads',label:w('Звірити статус та історію заявки','Сверить статус и историю заявки','Review lead status and history','בדיקת סטטוס והיסטוריית הפנייה')},
      {app:'callbacks',label:w('Перевірити домовлений час','Проверить согласованное время','Check the agreed call time','בדיקת השעה שתואמה')},
      {app:'calls',label:w('Звірити підсумок розмови','Сверить итог разговора','Check the call outcome','בדיקת תוצאות השיחה')},
      {app:'salesPlan',label:w('Оновити план контактів','Обновить план контактов','Update the contact plan','עדכון תוכנית הקשר')},
    ]},

    {id:'shift',product:'CRM',name:w('Перевірити зміну продажів','Проверить смену продаж','Review a sales shift','בדיקת משמרת מכירות'),steps:[
      {app:'shiftReview',label:w('Перевірити відкриті питання зміни','Проверить открытые вопросы смены','Check unresolved items from the shift','בדיקת נושאים פתוחים מהמשמרת')},
      {app:'performance',label:w('Зіставити результати команди','Сопоставить результаты команды','Compare the team’s results','השוואת תוצאות הצוות')},
      {app:'core-client-handoffs',label:w('Звірити передачу клієнтам','Сверить передачу клиентам','Verify client handoffs','בדיקת מסירות ללקוחות')},
      {app:'plan',label:w('Запланувати наступні дії','Запланировать следующие действия','Plan follow-up actions','תכנון פעולות המשך')},
    ]},

    {id:'expenses',product:'Finance',name:w('Підготувати запит на витрати','Подготовить запрос на расходы','Prepare an expense request','הכנת בקשת הוצאה'),steps:[
      {app:'resources',label:w('Звірити правила погодження','Сверить правила согласования','Check approval requirements','בדיקת דרישות האישור')},
      {app:'docs',label:w('Перевірити підтвердні документи','Проверить подтверждающие документы','Review supporting documents','בדיקת אסמכתאות')},
      {app:'finance',label:w('Перевірити запит і його статус','Проверить запрос и его статус','Verify the request and its status','בדיקת הבקשה והסטטוס שלה')},
    ]},

    {id:'close',product:'Finance',name:w('Звірити фінансовий період','Сверить финансовый период','Review a financial period','בדיקת תקופה כספית'),steps:[
      {app:'finance',label:w('Переглянути відкриті запити','Просмотреть открытые запросы','Check open requests','בדיקת בקשות פתוחות')},
      {app:'wallets',label:w('Звірити залишки й рух коштів','Сверить остатки и движение средств','Reconcile balances and transactions','התאמת יתרות ותנועות')},
      {app:'core-finance',label:w('Перевірити суми у звіті','Проверить суммы в отчёте','Verify the report totals','בדיקת הסכומים בדוח')},
      {app:'core-budget',label:w('Порівняти план із фактом','Сравнить план с фактом','Compare the budget with actuals','השוואת התקציב לביצוע')},
      {app:'core-growth',label:w('Відзначити відхилення в динаміці','Отметить отклонения в динамике','Identify changes in the trend','איתור שינויים במגמה')},
    ]},

    {id:'sprint',product:'Workspace',name:w('Спланувати спринт','Спланировать спринт','Plan a sprint','תכנון ספרינט'),steps:[
      {app:'core-goals',label:w('Уточнити мету та критерій успіху','Уточнить цель и критерий успеха','Define the goal and success criteria','הגדרת מטרה ומדדי הצלחה')},
      {app:'core-planning',label:w('Звірити пріоритети й терміни','Сверить приоритеты и сроки','Check priorities and deadlines','בדיקת עדיפויות ומועדים')},
      {app:'plan',label:w('Перевірити власні завдання','Проверить свои задачи','Review my assigned tasks','בדיקת המשימות שלי')},
      {app:'calendar',label:w('Знайти час для перевірки результату','Найти время для проверки результата','Schedule time to review results','הקצאת זמן לבדיקת התוצאות')},
    ]},

    {id:'review',product:'Operations',name:w('Розібрати оновлення','Разобрать обновления','Review incoming work','סקירת העבודה הנכנסת'),steps:[
      {app:'core-inbox',label:w('Переглянути вхідні доручення','Просмотреть входящие поручения','Read incoming requests','קריאת בקשות נכנסות')},
      {app:'core-updates',label:w('Перевірити, що вже змінилося','Проверить, что уже изменилось','Check what has already changed','בדיקת השינויים שבוצעו')},
      {app:'plan',label:w('Відзначити те, що потребує уваги','Отметить, что требует внимания','Flag work that needs attention','סימון פריטים לטיפול')},
    ]},

    {id:'handover',product:'Team',name:w('Передати справи колезі','Передать дела коллеге','Hand over work','העברת עבודה לעמית'),steps:[
      {app:'plan',label:w('Звірити стан завдань','Сверить состояние задач','Review the status of tasks','בדיקת מצב המשימות')},
      {app:'docs',label:w('Зібрати матеріали для колеги','Собрать материалы для коллеги','Collect the handover documents','איסוף מסמכים למסירה')},
      {app:'chat',label:w('Узгодити відповідального й термін','Согласовать ответственного и срок','Confirm ownership and deadline','תיאום אחראי ומועד')},
    ]},

    {id:'people',product:'Team',name:w('Перевірити доступ працівника','Проверить доступ сотрудника','Review team access','בדיקת הרשאות צוות'),steps:[
      {app:'staff',label:w('Знайти працівника та його роль','Найти сотрудника и его роль','Check the employee’s role','בדיקת תפקיד העובד')},
      {app:'assignments',label:w('Звірити робочу групу','Сверить рабочую группу','Verify the team assignment','בדיקת שיוך לצוות')},
      {app:'rights',label:w('Переглянути дозволи','Просмотреть разрешения','Review current permissions','סקירת הרשאות נוכחיות')},
      {app:'core-audit',label:w('Перевірити журнал змін','Проверить журнал изменений','Check the change log','בדיקת יומן השינויים')},
    ]},

    {id:'delivery',product:'Operations',name:w('Перевірити виконання проєкту','Проверить выполнение проекта','Check project delivery','בדיקת ביצוע פרויקט'),steps:[
      {app:'projects',label:w('Уточнити межі проєкту','Уточнить границы проекта','Review the scope','בחינת היקף הפרויקט')},
      {app:'jobs',label:w('Звірити стан робіт','Сверить статус работ','Verify the job status','בדיקת סטטוס העבודה')},
      {app:'review',label:w('Переглянути чергу перевірок','Просмотреть очередь проверок','Review pending decisions','בדיקת החלטות ממתינות')},
      {app:'core-node-work',label:w('Звірити звіт підрозділу','Сверить отчёт подразделения','Check the department report','בדיקת דוח המחלקה')},
    ]},

    {id:'links',product:'Core',name:w('Звірити підключення офісу','Проверить подключения офиса','Check office connections','בדיקת חיבורי המשרד'),steps:[
      {app:'suite',label:w('Перевірити склад модулів','Проверить состав модулей','Review installed modules','סקירת מודולים מותקנים')},
      {app:'tools',label:w('Перевірити доступні інструменти','Проверить доступные инструменты','Check available tools','בדיקת כלים זמינים')},
      {app:'integrations',label:w('Звірити стан інтеграцій','Сверить состояние интеграций','Verify integration status','בדיקת מצב השילובים')},
      {app:'core-audit',label:w('Переглянути журнал змін','Просмотреть журнал изменений','Review the change log','סקירת יומן השינויים')},
    ]},

    {id:'source',product:'Tracker',name:w('Перевірити джерело заявок','Проверить источник заявок','Check a lead source','בדיקת מקור פניות'),steps:[
      {app:'partners',label:w('Перевірити партнера','Проверить партнёра','Review the partner','בדיקת השותף')},
      {app:'intake',label:w('Звірити налаштування приймання','Сверить настройки приёма','Check intake settings','בדיקת הגדרות הקליטה')},
      {app:'leads',label:w('Перевірити запис заявки','Проверить запись заявки','Verify the lead record','בדיקת רשומת הפנייה')},
    ]},

    {id:'rehearse',product:'Trading',name:w('Пройти навчальну сесію','Пройти учебную сессию','Run a practice session','עריכת תרגול'),steps:[
      {app:'resources',label:w('Перевірити інструкцію команди','Проверить инструкцию команды','Read the team playbook','קריאת נוהל הצוות')},
      {app:'trading',label:w('Переглянути результат у симуляторі','Посмотреть результат в симуляторе','Review the simulator result','בדיקת התוצאה בסימולטור')},
      {app:'docs',label:w('Зафіксувати висновки навчання','Записать выводы обучения','Document lessons learned','תיעוד מסקנות התרגול')},
    ]},

    {id:'session',product:'Core',name:w('Перевірити свій доступ','Проверить свой доступ','Check my access','בדיקת הגישה שלי'),steps:[
      {app:'suite',label:w('Звірити доступні застосунки','Сверить доступные приложения','Review my available apps','בדיקת היישומים הזמינים לי')},
      {app:'locker',label:w('Перевірити стан сховища','Проверить состояние хранилища','Check vault status','בדיקת מצב הכספת')},
      {app:'mail',label:w('Перевірити робочу скриньку','Проверить рабочую почту','Check my work mailbox','בדיקת תיבת הדואר לעבודה')},
      {app:'core-audit',label:w('Звірити останні зміни','Сверить последние изменения','Review recent changes','בדיקת שינויים אחרונים')},
    ]},

    {id:'briefing',product:'Team',name:w('Обговорити звіт підрозділу','Обсудить отчёт отдела','Review a team report','דיון בדוח הצוות'),steps:[
      {app:'core-node-work',label:w('Звірити виконане за період','Сверить результаты за период','Review work for the period','בדיקת העבודה בתקופה')},
      {app:'docs',label:w('Підготувати короткий висновок','Подготовить краткий вывод','Prepare a short summary','הכנת תקציר')},
      {app:'core-community',label:w('Перевірити склад групи','Проверить состав группы','Confirm group members','בדיקת חברי הקבוצה')},
      {app:'chat',label:w('Узгодити наступні кроки','Согласовать следующие шаги','Agree on next steps','תיאום הצעדים הבאים')},
    ]},

    {id:'accounts',product:'Team',name:w('Звірити корпоративні акаунти','Сверить корпоративные аккаунты','Review company accounts','סקירת חשבונות החברה'),steps:[
      {app:'directory',label:w('Перевірити корпоративний каталог','Проверить корпоративный каталог','Review the company directory','בדיקת מדריך החברה')},
      {app:'accounts',label:w('Звірити активні акаунти','Сверить активные аккаунты','Check active accounts','בדיקת חשבונות פעילים')},
      {app:'access',label:w('Переглянути способи входу','Проверить способы входа','Review sign-in methods','בדיקת שיטות כניסה')},
      {app:'channels',label:w('Звірити права на канали','Сверить права на каналы','Review channel access','בדיקת ההרשאות לערוצים')},
      {app:'core-audit',label:w('Перевірити історію змін','Проверить историю изменений','Check change history','בדיקת היסטוריית השינויים')},
    ]},

    {id:'routing',product:'Operations',name:w('Звірити розподіл заявок','Сверить распределение заявок','Review lead routing','בדיקת חלוקת פניות'),steps:[
      {app:'desks',label:w('Вибрати робочу групу','Выбрать рабочую группу','Select a desk','בחירת קבוצת עבודה')},
      {app:'teams',label:w('Перевірити партнерські команди','Проверить партнёрские команды','Check partner teams','בדיקת צוותי שותפים')},
      {app:'partners',label:w('Звірити доступ партнера','Сверить доступ партнёра','Review partner access','בדיקת גישת השותף')},
      {app:'sources',label:w('Перевірити джерела групи','Проверить источники группы','Review the desk’s sources','בדיקת מקורות הקבוצה')},
      {app:'salesSources',label:w('Зіставити з джерелами заявок','Сравнить с источниками заявок','Compare with lead sources','השוואה למקורות הפניות')},
    ]},

    {id:'queue',product:'CRM',name:w('Розібрати чергу дзвінків','Разобрать очередь звонков','Review the call queue','בדיקת תור השיחות'),steps:[
      {app:'numbers',label:w('Перевірити робочі номери','Проверить рабочие номера','Check work numbers','בדיקת מספרי הטלפון בעבודה')},
      {app:'deskLeads',label:w('Знайти заявки без відповіді','Найти заявки без ответа','Find unanswered leads','איתור פניות ללא מענה')},
      {app:'calls',label:w('Звірити останній дзвінок','Сверить последний звонок','Check the latest call','בדיקת השיחה האחרונה')},
      {app:'service',label:w('Прочитати останнє звернення','Прочитать последнее обращение','Read the latest customer request','קריאת פניית הלקוח האחרונה')},
    ]},

    {id:'publish',product:'Tracker',name:w('Перевірити сторінку до публікації','Проверить страницу до публикации','Review a page before publishing','בדיקת עמוד לפני פרסום'),steps:[
      {app:'studio',label:w('Переглянути версію воронки','Проверить версию воронки','Review the funnel version','בדיקת גרסת המשפך')},
      {app:'core-publishing',label:w('Звірити сторінку й домен','Сверить страницу и домен','Verify page and domain','בדיקת העמוד והדומיין')},
      {app:'campaigns',label:w('Звірити вибрану кампанію','Проверить выбранную кампанию','Check the selected campaign','בדיקת הקמפיין שנבחר')},
    ]},

    {id:'media',product:'Tracker',name:w('Підготувати робоче місце баєра','Подготовить рабочее место баера','Prepare the buyer workspace','הכנת סביבת העבודה של הקניין'),steps:[
      {app:'adTasks',label:w('Вибрати завдання на сьогодні','Выбрать задачу на сегодня','Select today’s task','בחירת משימה להיום')},
      {app:'campaigns',label:w('Уточнити кампанію','Уточнить кампанию','Confirm the campaign','אימות הקמפיין')},
      {app:'aio',label:w('Звірити кампанію в AIO','Проверить кампанию в AIO','Check the campaign in AIO','בדיקת הקמפיין ב־AIO')},
      {app:'adspower',label:w('Перевірити робочий профіль AdsPower','Проверить рабочий профиль AdsPower','Check the AdsPower work profile','בדיקת פרופיל העבודה ב־AdsPower')},
    ]},

    {id:'forms',product:'Tracker',name:w('Звірити форму Zapier','Проверить форму Zapier','Review a Zapier form','בדיקת טופס Zapier'),steps:[
      {app:'zapier',label:w('Вибрати форму','Выбрать форму','Select the form','בחירת הטופס')},
      {app:'intake',label:w('Перевірити налаштування приймання','Проверить параметры приёма','Check intake settings','בדיקת הגדרות הקליטה')},
      {app:'adLeads',label:w('Звірити тестову заявку','Сверить тестовую заявку','Check the test lead','בדיקת פניית הבדיקה')},
    ]},

    {id:'agent',product:'Core',name:w('Перевірити роботу асистента','Проверить работу ассистента','Review assistant operation','בדיקת פעילות העוזר'),steps:[
      {app:'assistant',label:w('Переглянути налаштування асистента','Посмотреть настройки ассистента','Review assistant settings','בדיקת הגדרות העוזר')},
      {app:'control',label:w('Перевірити виконання процесів','Проверить выполнение процессов','Review process status','בדיקת מצב התהליכים')},
      {app:'core-audit',label:w('Звірити записи у журналі','Сверить записи в журнале','Verify activity records','בדיקת רשומות הפעילות')},
    ]},

    {id:'delegate',product:'Core',name:w('Узгодити завдання з агентами','Согласовать задачу с агентами','Coordinate a team brief','תיאום משימה עם סוכנים'),steps:[
      {app:'accessMap',label:w('Перевірити доступ і пристрій для цього завдання','Проверить права и устройство для задачи','Check access and device for this task','בדיקת גישה ומכשיר למשימה')},
      {app:'agentHub',label:w('Перевірити доручення й підтвердити спільну частину звіту','Проверить поручение и подтвердить общую часть отчёта','Review the brief and confirm the shareable part of the report','בדיקת הבקשה ואישור החלק המשותף של הדוח')},
      {app:'plan',label:w('Занести узгоджену наступну дію в план','Добавить следующий согласованный шаг в план','Record the agreed next step in the plan','הוספת הצעד המוסכם לתוכנית')},
    ]},

    {id:'trial',product:'Operations',name:w('Перевірити процес до запуску','Проверить процесс до запуска','Rehearse a process before launch','בדיקת תהליך לפני השקה'),steps:[
      {app:'processStudio',label:w('Звірити етапи, виконавців і результат симуляції','Проверить этапы, исполнителей и результат симуляции','Check the steps, assignees and simulation outcome','בדיקת שלבים, מבצעים ותוצאות הסימולציה')},
      {app:'erp',label:w('Звірити довідники та опубліковану версію процесу','Сверить справочники и опубликованную версию процесса','Verify the master records and the published edition','אימות נתוני האב והגרסה שפורסמה')},
      {app:'plan',label:w('Запланувати запуск або зафіксувати причину зупинки','Запланировать запуск или указать причину остановки','Schedule the launch or record what prevents it','תכנון ההשקה או תיעוד הסיבה לעצירה')},
    ]},
    {id:'teamshift',product:'Team',name:w('Передати зміну','Передать смену','Hand over a shift','העברת משמרת'),steps:[
      {app:'shift',label:w('Перевірити склад зміни та чергу','Проверить состав смены и очередь','Check the shift roster and queue','בדיקת הצוות והתור במשמרת')},
      {app:'calls',label:w('Перевірити дзвінки, які потребують уваги','Проверить звонки, требующие внимания','Identify calls that need follow-up','איתור שיחות שדורשות המשך טיפול')},
      {app:'plan',label:w('Зафіксувати відповідального та час передзвону','Указать ответственного и время звонка','Record the owner and callback time','רישום האחראי ומועד השיחה החוזרת')},
    ]},
    {id:'relay',product:'Core',name:w('Перевірити доручення з ChatGPT','Проверить поручение из ChatGPT','Review a ChatGPT handoff','בדיקת העברת משימה מ־ChatGPT'),steps:[
      {app:'core-handoffs',label:w('Переглянути передане доручення','Посмотреть переданное поручение','Read the handoff','עיון בפרטי הבקשה')},
      {app:'plan',label:w('Звірити термін та очікуваний результат','Сверить срок и ожидаемый результат','Verify the deadline and expected outcome','בדיקת המועד והתוצאה הצפויה')},
      {app:'chat',label:w('Узгодити з командою наступний крок','Согласовать следующий шаг с командой','Agree on the next step with the team','סיכום הצעד הבא עם הצוות')},
    ]},
  ]
}
