import {businessIn} from './assistant.ts'
import type {GuidedTask} from './guide.ts'

export type PilotJob='manual'|'leads'|'sales'|'calls'|'ads'|'invoices'|'delivery'|'studio'|'calendar'|'library'
export function requestedPilot(value:string){
  const s=value.trim().replace(/[!?….,]+$/u,'').trim()
  if(/^(?:призупини|зупини|стоп|вимкни|выключи|приостанови|останови|pause|stop|disable|הפסק|עצור) (?:автоп[иі]лот|autopilot|(?:את )?(?:ה)?טייס (?:ה)?אוטומטי)$/iu.test(s))return 'pause'
  if(/^(?:(?:покажи|продовжити|ввімкни|увімкни|почни|включи|запусти|продовж|продолжи|start|open|enable|resume|run|הפעל|הצג|חדש) (?:мій |my |the |את )?)?(?:автоп[иі]лот|autopilot|(?:ה)?טייס (?:ה)?אוטומטי)$/iu.test(s))return 'open'
}
// A title can select a permitted read or reversible draft. It cannot supply
// an executable instruction, privileged selector, destination or recipient.
export function jobFor(job:Pick<GuidedTask,'title'|'step'|'protected'>){
  const text=[job.title,job.step||''].join(' ').trim()
  const guarded=!!job.protected||/https?:|(?:сплат|оплат|опубліку|опубли|заплат|відправ|надішл|надісла|отправ|погодити|затверд|видал|удал|зателефон|подзвон|позвон|розішл)|(?:\b(?:release|publish|deploy|delete|approve|transfer|send|pay|purchase|invite|refund|email the client|call the lead)\b)|(?:שלח|תשלום|אשר|פרסם|מחק)/iu.test(text)
  const business=businessIn(text)
  const market=business??'garage'
  const choose=(kind:PilotJob)=>({kind,business:market,explicit:!!business})
  if(guarded)return choose('manual')
  if(/воронк|фанел|фунел|ленд[а-яії]*|ф[оа]рм[уаыіи] (?:на|для)|сайт|landing|funnel|website|web form|משפך|דף נחיתה/iu.test(text)){
    if(/створ|збер[иу]|зроб|зібрат|онов|адапт|розроб|побуд|згенер|дода|змін|підгот|підправ|переділ|собра|созда|сдела|измен|добав|подгот|обнов|\b(?:create|draft|make|build|develop|prepare|edit|change|adapt|design|update)\b|בניית|לבנות|יציר|צור|עדכ/iu.test(text))return choose('studio')
    return choose('library')
  }
  if(/передзвон|перезвон|\bcallback|לחזור ל/iu.test(text))return choose('calls')
  if(/простроч|просроч|блок(?!чейн)|статус.*(?:задач|завдан)|командн.*план|overdue|team progress|blocker|חסימות|מעקב/iu.test(text))return choose('delivery')
  if(/(?:^|[^\p{L}])л[іи]д|заяв(?:к|ок)|\bleads?\b|פניות|לידים/iu.test(text))return choose('leads')
  if(/виїзд|выезд|visit|бронюван|майст|мастер|бронирован|продажі garage|ביקור/iu.test(text))return choose('sales')
  if(/звір.*плат|оплат[аиу]|витрат|бюджет|фінанс|платеж|расход|invoice|budget|reconcil|payment|הוצאות|תקציב/iu.test(text))return choose('invoices')
  if(/meta|креатив|реклам|кампані|кампани|campaign|traffic|траф[іи]к|крео|ads\b|קמפיין/iu.test(text))return choose('ads')
  if(/календар|зустріч|встреч|meeting|calendar|פגישה|יומן/iu.test(text))return choose('calendar')
  return choose('manual')
}
