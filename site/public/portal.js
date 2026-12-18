'use strict'
const hosted=!!document.querySelector('[data-hub]')
const guideTitle={"uk": ["Довідник", "Почати з Codex", "Код і документація", "Демо у браузері", "Інструкція для Codex"], "en": ["Guide", "Start with Codex", "Code and documentation", "Browser demo", "Setup with Codex"], "ru": ["Руководство", "Начать с Codex", "Код и документация", "Демо в браузере", "Инструкция для Codex"], "he": ["מדריך", "התחלה עם Codex", "קוד ותיעוד", "דמו בדפדפן", "התקנה עם Codex"]}
const copy={
 "skip": [
  "До вмісту",
  "Skip to content",
  "לתוכן",
  "К содержимому"
 ],
 "products": [
  "Простір",
  "Workspace",
  "מרחב העבודה",
  "Пространство"
 ],
 "tour": [
  "Як працює",
  "How it works",
  "איך זה עובד",
  "Как это работает"
 ],
 "setup": [
  "Встановлення",
  "Installation",
  "התקנה",
  "Установка"
 ],
 "mac": [
  "Для Mac",
  "For Mac",
  "עבור Mac",
  "Для Mac"
 ],
 "main": [
  "Бізнес",
  "Your business",
  "העסק שלך",
  "Бизнес"
 ],
 "window": [
  "в одному вікні.",
  "in one window.",
  "בחלון אחד.",
  "в одном окне."
 ],
 "intro": [
  "Клієнт, команда й власник працюють в одному просторі. У кожного є свій ШІ. Він готує варіанти, а ти вирішуєш, чим поділитися і що робити далі.",
  "Customers, teams and owners work together in one place. Your AI prepares options. You choose what to share and what happens next.",
  "לקוחות, עובדים ובעלים עובדים במרחב אחד. לכל אחד עוזר אישי שמכין אפשרויות. אתם מחליטים מה לשתף ואיך להתקדם.",
  "Клиент, команда и владелец работают вместе. У каждого свой ИИ. Он готовит варианты, а ты решаешь, чем поделиться и что делать дальше."
 ],
 "install": [
  "Встановити на Mac",
  "Install on Mac",
  "התקנה ב‑Mac",
  "Установить на Mac"
 ],
 "watch": [
  "Пройти демо",
  "Take the tour",
  "סיור במוצר",
  "Пройти демо"
 ],
 "module0": [
  "Задай назву, кольори й правила компанії. У кожного свій набір інструментів. Керівник бачить, хто і коли вніс зміни.",
  "Give your workspace a name, a look and a set of rules. Give each person the right tools and trace each change to its author.",
  "אפשר לקבוע שם, צבעים וכללי עבודה. לכל אדם סט כלים משלו, ולמנהל היסטוריית שינויים עם שמות ותאריכים.",
  "Задай название, цвета и правила компании. У каждого свой набор инструментов. Руководитель видит, кто и когда внёс изменения."
 ],
 "module1": [
  "Відкрий діалог із картки клієнта. Почни дзвінок, покажи наступний крок на екрані, узгодь документ і отримай відгук.",
  "Open a chat from the customer record. Start a call, point out the next step, agree on a document and get feedback.",
  "פותחים שיחה מכרטיס הלקוח. אפשר להתקשר, להדגיש את השלב הבא, לאשר מסמך ולקבל משוב.",
  "Открой диалог из карточки клиента. Позвони, покажи следующий шаг на экране, согласуй документ и получи отзыв."
 ],
 "module2": [
  "Збери посилання з мітками, підключи сайт і простеж за кожною кампанією від першого візиту до підтвердженої заявки.",
  "Create a tagged link, connect your website and track each campaign from the first visit to a confirmed lead.",
  "יוצרים קישור מתויג, מחברים את האתר ועוקבים אחרי כל קמפיין מהביקור הראשון ועד לאישור הפנייה.",
  "Собери ссылку с метками, подключи сайт и проследи путь кампании от первого визита до подтверждённой заявки."
 ],
 "module3": [
  "Відкрий день із коротким оглядом. Напиши команді, признач задачу й погодь витрати. Календар і матеріали залишаються поруч.",
  "Start with a daily briefing. Message the team, assign work and approve expenses with your calendar and documents close at hand.",
  "פותחים את היום בתדריך קצר, שולחים הודעה לצוות, מקצים משימות ומאשרים הוצאות לצד היומן והמסמכים.",
  "Начни день с короткого обзора. Напиши команде, поставь задачу и согласуй расходы. Календарь и материалы всегда рядом."
 ],
 "example": [
  "Тестова компанія",
  "Sample company",
  "חברה לדוגמה",
  "Тестовая компания"
 ],
 "flow": [
  "Від кліка до рішення",
  "From click to decision",
  "מקליק להחלטה",
  "От клика до решения"
 ],
 "step0": [
  "Звідки прийшли клієнти",
  "Trace the traffic",
  "מקור התנועה",
  "Откуда пришли клиенты"
 ],
 "about0": [
  "Тестова кампанія привела 25 відвідувачів. Шестеро залишили заявку. Ідентифікатор у посиланні пов’язав події з кампанією.",
  "One demo campaign drove 25 visits and 6 submissions. A link identifier tied each event back to its campaign.",
  "קמפיין ההדגמה הביא 25 ביקורים ו־6 פניות. מזהה הקישור שייך כל אירוע לקמפיין.",
  "Тестовая кампания привела 25 посетителей. Шестеро оставили заявку. Идентификатор в ссылке связал события с кампанией."
 ],
 "step1": [
  "Кому час подзвонити",
  "See who needs a call",
  "למי צריך להתקשר",
  "Кому пора позвонить"
 ],
 "about1": [
  "Ті самі 6 заявок уже в CRM. На екрані видно, що всі чекають першого дзвінка. Керівник може розподілити їх між менеджерами.",
  "The same 6 leads are now in CRM, all awaiting a first call. A supervisor can assign them to the sales team.",
  "אותן 6 פניות כבר במערכת וממתינות לשיחה ראשונה. אפשר לחלק אותן בין נציגי המכירות.",
  "Те же 6 заявок уже в CRM. Все ожидают первого звонка. Руководитель может распределить их между менеджерами."
 ],
 "step2": [
  "Що бачить агент",
  "Choose what your agent sees",
  "מה הסוכן רשאי לראות",
  "Что видит агент"
 ],
 "about2": [
  "Дай агенту доступ до зведення на 5, 15 або 30 хвилин. Він отримає лічильники та порівняння за днями. Імена, контакти й тексти розмов залишаться в CRM.",
  "Share totals for 5, 15 or 30 minutes. Your agent can compare days and ask you to review a decision. Names, contact details and messages stay in the workspace.",
  "אפשר לשתף נתונים מצטברים למשך 5, 15 או 30 דקות. הסוכן משווה ימים ומבקש בדיקה. פרטי הקשר והשיחות נשארים בסביבת העבודה.",
  "Дай агенту доступ к сводке на 5, 15 или 30 минут. Он получит цифры и сравнение по дням. Имена, контакты и переписка останутся в CRM."
 ],
 "step3": [
  "Як продовжити роботу",
  "Plan your follow-up",
  "תכנון ההמשך",
  "Как продолжить работу"
 ],
 "about3": [
  "Додай дзвінки до плану, признач відповідального й перевір результат у кінці зміни. Команда бачить свої доручення у спільному просторі.",
  "Add follow-ups to the plan, assign responsibility and check the result at the end of the shift. Each person sees their assignments in the workspace.",
  "מוסיפים שיחות לתוכנית, מקצים אחראים ובודקים תוצאות בסיום המשמרת. כל חבר צוות רואה את המשימות שלו.",
  "Добавь звонки в план, назначь ответственного и проверь результат в конце смены. Команда видит свои поручения в общем пространстве."
 ],
 "next": [
  "Далі",
  "Next",
  "הבא",
  "Далее"
 ],
 "again": [
  "Спочатку",
  "Replay",
  "מהתחלה",
  "Сначала"
 ],
 "start": [
  "Твій перший запуск",
  "Your first launch",
  "הפעלה ראשונה",
  "Первый запуск"
 ],
 "first": [
  "Створи власний простір або приєднайся до команди, яка вже працює в bOS.",
  "Start a new company or join a team that already uses bOS.",
  "ניתן ליצור סביבה חדשה או להצטרף לצוות שכבר עובד ב־bOS.",
  "Создай рабочее пространство или присоединись к команде, которая уже работает в bOS."
 ],
 "new": [
  "Нова компанія",
  "New company",
  "חברה חדשה",
  "Новая компания"
 ],
 "team": [
  "Співробітник",
  "Team member",
  "חבר צוות",
  "Сотрудник"
 ],
 "server": [
  "Свій сервер",
  "Self-host",
  "שרת פרטי",
  "Свой сервер"
 ],
 "i00": [
  "Перенеси Workspace bOS з образу диска у «Програми» та відкрий на Mac з Apple Silicon. «Демо bOS» покаже обидві сторони діалогу без реєстрації.",
  "Drag Workspace bOS from the disk image to Applications on your Apple silicon Mac. Try both sides of a conversation in bOS Demo without signing in.",
  "גררו את Workspace bOS מקובץ ההתקנה ליישומים ב־Mac עם Apple Silicon. בהדגמה אפשר לנסות את שני צדי השיחה ללא כניסה לחשבון.",
  "Перенеси Workspace bOS из образа диска в «Программы» на Mac с Apple Silicon. «Демо bOS» покажет обе стороны диалога без регистрации."
 ],
 "i01": [
  "Увійди в ChatGPT на Mac і відкрий Codex. З Free доступне демо на вигаданих даних. Для нової компанії обери Pro або вищий план.",
  "Sign in to ChatGPT on your Mac and open Codex. Free opens a demo with fictional data. Choose Pro or above to create a company.",
  "היכנסו ל־ChatGPT ב־Mac ופתחו את Codex. במינוי Free זמינה הדגמה עם נתונים מדומים. ליצירת חברה בחרו ב־Pro ומעלה.",
  "Войди в ChatGPT на Mac и открой Codex. С Free доступно демо на вымышленных данных. Для новой компании выбери Pro или выше."
 ],
 "i02": [
  "Введи назву й збережи резервний пароль. Натисни «Створити простір», обери домен, підключи плагіни і відкрий чат bOS · Installation.",
  "Enter the name and save your recovery password. Select Create workspace, choose your domain, connect plugins and open bOS · Installation.",
  "הזינו שם ושמרו את סיסמת השחזור. בחרו ביצירת סביבת עבודה, בחרו דומיין, חברו תוספים ופתחו את bOS · Installation.",
  "Введи название и сохрани резервный пароль. Нажми «Создать пространство», выбери домен, подключи плагины и открой чат bOS · Installation."
 ],
 "i10": [
  "На Mac увійди в особистий платний ChatGPT. Для співробітника підійдуть Go або Plus. Відкрий bOS та введи адресу компанії.",
  "Sign in to your own paid ChatGPT on Mac. Employees can use Go or Plus. Open bOS and enter your company address.",
  "היכנסו לחשבון ChatGPT האישי בתשלום ב־Mac. לעובדים מספיק מינוי Go או Plus. פתחו את bOS והזינו את כתובת החברה.",
  "Войди в личный платный ChatGPT на Mac. Сотруднику подойдут Go или Plus. Открой bOS и введи адрес компании."
 ],
 "i11": [
  "Увійди за доступом, який надав адміністратор компанії. У bOS відкриються доступні тобі розділи.",
  "Sign in with access provided by your company administrator. bOS shows the sections assigned to you.",
  "היכנסו עם הגישה שסיפק מנהל החברה. יופיעו האזורים שהוקצו לכם.",
  "Войди с доступом от администратора компании. В bOS откроются доступные тебе разделы."
 ],
 "i12": [
  "Підключи потрібні плагіни в ChatGPT і повернися до чатів. Щоб знову відкрити налаштування, натисни ⇧⌘I.",
  "Connect the plugins you need in ChatGPT and return to your chats. Press ⇧⌘I to reopen setup.",
  "חברו את התוספים הדרושים ב־ChatGPT וחזרו לשיחות. לפתיחה חוזרת של ההגדרות לחצו על ⇧⌘I.",
  "Подключи нужные плагины в ChatGPT и вернись к чатам. Нажми ⇧⌘I, чтобы открыть настройку снова."
 ],
 "i20": [
  "Відкрий серверний архів із комплекту компанії. Перевір його контрольну суму й підпис.",
  "Unpack the server bundle from the company kit. Verify its checksum and signature.",
  "יש לפתוח את חבילת השרת ולבדוק את סכום הביקורת והחתימה שלה.",
  "Открой серверный архив из комплекта компании. Проверь контрольную сумму и подпись."
 ],
 "i21": [
  "Передай DEPLOY-WITH-AGENT.md адміністратору або своєму агенту. Вибери домен, сервер та сховище резервних копій.",
  "Give DEPLOY-WITH-AGENT.md to your administrator or agent. Choose your domain, host and backup storage.",
  "יש למסור את DEPLOY-WITH-AGENT.md למנהל או לסוכן ולבחור דומיין, שרת ואחסון לגיבוי.",
  "Передай DEPLOY-WITH-AGENT.md администратору или агенту. Выбери домен, сервер и хранилище резервных копий."
 ],
 "i22": [
  "Після перевірки доступів і відновлення з резервної копії відкрий «Команда» на Mac і підключи новий сервер.",
  "Check access and restore a test backup. Choose Team on Mac to connect to your server.",
  "לאחר בדיקת ההרשאות ושחזור גיבוי לניסיון יש לבחור בצוות ב־Mac ולהתחבר לשרת.",
  "Проверь права и восстановление резервной копии. Открой «Команда» на Mac и подключись к серверу."
 ],
 "privacy": [
  "Кожна людина самостійно підтверджує вхід і доступ до вибраних сервісів.",
  "Each person signs in and approves their own service connections.",
  "כל משתמש נכנס ומאשר גישה לשירותים שבחר באופן אישי.",
  "Каждый самостоятельно подтверждает вход и доступ к выбранным сервисам."
 ],
 "preview": [
  "Демонстраційний профіль · macOS",
  "Demo account · macOS",
  "חשבון לדוגמה · macOS",
  "Демонстрационный профиль · macOS"
 ],
 "control": [
  "Під брендом компанії",
  "Make it your own",
  "המותג של החברה שלך",
  "Под брендом компании"
 ],
 "custom": [
  "У bOS Core налаштуй монограму, палітру та правила. Клієнт починає з чистою базою й сам вибирає підключення.",
  "Choose a monogram, theme and policies in bOS Core. Each company starts with an empty database and connects its own services.",
  "ב־bOS Core קובעים ראשי תיבות, צבעים וכללי עבודה. כל חברה מתחילה עם בסיס נתונים ריק ושירותים לבחירתה.",
  "В bOS Core настрой монограмму, цвета и правила. Каждая компания начинает с чистой базы и подключает свои сервисы."
 ],
 "serve": [
  "Окрема база, зашифровані вкладення й перевірка відновлення. Сервер працює на обладнанні компанії.",
  "A dedicated database, encrypted attachments and a recovery check. Run it on company infrastructure.",
  "מסד נתונים ייעודי, קבצים מוצפנים ובדיקת שחזור בתשתית של הארגון.",
  "Отдельная база, зашифрованные вложения и проверка восстановления на серверах компании."
 ],
 "developer": [
  "Комплект розробника",
  "Developer kit",
  "ערכת פיתוח",
  "Комплект разработчика"
 ],
 "code": [
  "Код застосунку й сервера, локальна історія Git, плагіни та шаблон сайту для Cloudflare.",
  "App and server sources, local Git history, plugins and a Cloudflare site template.",
  "קוד האפליקציה והשרת, היסטוריית Git מקומית, תוספים ותבנית אתר ל־Cloudflare.",
  "Код приложения и сервера, локальная история Git, плагины и шаблон сайта для Cloudflare."
 ],
 "private": [
  "На цьому сайті немає аналітики й рекламних трекерів.",
  "This site uses no analytics or advertising trackers.",
  "האתר אינו משתמש בכלי מעקב או פרסום.",
  "На этом сайте нет аналитики и рекламных трекеров."
 ],
 "top": [
  "Нагору",
  "Back to top",
  "למעלה",
  "Наверх"
 ],
 "guide": [
  "Встановлення",
  "Installation guide",
  "מדריך התקנה",
  "Как установить"
 ],
 "download": [
  "Завантажити для Mac",
  "Download for Mac",
  "הורדה עבור Mac",
  "Скачать для Mac"
 ],
 "previewRelease": [
  "Огляд локального випуску. Публічне завантаження ще закрите.",
  "Local release preview. Public downloads are not yet available.",
  "תצוגה מקדימה של הגרסה המקומית. ההורדה הציבורית עדיין סגורה.",
  "Обзор локального выпуска. Публичная загрузка пока закрыта."
 ],
 "local": [
  "Локальна збірка без нотаризації Apple. Для цього Mac відкрий застосунок з папки релізу. Якщо macOS блокує завантажену копію, потрібна нотаризована версія.",
  "Local build without Apple notarization. On this Mac open the app in the release folder. If macOS blocks a downloaded copy, use a notarized build.",
  "גרסה מקומית ללא אישור נוטריוני של Apple. במחשב זה יש לפתוח את היישום מתיקיית הגרסה. אם ההורדה נחסמת נדרשת גרסה מאושרת.",
  "Локальная сборка без нотаризации Apple. На этом Mac открой приложение из папки релиза. Если macOS блокирует загруженную копию, нужна нотаризованная версия."
 ],
 "regional": [
  "локальний випуск",
  "local build",
  "גרסה מקומית",
  "локальная сборка"
 ],
 "notarized": [
  "Підписано й нотаризовано для macOS.",
  "Signed and notarized for macOS.",
  "חתום ומאושר ל־macOS.",
  "Подписано и нотарифицировано для macOS."
 ],
 "zoom": [
  "Збільшити",
  "Enlarge",
  "הגדלה",
  "Увеличить"
 ],
 "close": [
  "Закрити",
  "Close",
  "סגירה",
  "Закрыть"
 ],
 "module4": [
  "Відкрий навчальний портфель. Перевір заявку і комісію на симульованих цінах. Усі операції віртуальні, без реальних коштів.",
  "Open a practice portfolio. Preview an order and fee with simulated prices. All transactions use virtual funds.",
  "פותחים תיק לתרגול ובודקים פקודה ועמלה במחירי הדמיה. כל הפעולות נעשות בכסף וירטואלי.",
  "Открой учебный портфель. Проверь заявку и комиссию на модельных ценах. Все операции виртуальные, без реальных денег."
 ],
 "pairTitle": [
  "Як домовитися про зустріч",
  "Agree on a meeting",
  "קובעים פגישה יחד",
  "Как договориться о встрече"
 ],
 "pairNote": [
  "У bOS людина та її ШІ працюють як пара. Спробуй побути клієнткою і менеджером. Обоє бачать спільну розмову. Підказки кожного залишаються приватними.",
  "In bOS each person works with their own AI. Try both sides of a conversation. The customer and manager share a chat and keep their drafts private.",
  "ב־bOS כל אדם עובד עם העוזר שלו. נסו את שני הצדדים בשיחה אחת. הלקוחה והמנהל משתפים הודעות והטיוטות נשארות פרטיות.",
  "В bOS человек и его ИИ работают в паре. Попробуй побыть клиенткой и менеджером. Разговор общий, подсказки у каждого свои."
 ],
 "pairTag": [
  "Інтерактивне демо · без відправки",
  "Interactive demo · nothing is sent",
  "הדגמה מקומית · ללא שליחה",
  "Интерактивное демо · без отправки"
 ],
 "outcome": [
  "Результат у CRM",
  "Result in CRM",
  "תוצאה ב־CRM",
  "Результат в CRM"
 ],
 "privateNote": [
  "Лише тобі",
  "Only you",
  "פרטי",
  "Только тебе"
 ],
 "name0": [
  "Марта",
  "Marta",
  "מרתה",
  "Марта"
 ],
 "name1": [
  "Олег",
  "Oleh",
  "אולג",
  "Олег"
 ],
 "role0": [
  "Клієнтка",
  "Customer",
  "לקוחה",
  "Клиентка"
 ],
 "role1": [
  "Менеджер",
  "Manager",
  "מנהל",
  "Менеджер"
 ],
 "ask0": [
  "Потрібна консультація щодо сайту. Хочу зустрітися завтра після обіду.",
  "I need advice on my website. Could we meet tomorrow afternoon?",
  "אני צריכה ייעוץ לגבי האתר שלי. אפשר להיפגש מחר אחר הצהריים?",
  "Хочу обсудить сайт. Можем встретиться завтра после обеда?"
 ],
 "hint0": [
  "Я підготував запит. Можеш поділитися ним з Олегом.",
  "I drafted your request. You can share it with Oleh.",
  "הכנתי טיוטה שאפשר לשלוח לאולג.",
  "Я подготовил запрос. Можешь поделиться им с Олегом."
 ],
 "sendAsk": [
  "Надіслати Олегу",
  "Send to Oleh",
  "שליחה לאולג",
  "Отправить Олегу"
 ],
 "hint1": [
  "У твоєму календарі є два вільні вікна. Запропонувати їх Марті?",
  "Your calendar has two openings. Share them with Marta?",
  "יש שני מועדים פנויים ביומן שלך. להציע אותם למרתה?",
  "В календаре два свободных окна. Предложить их Марте?"
 ],
 "ask1": [
  "Можу завтра о 14:00 або 16:30. Коли тобі зручно?",
  "I can do 14:00 or 16:30 tomorrow. Which works for you?",
  "אפשר מחר בשעה 14:00 או 16:30. מה נוח לך?",
  "Могу завтра в 14:00 или 16:30. Когда тебе удобно?"
 ],
 "sendOffer": [
  "Запропонувати час",
  "Offer both times",
  "הצעת שני המועדים",
  "Предложить время"
 ],
 "hint2": [
  "До 15:00 у тебе зайнято. О 16:30 вільно.",
  "You’re busy until 15:00. The 16:30 slot is free.",
  "יש לך פגישות עד 15:00. השעה 16:30 פנויה.",
  "До 15:00 у тебя занято. В 16:30 свободно."
 ],
 "reply2": [
  "Обираю {time}.",
  "Let’s do {time}.",
  "אבחר בשעה {time}.",
  "Выбираю {time}."
 ],
 "check2": [
  "У цей час уже є зустріч. Усе одно вибрати {time}?",
  "That time overlaps a meeting. Still choose {time}?",
  "כבר יש פגישה בשעה זו. לבחור בכל זאת ב־{time}?",
  "На это время уже есть встреча. Всё равно выбрать {time}?"
 ],
 "confirm2": [
  "Так, обираю {time}",
  "Yes, choose {time}",
  "אישור השעה {time}",
  "Да, выбираю {time}"
 ],
 "hint3": [
  "Марта обрала час. Я звірив вікно. Ще вільно.",
  "Marta picked a time. I checked again and it’s still open.",
  "מרתה בחרה שעה. בדקתי שוב והמועד פנוי.",
  "Марта выбрала время. Я проверил, оно ещё свободно."
 ],
 "sendConfirm": [
  "Підтвердити зустріч",
  "Confirm meeting",
  "אישור הפגישה",
  "Подтвердить встречу"
 ],
 "reply3": [
  "Домовились на завтра о {time}. Обговоримо твій сайт.",
  "See you tomorrow at {time} to discuss your website.",
  "נתראה מחר ב־{time} כדי לדבר על האתר שלך.",
  "Договорились на завтра в {time}. Обсудим твой сайт."
 ],
 "hint4": [
  "Час узгоджено. Наскільки зручно було домовлятися?",
  "Meeting confirmed. How easy was scheduling?",
  "הפגישה אושרה. כמה קל היה לקבוע אותה?",
  "Время согласовано. Насколько удобно было договориться?"
 ],
 "great": [
  "Зручно",
  "Easy",
  "נוח",
  "Удобно"
 ],
 "improve": [
  "Є зауваження",
  "Could be better",
  "יש מקום לשיפור",
  "Есть замечания"
 ],
 "hint5": [
  "В історії заявки є час зустрічі й оцінка клієнтки. Особисті календарі та чернетки залишилися у кожного.",
  "The inquiry now shows the meeting time and customer feedback. Personal calendars and drafts stayed private.",
  "שעת הפגישה והמשוב מופיעים בפנייה. היומנים והטיוטות נשארו פרטיים.",
  "В истории заявки есть время встречи и оценка клиентки. Личные календари и черновики остались у каждого."
 ],
 "demoDay": [
  "Завтра · {time}",
  "Tomorrow · {time}",
  "מחר · {time}",
  "Завтра · {time}"
 ],
 "pairStep": [
  "Крок",
  "Step",
  "שלב",
  "Шаг"
 ],
 "reviewPair": [
  "Подивитися чат у bOS",
  "See the chat in bOS",
  "לצפייה בשיחה ב־bOS",
  "Посмотреть чат в bOS"
 ]
}
if(hosted)Object.assign(copy,{"i00": ["Відкрий Workspace bOS у «Програмах». Для знайомства з обома сторонами розмови запусти bOS Demo без входу.", "Open Workspace bOS in Applications. Try both sides of a conversation in bOS Demo without signing in.", "פתחו את Workspace bOS בתיקיית היישומים. אפשר לנסות את שני צידי השיחה ב‑bOS Demo בלי להיכנס לחשבון.", "Открой Workspace bOS в «Программах». Чтобы попробовать обе стороны диалога без входа, запусти bOS Demo."], "previewRelease": ["Відкрий DMG і перетягни Workspace bOS у «Програми». Тестова збірка без підпису Developer ID та нотаризації Apple. Якщо macOS блокує запуск, скористайся встановленою версією або демо.", "Open the DMG and drag Workspace bOS into Applications. This preview lacks Developer ID signing and Apple notarization. If blocked, use the installed app or the demo.", "פתחו את קובץ ה‑DMG וגררו את Workspace bOS ליישומים. לגרסת הניסיון אין חתימת Developer ID או אימות של Apple. אם ההפעלה חסומה השתמשו ביישום המותקן או בהדגמה.", "Открой DMG и перетащи Workspace bOS в «Программы». Тестовая сборка без подписи Developer ID и нотарификации Apple. При блокировке используй установленную версию или демо."], "activate": ["Відкрити Workspace bOS", "Open Workspace bOS", "פתיחת Workspace bOS", "Открыть Workspace bOS"], "startSetup": ["Налаштувати на Mac", "Set up on Mac", "הגדרה ב‑Mac", "Настроить на Mac"], "seeServer": ["Завантажити bOS Server", "Download bOS Server", "הורדת bOS Server", "Скачать bOS Server"]})
Object.assign(copy,{
 "intro": [
  "Запусти кампанію, передай заявку менеджеру й перевір витрати. Спробуй роботу баєра, фінансиста і власника в одному демопросторі.",
  "Launch a campaign, hand a lead to sales and check the cost. Try the same workspace as a buyer, a finance manager or an owner.",
  "הפעילו קמפיין, העבירו ליד לצוות המכירות ובדקו כמה זה עלה. אפשר לנסות את אותו מרחב דרך העיניים של צוות המדיה, הכספים או הבעלים.",
  "Запусти кампанию, передай заявку менеджеру и проверь расходы. Попробуй работу байера, финансиста и владельца в одном демопространстве."
 ],
 "module5": [
  "Знайди причину касового розриву, порівняй два сценарії й погодь поповнення. Перевір результат у bOS Core.",
  "Trace a cash shortfall, compare two scenarios and approve a top-up. Check the result in bOS Core.",
  "בדקו מה גורם למחסור במזומנים, השוו בין שני תרחישים ואשרו טעינת תקציב. התוצאה תופיע גם ב־bOS Core.",
  "Найди причину кассового разрыва, сравни два сценария и согласуй пополнение. Проверь результат в bOS Core."
 ],
 "watch": [
  "Відкрити демо",
  "Open demo",
  "לפתוח הדגמה",
  "Открыть демо"
 ],
 "financeLink": [
  "Спробувати bOS Finance",
  "Try bOS Finance",
  "לנסות את bOS Finance",
  "Попробовать bOS Finance"
 ]
})
const $=key=>document.querySelector(key)
const each=(key,fn)=>document.querySelectorAll(key).forEach(fn)
const codes=['uk','en','he','ru']
const names=['bOS Core','bOS CRM','bOS Tracker','bOS Workspace','bOS Trading','bOS Finance']
const lines=['Business operating system','for Sales Teams','for Traffic Teams','for Business','Practice accounts','Cash flow & approvals']
const modules=['suite','crm','tracker','workspace','trading','finance']
const cases=['tracker','crm','agent','workspace']
const views=['bOS Tracker','bOS CRM','bOS · MCP','bOS Workspace']
const viewer=$('#viewer')
let lang='uk',product=0,step=0,mode=0,mac=null,channel='preview'
const t=id=>copy[id][codes.indexOf(lang)]
const pressed=(keys,value)=>each(keys,(node,i)=>node.setAttribute('aria-pressed',String(i===value)))
const change=(node,id,title)=>{
  const target=(hosted?'/images/':'./images/')+id+'.png'
  if(node.getAttribute('src')!==target){
    node.src=target
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
      node.animate?.([{opacity:.72,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],{duration:240,easing:'ease-out'})
  }
  node.alt=title+' · DEMO'
  node.parentNode.setAttribute('aria-label',t('zoom')+' · '+title)
}
function show(n){
  product=n
  pressed('[data-product]',n)
  change($('#preview'),modules[n],names[n])
  $('#preview-name').textContent=names[n]
  $('#module-name').textContent=names[n]
  $('#module-detail').textContent=t('module'+n)
  $('#product-line').textContent=lines[n]
  $('#program').textContent='0'+(n+1)
  const path=['suite','crm','tracker','space','trading','finance'][n]
  const landing=$('#workspace-demo')
  const url=new URL(landing.href)
  url.searchParams.set('view',path)
  if(n===2)url.searchParams.set('role','buyer')
  else url.searchParams.delete('role')
  const direct=location.protocol==='file:'?url.href:url.pathname+url.search
  const cta=$('#finance-link')
  cta.href=direct
  cta.textContent=t('financeLink').replace('bOS Finance',names[n])
  if(n===0)url.searchParams.delete('view')
  landing.href=location.protocol==='file:'?url.href:url.pathname+url.search
}
function demo(n){
  step=n
  pressed('[data-step]',n)
  change($('#demoview'),cases[n],views[n])
  $('#demo-caption').textContent='0'+(n+1)+' / 04 · '+views[n]
  $('#next b').textContent=t(n===3?'again':'next')
}
let phase=0,slot='16:30',rating='great',conflict=false
function exchange(focus=false){
  const person=phase%2,message=(key)=>t(key).replace('{time}',slot)
  const app=$('#exchange'),opts=$('#options'),said=$('#said')
  app.dataset.person=String(person)
  $('#person').textContent=t('name'+person)[0]
  $('#role').textContent=t('name'+person)+' · '+t('role'+person)
  $('#turn').textContent=t('pairStep')+' '+(phase+1)+' / 6'
  $('#restart').hidden=!phase
  $('#restart').setAttribute('aria-label',t('again'))
  $('#scope').textContent=t(phase===5?'outcome':'privateNote')
  said.hidden=!phase
  $('#said b').textContent=t('name'+(1-person))
  $('#said p').textContent=!phase?'':message(['','ask0','ask1','reply2','reply3',rating][phase])
  $('#suggestion').textContent=message(conflict?'check2':'hint'+phase)
  $('#draft').hidden=![0,1,3,5].includes(phase)
  $('#draft').textContent=phase===0?message('ask0'):phase===1?message('ask1'):phase===3?message('reply3'):phase===5?message('demoDay')+'  ·  '+t(rating):''
  each('.ex-progress i',(el,i)=>{el.dataset.live=String(i<=phase)})
  opts.replaceChildren()
  const action=(label,fn)=>{
    const b=document.createElement('button')
    b.type='button';b.textContent=label;b.onclick=e=>{fn();exchange(e.detail===0)}
    opts.append(b)
  }
  if(phase===2){
    action(conflict?message('confirm2'):'14:00',()=>{
      slot='14:00'
      if(conflict)phase++
      conflict=!conflict
    })
    action('16:30',()=>{slot='16:30';conflict=false;phase++})
  }else if(phase===4){
    for(const key of ['improve','great'])action(t(key),()=>{rating=key;phase++})
  }else action(t(['sendAsk','sendOffer','','sendConfirm','','again'][phase]),()=>{phase=(phase+1)%6;conflict=false})
  if(focus)opts.lastElementChild.focus({preventScroll:true})
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
    $('.ex-current').animate?.([{opacity:.45,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],{duration:245,easing:'ease-out'})
}
$('#restart').onclick=()=>{phase=0;conflict=false;exchange(true)}
function setMode(n){
  mode=n
  pressed('[data-mode]',n)
  each('#instructions li',(li,i)=>li.textContent=t('i'+n+i))
  $('#release').hidden=n===2
  const base=lang==='uk'?'/':'/'+lang+'/'
  if(hosted)$('[data-follow]').textContent=t(n===2?'seeServer':'startSetup')
  each('[data-books]',link=>{link.href=base+'guide/';link.textContent=guideTitle[lang][link.dataset.books==='1'?2:0]})
  each('[data-hub]',a=>a.href=base+'install/'+(a.hasAttribute('data-server')?'#server':a.hasAttribute('data-follow')?['','#team','#server'][mode]:''))
}
function update(){
  const tag=channel==='local'?' · '+t('regional'):''
  $('#hero-note').textContent='macOS 14+ · Apple Silicon'+tag
  const download=$('#download-mac'),hero=$('#hero-mac')
  download.hidden=$('#integrity').hidden=!mac
  $('#availability').textContent=t(mac?channel:'previewRelease')
  $('#hero-mac span').textContent=t(hosted?'startSetup':mac?'install':'guide')
  if(!mac)return
  download.href=mac.href
  download.download=mac.href.split('/').pop()
  download.querySelector('span').textContent=t('download')+' · '+Math.ceil(mac.bytes/1048576)+' MB'
  $('#checksum').textContent=mac.sha256
  // Local packages stay a visible second click with a signing notice.
  // A verified public build can be fetched in the first explicit click.
  if(channel==='notarized'){
    hero.href=mac.href
    hero.download=download.download
    $('#hero-mac span').textContent=t('download')
  }
}
function language(next){
  lang=codes.includes(next)?next:'uk'
  document.documentElement.lang=lang
  document.documentElement.dir=lang==='he'?'rtl':'ltr'
  $('#language').value=lang
  $('#code').textContent=lang.toUpperCase()
  each('[data-t]',e=>e.textContent=t(e.dataset.t))
  const file=location.protocol==='file:'
  const dest=file?'https://b10s.click/demo/?lang='+lang:'/demo/?lang='+lang
  $('#workspace-demo').href=dest
  document.title='bOS · '+t('main')+' '+t('window')
  $('meta[name=description]').content=t('intro')
  $('#first').src=(hosted?'/images/first-':'./images/first-')+lang+'.png'
  $('#close').setAttribute('aria-label',t('close'))
  show(product)
  demo(step)
  exchange()
  setMode(mode)
  update()
}
function controls(keys,select){
  const items=[...document.querySelectorAll(keys)]
  items.forEach((button,n)=>{
    button.addEventListener('click',()=>select(n))
    button.addEventListener('keydown',e=>{
      const delta=lang==='he'?-1:1
      const offset={ArrowLeft:-delta,ArrowRight:delta,ArrowUp:-1,ArrowDown:1}[e.key]
      if(!offset)return
      e.preventDefault()
      const next=(n+items.length+offset)%items.length
      items[next].focus()
      select(next)
    })
  })
}
controls('[data-product]',show)
controls('[data-step]',demo)
controls('[data-mode]',setMode)
$('#language').onchange=e=>{
  language(e.target.value)
  const base=lang==='uk'?'/':'/'+lang+'/'
  if(!hosted)return
  history.replaceState(null,'',base+location.hash)
  document.querySelector('link[rel=canonical]').href=location.origin+base
}
$('#next').onclick=()=>demo((step+1)%4)
$('#hero-mac').addEventListener('click',()=>{
  setMode(0)
  if(mac&&channel==='notarized')location.hash='install'
})
each('[data-full]',button=>button.addEventListener('click',()=>{
  $('#large').src=button.querySelector('img').src
  $('#title').textContent=$('#large').alt=button.querySelector('img').alt
  viewer.showModal()
  $('.scroll').scrollTo({top:0,left:0})
}))
$('#close').onclick=()=>viewer.close()
viewer.addEventListener('click',e=>{if(e.target===viewer)viewer.close()})
$('#copy').onclick=async()=>{
  const icon=$('#copy use')
  try{
    await navigator.clipboard.writeText($('#checksum').textContent)
    icon.setAttribute('href','#check')
    setTimeout(()=>icon.setAttribute('href','#copy-icon'),2000)
  }catch{
    const r=document.createRange()
    r.selectNodeContents($('#checksum'))
    window.getSelection().removeAllRanges()
    window.getSelection().addRange(r)
  }
}

function manifest(data){
  if(!data||data.version!=='7.7.7'||!['local','notarized'].includes(data.channel))return
  if(data.channel==='local'&&!['file:','http:'].includes(location.protocol))return
  if(data.channel==='local'&&location.protocol==='http:'&&location.hostname!=='127.0.0.1')return
  if(!data.mac||!Number.isSafeInteger(data.mac.bytes)||data.mac.bytes<1||!/^[a-f0-9]{64}$/.test(data.mac.sha256))return
  if(data.mac.href!==(data.channel==='local'?'':'/')+'downloads/Workspace-bOS-7.7.7-macOS-arm64.dmg')return
  mac=data.mac;channel=data.channel;update()
}
language(hosted?document.documentElement.lang:'uk')
if(location.protocol==='file:')manifest(window.bosLocal)
else if(!hosted)fetch('/api/release',{credentials:'omit',redirect:'error',cache:'no-store'}).then(r=>r.ok?r.json():null).then(manifest).catch(()=>{})
