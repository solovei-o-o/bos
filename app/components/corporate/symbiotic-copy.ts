import {localized} from '../i18n/uk.ts'
import type {Locale} from '../i18n/core';

const words={
  direction:['Company direction','Направление компании','כיוון החברה'],
  editDirection:['Edit direction','Изменить направление','עריכת הכיוון'],
  viewGoal:['View objective','Открыть цель','הצגת היעד'],
  setGoal:['Set a company objective','Задать цель компании','הגדרת יעד לחברה'],
  noDirection:['Company direction has not been set yet.','Направление компании ещё не задано.','טרם נקבע כיוון לחברה.'],
  next:['My next step','Мой следующий шаг','הצעד הבא שלי'],
  caughtUp:['No items currently need your action.','Сейчас нет дел, требующих вашего действия.','אין כרגע פריטים שמחכים לטיפולך.'],
  inbox:['Open my next item','Открыть следующее дело','פתיחת הפריט הבא שלי'],
  operations:['Open my workspace','Открыть моё рабочее место','פתיחת סביבת העבודה שלי'],
  monitor:['Task follow-up','Контроль выполнения','מעקב ביצוע'],
  monitoring:['Enabled','Включён','פעיל'],
  paused:['Paused','На паузе','מושהה'],
  running:['Checking…','Идёт проверка…','בודק…'],
  run:['Check now','Проверить сейчас','בדיקה עכשיו'],
  pause:['Pause monitoring','Приостановить контроль','השהיית המעקב'],
  resume:['Resume monitoring','Возобновить контроль','חידוש המעקב'],
  advice:['Suggested next steps','Советы ассистента','הצעות העוזר'],
  due:['Due','Срок','מועד יעד'],
  last:['Last check','Последняя проверка','בדיקה אחרונה'],
  first:['First check pending','Первой проверки ещё не было','טרם בוצעה בדיקה'],
  waiting:['Awaiting a follow-up task','Ожидают назначения задачи','ממתינים למשימת המשך'],
  active:['Open findings','Открытые случаи','ממצאים פתוחים'],
  noEvents:['No follow-up tasks recorded.','Задач по результатам проверки пока нет.','טרם נרשמו משימות מעקב.'],
  recent:['Recent actions','Недавние действия','פעולות אחרונות'],
  controls:['Monitoring settings','Настройки контроля','הגדרות המעקב'],
  scope:['Your assistant checks late callbacks, deadlines, blockers, onboarding and operating expenses. Each follow-up goes to the person who can act.','Ассистент проверяет перезвоны, сроки, препятствия, адаптацию сотрудников и операционный бюджет. Поручение получает тот, кто может выполнить следующий шаг.','העוזר בודק שיחות חוזרות, מועדי סיום, חסמים, קליטת עובדים ותקציב תפעולי. משימת ההמשך מוקצית למי שיכול לטפל בה.'],
  onboarding:['Complete your onboarding','Завершить онбординг','השלמת תהליך הקליטה'],
  budget_draft:['Prepare the operating budget','Подготовить операционный бюджет','הכנת התקציב התפעולי'],
  openOnboarding:['Open onboarding','Открыть онбординг','פתיחת מסך הקליטה'],
  openBudget:['Open budget','Открыть бюджет','פתיחת התקציב'],
  budget_review:['Review the submitted budget','Проверить бюджет на утверждении','בדיקת התקציב שהוגש לאישור'],
  callback:['Overdue callback','Просрочен перезвон','שיחה חוזרת באיחור'],
  blocked:['Task blocked','Задача заблокирована','משימה חסומה'],
  overdue:['Task overdue','Срок задачи истёк','משימה באיחור'],
  task:['Open follow-up','Открыть поручение','פתיחת משימת ההמשך'],
  source:['View source','Посмотреть причину','הצגת המקור'],
  cleared:['Cleared','Устранено','טופל'],
  done:['Task completed','Задача выполнена','המשימה הושלמה'],
  newResult:['New tasks','Новые задачи','משימות חדשות'],
  clearedResult:['Cleared findings','Устранено','ממצאים שטופלו'],
  failed:['Action could not be confirmed. Refresh the status before trying again.','Результат не подтверждён. Обновите состояние перед повтором.','הפעולה לא אושרה. יש לרענן את המצב לפני ניסיון נוסף.'],
  changed:['The settings changed. Review the current status.','Настройки изменились. Проверьте текущее состояние.','ההגדרות השתנו. יש לבדוק את המצב הנוכחי.'],
  choose:['Make company direction','Сделать направлением компании','הגדרה ככיוון החברה'],
  selected:['Company direction','Направление компании','כיוון החברה'],
  chosen:['Company direction updated.','Направление компании обновлено.','כיוון החברה עודכן.'],
  controlError:['Could not load the company direction.','Не удалось загрузить направление компании.','טעינת כיוון החברה נכשלה.'],
  allGoals:['All objectives','Все цели','כל היעדים'],
  noAccessible:['This objective is unavailable.','Эта цель недоступна.','היעד אינו זמין.'],
} as const;
export type SymWord=keyof typeof words;
export function symText(locale:Locale,key:SymWord){return localized(words[key],locale);}

export function isLaunchFollowup(kind:string):kind is 'onboarding'|'budget_draft'|'budget_review'{
  return kind==='onboarding'||kind==='budget_draft'||kind==='budget_review';
}
