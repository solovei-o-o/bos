import {events as payables,moves} from '../payables/copy'
import {words} from '../../../lib/journey'
import {currentLocale,localeFormat} from '../../i18n/core'
import type {Period,Theme} from '../../../lib/portrait'
export const say=(...args:Parameters<ReturnType<typeof words>>)=>words(currentLocale())(...args)
export const count=(n:number|null)=>n===null?'—':n.toLocaleString(localeFormat())
export const memory=()=>say('Пам’ять асистента','Память ассистента','Assistant memory','זיכרון העוזר')
export const journal=()=>say('Історія в компанії','История в компании','Company timeline','היסטוריה בחברה')
export const sections=():Record<Period,string>=>({
  all:say('Усі події','Все события','All events','כל האירועים'),
  task:say('Завдання','Задачи','Tasks','משימות'),
  milestone:say('Мої віхи','Мои вехи','Milestones','ציוני דרך'),
  chat:say('Спілкування','Общение','Messages','הודעות'),crm:'CRM',
  finance:say('Фінанси','Финансы','Finance','כספים'),
  meeting:say('Зустрічі','Встречи','Meetings','פגישות'),
  agent:say('Асистент','Ассистент','Assistant','עוזר'),
  access:say('Акаунт','Аккаунт','Account','חשבון')
})
export const topic=():Record<Theme,string>=>({
  role:say('Моя роль','Моя роль','My role','התפקיד שלי'),
  goals:say('Пріоритети','Приоритеты','Priorities','סדרי עדיפויות'),
  writing:say('Стиль відповіді','Стиль ответа','Response style','סגנון תגובה'),
  preferences:say('Звички','Привычки','Preferences','העדפות')
})
export const del=()=>say('Видалити','Удалить','Delete','מחיקה')
export const edit=()=>say('Змінити','Изменить','Edit','עריכה')
export const cancel=()=>say('Скасувати','Отменить','Cancel','ביטול')
export const save=()=>say('Зберегти','Сохранить','Save','שמירה')
export const saved=()=>say('Збережено','Сохранено','Saved','נשמר')
export function eventLabels():Record<string,string>{
  const a=say('Налаштування пам’яті','Настройки памяти','Memory settings','הגדרות זיכרון')
  const b=say('Налаштування профілю','Настройки профиля','Profile settings','הגדרות פרופיל')
  return {
    joined:say('Створено акаунт','Создан аккаунт','Account created','החשבון נוצר'),
    assigned:say('Завдання створено','Задача создана','Task created','משימה נוצרה'),
    completed:say('Виконано','Выполнено','Completed','הושלם'),
    edited:say('Завдання оновлено','Задача обновлена','Task updated','המשימה עודכנה'),
    highlight:say('Особиста віха','Личная веха','Personal milestone','ציון דרך אישי'),
    room:say('Повідомлення в чаті','Сообщение в чате','Group message','הודעה בקבוצה'),
    direct:say('Особисте повідомлення','Личное сообщение','Direct message','הודעה פרטית'),
    mail:say('Лист команді','Письмо команде','Internal mail','דואר פנימי'),
    call:say('Дзвінок у CRM','Звонок в CRM','CRM call','שיחת CRM'),
    meeting:say('Створено зустріч','Создана встреча','Meeting created','נוצרה פגישה'),
    request:say('Подано фінансовий запит','Подана заявка на оплату','Payment requested','נשלחה בקשת תשלום'),
    approved:say('Запит погоджено','Заявка согласована','Request approved','בקשה אושרה'),
    declined:say('Запит відхилено','Заявка отклонена','Request declined','בקשה נדחתה'),
    cancelled:say('Запит скасовано','Заявка отменена','Request cancelled','בקשה בוטלה'),
    ...Object.fromEntries(Object.entries({...payables(),...moves()}).map(([id,label])=>['team.ap.'+id,label])),
    'team.ap.document':say('Документ додано','Документ добавлен','Document attached','צורף מסמך'),
    reconciled:say('Платіж звірено','Платёж сверен','Payment reconciled','התשלום הותאם'),
    'team.astra.talk':say('Розмова з асистентом','Разговор с ассистентом','Talked to assistant','שיחה עם העוזר'),
    'team.astra.accept':say('План погоджено','План согласован','Plan accepted','תוכנית אושרה'),
    'team.astra.apply':say('Підтверджено дію','Подтверждено действие','Action confirmed','הפעולה אושרה'),
    'team.astra.pause':say('Автопілот на паузі','Автопилот на паузе','Autopilot paused','טייס אוטומטי מושהה'),
    'team.astra.resume':say('Автопілот відновлено','Автопилот возобновлён','Autopilot resumed','טייס אוטומטי חודש'),
    'team.astra.claim':say('Отримано відзнаку','Получен значок','Badge earned','תג חדש'),
    'team.astra.forget':say('Діалог очищено','Диалог очищен','Dialogue cleared','השיחה נוקתה'),
    'team.guide.profile':b,'team.profile':b,
    'team.guide.start':say('Початок дня','Начало дня','Day started','תחילת יום'),
    'team.model.complete':say('Модель відповіла','Модель ответила','Model replied','המודל השיב'),
    'team.model.failed':say('Модель не відповіла','Модель не ответила','Model unavailable','המודל לא הגיב'),
    'team.model.attach':say('Модель підключено','Модель подключена','Model connected','המודל חובר'),
    'team.model.disconnect':say('Модель відключено','Модель отключена','Model disconnected','המודל נותק'),
    'team.memory.clear':say('Пам’ять очищено','Память очищена','Memory cleared','הזיכרון נוקה'),
    'team.memory.setting':a,'team.memory.remove':a,'team.memory.save':a,
    'team.passkey.add':say('Додано ключ входу','Добавлен ключ входа','Passkey added','נוסף מפתח גישה'),
    'team.passkey.remove':say('Ключ входу видалено','Ключ входа удалён','Passkey removed','מפתח הגישה הוסר'),
    ...Object.fromEntries([['apple','Apple'],['openai','ChatGPT'],['chatgpt','ChatGPT'],['google','Google'],['passkey','Passkey']]
      .map(([id,s])=>['team.login.'+id,say('Вхід через '+s,'Вход через '+s,'Signed in with '+s,'כניסה באמצעות '+s)])),
    ...Object.fromEntries([['apple.add','Apple'],['openai.add','ChatGPT'],['slack.connected','Slack']]
      .map(([id,s])=>['team.'+id,say('Підключено '+s,'Подключено '+s,s+' linked',s+' חובר')])),
    ...Object.fromEntries([['apple.remove','Apple'],['openai.remove','ChatGPT'],['slack.disconnected','Slack']]
      .map(([id,s])=>['team.'+id,say('Відключено '+s,'Отключено '+s,s+' unlinked',s+' נותק')])),
    'team.mirror.titles':say('Назви подій у Google','Названия событий в Google','Sync event titles to Google','סנכרון כותרות ל-Google'),
    'team.mirror.blocks':say('Лише зайнятість у Google','Только занятость в Google','Sync busy times only to Google','סנכרון זמינות בלבד ל-Google'),
    'team.mirror.paused':say('Синхронізацію календаря призупинено','Синхронизация календаря на паузе','Calendar sync paused','סנכרון היומן הושהה'),
    'team.mirror.clean':say('Запит на очищення календаря','Запрос на очистку календаря','Requested calendar cleanup','בקשה לניקוי יומן'),
    astra:say('Дія асистента','Действие ассистента','Assistant action','פעולת עוזר'),
    guide:say('План дня','План дня','Daily plan','תוכנית יומית'),
    security:say('Подія доступу','Событие доступа','Access activity','פעולת גישה')
  }
}
