import {currentLocale,localeFormat} from '../../i18n/core'
import {ui} from '../../i18n/interface'
import {planStatus,roomNames} from '../../../lib/team'
import {realDay,customId,custom,builtins,groups,priorities,type Field,type Task,type Value} from '../../../lib/work-views'
import {t as astra} from '../astra-text'
import {dateText} from '../tools'
import type {Plan} from '../planner'

// Static vocabulary only. Titles, field names, tags and values are authored
// by people, so never pass them through a dictionary or automatic translation.
const names={
 formulas:['Формули','Формулы','Formulas','נוסחאות'],
 days:['Тривалість, дні','Длительность, дни','Duration, days','משך בימים'],remaining:['Днів до терміну','Дней до срока','Days to due date','ימים ליעד'],
 steps:['Усі кроки','Все шаги','Total steps','סה״כ שלבים'],doneSteps:['Готові кроки','Готовые шаги','Completed steps','שלבים שהושלמו'],
 list:['Список','Список','List','רשימה'],table:['Таблиця','Таблица','Table','טבלה'],board:['Дошка','Доска','Board','לוח'],
 calendar:['Календар','Календарь','Calendar','לוח שנה'],gantt:['Гант','Гант','Gantt','גאנט'],
 workload:['Навантаження','Нагрузка','Workload','עומס'],dashboard:['Дашборд','Дашборд','Dashboard','לוח מחוונים'],
 title:['Завдання','Задача','Task','משימה'],status:['Статус','Статус','Status','סטטוס'],priority:['Пріоритет','Приоритет','Priority','עדיפות'],
 owner:['Виконавець','Исполнитель','Assignee','אחראי'],due:['Дедлайн','Срок','Due date','יעד'],start:['Початок','Начало','Start','התחלה'],
 estimate:['Оцінка, год','Оценка, ч','Estimate, h','הערכה בשעות'],percent:['Виконання','Выполнение','Checklist','התקדמות'],
 points:['Отримано XP','Получено XP','Earned XP','נקודות שנצברו'],tier:['Складність','Сложность','Difficulty','מורכבות'],
 tags:['Теги','Теги','Tags','תגיות'],node:['Напрям','Направление','Area','תחום'],sprint:['Спринт','Спринт','Sprint','ספרינט'],
 goal:['Ціль','Цель','Goal','מטרה'],parent:['Батьківська задача','Родительская задача','Parent task','משימת אב'],
 blockers:['Залежить від','Зависит от','Blocked by','תלוי ב'],tracked:['Витрачено, год','Затрачено, ч','Tracked, h','שעות בפועל'],
 created:['Створено','Создано','Created','נוצרה'],updated:['Оновлено','Обновлено','Updated','עודכנה'],dueGroup:['За терміном','По сроку','Due window','מצב מועד'],
 critical:['Найвищий','Высший','Urgent','דחוף'],high:['Високий','Высокий','High','גבוהה'],normal:['Звичайний','Обычный','Normal','רגילה'],low:['Низький','Низкий','Low','נמוכה'],
 today:['Сьогодні','Сегодня','Today','היום'],late:['Прострочено','Просрочено','Overdue','באיחור'],soon:['Наступні 7 днів','Следующие 7 дней','Next 7 days','7 ימים הבאים'],
 later:['Пізніше','Позднее','Later','בהמשך'],none:['Без групування','Без группировки','No grouping','ללא קיבוץ'],
 empty:['Не вказано','Не указано','Unspecified','לא הוגדר'],true:['Так','Да','Yes','כן'],false:['Ні','Нет','No','לא'],
 count:['Усього задач','Всего задач','Task count','סה״כ משימות'],done:['Виконано','Выполнено','Completed','הושלמו'],
 progress:['Частка завершених','Доля завершённых','Completion rate','שיעור השלמה'],blocked:['Є перешкоди','Есть препятствия','Blocked','חסומות'],
 score:['Число','Число','Number','מספר'],bar:['Смуги','Полосы','Bars','עמודות'],donut:['Кільце','Кольцо','Donut','טבעת'],
 line:['Динаміка','Динамика','Trend','מגמה'],sum:['Сума','Сумма','Sum','סכום'],min:['Мінімум','Минимум','Minimum','מינימום'],
 max:['Максимум','Максимум','Maximum','מקסימום'],mean:['Середнє','Среднее','Average','ממוצע'],
 text:['Текст','Текст','Text','טקסט'],money:['Гроші','Деньги','Money','כסף'],check:['Прапорець','Флажок','Checkbox','תיבת סימון'],
 url:['Посилання','Ссылка','Link','קישור'],date:['Дата','Дата','Date','תאריך'],choice:['Варіанти','Варианты','Dropdown','רשימת בחירה'],
 number:['Число','Число','Number','מספר'],day:['День','День','Day','יום'],week:['Тиждень','Неделя','Week','שבוע'],
 month:['Місяць','Месяц','Month','חודש'],quarter:['Квартал','Квартал','Quarter','רבעון'],year:['Рік','Год','Year','שנה'],
 custom:['Свій період','Свой период','Custom dates','טווח מותאם'],compact:['Щільно','Плотно','Compact','צפוף'],
 regular:['Звичайно','Обычно','Regular','רגיל'],roomy:['Просторо','Просторно','Roomy','מרווח'],
 is:['Дорівнює','Равно','Is','שווה'],not:['Не дорівнює','Не равно','Is not','אינו'],contains:['Містить','Содержит','Contains','מכיל'],
 missing:['Порожнє','Пусто','Is empty','ריק'],filled:['Заповнено','Заполнено','Is set','מוגדר'],gt:['>','>','>','>'],lt:['<','<','<','<'],
 gte:['≥','≥','≥','≥'],lte:['≤','≤','≤','≤'],next7:['На 7 днів','На 7 дней','Within 7 days','תוך 7 ימים'],overdue:['Прострочено','Просрочено','Overdue','באיחור'],
 mine:['Мої задачі','Мои задачи','Assigned to me','באחריותי'],private:['Лише я','Только я','Only me','רק אני'],
 workspace:['Вся компанія','Вся компания','Entire workspace','כל החברה'],filters:['Фільтри','Фильтры','Filters','מסננים'],
 groups:['Групування','Группировка','Group','קיבוץ'],sort:['Сортування','Сортировка','Sort','מיון'],
 columns:['Колонки','Столбцы','Columns','עמודות'],fields:['Власні поля','Свои поля','Custom fields','שדות מותאמים'],
 style:['Вигляд','Вид','Appearance','מראה'],views:['Подання','Представления','Views','תצוגות'],
 save:['Зберегти','Сохранить','Save','שמירה'],cancel:['Скасувати','Отмена','Cancel','ביטול'],edit:['Змінити','Изменить','Edit','עריכה'],
 copy:['Створити копію','Создать копию','Duplicate','שכפול'],archive:['В архів','В архив','Archive','לארכיון'],
 restore:['Відновити','Восстановить','Restore','שחזור'],remove:['Прибрати','Убрать','Remove','הסרה'],
 moveUp:['Перемістити вище','Переместить выше','Move up','הזזה למעלה'],moveDown:['Перемістити нижче','Переместить ниже','Move down','הזזה למטה'],
 reset:['Скинути','Сбросить','Reset','איפוס'],add:['Додати','Добавить','Add','הוספה'],name:['Назва','Название','Name','שם'],
 noResults:['Немає завдань','Нет задач','No tasks','אין משימות'],startTimer:['Запустити таймер','Запустить таймер','Start timer','התחלת טיימר'],
 stopTimer:['Зупинити таймер','Остановить таймер','Stop timer','עצירת טיימר'],time:['Облік часу','Учёт времени','Time tracking','מעקב זמן'],
 visible:['Видимість','Видимость','Visibility','נראות'],layout:['Формат','Формат','Layout','פריסה'],
} as const
export const word=(key:string)=>{
  if(Object.hasOwn(names,key))return names[key as keyof typeof names][{uk:0,ru:1,en:2,he:3}[currentLocale()]]
  if(Object.hasOwn(roomNames,key))return ui(roomNames[key as keyof typeof roomNames])
  return key
}
export const num=(v:number,n=2)=>v.toLocaleString(localeFormat(),{maximumFractionDigits:n})
export const columns=(fields:Field[])=>[...builtins,...fields.map(f=>custom(f.id))]
export const grouping=(fields:Field[])=>[...groups,...fields.filter(f=>['choice','check'].includes(f.kind)).map(f=>custom(f.id))]
export const numeric=(key:string,fields:Field[])=>['estimate','tracked','points','percent','blockers'].includes(key)||
  fields.some(f=>f.id===customId(key)&&['number','money'].includes(f.kind))
export const dateKey=(key:string,fields:Field[])=>['start','due','created','updated'].includes(key)||fields.some(f=>f.id===customId(key)&&f.kind==='date')
export const fieldTitle=(key:string,fields:Field[])=>fields.find(f=>f.id===customId(key))?.name??(key.startsWith('f:')?word('empty'):word(key))
export function choices(key:string,plan:Plan,fields:Field[],items:Task[]):Array<[string,string]>{
  const named=(v:string)=>v==='@owner'?ui('Власник'):v
  if(key==='status')return Object.entries(planStatus).map(([id,label])=>[id,ui(label)])
  if(key==='tier')return (['routine','standard','complex'] as const).map(k=>[k,astra(k)])
  if(key==='priority')return priorities.map(v=>[v,word(v)])
  if(key==='dueGroup')return ['late','today','soon','later','done'].map(k=>[k,word(k)])
  if(key==='owner')return plan.recipients.map(x=>[x.id,named(x.name)])
  if(key==='node')return plan.nodes.map(x=>[x.id,x.title])
  if(key==='sprint')return plan.sprints.map(x=>[x.id,x.title])
  if(key==='goal')return plan.goals.map(x=>[x.id,x.title])
  if(key==='parent')return Array.from(new Map(items.flatMap(t=>t.related.map(r=>[r.id,r.title] as [string,string]))))
  if(key==='tags')return Array.from(new Set(items.flatMap(t=>t.tags))).map(t=>[t,t])
  const field=fields.find(f=>f.id===customId(key))
  if(field?.kind==='check')return ['true','false'].map(x=>[x,word(x)])
  if(field?.kind==='choice')return field.choices.map(c=>[c,c])
  return []
}
export function labels(plan:Plan,fields:Field[],tasks:Task[],locale=localeFormat()){
  const maps=new Map<string,Map<string,string>>()
  return (key:string,raw:Value):string=>{
    const val=String(raw)
    if(val==='')return word('empty')
    if(dateKey(key,fields))return realDay(val)?dateText(val):val
    if(typeof raw==='number')return new Intl.NumberFormat(locale,{maximumFractionDigits:2}).format(raw)+(key==='percent'?'%':fields.find(f=>f.id===customId(key))?.unit?' '+fields.find(f=>f.id===customId(key))!.unit:'')
    if(!maps.has(key))maps.set(key,new Map(choices(key,plan,fields,tasks)))
    return maps.get(key)?.get(val)??(['parent','owner','goal','node','sprint'].includes(key)?word('empty'):val)
  }
}
