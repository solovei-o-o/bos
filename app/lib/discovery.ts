// Local retrieval. All candidates come from the signed-in seat. This module
// never calls a model, interprets a URL, chooses a permission or sends a query.
const vocabulary:Record<string,string>={
  task:'task tasks todo todos assignment assignments справи справу дела jobs завдан* задач* таск* доручен* туду משימ* מטל*',
  plan:'plan plans planner planning план планув* планир* планер* спринт* sprint תכנון תוכנית',
  dashboard:'dashboard dashboards stats statistics metrics report reports charts figures results performance показник* аналітик* статистик* дашбор* дешбор* дашик* звіт* отчет* отчёт* метрик* аналіт* аналитик* результат* נתונים דשבורד* דוח* דוחות מדד*',
  app:'apps app application applications programs застосун* застосув* апп* апк* додаток додатк* приложен* יישו* אפליקצי*',
  connector:'connector connectors connect connections connection integration integrations setup settings configure link pairing install attach enable підключ* підєд* зєдн* приєдна* налашту* внести інстал* інтеграці* звяза* привяз* конектор* коннектор* подключ* присоед* настрой* настро* интеграц* לחבר חיבור* מחבר* הגדר* התקנ*',
  new:'new fresh нови* нова нову новий новые новый новая створ* зробити создать создать* create add start додат* добав* חדש* יציר*',
  mcp:'mcp мсп мср мцп емсі*',
  agent:'agent agents агент* асистент* ассистент* assistant assistants סוכנ* סוכן',
  openclaw:'openclaw опенкло* опенкла*',
  qwencode:'qwen qwencode квен* куен* квін*',
  hermes:'hermes гермес* хермес* הרמס',
  codex:'codex кодекс* кодэкс* קודקס',
  thread:'thread threads conversation conversations dialog dialogue тред* гілк* гілц* ветк* вітка* розмов* бесед* діалог* диалог* שיח* שרשור*',
  chat:'chat chats messenger message messages чат* месендж* сообщен* повідомлен* переписк* написать написати текстувати message הודע* צאט',
  team:'team people person staff teammates colleagues member members directory команд* колег* коллег* учасник* участник* сотрудник* employee employees user users користувач* співробіт* працівник* люди людин* челове* командами teammates צוות אנשי עמית* חבר*',
  invite:'invite invitations invitation запроси* інвайт* приглас* запрош* приглаш* הזמנ* להזמין',
  permission:'permissions permission rights permission доступ* прав права правами дозвол* разрешен* הרשאות',
  channel:'channel channels канал* ערוצ*',
  self:'me my mine myself мені мене я своє свої* своей мій моя мої* мого моє* моїх мне меня мой мои моих моё assignedtome призначені назначенные assigned שלי עבורי לי',
  context:'this here current same тут здесь цей цьому цим цієї цій цю ця текущ* поточн* этом этой этом эта сюда цей here כאן הזה הזאת הנוכח*',
  urgent:'urgent priority asap термінов* негайн* пріоритетн* срочн* приоритетн* דחופ* דחוף',
  overdue:'overdue late pastdue expired простроч* протермін* просроч* запізн* прострочен* горить горит запізнил* באיחור שנדחו',
  due:'due deadline deadlines термін строк срок дедлайн* מועד תאריך',
  today:'today сьогодн* нині сьодні сегодн* сегодня היום להיום',
  tomorrow:'tomorrow завтра завтрашн* מחר למחר',
  yesterday:'yesterday учора вчора вчорашн* вчера אתמול',
  week:'week тиж* недел* שבוע השבוע',
  planned:'planned todo backlog заплан* урахован* запланир* плані плане מתוכנ*',
  blocked:'blocked blocker blockers stuck blockedby заблок* блоку* блокер* блокир* зависл* перешкод* припинен* застряг* зупинен* חסומ* חסום תקוע*',
  active:'active doing inprogress активн* працюю триває роботі работе викону* выполнении בתהליך',
  unread:'unread непрочит* непрочтен* непрочтён* שלאקראתי נקראו',
  queue:'queue queued pending черг* черз* очеред* очікую* чекає* ждет* ждёт* בתור תור',
  review:'review approvals approve reviewable погодити погоджен* затвер* схвали* перевірити перевірк* проверк* проверить ревю узгод* одобри* подтвержден* согласов* לבדוק לאישור בדיקה',
  answered:'answered answer answers replies reply відповіді відповідей відповідь відповів відповіла ответ ответил ответила ответы ответов responded תשוב*',
  applied:'applied застосован* застосувати применен* применён* יושמו',
  dot:'dot дот דוט помічник* помощник* міньйон* миньон* copilot',
  activity:'activity events event робив робила робили роблять займався займалася працював працювала працювали працюють зробив зробила делал делали делала работал работали worked happened journal replay log history action actions діями поді* подія активніст* активність активност* журнал* лог логи історі* повтор* событ* истори* логуван* відбув* происход* сталося עשה אירוע* פעילות',
  alerts:'alert alerts notify notification notifications сповіщ* сповіст* уведомлен* уведомить התראות התראה',
  presence:'presence available online онлайн доступний вільний',
  rewards:'mission missions rewards reward badges badge medal medals відзнак* нагород* значок значки медал* місія місії місій наград* миссия миссии ачивк* ачівк* פרסים אותות מדליות',
  progress:'xp progress leveling level levels achievements рівень рівні досвід досягнення прогрес* прокачк* навичк* опыт уровен* уровень уровни достижен* רמות רמה הישג*',
  appearance:'appearance effects sound sounds volume audio motion animation animations вигляд гучність звуки звук звуків озвучк* анімац* ефекти оформлен* громкость звуков анимац* эффекты צליל* שמע עוצמ*',
  openwork:'openwork незавершен* невиконан* невыполнен*',
  conversion:'conversion conversions cvr конверсі* конверси* המרה המרות',
  hour:'hour hours год годин* ч час часа часов годину שעה שעות בשעה',
  minute:'min mins minutes минут* хв хвилин* דקות',
  day:'day days доба добу день дня дні днів доби יממה יום',
  traffic:'traffic advertising ads trafficstats реклама реклам* трафік* трафик* кампані* кампани* campaigns campaign баїнг* תנועה קמפיינ* קמפיי* פרסום',
  tracker:'tracker tracking трекер* трекін* трекин* מעקב',
  leads:'lead leads crm лід ліди лідів ліда лідам лідах лид лиды лидов лідоген* лидоген* заявк* заявок звернен* звертан* לידים ליד פניות',
  callback:'callback callbacks callme передзв* перезв* колбек* колбэк* зателефо* לחזור',
  visit:'visit visits clicks переход* візит* відвіду* посещен* клік* клики кликов ביקורים',
  confirmed:'confirmed confirmations підтверд* підтвердж* подтвержд* конфірм* апрув* אושרו',
  valid:'valid валідн* валидн* תקינות',
  sold:'sold sales sale продан* продаж* угод* сделки מכירות נמכרו',
  meeting:'meeting meetings meet appointment appointments мітинг* зустріч* созвон* міт мітів міти встреч* פגיש*',
  google:'google гугл* גוגל',
  meta:'meta facebook instagram fb мета фейсбук* фб אינסטגרם פייסבוק',
  tiktok:'tiktok тікток* тикток* טיקטוק',
  chatgpt:'chatgpt чатгпт чатджипіті gpt',
  adspower:'adspower адспау* адспав* адспов* антидетект* antidetect',
  aio:'aio аіо аио',
  finance:'finance finances accounting фінанс* финанс* бухгалтер* כספ* תקציב*',
  expenses:'expenses expense spending spend витрат* видатк* видаток* расход* траты трат оплат* рахунк* возмещен* компенсац* הוצאות',
  wallet:'wallet wallets гаман* кошел* ארנק*',
  links:'links relation relations dependency dependencies linked звязки звязк* залежн* связ* зависим* קשרים',
  standards:'standards policies playbook charter policy rules standards правила правил* харті* регламент* стандарт* політик* политик* процедура* інструкці* инструкц* מדיניות נהלים כללים',
  process:'process processes workflow workflows процес* процесс* תהליכ*',
  principle:'principle principles принцип* עקרונ*',
  gmail:'gmail джимейл* гмейл* гмайл* гмаіл* גימייל',
  calendar:'calendar schedule календар* розклад* расписан* графік* יומן לוחשנה',
  mail:'mail email emails inbox пошта* пошт* почт* лист* письм* דואר',
  docs:'docs documents document файли файл* документ* файлы מסמכ* קבצ*',
  profile:'profile account профіл* профил* акаунт аккаунт פרופיל',
  code:'code development developer код розроб* разработ* кодом פיתוח',
  space:'space orbit 3d 3д орбіт* орбит* простір простор* пространств* סביבה מרחב',
  room:'room rooms кімнат* комнат* חדר*',
  focus:'focus important важлив* важн* חשוב*',
  last:'latest last recent recently останн* нещодавн* последн* недавн* אחרונ*',
}
// Match only complete conversational patterns. Keep arbitrary names,
// project references, dates and negatives in the search as constraints.
const phrases:[RegExp,string][]=[
  [/^(?:хто (?:з команди )?(?:на звязку|онлайн|зараз на звязку|зараз вільний)|кто (?:из команды )?(?:на связи|онлайн|сейчас свободен)|who(?:s| is) (?:available|online|free)(?: now)?|מי (?:זמין|מחובר)(?: עכשיו)?)$/, 'presence'],
  [/^(?:чим (?:зайнята команда|займається команда)|що (?:робить команда|нового (?:в команді|від співробітників))|хто з команди щойно був тут|чем занята команда|что (?:делает команда|нового в команде)|what(?:s| is) (?:my |the )?team (?:doing|working on)|what(?:s| is) new in (?:the |my )?team|מה הצוות עושה)(?: зараз| сейчас| now)?$/, 'team activity'],
  [/^(?:що (?:гальмує мою роботу|мене блокує|мені заважає)|что (?:мешает мне работать|меня блокирует)|what(?:s| is) blocking me|מה מעכב אותי)$/, 'my blocked tasks'],
  [/^(?:чи є (?:в мене |у мене )?(?:нові|непрочитані) повідомлення|нові повідомлення|есть ли (?:у меня )?новые сообщения|новые сообщения|(?:do i have |are there )?(?:any )?(?:new|unread) messages|(?:האם יש )?הודעות חדשות)$/, 'unread messages'],
  [/^(?:як почати(?: працювати| роботу)?|з чого почати|как начать(?: работать| работу)?|getting started|how (?:to|do i) get started|איך מתחילים)$/, 'onboarding'],
  [/^(?:новий чат|новый чат|new chat|чат з нуля|чат с нуля|צאט חדש)$/, 'new thread'],
  [/^(?:pending (?:review|approval)|чекає на (?:перевірку|погодження)|ждет проверки|ממתין לאישור)(?: dot)?$/, 'dot review'],
  [/^(?:як запустити bos на (?:своєму|моєму) сервері|власний сервер|локальна інсталяція|локальная установка|как запустить bos на своем сервере|self host(?:ed)?|how to (?:install|run) bos locally|התקנה מקומית)$/, 'selfhost'],
  [/^(?:що (?:означає|таке) мсп|що (?:означає|таке) mcp|что такое mcp|how does mcp work|what is mcp|מה זה mcp)$/, 'mcp'],
  [/^(?:що я робив|що я робила|что я делал|что я делала|what did i do|מה עשיתי)$/, 'my activity'],
  [/^(?:як працює мій тред|як відкрити тред|как открыть ветку|how do i open a thread|איך לפתוח שיחה)$/, 'current thread'],
  [/^(?:пошук клієнта|знайти клієнта|поиск клиента|найти клиента|(?:find|search for) (?:a )?(?:client|customer)|חיפוש לקוח)$/, 'crm leads app'],
  [/^(?:хто з команди щось писав|хто (?:мені )?писав|кто (?:мне )?писал|who messaged me|מי כתב לי)$/, 'team chat'],
  [/^(?:profile settings|налаштування профілю|настройки профиля|הגדרות פרופיל)$/, 'app profile'],
  [/^(?:що відповів|что ответил|what did) (codex|hermes|qwen|openclaw|dot)(?: reply| say)?$/, 'agentreply'],
]
const noise=new Set(('a an the to of for in at on and or with show showme find look up go open where is are what how count many see please get tell take back over from all do give has have need want who only by was were did can you please help was been it about would like please help '+
  'відкрий відкрийте відкрити відкривай перейди перейти покажи показати покажіть знайди знайдіть знайти пошукай де хто що скільки який які як працює є побачити на в у по за до і з із від для про дай а будь ласка було були надійшло прийшло чи є прийшли про те розкажи підкажи допоможи виставити встановити роботи залишилось лишилось скільки які краще всіх всі усе все лише тільки вже ще хочу треба потрібно можна подивитись подивитися '+
  'найди открыть открой найти покажи показать где как что кто какие по на за и с от куда из во об для есть было получил поступило пришло расскажи подскажи помоги работы все сколько дай пожалуйста еще хочу можно давай посмотреть '+
  'הצג תראה בבקשה מי מצא תציג כל כמה פתח איפה את של על').split(/\s+/))
const clean=(s:string)=>s.toLowerCase().normalize('NFKC').replace(/['’‘ʼ״"״־\u0591-\u05bd\u05bf-\u05c7]/gu,'').replace(/ё/g,'е')
const exact=new Map<string,string>(),prefix=new Map<string,[string,string][]>()
for(const [id,words] of Object.entries(vocabulary)){
  for(const raw of (id+' '+words).split(' ')){
    const word=clean(raw)
    if(!word.endsWith('*')){if(!exact.has(word))exact.set(word,id);continue}
    const list=prefix.get(word[0])??[];list.push([word.slice(0,-1),id]);prefix.set(word[0],list)
  }
}
function asConcept(word:string){
  return exact.get(word)??prefix.get(word[0])?.find(([start])=>word.startsWith(start))?.[1]
}
function concept(token:string){
  return asConcept(token)??(/^[הבלמשו][א-ת]{3,}$/u.test(token)?asConcept(token.slice(1)):undefined)??token
}
function tokenize(s:string):string[]{
  return clean(s)
    .replace(/\b(open\s+claw|chat\s+gpt|tik\s+tok|ads\s+power|git\s+hub|cloud\s+flare)\b/g,x=>x.replace(/\s+/g,''))
    .replace(/ה?יומן\s+ה?(?:פעילות|אירועים)/gu,' activity ')
    .replace(/(משימות|מטלות) פעילות/gu,'$1 active')
    .replace(/לוח\s+(?:ה)?שנה/gu,'לוחשנה')
    .replace(/сегодня|сьодні/gu,'today')
    .replace(/в\s+роботі|в\s+работе|\bin progress\b/g,' inprogress ')
    .replace(/не\s+прочитан|не\s+прочтен/g,' непрочитан')
    .replace(/\bconversion rate\b/g,' conversion ')
    .replace(/\bhow many (?:tasks|assignments) are (?:still )?open\b/g,' openwork tasks ')
    .replace(/\bpast due\b/g,' pastdue ')
    .replace(/\b(\d+)\s?h\b/g,' $1 hour ')
    .match(/[\p{L}\p{N}]+/gu)??[]
}
export function queryOf(input:string){
  const words=tokenize(input.slice(0,128))
  const raw=words.join(' ')
  const phrase=phrases.find(([re])=>re.test(raw))?.[1]
  const tokens=phrase?.split(' ')??words.filter(s=>!noise.has(s))
  const terms=[...new Set((tokens.length?tokens:words).map(concept))]
  if(phrase==='agentreply'){
    const client=words.map(concept).find(t=>['codex','hermes','qwencode','openclaw','dot'].includes(t))
    if(client)terms.splice(0,1,client,client==='dot'?'answered':'mcp')
  }
  return {input:raw,terms,has:(...ids:string[])=>ids.some(k=>terms.includes(k))}
}
// Only a leading or trailing direction changes the target. For example,
// "Google Workspace" is still a service and "calendar in 3D" is an object.
// Keep quoted prompts, URLs, credentials and multiple lines out of navigation.
export function guidedTerm(raw:string){
  if(raw.length>120)return
  const line=raw.normalize('NFKC').trim().toLowerCase()
  if(line.length>120||/[\r\n:<>/@=\\“”«»"]/u.test(raw+line))return
  const p=line.replace(/\s+/gu,' ').replace(/[?!.]+$/u,'')
    .replace(/^(?:покажи(?: мені| мне)?|показати|показать|покажіть|знайди|найди|де знайти|где найти|show(?: me)?|find|where is|הצג(?: לי)?|תראה(?: לי)?) /u,'')
  const hit=p.match(/^(?:(?:у|в|in) |ב[- ]?)?(?:3[дd](?: (?:просторі|пространстве|space))?|кімнаті|комнате|(?:the )?room|חדר|תלת[ -]ממד) (.+)$/u)
    ??p.match(/^(.+?) (?:(?:в|у|in) |ב[- ]?)?(?:3[дd](?: (?:просторі|пространстве|space))?|кімнаті|комнате|(?:the )?room|חדר|תלת[ -]ממד)$/u)
  return hit?.[1]?.replace(/^(?:the |את )/u,'').replace(/^(?:застосунок|приложение|app) /u,'').trim()||undefined
}
export function appQuery(text:string){return queryOf(guidedTerm(text)??text)}
export type Query=ReturnType<typeof queryOf>
export function fingerprint(text:string,limit=1200){
  const words=tokenize(text.slice(0,limit))
  return {words,concepts:new Set(words.map(concept)),text:words.join(' ')}
}
export type Fingerprint=ReturnType<typeof fingerprint>
// One insertion, deletion, substitution or neighbour transposition. Avoid
// approximate matches on dates, numeric ids, short words and private codes.
function neighbour(x:string,y:string){
  if(x.length<4||y.length<4||Math.abs(x.length-y.length)>1||/\d/u.test(x+y))return false
  if(x.length<y.length)return neighbour(y,x)
  let k=0
  while(k<y.length&&x[k]===y[k])k++
  if(x.length>y.length)return x.slice(k+1)===y.slice(k)
  return x.slice(k+1)===y.slice(k+1)||
    (x[k]===y[k+1]&&x[k+1]===y[k]&&x.slice(k+2)===y.slice(k+2))
}
const layout=['qwertyuiop[]asdfghjkl;\'zxcvbnm,.','йцукенгшщзхїфівапролджєячсмитьбю','йцукенгшщзхъфывапролджэячсмитьбю']
function switches(key:string){
  if(key.length<3||!/^\p{L}+$/u.test(key))return []
  const from=layout.find(a=>Array.from(key,x=>a.includes(x)).every(Boolean))
  if(!from)return []
  return layout.filter(x=>x[0]!==from[0]).map(to=>Array.from(key,x=>to[from.indexOf(x)]??x).join(''))
}
export const includesTerm=(d:Fingerprint,t:string)=>d.concepts.has(t)||d.words.some(x=>x===t||
  (x.startsWith(t)&&!/\d/.test(t))||t.length>=4&&!/\d/.test(t)&&x.includes(t))
export function termWeight(doc:Fingerprint,term:string){
  if(doc.concepts.has(term))return 30
  if(includesTerm(doc,term))return 24
  if(switches(term).some(word=>doc.concepts.has(concept(word))))return 21
  if(term.length>=4&&!Object.hasOwn(vocabulary,term)&&doc.words.some(x=>neighbour(x,term)))return 16
  return 0
}
// Require every material term. A named client or number cannot be silently
// dropped in order to suggest a broad dashboard.
export function weight(q:Query,title:Fingerprint,tags?:Fingerprint,terms=q.terms){
  if(!q.input)return 1
  const exact=title.text===q.input
  if(exact)return 250
  if(!terms.length)return 0
  let sum=0
  for(const term of terms){
    const value=termWeight(title,term)||tags&&Math.ceil(.69*termWeight(tags,term))||0
    if(!value)return 0
    sum+=value
  }
  return Math.round(sum/terms.length)+(title.text.startsWith(q.input)?32:title.text.includes(q.input)?18:0)
}
export const appTags:Record<string,string>={
  aio:'AIO tracker dashboard links',adspower:'AdsPower browser profiles',calendar:'meeting calendar schedule',
  chat:'team chat messenger',mail:'mail Gmail Outlook inbox',docs:'docs drive files google',plan:'task plan planner calendar kanban sprint due',
  profile:'profile preferences settings мова язык language',overview:'self plan day today',review:'review task accept',
  directory:'directory team',staff:'team invite role people',leads:'leads crm callbacks client customer клієнт клієнти клиенты לקוח',
  callbacks:'calls callback leads phone',calls:'calls phone voip',campaigns:'traffic campaign links utm',
  traffic:'traffic tracker conversions reports',insights:'traffic ads ROI CPL',library:'funnel',studio:'studio funnels landing page форма ленд',
  channels:'permission channel ads', 'core-onboarding':'team onboarding adaptation адаптація новичок новачок new hire employee', 'core-audit':'audit activity log',
  'core-updates':'feed news updates оновлення стрічка новини обновления новости лента חדשות','core-goals':'goals targets', 'core-telephony':'calls phone', 'core-publishing':'sites websites domains', 'core-materials':'creatives creative',
  finance:'finance expenses',wallets:'wallet',locker:'password passwords паролі пароли',development:'development code git',
}
export function appScore(q:Query,p:{name:string;id:string;tags:string},extra='',translated=''){
  if(!q.input)return 1
  const terms=q.terms.filter(t=>t!=='app')
  const title=fingerprint([p.name,translated,p.id].join(' '))
  const score=weight(q,title,fingerprint([appTags[p.id]??'',extra,p.tags].join(' ')),terms)
  if(!score)return 0
  return score+(q.has('app')?26:0)+(q.terms.includes(p.id)?24:0)+(q.input===p.id.toLowerCase()?45:0)
}
export const serviceTags:Record<string,string>={google:'google workspace gmail calendar meet docs drive пошта mail',sharedMail:'microsoft outlook office 365 email mail',github:'git repo репозиторій код',model:'local llm ai model api',clickup:'click up task',phone:'calls sip',cloudflare:'hosting worker dns домен'}
export function serviceScore(q:Query,id:string,name:string){
  return weight(q,fingerprint(name+' '+id),fingerprint('connector '+(serviceTags[id]??'')))
}
export function keywordMatch(text:string,q:string){
  return !!weight(queryOf(q),fingerprint(text))
}
