import {ukCopy} from '../i18n/uk.ts'
const en = {
  week:'My week',inbox:'My work inbox',entry:'Selected entry',missingEntry:'This entry is no longer available for this date.',
  calendar:'Calendar & sprints',range:'Reporting period',node:'Node',all:'All available nodes',allAssignees:'All assignees',from:'From',to:'Through',apply:'Show period',
  prev:'Previous month',next:'Next month',tasks:'Planned tasks',done:'Completed',overdue:'Overdue tasks',reports:'Operating reports',
  leads:'Leads received',confirmed:'Qualified',create:'Add to plan',structure:'Manage nodes',kind:'Type',title:'Title',description:'Details',
  task:'Task',sprint:'Sprint',report:'Report',add:'Save',start:'Starts',end:'Ends',assignee:'Responsible',sprintChoice:'Sprint',none:'No sprint',
  select:'Select',reportText:'Report findings',status:'Status',progress:'Progress report',save:'Save update',planned:'Planned',active:'In progress',
  blocked:'Blocked',completed:'Done',update:'Update task',back:'Back',more:'Next page',empty:'No scheduled items for this period.',
  loading:'Loading plan…',retry:'Reload',nodeName:'Node name',parent:'Parent node',newNode:'Create node',crmProject:'CRM project',link:'Link project',
  owner:'Owner',saved:'Saved',error:'Could not complete this action.',stale:'The record changed. Reload and try again.',invalid:'Check the dates, assignee and sprint.',
  core:'Core office',ngo:'NGO',boarding:'Boarding homes',media:'In-house Media Buying',meta:'Meta Ads',google:'Google Ads',offers:'Workers offers',adu:'Group B',garage:'Service A',
  agenda:'Scheduled work',nodeTree:'Project structure',prevPage:'Previous page',current:'This month',chooseNode:'Choose a node',projects:'Linked projects',
  unlinked:'Unlinked',allNodes:'All nodes',counts:'Period totals',cancel:'Cancel',invalidPeriod:'Choose an end date on or after the start date, within one year.',
  noProjects:'There are no CRM projects to link.',noMatch:'No sprint in this node for the chosen dates.',editLink:'Project mapping',self:'Me',
};
type Labels = Record<keyof typeof en,string>;
const ru:Labels = {
  week:'Моя неделя',inbox:'Моя очередь работы',entry:'Выбранная запись',missingEntry:'Запись больше не доступна на эту дату.',
  calendar:'Календарь и спринты',range:'Отчётный период',node:'Узел',all:'Все доступные узлы',allAssignees:'Все ответственные',from:'С',to:'По',apply:'Показать период',
  prev:'Предыдущий месяц',next:'Следующий месяц',tasks:'Задачи в плане',done:'Выполнено',overdue:'Просрочено',reports:'Операционные отчёты',
  leads:'Получено лидов',confirmed:'Подтверждено',create:'Добавить в план',structure:'Управление узлами',kind:'Тип',title:'Название',description:'Описание',
  task:'Задача',sprint:'Спринт',report:'Отчёт',add:'Сохранить',start:'Начало',end:'Окончание',assignee:'Ответственный',sprintChoice:'Спринт',none:'Без спринта',
  select:'Выберите',reportText:'Результаты и выводы',status:'Статус',progress:'Отчёт о ходе работ',save:'Сохранить изменения',planned:'Запланировано',active:'В работе',
  blocked:'Заблокировано',completed:'Готово',update:'Обновить задачу',back:'Назад',more:'Следующая страница',empty:'На этот период записей нет.',
  loading:'Загрузка плана…',retry:'Обновить',nodeName:'Название узла',parent:'Родительский узел',newNode:'Создать узел',crmProject:'Проект CRM',link:'Связать проект',
  owner:'Владелец',saved:'Сохранено',error:'Не удалось выполнить действие.',stale:'Запись изменилась. Обновите данные и повторите.',invalid:'Проверьте даты, ответственного и спринт.',
  core:'Центральный офис',ngo:'Благотворительный фонд',boarding:'Пансионаты',media:'In-house Media Buying',meta:'Meta Ads',google:'Google Ads',offers:'Работы по заявкам',adu:'Group B',garage:'Service A',
  agenda:'План работ',nodeTree:'Структура проектов',prevPage:'Предыдущая страница',current:'Этот месяц',chooseNode:'Выберите узел',projects:'Связанные проекты',
  unlinked:'Без привязки',allNodes:'Все узлы',counts:'Итоги периода',cancel:'Отмена',invalidPeriod:'Конец периода должен быть не раньше начала. Максимальный период — год.',
  noProjects:'Нет проектов CRM для привязки.',noMatch:'В этом узле нет спринта на выбранные даты.',editLink:'Привязка проекта',self:'Я',
};
const he:Labels = {
  week:'השבוע שלי',inbox:'תור העבודה שלי',entry:'הפריט שנבחר',missingEntry:'הפריט אינו זמין עוד בתאריך זה.',
  calendar:'לוח שנה וספרינטים',range:'תקופת הדיווח',node:'יחידה',all:'כל היחידות הזמינות',allAssignees:'כל האחראים',from:'מתאריך',to:'עד תאריך',apply:'הצגת התקופה',
  prev:'החודש הקודם',next:'החודש הבא',tasks:'משימות מתוכננות',done:'הושלמו',overdue:'משימות באיחור',reports:'דוחות תפעוליים',
  leads:'לידים שהתקבלו',confirmed:'לידים שאושרו',create:'הוספה לתוכנית',structure:'ניהול יחידות',kind:'סוג',title:'כותרת',description:'פרטים',
  task:'משימה',sprint:'ספרינט',report:'דוח',add:'שמירה',start:'התחלה',end:'סיום',assignee:'אחראי',sprintChoice:'ספרינט',none:'ללא ספרינט',
  select:'בחירה',reportText:'ממצאים ומסקנות',status:'סטטוס',progress:'דוח התקדמות',save:'שמירת עדכון',planned:'מתוכנן',active:'בביצוע',
  blocked:'חסום',completed:'הושלם',update:'עדכון משימה',back:'חזרה',more:'העמוד הבא',empty:'לא נקבעו פריטים לתקופה זו.',
  loading:'טוען תוכנית…',retry:'רענון',nodeName:'שם היחידה',parent:'יחידת אם',newNode:'יצירת יחידה',crmProject:'פרויקט CRM',link:'קישור פרויקט',
  owner:'בעלים',saved:'נשמר',error:'הפעולה לא הושלמה.',stale:'הרשומה השתנתה. יש לרענן ולנסות שוב.',invalid:'יש לבדוק את התאריכים, האחראי והספרינט.',
  core:'משרד מרכזי',ngo:'עמותה',boarding:'בתי מגורים',media:'רכש מדיה פנימי',meta:'Meta Ads',google:'Google Ads',offers:'עבודות בשטח',adu:'Group B',garage:'דלתות מוסך',
  agenda:'תוכנית עבודה',nodeTree:'מבנה הפרויקטים',prevPage:'העמוד הקודם',current:'החודש הנוכחי',chooseNode:'בחירת יחידה',projects:'פרויקטים מקושרים',
  unlinked:'ללא קישור',allNodes:'כל היחידות',counts:'סיכום התקופה',cancel:'ביטול',invalidPeriod:'תאריך הסיום חייב לחול אחרי תאריך ההתחלה או באותו יום, בטווח של שנה.',
  noProjects:'אין פרויקטים זמינים לקישור.',noMatch:'אין ספרינט ביחידה זו בתאריכים שנבחרו.',editLink:'קישור פרויקטים',self:'אני',
};
export const planningLabels = {uk:ukCopy(ru), en,ru,he};
export type PlanLabels = Labels;
