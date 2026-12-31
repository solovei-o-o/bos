// UI destinations, never selectors, URLs or free-form automation from chat.
// Support explicit "show me" questions independently of the response language.
import {requestedTool,type Tool} from './orbit-tools.ts'
export const stops=['tools','tour','overview','next','plan','calendar','finance','chat','talk','profile','tree','arena'] as const
export type Stop=typeof stops[number]
export const stopHint={
  tools:'orDeskHint',tour:'orHome',overview:'orDayHint',next:'orTaskHint',plan:'orPlanHint',calendar:'orCalendarHint',
  finance:'orFinanceHint',chat:'orTeamHint',talk:'orThreadHint',profile:'orProfileHint',tree:'orTreeHint',arena:'orArenaHint',
} as const satisfies Record<Stop,string>

const request=/^(?:покажи|покажеш|покажешь|подскажи|підкажи|проведи|відкрий|открой|де|где|як|как|show|walk me|take me|open|where|how|הכרות|הצג|הראה|הראי|איך|איפה|פתח)(?:[\s,]|$)/iu
const please=/^(?:будь ласка|пожалуйста|please|בבקשה)[, ]+/iu
const places:[Stop,RegExp][]=[
  ['tour',/прост[іо]р|пространств|екскурс|экскурс|як тут (?:у|в)се працює|как тут вс[её] работает|\btour\b|\baround\b|היכר|סיור|סביבת העבודה/iu],
  ['next',/наступн|следующ|далі|дальше|перший крок|первый шаг|мій крок|що (?:саме )?(?:мені )?(?:(?:треба|потрібно|варто) )?з?робити|что (?:именно )?(?:мне )?(?:(?:надо|нужно|стоит) )?с?делать|what (?:i (?:need|have) |i should )?(?:to )?do|\bnext\b|הבא|עכשיו/iu],
  ['finance',/фінанс|финанс|витрат|расход|запит|запрос|expense|financ|payment request|הוצא|כספי|תקציב/iu],
  ['profile',/профіл|профил|акаунт|аккаунт|profile|account|פרופיל|חשבון/iu],
  ['tree',/гілк|ветк|здібно|способност|навич|навык|skills?|powers?|здібн|מיומנו|יכולו/iu],
  ['arena',/арен|змаган|соревн|arena|ranking|זירה|תחרות/iu],
  ['chat',/повідомлен|сообщени|messages?|הודעות/iu],
  ['overview',/дашборд|мій день|мой день|план на (?:сьогодні|сегодня|день)|dashboard|my day|(?:daily|today['’]s) plan|לוח בקרה|היום שלי/iu],
  ['plan',/завдан|задач|(?:^| )план(?:ер|увальник|ировщик)?(?:$|[ аіу?])|task|\bplan(?:ner)?\b|משימ/iu],
]
// A name is user-chosen text. Strip it literally only as a form of address.
// This applies to navigation only, never to delegated work or mutations.
function question(raw:string,name:string){
  let text=raw.trim().toLowerCase().replace(/\s+/gu,' ').replace(/[?!.…]+$/gu,'')
  text=text.replace(/^(?:привіт|привет|hello|hi|שלום)[!, ]+/iu,'').replace(please,'')
  const pilot=name.trim().toLowerCase().replace(/\s+/gu,' ')
  if(pilot&&text.startsWith(pilot)&&/^[\s,!:]/u.test(text.slice(pilot.length)))text=text.slice(pilot.length).replace(/^[\s,!:]+/u,'')
  else if(pilot==='nori')text=text.replace(/^нор[іи][\s,!:]+/iu,'')
  return text.replace(please,'')
    .replace(/^(?:можеш|можете|можешь) (?:мені |мне )?показа(?:ти|ть)[, ]+/iu,'покажи ')
    .replace(/^(?:could|would|can) you (?:please )?/iu,'')
    .replace(/^(?:אפשר|תוכל|תוכלי) להראות /u,'הראה ')
}

type PositionRequest={spot:Stop;tool?:Tool}
export function navigationRequest(raw:string,pilot=''):PositionRequest|undefined{
  if(raw.length>180)return
  const text=question(raw,pilot)
  if(!request.test(text)||text.length>130)return
  // "How do I assess my leads?" needs an explanation. Only route a how
  // question when there is a concrete operation to demonstrate on screen.
  if(/^(?:як|как|how|איך)(?:\s|,)/iu.test(text)&&
    !/(?:створ|созда|подат|написа|надісла|відправ|отправ|оформ|интегр|інтегр|налашту|настро|вказат|обрат|додат|добав|знайт|найт|відкри|откры|зайти|підключ|подключ|синхрон|під[’'ʼ]?єдна|привяз|прив[’'ʼ]?яз|перейти|потрапи|відстеж|отслеж|\b(?:create|open|submit|request|send|add|write|find|access|link|connect|track|book|schedule|sync|configure|set up)\b|יוצר|מגיש|פותח|מוצא|מצא|כותב|מוסי|שולח|מקשר|ליצור|לפתוח|לשלוח|להוסיף|מתחבר|לחבר|לקשר)/iu.test(text))return
  // An existing progress command should still open the personal shortlist.
  if(/^(?:покажи мої завдання|show (?:my )?tasks)$/iu.test(text))return
  // Specific distinctions take precedence over ambiguous words. A request
  // for an expense may mention leads or a USDT amount. A chat thread is
  // separate from a skill branch even when the same word describes both.
  if(/(?:запит|запрос|заявк|погоджен|согласован|request|בקשה)/iu.test(text)&&
    /витрат|расход|фінанс|финанс|оплат|виплат|выплат|usdt|expense|payment|הוצא|תקציב/iu.test(text))
    return {spot:'finance'}
  if(/календар|\bcalendar\b|icloud|יומן/iu.test(text)&&
    /підключ|подключ|синхрон|під[’'ʼ]?єдна|прив[’'ʼ]?яз|налашту|настро|інтегр|интегр|підписк|подписк|\b(?:sync|connect|link|configure|set up|subscribe)\b|לחבר|לקשר|מתחבר|מקשר|סנכר/iu.test(text))
    return {spot:'tools',tool:'calendarSetup'}
  if(/календар|зустріч|(?:^| )міт(?:инг[\p{L}]*|и|у)?(?:$|\s)|встреч|митинг|\b(?:google meet|meeting|calendar)\b|יומן|פגיש/iu.test(text))
    return {spot:'calendar'}
  if(/копілот|копилот|copilot|עוזר/iu.test(text)&&!/навич|навык|здібн|способност|skills?|powers?|מיומנו|יכולו/iu.test(text))
    return {spot:'talk'}
  if(/чат|\bchat\b|צ[׳']?אט/iu.test(text))return {spot:'chat'}
  const tool=requestedTool(text)
  if(tool)return {spot:'tools',tool}
  const spot=places.find(([,test])=>test.test(text))?.[0]
  if(spot)return {spot}
}
