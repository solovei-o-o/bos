export const integrationMessages: Record<string, {en: string; he: string}> = {
  "Телефон проекта доступен во вкладке «Звонки» в карточке назначенного лида. Для рекламных сетей и мессенджеров настройте отдельные подключения.": {"en": "Open Calls on an assigned lead to use the project phone. Ad networks and messaging services use their own connections.", "he": "טלפון הפרויקט נמצא בלשונית השיחות של הליד המשויך. רשתות הפרסום ושירותי ההודעות משתמשים בחיבורים נפרדים."},
  "Откройте карточку лида и вкладку «Звонки», чтобы позвонить и сохранить результат.": {"en": "Open a lead and choose Calls to place a call and save its outcome.", "he": "פתחו רשומת ליד ובחרו בשיחות לחיוג ולשמירת התוצאה."},
  "Ответ сервера не получен. Обновите список и проверьте сохранённые изменения перед повтором.": {
    "en": "No server response was received. Refresh the list and check saved changes before trying again.",
    "he": "לא התקבלה תשובה מהשרת. רעננו את הרשימה ובדקו מה נשמר לפני ניסיון נוסף."
  },
  "Создать новый ключ? Предыдущий ключ этого источника перестанет работать.": {
    "en": "Create a new key? The previous key for this source will stop working.",
    "he": "ליצור מפתח חדש? המפתח הקודם של מקור זה יפסיק לפעול."
  },
  "Отозвать ключ? Внешний приём заявок с этим ключом остановится.": {
    "en": "Revoke this key? External lead intake using it will stop.",
    "he": "לבטל את המפתח? קליטת לידים חיצוניים באמצעותו תיעצר."
  },
  "Новый ключ создан. Он доступен только в этом окне.": {
    "en": "New key created. It is available only in this window.",
    "he": "נוצר מפתח חדש. הוא זמין רק בחלון זה."
  },
  "Ключ отозван.": {
    "en": "Key revoked.",
    "he": "המפתח בוטל."
  },
  "Настройки вебхука сохранены.": {
    "en": "Webhook settings saved.",
    "he": "הגדרות הוובהוק נשמרו."
  },
  "Обработка очереди завершена. Результат показан ниже.": {
    "en": "Queue processing finished. Results are shown below.",
    "he": "עיבוד התור הסתיים. התוצאות מוצגות למטה."
  },
  "Разделы интеграций": {
    "en": "Integration sections",
    "he": "מדורי אינטגרציות"
  },
  "Приём лидов по API": {
    "en": "API lead intake",
    "he": "קליטת לידים דרך API"
  },
  "Вебхуки и события": {
    "en": "Webhooks and events",
    "he": "וובהוקים ואירועים"
  },
  "UTM-ссылка": {
    "en": "UTM link",
    "he": "קישור UTM"
  },
  "API-ключ источника": {
    "en": "Source API key",
    "he": "מפתח API למקור"
  },
  "Ключ активен": {
    "en": "Key active",
    "he": "המפתח פעיל"
  },
  "Ключ не выпущен или отозван": {
    "en": "Key not issued or revoked",
    "he": "המפתח לא הונפק או בוטל"
  },
  "Ключ передаётся только с вашего сервера в заголовке Authorization. Не вставляйте его в лендинг, браузерный код или URL.": {
    "en": "Send the key only from your server in the Authorization header. Never place it in a landing page, browser code or URL.",
    "he": "יש לשלוח את המפתח רק מהשרת שלכם בכותרת Authorization. אין לשלב אותו בדף נחיתה, בקוד דפדפן או בכתובת URL."
  },
  "Последние символы ключа": {
    "en": "Key suffix",
    "he": "סיומת המפתח"
  },
  "Обновлён": {
    "en": "Updated",
    "he": "עודכן"
  },
  "Заменить ключ": {
    "en": "Replace key",
    "he": "החלפת מפתח"
  },
  "Создать ключ": {
    "en": "Create key",
    "he": "יצירת מפתח"
  },
  "Отозвать ключ": {
    "en": "Revoke key",
    "he": "ביטול מפתח"
  },
  "Активируйте проект, команду и источник. Наличие ключа не включает приём заявок.": {
    "en": "Activate the project, team and source. Having a key does not enable lead intake.",
    "he": "יש להפעיל את הפרויקט, הצוות והמקור. עצם קיומו של מפתח אינו מפעיל קליטת לידים."
  },
  "Сначала создайте источник": {
    "en": "Create a source first",
    "he": "תחילה יש ליצור מקור"
  },
  "Проект, команда и источник настраиваются в CRM.": {
    "en": "Configure the project, team and source in the CRM.",
    "he": "מגדירים את הפרויקט, הצוות והמקור ב־CRM."
  },
  "Подключение сервера отправителя": {
    "en": "Connect the sending server",
    "he": "חיבור השרת השולח"
  },
  "Публичный адрес приёма ещё не настроен.": {
    "en": "The public intake endpoint is not configured yet.",
    "he": "כתובת הקליטה הציבורית עדיין אינה מוגדרת."
  },
  "Передавайте ID лида в externalId. Для отдельной отправки того же лида используйте новый submissionId. При сетевой ошибке повторите запрос с тем же submissionId. Повтор теста Zapier без submissionId появится в CRM один раз с меткой «Дубль».": {
    "en": "Send the lead ID in externalId. Use a new submissionId for a separate submission of the same lead. Reuse it on a network retry. Repeating a Zapier test without submissionId creates one visible duplicate.",
    "he": "העבירו את מזהה הליד בשדה externalId. לשליחה נוספת של אותו ליד השתמשו ב־submissionId חדש. לאחר שגיאת רשת שלחו שוב עם אותו submissionId. חזרה על בדיקת Zapier ללא submissionId תופיע פעם אחת ככפילות."
  },
  "Адрес приёма заявок": {
    "en": "Lead intake endpoint",
    "he": "כתובת קליטת הלידים"
  },
  "Подставьте реальные данные и фактическое согласие человека. Статус сохранения заявки не подтверждает продажу или доставку клиенту.": {
    "en": "Use actual data and the person’s real consent. Saving a lead does not confirm a sale or delivery to a client.",
    "he": "הזינו נתונים בפועל והסכמה אמיתית של האדם. שמירת ליד אינה מאשרת מכירה או העברה ללקוח."
  },
  "Ключ определяет источник и проект. Из браузера напрямую этот запрос не выполняется. Тестовые лиды помечаются полем test: true.": {
    "en": "The key determines the source and project. Do not send this request directly from a browser. Mark test leads with test: true.",
    "he": "המפתח קובע את המקור והפרויקט. אין לשלוח בקשה זו ישירות מהדפדפן. לידי בדיקה מסומנים באמצעות test: true."
  },
  "HTTPS-вебхуки": {
    "en": "HTTPS webhooks",
    "he": "וובהוקים דרך HTTPS"
  },
  "Отправка настроена": {
    "en": "Delivery configured",
    "he": "השליחה מוגדרת"
  },
  "Отправка не настроена": {
    "en": "Delivery not configured",
    "he": "השליחה אינה מוגדרת"
  },
  "Включение назначения разрешает реальные HTTPS-отправки на одобренный сервер. Пауза назначения останавливает новые попытки для него.": {
    "en": "Enabling a destination allows real HTTPS delivery to an approved server. Pausing it stops new attempts for that destination.",
    "he": "הפעלת יעד מאפשרת שליחות HTTPS אמיתיות לשרת מאושר. השהיית היעד עוצרת ניסיונות חדשים עבורו."
  },
  "Разрешённые хосты": {
    "en": "Approved hosts",
    "he": "מארחים מאושרים"
  },
  "Не заданы": {
    "en": "Not set",
    "he": "לא הוגדרו"
  },
  "Для отправки администратор сервера должен настроить секрет шифрования и разрешённые хосты. Создание записи само по себе не подтверждает подключение.": {
    "en": "A server administrator must configure the encryption secret and approved hosts before delivery. Creating a record does not prove connectivity.",
    "he": "לפני השליחה על מנהל השרת להגדיר סוד הצפנה ומארחים מאושרים. יצירת רשומה לבדה אינה מאשרת חיבור."
  },
  "Вебхуки ещё не добавлены": {
    "en": "No webhooks added yet",
    "he": "טרם נוספו וובהוקים"
  },
  "Создайте назначение для проекта, источника или клиента.": {
    "en": "Create a destination for a project, source or client.",
    "he": "צרו יעד לפרויקט, למקור או ללקוח."
  },
  "Проверка подписи на сервере получателя": {
    "en": "Verify the signature on the receiving server",
    "he": "אימות חתימה בשרת המקבל"
  },
  "Используйте весь секрет lgwh_… как UTF-8 ключ HMAC-SHA256. Проверяйте подпись по исходным байтам тела, до разбора JSON.": {
    "en": "Use the entire lgwh_… secret as the UTF-8 HMAC-SHA256 key. Verify the signature against the original body bytes before parsing JSON.",
    "he": "השתמשו בסוד המלא lgwh_… כמפתח UTF-8 ל־HMAC-SHA256. אמתו את החתימה מול הבתים המקוריים של הגוף, לפני פענוח JSON."
  },
  "Сверяйте допустимый возраст timestamp и сохраняйте Idempotency-Key у получателя. Доставка одного события может повториться только при разрешённой безопасной повторной попытке.": {
    "en": "Check the allowed timestamp age and store the Idempotency-Key at the receiver. An event may be delivered again only when safe retries are permitted.",
    "he": "בדקו את גיל חותמת הזמן המותר ושמרו את Idempotency-Key אצל המקבל. אירוע עשוי להישלח שוב רק כאשר מותר ניסיון חוזר בטוח."
  },
  "Журнал доставки событий": {
    "en": "Event delivery log",
    "he": "יומן מסירת אירועים"
  },
  "Обработать очередь": {
    "en": "Process queue",
    "he": "עיבוד התור"
  },
  "Обрабатываются только разрешённые сервером ожидающие попытки. Неопределённые результаты требуют ручной сверки и не отправляются повторно этой кнопкой.": {
    "en": "Only pending attempts permitted by the server are processed. Unknown outcomes require manual reconciliation and are not resent by this button.",
    "he": "מעובדים רק ניסיונות ממתינים שהשרת מתיר. תוצאות לא ידועות דורשות בדיקה ידנית ואינן נשלחות שוב באמצעות כפתור זה."
  },
  "Взято в обработку": {
    "en": "Claimed for processing",
    "he": "נלקחו לעיבוד"
  },
  "Доставлено": {
    "en": "Delivered",
    "he": "נמסר"
  },
  "Ожидает повторной попытки": {
    "en": "Waiting for retry",
    "he": "ממתין לניסיון חוזר"
  },
  "Ошибка доставки": {
    "en": "Delivery failed",
    "he": "המסירה נכשלה"
  },
  "Требует ручной сверки": {
    "en": "Requires manual reconciliation",
    "he": "נדרשת בדיקה ידנית"
  },
  "Отменено": {
    "en": "Cancelled",
    "he": "בוטל"
  },
  "Восстановлено": {
    "en": "Recovered",
    "he": "שוחזר"
  },
  "Событие": {
    "en": "Event",
    "he": "אירוע"
  },
  "Назначение": {
    "en": "Destination",
    "he": "יעד"
  },
  "Попытки": {
    "en": "Attempts",
    "he": "ניסיונות"
  },
  "Ответ": {
    "en": "Response",
    "he": "תגובה"
  },
  "Следующая попытка": {
    "en": "Next attempt",
    "he": "הניסיון הבא"
  },
  "Журнал доставки пуст": {
    "en": "Delivery log is empty",
    "he": "יומן המסירה ריק"
  },
  "События появятся после изменений лидов и настройки получателя.": {
    "en": "Events appear after lead changes and recipient configuration.",
    "he": "אירועים יופיעו לאחר שינויים בלידים והגדרת המקבל."
  },
  "Другие подключения": {
    "en": "Other connections",
    "he": "חיבורים נוספים"
  },
  "Meta Pixel / Conversions API, Telegram, SMS и телефония здесь не подключены. Наличие API-ключа или HTTPS-вебхука не включает эти сервисы.": {
    "en": "Meta Pixel / Conversions API, Telegram, SMS and telephony are not connected here. An API key or HTTPS webhook does not enable these services.",
    "he": "Meta Pixel / Conversions API, Telegram, SMS וטלפוניה אינם מחוברים כאן. מפתח API או וובהוק HTTPS אינם מפעילים שירותים אלה."
  },
  "Не удалось скопировать. Откройте ключ и сохраните его вручную.": {
    "en": "Copy failed. Reveal the key and save it manually.",
    "he": "ההעתקה נכשלה. הציגו את המפתח ושמרו אותו ידנית."
  },
  "Новый секрет": {
    "en": "New secret",
    "he": "סוד חדש"
  },
  "Новый ключ источника": {
    "en": "New source key",
    "he": "מפתח מקור חדש"
  },
  "Секрет подписи вебхука": {
    "en": "Webhook signing secret",
    "he": "סוד חתימת הוובהוק"
  },
  "Скрыть и закрыть секрет": {
    "en": "Hide and close secret",
    "he": "הסתרה וסגירה של הסוד"
  },
  "Секрет показан один раз. Сохраните его в защищённом хранилище. После закрытия восстановить это значение нельзя.": {
    "en": "This secret is shown once. Save it in secure storage. It cannot be recovered after closing.",
    "he": "הסוד מוצג פעם אחת. שמרו אותו באחסון מאובטח. לא ניתן לשחזר את הערך לאחר הסגירה."
  },
  "Значение секрета": {
    "en": "Secret value",
    "he": "ערך הסוד"
  },
  "Скрыть": {
    "en": "Hide",
    "he": "הסתרה"
  },
  "Показать": {
    "en": "Reveal",
    "he": "הצגה"
  },
  "Скопировано": {
    "en": "Copied",
    "he": "הועתק"
  },
  "Скопировать секрет": {
    "en": "Copy secret",
    "he": "העתקת הסוד"
  },
  "Закрыть и удалить из окна": {
    "en": "Close and remove from this window",
    "he": "סגירה והסרה מהחלון"
  },
  "Укажите публичный HTTPS-адрес без логина и пароля.": {
    "en": "Enter a public HTTPS address without a username or password.",
    "he": "הזינו כתובת HTTPS ציבורית ללא שם משתמש וסיסמה."
  },
  "Выберите хотя бы одно событие.": {
    "en": "Select at least one event.",
    "he": "בחרו אירוע אחד לפחות."
  },
  "Изменить вебхук": {
    "en": "Edit webhook",
    "he": "עריכת וובהוק"
  },
  "Добавить HTTPS-вебхук": {
    "en": "Add HTTPS webhook",
    "he": "הוספת וובהוק HTTPS"
  },
  "Очистить текущий черновик вебхука?": {
    "en": "Clear the current webhook draft?",
    "he": "לנקות את טיוטת הוובהוק הנוכחית?"
  },
  "Область событий": {
    "en": "Event scope",
    "he": "תחום האירועים"
  },
  "Выберите клиента": {
    "en": "Choose a client",
    "he": "בחירת לקוח"
  },
  "HTTPS-адрес получателя": {
    "en": "Recipient HTTPS endpoint",
    "he": "כתובת HTTPS של המקבל"
  },
  "События": {
    "en": "Events",
    "he": "אירועים"
  },
  "Получатель удаляет дубли по Idempotency-Key; повторная доставка безопасна.": {
    "en": "The recipient deduplicates by Idempotency-Key; repeated delivery is safe.",
    "he": "המקבל מסיר כפילויות לפי Idempotency-Key; מסירה חוזרת בטוחה."
  },
  "Включить реальные отправки": {
    "en": "Enable real delivery",
    "he": "הפעלת שליחות אמיתיות"
  },
  "Включение отправки требует серверной конфигурации.": {
    "en": "Enabling delivery requires server configuration.",
    "he": "הפעלת השליחה דורשת הגדרת שרת."
  },
  "Сохранить вебхук": {
    "en": "Save webhook",
    "he": "שמירת וובהוק"
  },
  "Укажите существующий HTTPS-адрес страницы.": {
    "en": "Enter the HTTPS address of an existing page.",
    "he": "הזינו כתובת HTTPS של דף קיים."
  },
  "Не удалось скопировать. Выделите ссылку и сохраните её вручную.": {
    "en": "Copy failed. Select the link and save it manually.",
    "he": "ההעתקה נכשלה. סמנו את הקישור ושמרו אותו ידנית."
  },
  "UTM-ссылка на существующую страницу": {
    "en": "UTM link to an existing page",
    "he": "קישור UTM לדף קיים"
  },
  "Конструктор добавляет метки к вашему HTTPS-адресу. Он не создаёт лендинг и не подключает форму к CRM.": {
    "en": "The builder adds tags to your HTTPS address. It does not create a landing page or connect a form to the CRM.",
    "he": "הבונה מוסיף תגיות לכתובת ה־HTTPS שלכם. הוא אינו יוצר דף נחיתה או מחבר טופס ל־CRM."
  },
  "Существующий HTTPS-адрес": {
    "en": "Existing HTTPS address",
    "he": "כתובת HTTPS קיימת"
  },
  "Собрать ссылку": {
    "en": "Build link",
    "he": "בניית קישור"
  },
  "Готовая ссылка": {
    "en": "Generated link",
    "he": "הקישור שנוצר"
  },
  "Скопировать ссылку": {
    "en": "Copy link",
    "he": "העתקת הקישור"
  },
  "Ссылка должна быть HTTPS и не содержать паролей или API-ключей.": {
    "en": "The link must use HTTPS and contain no passwords or API keys.",
    "he": "הקישור חייב להשתמש ב־HTTPS ולא להכיל סיסמאות או מפתחות API."
  },
  "Не удалось выполнить действие интеграции. Проверьте соединение и повторите.": {
    "en": "The integration action failed. Check your connection and try again.",
    "he": "פעולת האינטגרציה נכשלה. בדקו את החיבור ונסו שוב."
  },
  "Отправка заблокирована": {
    "en": "Delivery blocked",
    "he": "השליחה חסומה"
  },
  "Слишком много источников для списка ключей.": {
    "en": "Too many sources to list their keys.",
    "he": "יש יותר מדי מקורות להצגת רשימת המפתחות."
  },
  "Источник недоступен.": {
    "en": "The source is unavailable.",
    "he": "המקור אינו זמין."
  },
  "Ключ изменился. Обновите список источников.": {
    "en": "The key changed. Refresh the source list.",
    "he": "המפתח השתנה. רעננו את רשימת המקורות."
  },
  "Ключ не создан.": {
    "en": "No key has been created.",
    "he": "לא נוצר מפתח."
  },
  "Активируйте проект, команду и источник.": {
    "en": "Activate the project, team and source.",
    "he": "הפעילו את הפרויקט, הצוות והמקור."
  },
  "Ключ или источник изменился. Обновите список источников.": {
    "en": "The key or source changed. Refresh the source list.",
    "he": "המפתח או המקור השתנו. רעננו את רשימת המקורות."
  },
  "Ключи приёма доступны владельцу и администратору.": {
    "en": "Intake keys are available to the owner and administrator.",
    "he": "מפתחות קליטה זמינים לבעלים ולמנהל המערכת."
  },
  "Проверьте источник и действие с ключом.": {
    "en": "Check the source and key action.",
    "he": "בדקו את המקור ואת הפעולה במפתח."
  },
  "Проверьте настройки интеграции или обратитесь к владельцу.": {
    "en": "Check the integration settings or contact the owner.",
    "he": "בדקו את הגדרות האינטגרציה או פנו לבעלים."
  }
}
