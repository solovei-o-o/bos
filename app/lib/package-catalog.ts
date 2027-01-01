// The package inventory is shared by the public configurator, activation,
// the signed office, its API and offline imports. Only identifiers travel.
// A package never contains code, a host name, roles or a provider secret.
export const products=['Workspace','CRM','Tracker','Finance','Team','Operations','Trading','Core'] as const
export type Product=typeof products[number]
export const languages=['uk','en','ru','he'] as const
export type Caption=readonly [string,string,string,string]
export const appPackages:ReadonlyArray<readonly [string,Product,...Caption]>=[
  ["overview","Workspace","Мій день","My day","Мой день","היום שלי"],
  ["plan","Workspace","Завдання","Tasks","Задачи","משימות"],
  ["calendar","Workspace","Календар","Calendar","Календарь","יומן"],
  ["docs","Workspace","Google Docs","Google Docs","Google Docs","Google Docs"],
  ["profile","Workspace","Мій профіль","My profile","Мой профиль","הפרופיל שלי"],
  ["core-inbox","Workspace","Вхідні дії","Action inbox","Входящие действия","תיבת פעולות"],
  ["core-updates","Workspace","Сповіщення","Notifications","Уведомления","התראות"],
  ["core-goals","Workspace","Цілі","Goals","Цели","יעדים"],
  ["core-planning","Workspace","Плани й звіти","Plans and reports","Планы и отчёты","תוכניות ודוחות"],
  ["service","CRM","Клієнтські діалоги","Client conversations","Диалоги с клиентами","שיחות לקוחות"],
  ["leads","CRM","Заявки","Leads","Заявки","לידים"],
  ["shiftReview","CRM","Контроль зміни","Shift review","Контроль смены","בקרת משמרת"],
  ["performance","CRM","Воронка продажів","Sales funnel","Воронка продаж","משפך מכירות"],
  ["salesSources","CRM","Джерела заявок","Lead sources","Источники заявок","מקורות לידים"],
  ["numbers","CRM","Дзвінки та номери","Calls and numbers","Звонки и номера","שיחות ומספרים"],
  ["deskLeads","CRM","Черга дзвінків","Call queue","Очередь звонков","תור שיחות"],
  ["calls","CRM","Дзвінки","Calls","Звонки","שיחות"],
  ["callbacks","CRM","Передзвони","Callbacks","Перезвоны","שיחות חוזרות"],
  ["salesPlan","CRM","План дзвінків","Call plan","План звонков","תוכנית שיחות"],
  ["core-client-handoffs","CRM","Передача клієнтам","Client handoffs","Передача клиентам","מסירה ללקוחות"],
  ["aio","Tracker","AIO","AIO","AIO","AIO"],
  ["adspower","Tracker","AdsPower","AdsPower","AdsPower","AdsPower"],
  ["insights","Tracker","Аналіз трафіку","Traffic insights","Анализ трафика","ניתוח תנועה"],
  ["campaigns","Tracker","Кампанії","Campaigns","Кампании","קמפיינים"],
  ["traffic","Tracker","Трекер","Tracker","Трекер","מעקב"],
  ["studio","Tracker","Студія воронок","Funnel studio","Студия воронок","סטודיו למשפכים"],
  ["adLeads","Tracker","Заявки з реклами","Advertising leads","Заявки с рекламы","לידים מפרסום"],
  ["quality","Tracker","Якість заявок","Lead quality","Качество заявок","איכות לידים"],
  ["spend","Tracker","Рекламні витрати","Ad spend","Расходы на рекламу","הוצאות פרסום"],
  ["adTasks","Tracker","Дії за кампаніями","Campaign actions","Действия по кампаниям","פעולות בקמפיינים"],
  ["channels","Tracker","Права на канали","Channel access","Права на каналы","הרשאות לערוצים"],
  ["core-materials","Tracker","Креативи","Creatives","Креативы","נכסי קריאייטיב"],
  ["core-publishing","Tracker","Сторінки та домени","Pages and domains","Страницы и домены","דפים ודומיינים"],
  ["finance","Finance","Фінансові запити","Finance requests","Финансовые запросы","בקשות כספים"],
  ["wallets","Finance","Гаманці","Wallets","Кошельки","ארנקים"],
  ["core-finance","Finance","Платежі й облік","Payments and accounting","Платежи и учёт","תשלומים וחשבונאות"],
  ["core-budget","Finance","Бюджет","Budget","Бюджет","תקציב"],
  ["core-growth","Finance","Фінансовий результат","Financial result","Финансовый результат","תוצאה כספית"],
  ["chat","Team","Чат","Chat","Чат","צ׳אט"],
  ["mail","Team","Пошта","Mail","Почта","דואר"],
  ["accounts","Team","Акаунти","Accounts","Аккаунты","חשבונות"],
  ["assignments","Team","Розподіл команди","Team assignments","Распределение команды","חלוקת הצוות"],
  ["access","Team","Способи входу","Sign-in methods","Способы входа","שיטות כניסה"],
  ["shift","Team","Зміна","Shift","Смена","משמרת"],
  ["teams","Team","Партнерські команди","Partner teams","Команды партнёров","צוותי שותפים"],
  ["accessMap","Team","Карта доступу","Access map","Карта доступа","מפת גישה"],
  ["agentHub","Core","Агенти Core","Core agents","Агенты Core","סוכני Core"],
  ["staff","Team","Команда","Team directory","Команда","צוות"],
  ["directory","Team","Google Admin","Google Admin","Google Admin","Google Admin"],
  ["rights","Team","Ролі та доступи","Roles and access","Роли и доступ","תפקידים והרשאות"],
  ["core-community","Team","Спільнота","Community","Сообщество","קהילה"],
  ["core-onboarding","Team","Навчання","Training","Обучение","הדרכה"],
  ["erp","Operations","ERP · Операції","ERP · Operations","ERP · Операции","ERP · תפעול"],
  ["processStudio","Operations","Studio · Конструктор","Studio · Builder","Studio · Конструктор","Studio · עורך תהליכים"],
  ["desks","Operations","Робочі групи","Desks","Рабочие группы","קבוצות עבודה"],
  ["jobs","Operations","Виїзні роботи","Field work","Выездные работы","עבודות שטח"],
  ["partners","Operations","Партнери","Partners","Партнёры","שותפים"],
  ["projects","Operations","Проєкти","Projects","Проекты","פרויקטים"],
  ["sources","Operations","Джерела","Sources","Источники","מקורות"],
  ["review","Operations","Приймання роботи","Work review","Приёмка работы","בדיקת עבודה"],
  ["core-node-work","Operations","Документи й нотатки","Documents and notes","Документы и заметки","מסמכים והערות"],
  ["trading","Trading","bOS Trading","bOS Trading","bOS Trading","bOS Trading"],
  ["locker","Core","Робочі паролі","Work passwords","Рабочие пароли","סיסמאות עבודה"],
  ["suite","Core","bOS Core","bOS Core","bOS Core","bOS Core"],
  ["integrations","Core","Інтеграції","Integrations","Интеграции","אינטגרציות"],
  ["tools","Core","Технічні сервіси","Technical tools","Технические сервисы","כלים טכניים"],
  ["control","Core","Контроль процесів","Process control","Контроль процессов","בקרת תהליכים"],
  ["assistant","Core","Налаштування асистента","Assistant settings","Настройки ассистента","הגדרות העוזר"],
  ["core-handoffs","Core","Передача доручень","Delegation","Передача поручений","האצלת משימות"],
  ["core-audit","Core","Історія змін","Change history","История изменений","היסטוריית שינויים"],
  ["resources","Core","Стандарти та процеси","Standards and processes","Стандарты и процессы","נהלים ותהליכים"],
  ["intake","CRM","Передати заявку","Submit lead","Передать заявку","מסירת ליד"],
  ["zapier","Tracker","Форми Zapier","Zapier forms","Формы Zapier","טפסי Zapier"],
]
export const foundations=['suite','overview','profile','accessMap']
export const appModule=new Map(appPackages.map(([key,group])=>[key,group]))
export const selectable=appPackages.map(row=>row[0]).filter(id=>!foundations.includes(id))


export type Service={id:string;name:string;docs:string;source?:string;license?:string}
export type Pair={id:string;product:Product;label:Caption;metric:Caption;paid:Service;open:Service}
export const pairs:Pair[]=[
  {id:'projects',product:'Operations',label:['Проєкти','Projects','Проекты','פרויקטים'],
    metric:['Стан проєкту','Project status','Состояние проекта','מצב הפרויקט'],
    paid:{id:'asana',name:'Asana',docs:'https://developers.asana.com/reference/getproject'},
    open:{id:'openproject',name:'OpenProject',docs:'https://www.openproject.org/docs/api/endpoints/projects/',license:'GPL-3.0',source:'https://github.com/opf/openproject'}},
  {id:'sales',product:'CRM',label:['Клієнти','Customers','Клиенты','לקוחות'],
    metric:['Оновлення картки компанії','Company record update','Обновление карточки компании','עדכון רשומת חברה'],
    paid:{id:'hubspot',name:'HubSpot',docs:'https://developers.hubspot.com/docs/api-reference/crm-companies-v3/guide'},
    open:{id:'espocrm',name:'EspoCRM',docs:'https://docs.espocrm.com/development/api/',license:'AGPL-3.0',source:'https://github.com/espocrm/espocrm'}},
  {id:'library',product:'Workspace',label:['База знань','Knowledge base','База знаний','מאגר ידע'],
    metric:['Дата останньої зміни','Last edit date','Дата последнего изменения','מועד העריכה האחרונה'],
    paid:{id:'notion',name:'Notion',docs:'https://developers.notion.com/reference/retrieve-a-page'},
    open:{id:'bookstack',name:'BookStack',docs:'https://demo.bookstackapp.com/api/docs',license:'MIT',source:'https://github.com/BookStackApp/BookStack'}},
  {id:'service',product:'CRM',label:['Підтримка','Support','Поддержка','תמיכה'],
    metric:['Статус звернення','Ticket status','Статус обращения','מצב פנייה'],
    paid:{id:'zendesk',name:'Zendesk',docs:'https://developer.zendesk.com/api-reference/ticketing/tickets/tickets/'},
    open:{id:'zammad',name:'Zammad',docs:'https://docs.zammad.org/en/latest/api/ticket/index.html',license:'AGPL-3.0',source:'https://github.com/zammad/zammad'}},
  {id:'links',product:'Tracker',label:['Короткі посилання','Short links','Короткие ссылки','קישורים קצרים'],
    metric:['Переходи за посиланням','Link visits','Переходы по ссылке','ביקורים בקישור'],
    paid:{id:'bitly',name:'Bitly',docs:'https://dev.bitly.com/api-reference/#getClicksSummaryForBitlink'},
    open:{id:'shlink',name:'Shlink',docs:'https://getshlink.org/documentation/api-docs/',license:'MIT',source:'https://github.com/shlinkio/shlink'}},
  {id:'mailing',product:'Team',label:['Розсилки','Newsletters','Рассылки','דיוור'],
    metric:['Кількість підписників','Subscriber count','Подписчики','מספר מנויים'],
    paid:{id:'mailchimp',name:'Mailchimp',docs:'https://mailchimp.com/developer/marketing/api/lists/get-list-info/'},
    open:{id:'listmonk',name:'listmonk',docs:'https://listmonk.app/docs/apis/lists/',license:'AGPL-3.0',source:'https://github.com/knadh/listmonk'}},
  {id:'repositories',product:'Operations',label:['Розробка','Development','Разработка','פיתוח'],
    metric:['Оновлення репозиторію','Repository updated','Обновление репозитория','עדכון המאגר'],
    paid:{id:'bitbucket',name:'Bitbucket Cloud',docs:'https://developer.atlassian.com/cloud/bitbucket/rest/api-group-repositories/#api-repositories-workspace-repo-slug-get'},
    open:{id:'gitea',name:'Gitea',docs:'https://docs.gitea.com/development/api-usage',license:'MIT',source:'https://github.com/go-gitea/gitea'}},
]
export const servicePackages=pairs.flatMap(({paid,open})=>[paid,open])
export const serviceIds=servicePackages.map(s=>s.id)
export const packageFormat='bos.pack/1' as const
export type Selection={format:typeof packageFormat;modules:Product[];apps:string[];connectors:string[]}
export type Installed={apps:string[];connectors:string[]}
export const selection=(modules:Product[]=[],apps:string[]=[],connectors:string[]=[]):Selection=>({format:packageFormat,modules,apps,connectors})
export const moduleApps=(group:Product)=>selectable.filter(id=>appModule.get(id)===group)
export const full=()=>selection([...products])

// Dependencies are the hosts of nested views. No connector or role is
// implicitly selected. Removing a dependency also removes its child views.
export const dependencies=new Map<string,string>([
  ['callbacks','calls'],['salesPlan','calls'],['deskLeads','calls'],['shift','calls'],
  ['shiftReview','leads'],['performance','leads'],['core-client-handoffs','leads'],
  ['core-inbox','plan'],['core-planning','plan'],['core-handoffs','plan'],['review','plan'],
  ['processStudio','erp'],['studio','campaigns'],['adTasks','campaigns'],['core-growth','core-finance'],['core-budget','core-finance'],
  ['assignments','staff'],['directory','staff'],
])
export function addHosts(ids:string[]){
  const set=new Set(ids)
  for(const id of set){const parent=dependencies.get(id);if(parent)set.add(parent)}
  return selectable.filter(id=>set.has(id))
}
export function without(items:string[],ids:string[]){
  const remove=new Set(ids)
  for(const id of remove)for(const [child,host] of dependencies)if(host===id)remove.add(child)
  return items.filter(id=>!remove.has(id))
}
function valid(value:unknown,keys:readonly string[]):value is string[]{
  return Array.isArray(value)&&value.length<=keys.length&&new Set(value).size===value.length&&
    value.every(id=>typeof id==='string'&&keys.includes(id))
}
// Never accept executable content, destinations, credentials or missing keys.
// No installer trusts data from a URL, a manifest or the browser as a grant.
export function resolveSelection(value:unknown):Installed{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==4||
     !Object.keys(value).every(k=>['format','modules','apps','connectors'].includes(k)))throw Error('invalid_package')
  const s=value as Selection
  if(s.format!==packageFormat||!valid(s.modules,products)||!valid(s.apps,selectable)||!valid(s.connectors,serviceIds))
    throw Error('invalid_package')
  return {apps:addHosts([...s.apps,...s.modules.flatMap(moduleApps)]),connectors:serviceIds.filter(id=>s.connectors.includes(id))}
}
export function compact({apps,connectors}:Installed):Selection{
  const modules=products.filter(group=>moduleApps(group).every(id=>apps.includes(id)))
  return selection(modules,apps.filter(key=>!modules.includes(appModule.get(key)!)),connectors)
}
export function combine(a:Installed,b:Installed):Installed{
  return resolveSelection(selection([],Array.from(new Set([...a.apps,...b.apps])),Array.from(new Set([...a.connectors,...b.connectors]))))
}
export function changes(a:Installed,b:Installed){
  const before=[...a.apps,...a.connectors],after=[...b.apps,...b.connectors]
  return {added:after.filter(id=>!before.includes(id)),removed:before.filter(id=>!after.includes(id))}
}
// A workflow needs its own tools and the planner that records its steps.
export function forFlow(flow:{steps:readonly {app:string}[]}){
  const ids=new Set(['plan',...flow.steps.map(row=>row.app)])
  for(const key of ids)if(!appModule.has(key))throw Error('unknown_application')
  return selection([],selectable.filter(id=>ids.has(id)))
}
export function packagePresets(){
  return {
    all:full(),
    base:selection(),
    team:selection(['Workspace','Team'],['resources','projects','locker']),
    sales:selection(['CRM'],['plan','chat','calendar','mail','staff','accounts','projects','resources']),
    traffic:selection(['Tracker'],['plan','chat','staff','calendar','leads','performance','resources']),
  }
}
