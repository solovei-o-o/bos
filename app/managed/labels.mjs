import {local} from './client.mjs'
// Ukrainian · English · Russian · Hebrew. UI-only copy. No company data.
const lines=`
owner|Власник|Owner|Владелец|בעלים
finance|Фінансист|Finance|Финансист|כספים
buyer|Медіабаєр|Media buyer|Медиабайер|רכישת מדיה
assistant|Помічник власника|Owner’s assistant|Помощник владельца|עוזר הבעלים
dot|Dot|Dot|Dot|Dot
chat|Чати|Chats|Чаты|שיחות
general|Загальний|General|Общий|כללי
tasks|Завдання|Tasks|Задачи|משימות
costs|Фінанси|Finance|Финансы|כספים
space|Простір 3D|3D workspace|Пространство 3D|מרחב תלת ממד
team|Команда|Team|Команда|צוות
settings|Налаштування|Settings|Настройки|הגדרות
profile|Мій профіль|My profile|Мой профиль|הפרופיל שלי
more|Ще|More|Ещё|עוד
actions|Швидкі дії|Quick actions|Быстрые действия|פעולות מהירות
search|Пошук і дії|Search & actions|Поиск и действия|חיפוש ופעולות
apps|Закріплені|Pinned apps|Закреплено|יישומים מוצמדים
new|Створити|Create|Создать|יצירה
open|Відкрити|Open|Открыть|פתיחה
hide|Сховати|Hide|Скрыть|הסתרה
save|Зберегти|Save|Сохранить|שמירה
cancel|Скасувати|Cancel|Отмена|ביטול
back|Назад|Back|Назад|חזרה
close|Закрити|Close|Закрыть|סגירה
copy|Копіювати|Copy|Копировать|העתקה
copied|Скопійовано|Copied|Скопировано|הועתק
doneLabel|Готово|Done|Готово|בוצע
copiedLink|Запрошення скопійовано|Invitation copied|Приглашение скопировано|ההזמנה הועתקה
today|Сьогодні|Today|Сегодня|היום
tomorrow|Завтра|Tomorrow|Завтра|מחר
now|Зараз|Now|Сейчас|עכשיו
mine|Мої|Mine|Мои|שלי
active|Активні|Active|Активные|פעיל
all|Усі|All|Все|הכול
history|Історія|History|История|היסטוריה
pending|На перевірці|In review|На проверке|בבדיקה
send|Надіслати|Send|Отправить|שליחה
sent|Надіслано|Sent|Отправлено|נשלח
reply|Відповісти|Reply|Ответить|מענה
replies|Відповіді|Replies|Ответы|תגובות
pin|Закріпити|Pin|Закрепить|הצמדה
unpin|Відкріпити|Unpin|Открепить|ביטול הצמדה
edit|Редагувати|Edit|Изменить|עריכה
remove|Видалити|Delete|Удалить|מחיקה
removed|Повідомлення видалено|Message deleted|Сообщение удалено|ההודעה נמחקה
edited|змінено|edited|изменено|נערך
load|Показати ще|Show more|Показать ещё|הצגת עוד
previous|Раніше|Earlier|Раньше|קודם
noResults|Немає збігів|No matches|Нет совпадений|אין התאמות
select|Вибрати|Select|Выбрать|בחירה
ready|Синхронізовано|Synced|Синхронизировано|מסונכרן
sync|Синхронізувати|Sync|Синхронизировать|סנכרון
trying|Відновлюю зв’язок|Reconnecting|Восстанавливаю связь|התחברות מחדש
private|Особистий чат|Private chat|Личный чат|שיחה פרטית
personal|Лише ти|Only you|Только ты|רק לך
morning|Доброго ранку|Good morning|Доброе утро|בוקר טוב
day|Добрий день|Hello|Добрый день|צהריים טובים
evening|Добрий вечір|Good evening|Добрый вечер|ערב טוב
night|Тихої ночі|Hello|Доброй ночи|לילה טוב
brief|План на день|Daily plan|План на день|תוכנית יומית
ask|Запитай Dot або введи / для дій|Ask Dot, or type / for actions|Спроси Dot или введи / для действий|שאלו את Dot או הקלידו / לפעולות
dotInbox|Мої запити|My requests|Мои запросы|הבקשות שלי
thread|Написати повідомлення|Write a message|Написать сообщение|כתיבת הודעה
openDot|Відкрити Dot|Open Dot|Открыть Dot|פתיחת Dot
paste|Додати відповідь|Add a reply|Добавить ответ|הוספת תשובה
pasteHint|Встав відповідь із ChatGPT|Paste the reply from ChatGPT|Вставь ответ из ChatGPT|הדבקת תשובה מ־ChatGPT
privateHint|Запит бачиш тільки ти|Visible only to you|Запрос видишь только ты|רק לך יש גישה לבקשה
context|Додати робочий контекст|Include work context|Добавить рабочий контекст|הוספת הקשר עבודה
draft|Переглянути чернетку|Review draft|Проверить черновик|בדיקת טיוטה
rateGood|Корисно|Helpful|Полезно|שימושי
rateBad|Не допомогло|Not helpful|Не помогло|לא עזר
forget|Видалити з історії|Remove from history|Удалить из истории|הסרה מההיסטוריה
startFocus|Зосередитись|Focus|Сосредоточиться|מיקוד
endFocus|Повернути панелі|Show panels|Вернуть панели|הצגת חלוניות
session|Мій день|My day|Мой день|היום שלי
needs|Потрібне рішення|Needs a decision|Нужно решение|נדרשת החלטה
activity|Останні дії|Recent activity|Последние действия|פעילות אחרונה
timeline|Журнал роботи|Activity log|Журнал работы|יומן פעילות
viewer|Перегляд|View|Просмотр|צפייה
pause|Пауза|Pause|Пауза|השהיה
play|Відтворити|Play|Воспроизвести|ניגון
live|Наживо|Live|Вживую|חי
replay|Повтор|Replay|Повтор|צפייה חוזרת
invite|Запросити команду|Invite team|Пригласить команду|הזמנת הצוות
members|Учасники|Members|Участники|חברים
inviteLink|Копіювати запрошення|Copy invitation|Копировать приглашение|העתקת הזמנה
newInvite|Нове запрошення|New invitation|Новое приглашение|הזמנה חדשה
expires|Діє до|Valid until|Действует до|בתוקף עד
revoke|Відкликати доступ|Revoke access|Отозвать доступ|ביטול גישה
cancelInvite|Відкликати посилання|Revoke link|Отозвать ссылку|ביטול קישור
cancelled|Скасовано|Cancelled|Отменено|בוטל
write|Написати|Message|Написать|שליחת הודעה
request|Запит|Request|Запрос|בקשה
task|Нове завдання|New task|Новая задача|משימה חדשה
newExpense|Запит на витрату|Request expense|Запрос на расход|בקשת הוצאה
message|Повідомлення|Message|Сообщение|הודעה
title|Назва|Title|Название|כותרת
details|Деталі|Details|Детали|פרטים
author|Автор|Author|Автор|מחבר
assigned|Виконавець|Assignee|Исполнитель|אחראי
due|Дедлайн|Due date|Срок|תאריך יעד
priority|Пріоритет|Priority|Приоритет|עדיפות
normal|Планове|Routine|Плановая|רגיל
focus|Важливе|Important|Важная|חשוב
urgent|Термінове|Urgent|Срочная|דחוף
blocked|Заблоковано|Blocked|Заблокировано|חסום
todo|У плані|To do|В плане|בתכנון
doing|У роботі|In progress|В работе|בטיפול
review|На перевірці|In review|На проверке|בבדיקה
done|Виконано|Completed|Выполнено|הושלם
overdue|Прострочено|Overdue|Просрочено|באיחור
start|Почати|Start|Начать|התחלה
submit|На перевірку|Send for review|На проверку|שליחה לבדיקה
result|Результат|Result|Результат|תוצאה
accept|Прийняти результат|Accept result|Принять результат|אישור התוצאה
complete|Завершити|Complete|Завершить|סיום
return|На доопрацювання|Request changes|На доработку|החזרה לתיקון
feedback|Коментар|Feedback|Комментарий|משוב
cancelTask|Скасувати завдання|Cancel task|Отменить задачу|ביטול משימה
duePay|Планова дата|Scheduled date|Плановая дата|תאריך מתוכנן
category|Категорія|Category|Категория|קטגוריה
media|Реклама|Ad spend|Реклама|פרסום
services|Сервіси|Software|Сервисы|שירותים
ops|Операційні|Operations|Операционные|תפעול
other|Інше|Other|Другое|אחר
campaign|Кампанія AIO|AIO campaign|Кампания AIO|קמפיין AIO
currency|Валюта|Currency|Валюта|מטבע
amount|Сума|Amount|Сумма|סכום
limit|Ліміт|Limit|Лимит|מגבלה
budget|Бюджет|Budget|Бюджет|תקציב
available|Доступно|Available|Доступно|זמין
approved|До сплати|To pay|К оплате|לתשלום
paid|Сплачено|Paid|Оплачено|שולם
withdrawn|Відкликано|Withdrawn|Отозвано|בוטל
submitted|На перевірку|Needs review|На проверку|דרושה בדיקה
reviewed|На погодження|Needs approval|На согласование|דרוש אישור
withdraw|Відкликати запит|Withdraw request|Отозвать запрос|ביטול בקשה
approve|Погодити|Approve|Согласовать|אישור
check|Підтвердити перевірку|Mark reviewed|Подтвердить проверку|אימות הבדיקה
reject|Відхилити|Decline|Отклонить|דחייה
rejected|Відхилено|Declined|Отклонено|נדחה
settle|Зафіксувати оплату|Record payment|Зафиксировать оплату|רישום תשלום
payDay|Дата оплати|Payment date|Дата оплаты|תאריך תשלום
reference|Номер квитанції|Receipt ID|Номер квитанции|מזהה קבלה
reason|Причина|Reason|Причина|סיבה
export|Експорт CSV|Export CSV|Экспорт CSV|ייצוא CSV
month|Місяць|Month|Месяц|חודש
language|Мова|Language|Язык|שפה
sound|Звуки|Sounds|Звуки|צלילים
vibrate|Вібрація|Haptics|Вибрация|רטט
compact|Компактний вигляд|Compact view|Компактный вид|תצוגה קומפקטית
motion|Анімація|Motion|Анимация|הנפשה
contrast|Вищий контраст|High contrast|Высокий контраст|ניגודיות גבוהה
quiet|Без сповіщень|Do not disturb|Без уведомлений|נא לא להפריע
logout|Вийти з bOS|Sign out of bOS|Выйти из bOS|יציאה מ־bOS
first|На старті|Start screen|При запуске|מסך פתיחה
level|Рівень|Level|Уровень|רמה
retry|Повторити|Retry|Повторить|ניסיון נוסף
error|Не вдалося зберегти. Перевір з’єднання.|Couldn’t save. Check your connection.|Не удалось сохранить. Проверь подключение.|לא ניתן לשמור. יש לבדוק את החיבור.
invalid|Перевір заповнені поля|Check the fields|Проверь заполненные поля|יש לבדוק את השדות
stale|Картка змінилась. Відкрий її ще раз.|Item changed. Reopen it.|Данные обновились. Открой ещё раз.|הפריט השתנה. יש לפתוח מחדש.
secret|Прибери ключ, пароль або запрошення з тексту.|Remove keys, passwords or invitations.|Убери ключи, пароли или приглашения из текста.|יש להסיר מפתחות, סיסמאות והזמנות.
duplicate|Цей номер квитанції вже використано|Receipt ID already recorded|Такая квитанция уже есть|קבלה זו כבר נרשמה
overspend|Перевищено ліміт місяця|Over the monthly limit|Превышен месячный лимит|חריגה מהמגבלה החודשית
denied|Ця дія недоступна|Action not available|Действие недоступно|הפעולה אינה זמינה
expired|Створи нове запрошення|Create a fresh invitation|Создай новое приглашение|יש ליצור הזמנה חדשה
date|Перевір дату|Check the date|Проверь дату|בדיקת תאריך
moneyError|Введи додатну суму до двох знаків після коми|Enter a positive amount with up to two decimals|Введи положительную сумму с точностью до сотых|יש להזין סכום חיובי עם עד שתי ספרות עשרוניות
`
const table=Object.fromEntries(lines.trim().split('\n').map(s=>{const [k,...v]=s.split('|');return [k,v]}))
export function labels(l){
  const t=local(l)
  return k=>Object.hasOwn(table,k)?t(...table[k]):''
}
