import type {Locale} from '../i18n/core';

const en={
  conversations:'Conversations',newChat:'New conversation',newMail:'Compose',resume:'Open draft',draft:'Draft',
  messenger:'Team messenger',mail:'Internal mail',external:'Shared mailbox',inbox:'Inbox',sent:'Sent',unread:'Unread',
  recipient:'Recipient',choose:'Choose a colleague',find:'Find a colleague',noContacts:'No available colleagues found.',
  subject:'Subject',body:'Message',send:'Send',sending:'Sending…',save:'Save draft',saved:'Draft saved',discard:'Discard draft',
  replace:'Replace saved draft',replaceConfirm:'Replace your existing saved draft with this message?',discardConfirm:'Discard this saved draft?',
  unsaved:'Unsaved changes',leave:'Leave without saving these changes?',reply:'Reply',read:'Read',delivered:'Delivered',
  selectChat:'Choose a conversation or start one with a colleague.',selectMail:'Select a message to read it.',
  emptyChat:'No conversations yet.',emptyInbox:'Your inbox is empty.',emptySent:'No sent mail yet.',back:'Back to list',
  previous:'Previous',next:'Next',older:'Older messages',newer:'Newer messages',refresh:'Refresh',
  loading:'Loading…',loadError:'Could not load this view. Refresh to check your access.',sendError:'The send was not confirmed. Try again.',
  draftError:'Could not save the draft. Check your connection and try again.',conflict:'The saved draft changed in another session.',
  reloadDraft:'Load saved draft',readError:'Could not mark messages as read.',retry:'Try again',you:'You',owner:'Owner',
  writing:'Write a message…',mailTo:'To',incoming:'From',team:'Team',receipts:'Message history',page:'Page',done:'Message sent',
  contactsPage:'Directory pages',listPage:'Conversation pages',historyPage:'Message pages',folders:'Mail folders',cancel:'Cancel',restore:'Saved draft'
};
export type CommsCopy=Record<keyof typeof en,string>;
const ru:CommsCopy={
  conversations:'Диалоги',newChat:'Новый диалог',newMail:'Написать письмо',resume:'Открыть черновик',draft:'Черновик',
  messenger:'Мессенджер команды',mail:'Внутренняя почта',external:'Общий ящик',inbox:'Входящие',sent:'Отправленные',unread:'Непрочитанные',
  recipient:'Получатель',choose:'Выберите коллегу',find:'Найти коллегу',noContacts:'Доступные коллеги не найдены.',
  subject:'Тема',body:'Сообщение',send:'Отправить',sending:'Отправка…',save:'Сохранить черновик',saved:'Черновик сохранён',discard:'Удалить черновик',
  replace:'Заменить черновик',replaceConfirm:'Заменить существующий черновик этим письмом?',discardConfirm:'Удалить сохранённый черновик?',
  unsaved:'Есть изменения',leave:'Уйти без сохранения изменений?',reply:'Ответить',read:'Прочитано',delivered:'Доставлено',
  selectChat:'Выберите диалог или начните новый с коллегой.',selectMail:'Выберите письмо для чтения.',
  emptyChat:'Диалогов пока нет.',emptyInbox:'Входящих писем пока нет.',emptySent:'Отправленных писем пока нет.',back:'К списку',
  previous:'Назад',next:'Далее',older:'Более ранние',newer:'Более новые',refresh:'Обновить',
  loading:'Загрузка…',loadError:'Не удалось загрузить данные. Обновите страницу и проверьте доступ.',sendError:'Отправка не подтверждена. Попробуйте ещё раз.',
  draftError:'Не удалось сохранить черновик. Проверьте соединение и попробуйте ещё раз.',conflict:'Черновик изменился в другом сеансе.',
  reloadDraft:'Загрузить сохранённый черновик',readError:'Не удалось отметить сообщения прочитанными.',retry:'Повторить',you:'Вы',owner:'Владелец',
  writing:'Напишите сообщение…',mailTo:'Кому',incoming:'От кого',team:'Команда',receipts:'История сообщений',page:'Страница',done:'Сообщение отправлено',
  contactsPage:'Страницы справочника',listPage:'Страницы диалогов',historyPage:'Страницы сообщений',folders:'Папки почты',cancel:'Отмена',restore:'Сохранённый черновик'
};
const he:CommsCopy={
  conversations:'שיחות',newChat:'שיחה חדשה',newMail:'מכתב חדש',resume:'פתיחת טיוטה',draft:'טיוטה',
  messenger:'הודעות צוות',mail:'דואר פנימי',external:'תיבה משותפת',inbox:'דואר נכנס',sent:'דואר שנשלח',unread:'טרם נקראו',
  recipient:'נמען',choose:'בחירת חבר צוות',find:'חיפוש חבר צוות',noContacts:'לא נמצאו אנשי צוות זמינים.',
  subject:'נושא',body:'הודעה',send:'שליחה',sending:'שולח…',save:'שמירת טיוטה',saved:'הטיוטה נשמרה',discard:'מחיקת טיוטה',
  replace:'החלפת הטיוטה השמורה',replaceConfirm:'להחליף את הטיוטה הקיימת בהודעה זו?',discardConfirm:'למחוק את הטיוטה השמורה?',
  unsaved:'שינויים שטרם נשמרו',leave:'לצאת בלי לשמור את השינויים?',reply:'תשובה',read:'נקרא',delivered:'נמסר',
  selectChat:'אפשר לבחור שיחה או להתחיל שיחה חדשה עם חבר צוות.',selectMail:'יש לבחור מכתב לקריאה.',
  emptyChat:'עדיין אין שיחות.',emptyInbox:'תיבת הדואר הנכנס ריקה.',emptySent:'עדיין לא נשלח דואר.',back:'חזרה לרשימה',
  previous:'הקודם',next:'הבא',older:'הודעות קודמות',newer:'הודעות חדשות יותר',refresh:'רענון',
  loading:'בטעינה…',loadError:'לא ניתן לטעון את הנתונים. יש לרענן ולבדוק את הגישה.',sendError:'השליחה טרם אושרה. אפשר לנסות שוב.',
  draftError:'שמירת הטיוטה נכשלה. יש לבדוק את החיבור ולנסות שוב.',conflict:'הטיוטה השמורה השתנתה בחלון אחר.',
  reloadDraft:'טעינת הטיוטה השמורה',readError:'לא ניתן לסמן את ההודעות כנקראו.',retry:'ניסיון חוזר',you:'אני',owner:'בעלים',
  writing:'כתיבת הודעה…',mailTo:'אל',incoming:'מאת',team:'צוות',receipts:'היסטוריית הודעות',page:'עמוד',done:'ההודעה נשלחה',
  contactsPage:'עמודי ספר אנשי הצוות',listPage:'עמודי השיחות',historyPage:'עמודי ההודעות',folders:'תיקיות הדואר',cancel:'ביטול',restore:'טיוטה שמורה'
};


export const ukrainian:CommsCopy={
  conversations:'Особисті діалоги',newChat:'Новий діалог',newMail:'Написати лист',resume:'Відкрити чернетку',draft:'Чернетка',
  messenger:'Особисті повідомлення',mail:'Внутрішня пошта',external:'Спільна скринька',inbox:'Вхідні',sent:'Надіслані',unread:'Непрочитані',
  recipient:'Отримувач',choose:'Виберіть колегу',find:'Знайти колегу',noContacts:'За цим запитом нікого не знайдено.',
  subject:'Тема',body:'Повідомлення',send:'Надіслати',sending:'Надсилання…',save:'Зберегти чернетку',saved:'Чернетку збережено',discard:'Видалити чернетку',
  replace:'Замінити чернетку',replaceConfirm:'Замінити попередню чернетку цим листом?',discardConfirm:'Видалити збережену чернетку?',
  unsaved:'Незбережені зміни',leave:'Вийти без збереження змін?',reply:'Відповісти',read:'Прочитано',delivered:'Доставлено',
  selectChat:'Виберіть діалог або напишіть колезі.',selectMail:'Виберіть лист, щоб прочитати його.',
  emptyChat:'Діалогів ще немає.',emptyInbox:'Вхідних листів немає.',emptySent:'Надісланих листів немає.',back:'До списку',
  previous:'Назад',next:'Далі',older:'Раніші повідомлення',newer:'Новіші повідомлення',refresh:'Оновити',
  loading:'Завантаження…',loadError:'Не вдалося завантажити дані. Оновіть сторінку або перевірте доступ.',sendError:'Надсилання не підтверджено. Спробуйте ще раз.',
  draftError:'Не вдалося зберегти чернетку. Перевірте зв’язок і спробуйте ще раз.',conflict:'Чернетку змінено в іншому сеансі.',
  reloadDraft:'Завантажити збережену чернетку',readError:'Не вдалося позначити повідомлення як прочитані.',retry:'Повторити',you:'Ви',owner:'Власник',
  writing:'Напишіть повідомлення…',mailTo:'Кому',incoming:'Від',team:'Команда',receipts:'Історія листування',page:'Сторінка',done:'Повідомлення надіслано',
  contactsPage:'Сторінки довідника',listPage:'Сторінки діалогів',historyPage:'Сторінки повідомлень',folders:'Папки пошти',cancel:'Скасувати',restore:'Збережена чернетка'
};
export const commsCopy:Record<Locale,CommsCopy>={en,ru,he,uk:ukrainian};
export const roleNameUk={
  owner:'Власник',admin:'Адміністратор',buying_head:'Керівник медіабаїнгу',tech:'Технічний відділ',manager:'Менеджер дзвінків',
  sales_head:'Керівник продажів',supervisor:'Супервізор',shift_lead:'Керівник зміни',worker:'Операції',
  affiliate_manager:'Менеджер партнерів',affiliate:'Медіабаєр',finance:'Фінанси'
} satisfies Record<import('../leadgen/types').AppRole,string>;
