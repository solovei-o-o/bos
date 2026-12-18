import {words,type Language} from './journey.ts'
import {businessIn} from './assistant.ts'
import type {Page} from './team-navigation.ts'
import {requestedTool,visibleTool} from './orbit-tools.ts'

export const widgets=['garage','leads','adu','team','plan','stats','week','deadlines','department','calendar','work'] as const
export type Widget=typeof widgets[number]
export type Layout={work?:string;available:Widget[];visible:Widget[];default:Widget[]}
export type LayoutChange={op:'pin'|'hide'|'reset';widget?:Widget}
export function widgetName(key:Widget,lang:Language){
  const w=words(lang)
  return ({
    garage:w('Виїзди Garage','Выезды Garage','Garage visits','ביקורי Garage'),
    leads:w('Ліди Garage','Лиды Garage','Garage leads','פניות Garage'),
    adu:w('Ліди партнерів','Лиды партнёров','Partner inquiries','פניות שותפים'),
    team:w('Виконання командою','Выполнение командой','Team progress','התקדמות הצוות'),
    plan:w('План дня','План дня','Daily plan','תוכנית יומית'),
    stats:w('Мої показники','Мои показатели','My numbers','המדדים שלי'),
    week:w('План тижня','План недели','Weekly plan','תוכנית שבועית'),
    deadlines:w('Дедлайни','Сроки','Deadlines','מועדי סיום'),
    department:w('Мій відділ','Мой отдел','My department','המחלקה שלי'),
    work:w('Мій дашборд задач','Мой дашборд задач','My task dashboard','לוח המשימות שלי'),
    calendar:w('Зустрічі','Встречи','Meetings','פגישות'),
  })[key]
}
export function layoutRequest(text:string):LayoutChange|undefined{
  if(text.length>140||!/(?:дашборд|головн|главн|dashboard|home page|לוח בקרה|לוח הבקרה|דף הבית)/iu.test(text))return
  if(/^(?:поверни стандартн|віднови|сбрось|восстанови|reset |restore |אפס )/iu.test(text))return {op:'reset'}
  const op=/^(?:прибери|сховай|забери|скрой|убери|remove |hide |unpin |הסר |הסתר )/iu.test(text)?'hide' as const:
    /^(?:додай|закріпи|постав|закрепи|добавь|прикріпи|add |pin |הוסף |הצמד )/iu.test(text)?'pin' as const:undefined
  if(!op)return
  const names:[Widget,RegExp][]=[
    ['work',/дашборд (?:задач|завдан|план)|планер|task dashboard|planner|לוח משימות/iu],
    ['adu',/\badu\b|аду/iu],['leads',/ліди|ліда|лиды|лида|лид[оі]в|лідів|заяв|\bleads?\b|פניות|לידים/iu],
    ['garage',/garage|гараж|виїзд|выезд|visits?|ביקור/iu],['team',/команд|контроль|team|צוות/iu],
    ['week',/тиж|недел|week|שבוע/iu],['plan',/план|день|daily|plan|יום/iu],
    ['stats',/показник|статист|показател|числа|stats|numbers|מדדים/iu],['deadlines',/дедлайн|строк|срок|deadline|מועדי/iu],
    ['department',/відділ|отдел|department|מחלקה/iu],['calendar',/зустріч|встреч|календар|meeting|calendar|פגישות|יומן/iu],
  ]
  const widget=names.find(([,regex])=>regex.test(text))?.[0]
  if(widget)return {op,widget}
}
export function applyLayout(current:Layout,c:LayoutChange){
  if(c.op==='reset')return current.default
  const id=c.widget
  if(!id||!current.available.includes(id))return
  const rest=current.visible.filter(k=>k!==id)
  return c.op==='pin'?[id,...rest]:rest
}

// Only URLs from the workspace's role-filtered page catalogue are valid.
// The output is a draft editor. No outbound delivery, purchase or release.
export function createLinks(pages:Page[],mail:boolean){
  const actions:Array<{id:string;name:string;hint:string;href:string}>=[]
  const add=(id:string,name:string,option:string)=>{
    const p=pages.find(p=>p.id===id)
    if(p)actions.push({id,name,hint:p.name,href:p.href+'&'+option})
  }
  add('plan','Нове завдання','create=task')
  add('calendar','Нова зустріч','create=meeting')
  add('finance','Новий запит','create=expense')
  if(pages.some(p=>p.id==='leads'&&p.panel==='admin'))add('leads','Нова заявка','create=lead')
  else if(pages.some(p=>p.id==='intake'))add('intake','Передати заявку','create=lead')
  add('campaigns','Нова кампанія','createCampaign=1')
  if(mail)add('mail','Написати листа','create=email')
  return actions
}
export {createRequest} from './prepared.ts'
const consultations=/doorway|консультац|consultations?|ייעוץ/iu
const visitorChat=/(?:garage|гараж|сайт|website|відвідувач|посетител|אתר).*(?:чат|chat|inbox|צ[׳'’]?אט)|(?:чат|chat|inbox|צ[׳'’]?אט).*(?:garage|гараж|сайт|website|відвідувач|посетител|אתר)/iu
const teamChat=/(?:команд|відділ|сотрудник|отдел|колег|коллег|team|staff|department|צוות|מחלקה)/iu
export function studioRequest(text:string){
  if(openNow(text)&&(consultations.test(text)||visitorChat.test(text)))return
  if(text.length>900||/^(?:завдання|задача|додай завдання|створи задачу|создай задачу|create a task|משימה)/iu.test(text))return
  if(!/(?:воронк|ленд[а-яії]*|лендінг|лендинг|(?:форм[уияіы]|форм[єеа]) (?:на|для|в)|фанел|сайт|funnel|landing page|website|\b(?:web |lead |contact |new )?form\b|משפך|דף נחיתה|טופס באתר)/iu.test(text))return
  if(!/(?:нов[аіыуую]|хочу|згенер|розроб|зроби|созда|створ|сделай|відкрий|открой|зміни|измени|редагуй|відредагуй|заміни|додай|прибери|онови|обнови|перероб|студі|студи|new |build |generate |create |edit |modify |change |update |design |studio|open |צור|חדש|בנה|שנה|עדכן|פתח)/iu.test(text))return
  return {business:businessIn(text)}
}
export const openNow=(text:string)=>/^(?:відкрий|открой|перейди|увійди|open |go to |take me to |פתח |עבור )/iu.test(text)
export function namedPage(text:string,pages:Page[]){
  if(!openNow(text)||text.length>125)return
  const name=text.toLowerCase().replace(/^(?:відкрий|открой|перейди(?: до| в| у)?|увійди|open|go to|take me to|פתח|עבור)\s+/iu,'')
    .replace(/^(?:мені |мне |the |my |את )/iu,'').trim()
  const exact=pages.find(p=>p.name.toLowerCase()===name||p.id.toLowerCase()===name)
  if(exact)return exact
  const shortcuts:[string,RegExp][]=[
    ['overview',/^(?:головн|главн|дашборд|dashboard|home|דף הבית)/iu],
    ['plan',/^(?:план|задач|завдан|tasks|planner|משימות)/iu],['calendar',/календар|calendar|יומן/iu],
    ['consultations',consultations],
    [teamChat.test(name)?'chat':'visitors',visitorChat],
    ['profile',/проф[іи]л|profile|פרופיל/iu],['chat',/чат|chat|messenger|месенджер|мессенджер|צ[׳’'״]?אט/iu],
    ['finance',/фінанс|финанс|financ|витрат|расход|expenses|כספים/iu],
    ['core-budget',/бюджет|budget|תקציב/iu],['library',/ворон|бібліотек|библиотек|funnel|library|משפך/iu],
    ['core-materials',/креатив|creative|קריאייטיב/iu],['core-publishing',/сайт|домени|домены|domains?|sites?|דומיין/iu],
    ['core-audit',/історі|истори|audit|היסטורי/iu],['numbers',/номери|номера|numbers|телефоні|телефони|מספרים/iu],
    ['staff',/команд|team|צוות/iu],['core-inbox',/вхідні|входящие|inbox|דואר נכנס/iu],
  ]
  const key=shortcuts.find(([,regex])=>regex.test(name))?.[0]
  return key?pages.find(p=>p.id===key):visibleTool(requestedTool(name),pages)
}
