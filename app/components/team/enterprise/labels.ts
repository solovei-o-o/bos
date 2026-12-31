import type {Kind,T,RecordKind,Filter} from './model'
import type {Verb,Duty} from '../../../lib/enterprise/graph'
import {ArrowRightLeft,BookOpenCheck,Boxes,ChartNoAxesCombined,GitBranch,Network,PackageCheck,ShoppingCart,UserRoundCheck} from 'lucide-react'
export const symbols={organization:Network,lead:ArrowRightLeft,purchase:ShoppingCart,books:BookOpenCheck,people:UserRoundCheck,
  project:PackageCheck,forecast:ChartNoAxesCombined,custom:GitBranch,funnel:Boxes}
export const cyclesFor=(t:T):Record<Kind,string>=>({
  lead:t('Від ліда до оплати','От лида до оплаты','Lead to cash','מליד לגבייה'),
  purchase:t('Від закупівлі до оплати','От закупки до оплаты','Source to pay','מרכש לתשלום'),
  books:t('Від проведення до звіту','От проводки до отчёта','Record to report','מרישום לדיווח'),
  people:t('Від найму до виходу','От найма до ухода','Hire to retire','מגיוס לסיום העסקה'),
  project:t('Прибуток проєкту','Прибыль проекта','Project to profit','מפרויקט לרווח'),
  forecast:t('Від прогнозу до плану','От прогноза до плана','Forecast to plan','מתחזית לתוכנית'),
  funnel:t('Воронка конверсій','Воронка конверсий','Conversion funnel','משפך המרות'),
  custom:t('Власний процес','Свой процесс','Custom workflow','תהליך מותאם'),
  organization:t('Команда та доступ','Команда и доступ','Team & access','צוות וגישה')
})
export const labelsFor=(t:T):Record<Verb,string>=>({
  task:t('Завдання','Задание','Task','משימה'),
  gate:t('Погодження','Согласование','Approval','אישור'),
  evidence:t('Підтвердження','Подтверждение','Evidence','אסמכתה'),
  branch:t('Умова за сумою','Условие по сумме','Amount rule','כלל סכום'),
  stop:t('Зупинка','Остановка','Stop','עצירה'),
  stage:t('Етап воронки','Этап воронки','Funnel stage','שלב משפך'),
  qualify:t('Кваліфікувати лід','Квалифицировать лид','Qualify lead','סינון ליד'),
  contract:t('Погодити договір','Согласовать договор','Approve agreement','אישור חוזה'),
  invoice:t('Виставити рахунок','Выставить счёт','Issue invoice','הפקת חשבונית'),
  receipt:t('Звірити надходження','Сверить поступление','Match receipt','התאמת תקבול'),
  requisition:t('Запит на закупівлю','Заявка на закупку','Request purchase','בקשת רכש'),
  authorize:t('Затвердити замовлення','Утвердить заказ','Approve order','אישור הזמנה'),
  delivery:t('Прийняти поставку','Принять поставку','Accept delivery','קבלת אספקה'),
  bill:t('Звірити рахунок','Сверить счёт','Match supplier bill','התאמת חשבונית ספק'),
  order:t('Підготувати платіж','Подготовить платёж','Prepare payment','הכנת תשלום'),
  verify:t('Перевірити платіж','Проверить платёж','Review payment','בדיקת תשלום'),
  pay:t('Зафіксувати оплату','Записать оплату','Record payment','רישום תשלום'),
  journal:t('Підготувати проводку','Создать проводку','Draft journal','הכנת פקודת יומן'),
  check:t('Перевірити проводку','Проверить проводку','Review journal','בדיקת פקודת יומן'),
  close:t('Заблокувати період','Заблокировать период','Lock period','נעילת תקופה'),
  report:t('Закрити та звітувати','Закрыть и отчитаться','Close & report','סגירה ודיווח'),
  candidate:t('Оцінити кандидата','Оценить кандидата','Assess candidate','הערכת מועמד'),
  offer:t('Погодити пропозицію','Согласовать оффер','Approve offer','אישור הצעה'),
  employ:t('Оформити найм','Оформить найм','Record hire','רישום קליטה'),
  onboard:t('Завершити адаптацію','Завершить адаптацию','Complete onboarding','סיום חפיפה'),
  exit:t('Погодити вихід','Согласовать уход','Approve exit','אישור עזיבה'),
  retire:t('Завершити співпрацю','Завершить работу','Record end of service','רישום סיום העסקה'),
  brief:t('Розпочати проєкт','Начать проект','Define project','הגדרת פרויקט'),
  budget:t('Затвердити бюджет','Утвердить бюджет','Approve budget','אישור תקציב'),
  deliver:t('Здати роботу','Сдать работу','Record delivery','מסירת תוצר'),
  profit:t('Порахувати прибуток','Посчитать прибыль','Calculate profit','חישוב רווח'),
  predict:t('Побудувати прогноз','Построить прогноз','Calculate forecast','חישוב תחזית'),
  propose:t('Подати план','Предложить план','Submit plan','הגשת תוכנית'),
  adopt:t('Затвердити план у Core','Утвердить план в Core','Adopt plan in Core','אישור תוכנית ב-Core')
})
export const stageLabels=(t:T)=>[
 t('Візити','Визиты','Visits','ביקורים'),t('Заявки','Заявки','Leads','לידים'),
 t('Кваліфіковані','Квалифицированные','Qualified','מתאימים'),t('Оплати','Оплаты','Payments','תשלומים')]
export const dutiesFor=(t:T):Record<Duty,string>=>({
  work:t('Виконання','Выполнение','Operations','ביצוע'),
  design:t('Конструктор','Конструктор','Design','תכנון'),
  master:t('Довідники','Справочники','Master data','נתוני אב'),
  hire:t('Кадри','Кадры','HR','משאבי אנוש'),
  request:t('Запит закупівлі','Запрос закупки','Request purchase','בקשת רכש'),
  approve:t('Погодження','Согласование','Approval','אישור'),
  receive:t('Приймання','Приёмка','Receiving','קבלה'),
  prepare:t('Підготовка','Подготовка','Preparation','הכנה'),
  review:t('Перевірка','Проверка','Review','בדיקה'),
  post:t('Проведення','Проводки','Posting','רישום'),
  release:t('Облік оплати','Учёт оплаты','Record payments','תיעוד תשלום'),
  report:t('Звітність','Отчётность','Reporting','דיווח')
})
export const fieldsFor=(t:T):Record<RecordKind,string>=>({
  legal:t('Юридичні особи','Юридические лица','Legal entities','ישויות משפטיות'),
  unit:t('Бізнес-одиниці','Подразделения','Business units','יחידות עסקיות'),
  cost:t('Центри витрат','Центры затрат','Cost centers','מרכזי עלות'),
  profit:t('Центри прибутку','Центры прибыли','Profit centers','מרכזי רווח'),
  employee:t('Працівники','Сотрудники','Employees','עובדים'),
  project:t('Проєкти','Проекты','Projects','פרויקטים'),
  party:t('Контрагенти','Контрагенты','Counterparties','שותפים עסקיים'),
  service:t('Послуги','Услуги','Services','שירותים')
})
export const filtersFor=(t:T):Record<Filter,string>=>({
  active:t('У роботі','В работе','In progress','בתהליך'),
  due:t('Мій крок','Мой шаг','My turn','לטיפולי'),
  paused:t('На паузі','На паузе','Paused','מושהה'),
  completed:t('Завершені','Завершённые','Completed','הושלמו'),
  ended:t('Зупинені','Остановленные','Stopped','נעצרו'),
  all:t('Усі','Все','All','הכול')
})
export const statuses=(t:T):Record<string,string>=>({
  ...filtersFor(t),
  candidate:t('Кандидат','Кандидат','Candidate','מועמד'),
  retired:t('Вибув','Выбыл','Left','עזב'),
  archived:t('Архів','Архив','Archived','בארכיון'),
  completed:t('Готово','Готово','Completed','הושלם'),
  declined:t('Відхилено','Отклонено','Declined','נדחה'),
  conflict:t('Конфлікт','Конфликт','Conflict','התנגשות'),
  stopped:t('Зупинено','Остановлено','Stopped','נעצר'),
  invalid:t('Перевірте схему','Проверьте схему','Check diagram','בדיקת תרשים'),
  cancelled:t('Скасовано','Отменено','Cancelled','בוטל'),
  submitted:t('На розгляді','На рассмотрении','In review','בבדיקה'),
  draft:t('Чернетка','Черновик','Draft','טיוטה'),
  live:t('Діє','Действует','Live','פעיל'),
  open:t('Відкрито','Открыто','Open','פתוח'),
  checking:t('На закритті','На закрытии','Closing','בסגירה'),
  closed:t('Закрито','Закрыто','Closed','סגור'),
  pending:t('На перевірці','На проверке','Pending review','ממתין לבדיקה'),
  posted:t('Проведено','Проведено','Posted','נרשם'),
  withdrawn:t('Відкликано','Отозвано','Withdrawn','נמשך'),
  rejected:t('Відхилено','Отклонено','Rejected','נדחה')
})
export const eventsFor=(t:T):Record<string,string>=>({
  start:t('Запуск','Старт','Start','התחלה'),
  next:t('Виконано','Выполнено','Done','הושלם'),
  decline:t('Відхилити','Отклонить','Decline','דחייה'),
  pause:t('Призупинити','Приостановить','Pause','השהיה'),
  resume:t('Продовжити','Продолжить','Resume','המשך'),
  cancel:t('Скасувати процес','Отменить процесс','Cancel run','ביטול התהליך'),
  stop:t('Зупинити','Остановить','Stop','עצירה')
})
