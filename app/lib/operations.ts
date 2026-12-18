import type {Provider} from './connected-agents.ts'
import {words,type Language} from './journey.ts'
import {topicFor} from './assistant.ts'

export const resources=['tasks','team','intake','visits','finance','agenda','model'] as const
export const choices=['order','risks','trend','contact','funnel','handoff','reconcile','approval','free','conflicts','answer','sources'] as const
export type Resource=typeof resources[number]
export type Choice=typeof choices[number]
export type Phase='choice'|'assigned'|'built'|'paused'|'review'|'changed'|'result'|'rated'
export type Figure={label:string;value:number}
export type Reading={
  figures:Figure[];lines:string[];choices:Choice[];link?:string
  conclusion:string;checks:string[];chart?:Figure[];draft?:{id:string;revision:number}
  provider?:Provider;waiting?:boolean
}
export type Marker={phase:Phase;at:string}
export type Summary={id:string;revision:number;phase:Phase;updated:string;rating?:number;title?:string}
export type Operation=Summary&{
  prompt:string;source:Resource;business?:'garage'|'adu';lang:Language
  choice?:Choice;trail:Marker[];view:Reading;current:boolean;comment?:string
  proof?:string;approved?:string;brief?:string;turn?:string;machine?:string
}
export type Overview={rows:Summary[];more:boolean;available:Resource[];count:number;rated:number;average:number|null}

export function opTopic(prompt:string):Resource|undefined{
  const intent=topicFor(prompt)
  if(/(?:нов[ау]\s+ворон|воронк|ленд[іи]|landing page|funnel|משפך)/iu.test(prompt))return 'intake'
  if(intent==='leads'||intent==='calls'||intent==='ads')return 'intake'
  if(intent==='sales')return 'visits'
  if(intent==='delivery')return 'team'
  if(intent==='invoices'||/звір|оплат|фінанс|рахунк|сверк|финанс|approvals?|finance|invoices?|חשבוני/iu.test(prompt))return 'finance'
  if(/(?:календар|зустріч|встреч|вільн\p{L}+\s+час|schedule|calendar|meetings?|free time|יומן|פגיש)/iu.test(prompt))return 'agenda'
  if(/(?:завдан|задач|план|дедлайн|пріоритет|фокус|tasks?|sprint|deadline|priorit|משימ|תכנון)/iu.test(prompt))return 'tasks'
}
export function opText(lang:Language){
  const t=words(lang)
  return {
    tasks:t('Мої задачі','Мои задачи','My tasks','המשימות שלי'),
    team:t('Команда','Команда','Team','צוות'),
    intake:t('Ліди','Лиды','Leads','לידים'),
    visits:t('Виїзди Garage','Выезды Garage','Garage visits','ביקורי Garage'),
    finance:t('Фінансові запити','Финансовые запросы','Finance requests','בקשות כספיות'),
    agenda:t('Зустрічі','Встречи','Meetings','פגישות'),
    model:t('Відповідь агента','Ответ агента','Agent response','תשובת הסוכן'),
    order:t('Визначити черговість','Определить порядок','Prioritize work','קביעת סדר עדיפויות'),
    risks:t('Знайти ризики для строків','Найти риски сроков','Find deadline risks','איתור סיכונים למועדים'),
    trend:t('Порівняти динаміку','Сравнить динамику','Compare periods','השוואת תקופות'),
    contact:t('Розібрати статуси','Разобрать статусы','Review statuses','סקירת סטטוסים'),
    funnel:t('Зібрати чернетку воронки','Собрать черновик воронки','Build a funnel draft','בניית טיוטת משפך'),
    handoff:t('Перевірити передачу майстрам','Проверить передачу мастерам','Check dispatch gaps','בדיקת השיבוץ לטכנאים'),
    reconcile:t('Знайти незвірені запити','Найти несверенные запросы','Find unreconciled requests','איתור בקשות שלא הותאמו'),
    approval:t('Переглянути чергу погоджень','Проверить очередь согласований','Check approval queue','בדיקת תור אישורים'),
    free:t('Знайти вікно для фокусу','Найти окно для фокуса','Find a focus block','איתור זמן לריכוז'),
    conflicts:t('Знайти перетини','Найти пересечения','Find conflicts','איתור חפיפות'),
    answer:t('Перевірити відповідь','Проверить ответ','Review response','בדיקת התשובה'),
    sources:t('Зібрати посилання для перевірки','Собрать ссылки для проверки','Collect citations for review','איסוף קישורים לבדיקה'),
    choice:t('Обери дію','Выбери действие','Choose an action','בחירת פעולה'),
    assigned:t('В роботі','В работе','Working','בעבודה'),
    paused:t('На паузі','На паузе','Paused','מושהה'),
    built:t('Результат зібрано','Результат собран','Result prepared','התוצאה מוכנה'),
    changed:t('Потрібне оновлення','Нужно обновление','Update required','נדרש עדכון'),
    review:t('Твоя перевірка','Твоя проверка','Your review','הבדיקה שלך'),
    result:t('Результат прийнято','Результат принят','Accepted','התוצאה אושרה'),
    rated:t('Оцінено','Оценено','Rated','דורג'),
  }
}
