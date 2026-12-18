// An intent is a fixed catalogue key, never a URL or a selector from a user.
// A client resolves it only against the current member's own navigation list.
export const tools={
  mail:['mail'],wallets:['wallets'],directory:['directory'],staff:['staff'],
  exchanges:['core-handoffs'],traffic:['traffic'],campaigns:['campaigns'],insights:['insights'],
  leads:['leads','adLeads','deskLeads','jobs'],calls:['calls'],review:['review'],
  callbacks:['callbacks'],callQueue:['deskLeads','leads'],callPlan:['salesPlan'],adIntake:['adLeads'],
  jobs:['jobs'],projects:['projects'],partners:['partners'],sources:['sources'],services:['tools'],
  goals:['core-goals'],docs:['resources','core-node-work'],integrations:['integrations'],
  clickup:['plan'],accounts:['profile'],calendarSetup:['calendar'],
} as const
export type Tool=keyof typeof tools
const phrases:[Tool,RegExp][]=[
  ['accounts',/(?:прив[’'ʼ]?яз|привяз|зв[’'ʼ]?язати|підключ|подключ)[\p{L}]* (?:мій |свій |мой |свой )?(?:google|chatgpt|гугл|акаунт|аккаунт)|(?:link|connect) (?:my |a )?(?:google|chatgpt|account)|קישור חשבון|(?:לחבר|לקשר|מקשר[\p{L}]*) (?:את )?(?:גוגל|google|chatgpt)/iu],
  ['directory',/аліас|алиас|псевдонім|google admin|google workspace|כינוי|alias/iu],
  ['mail',/пошт|почт|написа(?:ть|ти) лист|листа|письм|gmail|e?mail\b|דואר|מייל/iu],
  ['wallets',/гаман|кошел|trc-?20|usdt|wallet|ארנק/iu],
  ['exchanges',/звернен|обращени|доручен|поручен|exchanges?|передач.{0,5}dot|פניות/iu],
  ['goals',/(?:^|\s)ціл[іяь]|(?:^|\s)цел[иь]|\bgoals?\b|יעדים/iu],
  ['clickup',/click\s?up|клік[ау]п|клик[ау]п/iu],
  ['traffic',/трекер|трекінг|трекинг|tracker|постбек|postback|מעקב תנועה/iu],
  ['campaigns',/кампан[иі]|campaign|קמפיי/iu],
  ['insights',/траф[иі]к|traffic|insights|תנועה/iu],
  ['callbacks',/передзвон|передзв[іо]н|перезвон|повторн[\p{L}]* (?:дзв|звон)|\bcall[ -]?backs?\b|שיחות (?:ה)?חוזרות/iu],
  ['callPlan',/план (?:дзв|звон)|\bcall plan\b|תוכנית שיחות/iu],
  ['callQueue',/черга дзв|очередь звон|\bcall queue\b|תור השיחות/iu],
  ['jobs',/виїзн|выездн|наряд[\p{L}]* на робот|\b(?:work orders?|(?:field |on.site )?jobs?)\b|עבודות שטח|הזמנות עבודה/iu],
  ['adIntake',/заявк[\p{L}]* (?:з|із|с|из) реклам|рекламн[\p{L}]* заявк|\bad leads?\b|לידים מפרסום/iu],
  ['sources',/джерел|источник|\b(?:lead )?sources?\b|מקורות/iu],
  ['services',/технічн[\p{L}]* сервіс|техническ[\p{L}]* сервис|technical (?:tools|services)|שירותים טכניים/iu],
  ['leads',/заявк|заявок|(?:^|\s)л[иі]д(?:и|а|ы|ів|ов)?(?:$|\s|[?!.])|\bcrm\b|\bleads?\b|לידים/iu],
  ['calls',/дзв[іо]н|звон|calls?|שיחות טלפון/iu],
  ['review',/на перевір[кц]|на проверк|прийманн|при[её]мк|review queue|לבדיקה/iu],
  ['docs',/документ|ресурс|харті|харти|стандарт|documents?|resources?|charter|standards?|מסמכים|תקנים/iu],
  ['integrations',/інтеграц|интеграц|integrations?|אינטגרציות/iu],
  ['partners',/партнер|партнёр|\bpartners?\b|שותפים/iu],
  ['projects',/про[єе]кт|\bprojects?\b|פרויקטים/iu],
  ['staff',/співробітник|сотрудник|staff|employee|עובדים/iu],
]
export function requestedTool(text:string):Tool|undefined{
  return phrases.find(([,pattern])=>pattern.test(text))?.[0]
}
export function visibleTool<T extends {id:string;panel?:string}>(name:Tool|undefined,pages:readonly T[]){
  if(!name||!Object.hasOwn(tools,name))return
  for(const key of tools[name]){
    const page=pages.find(item=>item.id===key&&(name!=='callQueue'||item.panel==='manager'))
    if(page)return page
  }
}
