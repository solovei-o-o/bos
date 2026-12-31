import {ukCopy} from '../i18n/uk.ts'
const en={
  goals:'Company goals', published:'Company goals', owner:'Owner', private:'Private idea', active:'Published', completed:'Completed',
  add:'Publish a goal', edit:'Edit goal', title:'Title', outcome:'What will count as success?', stage:'Stage', node:'Node and its teams',
  note:'Completion evidence', save:'Save', error:'Could not load or save. Try again.', retry:'Refresh', saved:'Saved', loading:'Loading goals…',
  invalid:'Check the goal title, success criteria and completion evidence.', stale:'This goal has changed. Refresh and try again.',
  updatedInstructions:'If you change the title or success criteria, each person will confirm the new wording in onboarding before this goal can be closed.',
  gate:'Complete all linked tasks. For the current company goal, finish team onboarding and approve the operating plan first.',
  scope:'Tasks across the team', own:'My linked tasks', done:'Done',open:'Open',late:'Overdue',blocked:'Blocked',tasks:'Link a task',plan:'Open planning',
  empty:'There are no published goals for your current access.',emptyOwner:'Publish a goal for the team.',
  prev:'Previous',next:'Next',onboarding:'Team onboarding',budget:'Operating budget',people:'Completed onboarding',
  accepted:'Approved',pending:'Awaiting approval',progress:'Recorded progress',noTasks:'No linked tasks yet.',noOwnTasks:'No tasks linked to you yet.',
  goalField:'Company goal', noGoal:'No goal', currentTitle:'Onboard the team and approve the budget and financial plan',
  currentOutcome:'Every current team member has completed onboarding. The owner has approved the company budget and operating plan.',
};
type Copy=Record<keyof typeof en,string>;
const ru:Copy={
  goals:'Цели компании',published:'Цели компании',owner:'Владелец',private:'Личная идея',active:'Опубликована',completed:'Завершена',
  add:'Опубликовать цель',edit:'Изменить цель',title:'Название',outcome:'Какой результат подтвердит успех?',stage:'Этап',node:'Узел и его команды',
  note:'Подтверждение результата',save:'Сохранить',error:'Не удалось загрузить или сохранить. Повторите попытку.',retry:'Обновить',saved:'Сохранено',loading:'Загрузка целей…',
  invalid:'Проверьте название, критерий успеха и подтверждение результата.',stale:'Цель изменилась. Обновите данные и повторите.',
  updatedInstructions:'Если изменить название или критерий успеха, для закрытия цели каждому участнику потребуется подтвердить новую формулировку в онбординге.',
  gate:'Завершите все связанные задачи. Для текущей цели компании также нужны завершённый онбординг команды и утверждённый финансовый план.',
  scope:'Задачи команды',own:'Мои связанные задачи',done:'Выполнено',open:'Открыто',late:'Просрочено',blocked:'Заблокировано',tasks:'Привязать задачу',plan:'Открыть план',
  empty:'Пока нет опубликованных целей в рамках вашего доступа.',emptyOwner:'Опубликуйте цель для команды.',
  prev:'Назад',next:'Далее',onboarding:'Онбординг команды',budget:'Бюджет компании',people:'Завершили онбординг',
  accepted:'Утверждён',pending:'Ожидает утверждения',progress:'Зафиксированный прогресс',noTasks:'Пока нет связанных задач.',noOwnTasks:'Вам пока не назначены задачи по этой цели.',
  goalField:'Цель компании',noGoal:'Без цели',currentTitle:'Пройти онбординг командой и утвердить бюджет и финансовый план',
  currentOutcome:'Все действующие участники команды завершили онбординг. Владелец утвердил бюджет и финансовый план компании.',
};
const he:Copy={
  goals:'יעדי החברה',published:'יעדי החברה',owner:'בעלים',private:'רעיון פרטי',active:'פורסם',completed:'הושלם',
  add:'פרסום יעד',edit:'עריכת יעד',title:'שם היעד',outcome:'איזו תוצאה תעיד על הצלחה?',stage:'שלב',node:'יחידה והצוותים שלה',
  note:'תיעוד התוצאה',save:'שמירה',error:'הטעינה או השמירה נכשלה. אפשר לנסות שוב.',retry:'רענון',saved:'נשמר',loading:'טוען יעדים…',
  invalid:'יש לבדוק את שם היעד, את מדד ההצלחה ואת תיעוד התוצאה.',stale:'היעד השתנה. יש לרענן ולנסות שוב.',
  updatedInstructions:'שינוי השם או מדד ההצלחה מחייב כל חבר צוות לאשר את הנוסח המעודכן בתהליך הקליטה לפני סגירת היעד.',
  gate:'יש להשלים את כל המשימות המקושרות. ליעד החברה הנוכחי נדרשים גם סיום קליטת הצוות ואישור התוכנית הפיננסית.',
  scope:'משימות הצוות',own:'המשימות המקושרות שלי',done:'הושלמו',open:'פתוחות',late:'באיחור',blocked:'חסומות',tasks:'קישור משימה',plan:'פתיחת התכנון',
  empty:'אין יעדים שפורסמו במסגרת ההרשאות שלך.',emptyOwner:'פרסמו יעד לצוות.',
  prev:'הקודם',next:'הבא',onboarding:'קליטת הצוות',budget:'תקציב החברה',people:'השלימו קליטה',
  accepted:'אושר',pending:'ממתין לאישור',progress:'התקדמות מתועדת',noTasks:'עדיין אין משימות מקושרות.',noOwnTasks:'עדיין אין משימות המקושרות אליך במסגרת היעד.',
  goalField:'יעד החברה',noGoal:'ללא יעד',currentTitle:'קליטת הצוות ואישור התקציב והתוכנית הפיננסית',
  currentOutcome:'כל חברי הצוות הנוכחיים השלימו את הקליטה. הבעלים אישר את תקציב החברה ואת התוכנית הפיננסית.',
};
export const goalCopy={uk:{...ukCopy(ru),goals:'Цілі компанії',add:'Опублікувати ціль',emptyOwner:'Опублікуйте ціль для команди.'}, en,ru,he};
export type GoalLabels=Copy;
export function goalTitle(id:string,raw:string,l:Copy) {
  return id==='office-onboarding-financial-plan' && raw==='Заонбордити команду та затвердити бюджет і фінансовий план' ? l.currentTitle:raw;
}
export function goalOutcome(id:string,raw:string,l:Copy) {
  return id==='office-onboarding-financial-plan' && raw==='Кожен чинний учасник команди завершив онбординг. Овнер затвердив бюджет і фінансовий план компанії.'?l.currentOutcome:raw;
}
