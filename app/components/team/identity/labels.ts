import {words,type Language} from '../../../lib/journey'
import type {Directory,Feature,Target} from '../../../lib/identity/access'

export type T=ReturnType<typeof words>
export type TargetRef={target:Target;id:string}
export type HistoryRow=TargetRef&{seq:number;at:string;member:string;action:string;summary:{count?:number}}
export type Catalog=Directory&{revision:string;history:HistoryRow[]}
export type Editor=TargetRef&{mode:'group'|'rule'|'approve'|'revoke'|'remove'|'signOut'}
export type Contact={locale:Language;t:T}
export const sections=(t:T):Record<Feature,string>=>({
  tasks:t('Завдання','Задачи','Tasks','משימות'),people:t('Команда','Команда','Team','צוות'),
  leads:t('Заявки CRM','Заявки CRM','CRM leads','פניות CRM'),processes:t('Процеси','Процессы','Processes','תהליכים'),
  registry:t('Довідники','Справочники','Master data','נתוני אב'),studio:'Studio',
  ledger:t('Головна книга','Главная книга','General ledger','ספר ראשי'),
  agents:t('Агенти Core','Агенты Core','Core agents','סוכני Core')
})
export function role(t:T,key:string){
  const words:Record<string,string>={
    owner:t('Власник','Владелец','Owner','בעלים'),worker:t('Співробітник','Сотрудник','Employee','עובד'),
    manager:t('Менеджер','Менеджер','Manager','מנהל'),finance:t('Фінансист','Финансист','Finance','כספים'),
    sales_head:t('Керівник продажів','Руководитель продаж','Head of sales','מנהל מכירות'),
    project_manager:t('Керівник проєкту','Руководитель проекта','Project manager','מנהל פרויקט'),
    buying_head:t('Керівник баїнгу','Руководитель баинга','Head of buying','מנהל רכש מדיה'),
    affiliate:t('Медіабаєр','Медиабайер','Media buyer','רוכש מדיה'),
    affiliate_manager:t('Менеджер партнерів','Менеджер партнёров','Partner manager','מנהל שותפים'),
    tech:t('Технічна команда','Технический отдел','Technical','טכני'),
    admin:t('Адміністратор','Администратор','Administrator','אדמין'),
    founder_assistant:t('Асистент власника','Помощник владельца','Founder’s assistant','עוזר מייסד'),
    devops:'DevOps',supervisor:t('Спостерігач','Наблюдатель','Observer','צופה'),
    shift_lead:t('Керівник зміни','Руководитель смены','Shift lead','מנהל משמרת'),
    desk_supervisor:t('Куратор відділу','Куратор отдела','Desk supervisor','מפקח')
  }
  return words[key]??key
}
export function labels(t:T){
  return {
    all:t('Усі працівники','Все сотрудники','All employees','כל העובדים'),
    user:t('Людина','Сотрудник','Person','אדם'),role:t('Роль','Роль','Role','תפקיד'),
    team:t('Люди','Люди','People','אנשים'),group:t('Категорія','Категория','Category','קטגוריה'),
    groups:t('Категорії','Категории','Categories','קטגוריות'),roles:t('Ролі','Роли','Roles','תפקידים'),
    methods:t('Способи входу','Способы входа','Sign-in methods','אמצעי כניסה'),
    permissions:t('Права','Права','Permissions','הרשאות'),rules:t('Правила','Правила','Rules','כללים'),
    devices:t('Пристрої','Устройства','Devices','מכשירים'),device:t('Пристрій','Устройство','Device','מכשיר'),
    browsers:t('Браузери','Браузеры','Browsers','דפדפנים'),
    methodsList:{password:t('Пароль','Пароль','Password','סיסמה'),passkey:'Passkey',apple:'Apple',google:'Google',chatgpt:'ChatGPT',openai:'OpenAI'},
    fronts:{auto:t('Автоматично','Автоматически','Automatic','אוטומטי'),
      classic:t('Класичний','Классический','Classic','קלאסי'),space:'3D',focus:t('Фокус','Фокус','Focus','מיקוד')},
    status:{pending:t('Запит','Заявка','Pending','ממתין'),approved:t('Підтверджено','Подтверждён','Approved','מאושר'),
      revoked:t('Відкликано','Отозван','Revoked','בוטל')},
    levels:[t('Закрито','Закрыто','Hidden','מוסתר'),t('Читання','Чтение','Read','קריאה'),t('Робота','Работа','Work','עבודה')],
    fields:{contacts:t('Контакти CRM','Контакты CRM','CRM contacts','פרטי קשר'),
      details:t('Тексти й деталі','Тексты и детали','Notes & details','הערות ופרטים'),
      remoteAI:t('Зовнішні моделі ШІ','Внешние модели ИИ','External AI models','מודלי AI חיצוניים'),
      amounts:t('Суми в ERP','Суммы в ERP','ERP amounts','סכומי ERP')},
    baseline:t('У межах ролі','В рамках роли','Within role','בתחומי תפקיד'),
    mine:t('Лише мої','Только мои','My records','שלי בלבד'),
    edit:t('Змінити','Изменить','Edit','עריכה'),save:t('Зберегти','Сохранить','Save','שמירה'),
    cancel:t('Скасувати','Отменить','Cancel','ביטול'),close:t('Закрити','Закрыть','Close','סגירה'),
    check:t('Перевірити','Проверить','Check','בדיקה'),front:t('Інтерфейс','Интерфейс','Interface','ממשק'),
    no:t('Немає','Нет','None','אין'),disabled:t('Доступ призупинено','Доступ приостановлен','Access paused','הגישה הושהתה'),
    authorize:t('Підтвердити','Подтвердить','Approve','אישור'),request:t('Додати цей браузер','Добавить браузер','Add this browser','הוספת דפדפן'),
    revoke:t('Відкликати','Отозвать','Revoke','ביטול גישה'),logout:t('Вийти','Выйти','Sign out','יציאה'),
    remove:t('Видалити','Удалить','Delete','מחיקה'),active:t('Активно','Активно','Active','פעיל'),
    mode:{selected:t('Обрані функції','Выбранные функции','Selected tools','כלים נבחרים'),
      blocked:t('Заблокувати','Заблокировать','Block access','חסימה'),native:t('За роллю','По роли','Original role','לפי תפקיד')},
    signOut:t('Завершити сеанси','Завершить сеансы','End sessions','סיום חיבורים'),
    newGroup:t('Створити категорію','Создать категорию','New category','קטגוריה חדשה'),
    find:t('Ім’я, роль, категорія чи пристрій','Имя, роль, категория или устройство','Name, role, category or device','שם, תפקיד, קטגוריה או מכשיר')
  }
}
export function refName(ref:TargetRef,d:Directory,t:T){
  const x=ref.id
  switch(ref.target){
    case 'all':return labels(t).all
    case 'role':return role(t,x)
    case 'member':return x==='@owner'?role(t,'owner'):d.users.find(u=>u.id===x)?.name??'—'
    case 'group':return d.groups.find(g=>g.id===x)?.name??'—'
    case 'device':return d.devices.find(v=>v.id===x)?.name??'—'
  }
}
export function problem(t:T,error:unknown){
  switch((error as {code?:string})?.code){
    case 'stale':return t('Дані вже змінилися. Оновіть карту і звірте правила.','Данные изменились. Обновите карту.','Data has changed. Refresh the map and review the rules.','הנתונים השתנו. יש לרענן את המפה.')
    case 'device_code':return t('Код пристрою не збігається.','Неверный код устройства.','Browser code does not match.','קוד לא מתאים.')
    case 'device_limit':return t('Досягнуто ліміту браузерів.','Лимит браузеров.','Browser limit reached.','מגבלת דפדפנים.')
    case 'group_name':return t('Категорія з такою назвою вже є.','Категория с таким именем уже есть.','This name is in use.','שם בשימוש.')
    case 'access_scope':case 'access_denied':case 'access_changed':return t('Прав на цю дію немає.','Нет доступа.','Access denied.','אין הרשאה.')
    case 'invalid_input':return t('Перевірте поля форми.','Проверьте поля.','Check the form fields.','יש לבדוק את השדות.')
    default:return t('Не вдалося виконати дію. Оновіть сторінку.','Действие не выполнено. Обновите страницу.','Action unavailable. Refresh to try again.','הפעולה לא זמינה. יש לרענן.')
  }
}
