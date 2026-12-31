import type {Metric,Phase,Delivery,Provider,Skill,AgentKind} from '../../../lib/agents/catalog'
import {problem,sections,type T} from '../identity/labels'
export {sections,type T}
export function phrases(t:T){
  const kinds:Record<AgentKind,string>={core:'Core',module:t('Модуль','Модуль','Module','רכיב'),employee:t('Співробітник','Сотрудник','Teammate','חבר צוות')}
  const skills:Record<Skill,string>={
    brief:t('Зведення','Сводка','Briefing','תקציר'),
    review:t('Перевірка ризиків','Проверка рисков','Risk review','בדיקת סיכונים'),
    plan:t('План дій','План действий','Action plan','תוכנית פעולה')
  }
  const metrics:Record<Metric,string>={
    agents:t('Агентів','Агентов','Agents','סוכנים'),modules:t('Модулів','Модулей','Modules','רכיבים'),people:t('Людей','Людей','People','אנשים'),
    active:t('Активні','Активные','Active','פעילים'),done:t('Виконано','Готово','Completed','הושלמו'),due:t('Чекають дії','Ждут действия','Actionable','ממתינים לפעולה'),
    ended:t('Зупинено','Остановлено','Ended','הופסקו'),blocked:t('Зупинені','Приостановлены','On hold','בהמתנה'),
    planned:t('У плані','В плане','Planned','מתוכננים'),total:t('Усього','Всего','Total','סך הכול'),tests:t('Тестові','Тестовые','Test records','בדיקות'),
    published:t('Опубліковані','Опубликованы','Published','פורסמו'),drafts:t('Без публікації','Без публикации','Unpublished','טרם פורסמו'),
    pending:t('На розгляді','На рассмотрении','In review','בבדיקה'),problems:t('Помилки','Ошибки','Issues','בעיות'),
    holds:t('Блокують закриття','Мешают закрытию','Closure blockers','חסמים לסגירה'),open:t('Відкриті періоди','Открытые периоды','Open periods','תקופות פתוחות'),
    closed:t('Закриті періоди','Закрытые периоды','Closed periods','תקופות סגורות'),assigned:t('Призначені','Назначены','Assigned','שויכו'),new:t('Нові','Новые','New','חדשים')
  }
  const state:Record<Phase|Delivery,string>={
    queued:t('У черзі','В очереди','Queued','בתור'),running:t('У роботі','В работе','Running','בביצוע'),
    collecting:t('Збирає дані','Собирает данные','Gathering data','איסוף מידע'),
    thinking:t('Аналізує','Анализирует','Analyzing','ניתוח'),
    synthesizing:t('Зводить результат','Объединяет данные','Combining results','איחוד תוצאות'),
    ready:t('Готово','Готово','Ready','מוכן'),failed:t('Помилка','Ошибка','Failed','נכשל'),cancelled:t('Скасовано','Отменено','Cancelled','בוטל'),
    interrupted:t('Перервано','Прервано','Interrupted','נקטע'),waiting:t('Очікує згоди','Ждёт согласия','Awaiting consent','ממתין לאישור'),
    review:t('На перевірці','На проверке','In review','בבדיקה'),shared:t('Надіслано','Отправлено','Sent','נשלח'),declined:t('Відхилено','Отклонено','Declined','נדחה')
  }
  return {kinds,skills,metrics,state,names:{...sections(t),core:'Core'},
    map:t('Структура','Структура','Structure','מבנה'),activity:t('Запуски','Запуски','Runs','הרצות'),
    requests:t('Доручення','Поручения','Assignments','משימות'),services:t('Провайдери','Провайдеры','Providers','ספקים'),
    newAgent:t('Додати агента','Добавить агента','Add agent','הוספת סוכן'),
    newProvider:t('Підключити модель','Подключить модель','Connect model','חיבור מודל'),
    save:t('Зберегти','Сохранить','Save','שמירה'),configure:t('Налаштувати','Настроить','Configure','הגדרות'),
    cancel:t('Скасувати','Отменить','Cancel','ביטול'),close:t('Закрити','Закрыть','Close','סגירה'),
    run:t('Запустити','Запустить','Run','הפעלה'),stop:t('Зупинити','Остановить','Stop','עצירה'),
    turnOff:t('Призупинити','Приостановить','Pause','השהיה'),turnOn:t('Увімкнути','Включить','Enable','הפעלה'),
    remove:t('Видалити','Удалить','Delete','מחיקה'),refresh:t('Оновити','Обновить','Refresh','רענון'),
    on:t('Активний','Активен','Active','פעיל'),off:t('На паузі','На паузе','Paused','מושהה'),
    people:t('Особисті агенти','Личные агенты','Personal agents','סוכנים אישיים'),
    module:t('Агенти модулів','Агенты модулей','Module agents','סוכני רכיבים'),
    access:t('Карта доступу','Карта доступа','Access map','מפת גישה'),
    readOnly:t('Лише читання','Только чтение','Read only','קריאה בלבד'),
    memory:t('Пам’ять','Память','Memory','זיכרון'),forget:t('Очистити пам’ять','Очистить память','Clear memory','ניקוי זיכרון'),
    assign:t('Доручити','Поручить','Assign','הקצאה'),review:t('Переглянути','Просмотреть','Review','תצוגה'),
    result:t('Результат','Результат','Result','תוצאה'),prompt:t('Завдання','Задание','Request','משימה'),
    title:t('Назва','Название','Name','שם'),skill:t('Режим','Режим','Mode','מצב'),model:t('Модель','Модель','Model','מודל'),
    days:t('днів','дней','days','ימים'),tokens:t('токенів','токенов','tokens','אסימונים'),
    calls:t('Виклики','Вызовы','Calls','קריאות'),provider:t('Провайдер','Провайдер','Provider','ספק'),
    unavailable:t('Недоступний','Недоступен','Unavailable','לא זמין'),
    empty:t('Без збереження','Без сохранения','No memory','ללא שמירה'),
    local:t('На сервері компанії','На сервере компании','Company server','שרת החברה'),
    counters:t('Лічильники без ШІ','Счётчики без ИИ','Counts without AI','מדדים ללא בינה מלאכותית'),
    updated:t('Зміни збережено','Изменения сохранены','Changes saved','השינויים נשמרו')
  }
}
export function service(t:T,p?:Provider){
  if(!p)return phrases(t).unavailable
  if(p.kind==='metrics')return phrases(t).counters
  return p.name+' · '+p.model
}
export function reason(t:T,e:unknown){
  switch(typeof e==='string'?e:(e as {code?:string})?.code){
    case 'ai_network':return t('Ця зовнішня модель вимкнена для вашого профілю або сервера.','Эта модель отключена политикой профиля или сервера.','Your profile or server blocks this provider.','המודל חסום בפרופיל או בשרת.')
    case 'ai_key':return t('Перевірте API-ключ.','Проверьте API-ключ.','Check the API key.','יש לבדוק את מפתח ה־API.')
    case 'ai_model':return t('Оберіть доступну модель із каталогу.','Выберите доступную модель.','Choose an available model from the list.','בחרו מודל זמין.')
    case 'ai_quota':return t('Денний ліміт вичерпано. Він оновиться о 00:00 UTC.','Дневной лимит исчерпан до 00:00 UTC.','Daily call limit reached until 00:00 UTC.','מגבלה יומית עד 00:00 UTC.')
    case 'ai_text':case 'invalid_reference':return t('Перевірте довжину тексту й приберіть секретні дані.','Проверьте длину и уберите секреты.','Check the text length and remove credentials.','יש להסיר פרטי כניסה ולבדוק אורך.')
    case 'ai_duplicate':return t('Таке підключення або назва вже є.','Подключение или название уже есть.','This model or name is already in use.','שם או מודל זה נמצאים בשימוש.')
    case 'ai_busy':return t('Дочекайтеся завершення активного запуску.','Дождитесь завершения запуска.','Wait for the current run to finish.','יש להמתין לסיום ההרצה.')
    case 'ai_changed':case 'stale':return t('Дані або доступ змінилися. Оновіть сторінку.','Данные или доступ изменились. Обновите страницу.','Access or settings changed. Refresh the page.','פרטי הגישה השתנו. יש לרענן.')
    case 'ai_linked':return t('Спочатку змініть призначення моделі або завершіть доручення.','Измените модель или завершите поручения.','Reassign the model or finish outstanding work first.','תחילה יש לשנות שיוך או לסיים את המשימות.')
    case 'ai_interrupted':return t('Сервер перезапущено. Автоматичного повтору не буде.','Сервер перезапущен. Без автоповтора.','Server restarted. No automatic retry.','השרת הופעל מחדש. ללא ניסיון אוטומטי.')
    case 'ai_policy':return t('Провайдер відхилив запит. Перевірте дозволи моделі.','Проверьте права модели.','Provider denied this request. Check model permissions.','הבקשה נדחתה. בדקו הרשאות.')
    case 'ai_balance':return t('Недостатньо коштів у провайдера.','Недостаточно средств.','Provider balance is too low.','יתרה לא מספקת.')
    case 'ai_rate':case 'ai_limit':return t('Досягнуто ліміту.','Достигнут лимит.','Limit reached.','הגעתם למגבלה.')
    case 'ai_confirmation':return t('Підтвердьте обрані моделі.','Подтвердите модели.','Confirm the model selection.','אשרו את המודלים.')
    case 'ai_invalid_reply':return t('Модель повернула неповну або неприйнятну відповідь.','Ответ модели не прошёл проверку.','The model returned an incomplete or unsupported response.','המודל החזיר תשובה לא תקינה.')
    case 'ai_timeout':case 'ai_unavailable':case 'ai_unreachable':case 'ai_provider':case 'model_unavailable':
      return t('Сервер не отримав відповіді. Перевірте підключення й обрану модель.','Проверьте подключение и модель.','No response. Check server connectivity and the selected model.','בדקו את החיבור ואת המודל.')
    default:return problem(t,e)
  }
}
