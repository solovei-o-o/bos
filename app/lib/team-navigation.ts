import {fullWorkspace,monitoring,buyingLead} from './team-roles.ts'
import type {Session} from '../components/leadgen/types'
import {allowedAreas, type Area} from '../components/corporate/office-navigation.ts'

export const groups = ['personal','sales','ads','delivery','money','people','tools'] as const
export type Group = (typeof groups)[number]
export const groupLabels: Record<Group,string> = {
  personal:'Моя робота', sales:'Продажі', ads:'Трафік', delivery:'Проєкти', money:'Фінанси', people:'Команда й доступ', tools:'Інструменти',
}
export const personal=['overview','plan','calendar','chat','mail','docs','finance','wallets','flexcard','staff','directory','resources','review','profile','studio','erp','processStudio','accessMap','agentHub'] as const
export type PersonalView = (typeof personal)[number]
type Panel='team'|'admin'|'manager'|'owner'|'operations'|'tech'|'core'|'buyer'|'access'
export type Page = {id:string; name:string; group:Group; panel:Panel; tab:string; href:string; tags:string; parent?:string; contextual?:boolean}
export type DeskScope={installed?:string[];buyer:boolean;wallets:boolean;owner:boolean;full?:boolean;monitor?:boolean;buying:string[];tracker?:boolean;review?:boolean;garageInbox?:boolean}

// This list is the single source for navigation, command actions and deep
// links. Data still comes from the underlying role- and project-scoped APIs.
export function destinations(session:Session,desk:DeskScope){
  const role=session.appRole
  if(!role || session.role==='supervisor')return []
  const admin=role==='owner'||role==='admin', executive=admin
  const owner=role==='owner'&&desk.owner
  const full=owner||admin&&fullWorkspace(session)
  const pm=monitoring(session)
  const buyer=desk.buyer&&(full||role==='affiliate'||role==='buying_head')
  const areas=allowedAreas(role)
  const installed=desk.installed&&new Set(desk.installed)
  const items:Page[]=[]
  const add=(group:Group,id:string,name:string,panel:Panel='team',tab=id,tags='')=>{
    if(installed&&id!=='space'&&!installed.has(id))return
    if(session.managed&&['trading','access','accounts','rights'].includes(id))return
    const href=panel==='team'?id==='overview'?'/crm':'/crm?view='+id:panel==='access'?'/access':
      panel==='buyer'?'/buyer?view='+tab:'/'+panel+'?tab='+tab
    items.push({id,name,group,panel,tab,href,tags})
  }
  const core=(group:Group,area:Area,name:string,tags='')=>{
    if(areas.includes(area))add(group,'core-'+area,name,'core',area,tags)
  }
  add('personal','overview','Мій день')
  // Only hosts that explicitly advertise the ERP service may offer these apps.
  if(installed){
    add('people','accessMap','Карта доступу','team','accessMap','IAM права ролі категорії дозволи учасники пристрої політика browsers users groups permissions access authentication devices sessions')
    add('people','agentHub','Агенти Core','team','agentHub','AI OpenRouter agents провайдер оркестрація модель субагенти памʼять модуль')
    add('delivery','erp','ERP · Операції','team','erp','registry ledger MDM GRC procurement HR planning workflows процеси довідники проводки головна книга контрагенти закупівлі кадри')
    add('delivery','processStudio','Studio · Конструктор','team','processStudio','організація воронки симуляція архітектура команди права ролі process designer scenarios organization permissions builder funnels')
  }
  add('tools','locker','Робочі паролі','team','locker','сховище сейф пароль passwords vault credentials логін доступ пароли כספת')
  const assistant=session.managed&&session.workspaceAssistant&&role==='worker'&&session.membershipRole==='project_manager'
  if(assistant){
    add('sales','crm','CRM · Заявки')
    add('ads','traffic','Трафік')
    add('delivery','projects','Проєкти')
    add('money','cash','Рух коштів')
    add('money','wallets','Гаманці')
    add('money','flexcard','FlexCard')
    add('money','core-finance','Платежі й облік')
    add('money','core-budget','Бюджет')
    add('money','core-growth','Фінансовий результат')
    add('people','team','Команда')
    add('tools','development','Розробка')
  }
  if(buyer||assistant){
    add('ads','aio','AIO','team','aio','app.aio.tech tracker campaigns трекер кампанії джерела источники קמפיינים')
    add('ads','adspower','AdsPower','team','adspower','www.adspower.com профілі браузер рекламні платформи profiles פרופילים')
  }
  add('tools','space','bOS 3D','team','space','bOS Core Workspace простір офіс кімнати робота команда об’ємний огляд комнаты офис пространство scenes office rooms spatial תלת ממד')
  add('tools','suite','bOS Core','team','suite','apps homepage suite CRM sales tracker traffic business setup company бренд модулі підключення')
  if(full||role==='manager'||role==='sales_head'){
    add('sales','service','Клієнтські діалоги','team','service','клієнти справи файли підпис clients service chat assistance video call договір документи на сайті підтримка')
    add('sales','trading','bOS Trading','team','trading','paper sandbox practice orders account portfolio ринки симулятор навчання котирування')
  }
  add('personal','plan','Завдання','team','plan','планер kanban sprint план дедлайн контроль рейтинг')
  add('personal','calendar','Календар','team','calendar','Google Meet iCloud Apple')
  add('personal','chat','Чат','team','chat','general messenger повідомлення копілот асистент міньйон Dot Astra copilot chat RPG')
  add('personal','docs','Google Docs','team','docs','документи протоколи документація Google Drive meeting notes')
  const mailService=typeof document!=='undefined'&&document.documentElement?.dataset?.bosMail==='1'
  add('personal','mail','Пошта','team','mail',mailService?'bOS Mail листи адреси пошта inbox aliases':'gmail листи')
  add('personal','profile','Мій профіль','team','profile','астра міньйон копілот профіль входи акаунти прив’язати Google ChatGPT astra accounts minion copilot')
  core('personal','inbox','Вхідні дії')
  core('personal','updates','Сповіщення')
  if(executive){
    add('sales','leads','Заявки','admin','leads','crm leads контакти ліди')
    add('sales','shiftReview','Контроль зміни','admin','review','контроль дзвінки звіт заявок QA shift review')
    add('sales','performance','Воронка продажів','admin','dashboard','crm conversion reports')
    add('sales','salesSources','Джерела заявок','admin','sources')
    add('delivery','desks','Робочі групи','admin','desks')
    add('tools','integrations','Інтеграції','admin','integrations','api crm Meta webhook')
    if(admin){
      add('people','accounts','Акаунти','admin','accounts')
      add('people','assignments','Розподіл команди','admin','team')
      add('tools','numbers','Дзвінки та номери','admin','telephony','Телефонія phone numbers lines Telnyx VoiceMOM SIP VoIP історія')
      add('people','access','Способи входу','access')
    }
  }
  if(role==='manager'||executive){
    add('sales',executive?'deskLeads':'leads',executive?'Черга дзвінків':'Заявки','manager','leads','crm leads контакти ліди')
    add('sales','calls','Дзвінки','manager','calls','phone voip')
    add('sales','callbacks','Передзвони','manager','callbacks')
    add('sales','salesPlan','План дзвінків','manager','work')
    if(session.capabilities?.includes('shift.read'))add('people','shift','Зміна','manager','team')
  }
  if(desk.garageInbox&&['owner','admin','manager','sales_head'].includes(role)&&session.membershipRole!=='desk_supervisor'){
    add('sales','visitors','Чат сайту Garage','team','visitors','garage inbox відвідувачі дзвінок')
    add('sales','consultations','Консультації Garage','team','consultations','Doorway Notes запити клієнтів консультація консультации consultations ייעוץ')
  }
  if(!pm)core('sales','client-handoffs','Передача клієнтам')
  if(buyer){
    add('ads','insights','Аналіз трафіку','buyer','insights','tracker аналітика ROI CPL CPA UTM cid')
    add('ads','campaigns','Кампанії','buyer','campaigns','utm cid links')
    add('ads','traffic','Трекер','buyer','traffic','tracker postback conversions')
    add('ads','studio','Студія воронок','team','studio','studio лендінг конструктор landing page форма funnel test draft')
    add('ads','library','Воронки','buyer','library','landing templates')
    add('ads','adLeads','Заявки з реклами','buyer','leads','leads')
    add('ads','quality','Якість заявок','buyer','quality')
    add('ads','spend','Рекламні витрати','buyer','finance')
    add('ads','adTasks','Дії за кампаніями','buyer','tasks')
    if(!full&&(role==='affiliate'||role==='buying_head'))add('ads','zapier','Форми Zapier','buyer','zapier','forms Meta Facebook інтеграції')
    if(full)add('people','channels','Права на канали','buyer','channels')
  }
  if(desk.tracker&&(full||role==='affiliate'||role==='buying_head'))add('ads','partnerTracker','Партнерський трекер','buyer','partner')
  core('ads','materials','Креативи')
  core('ads','publishing','Сторінки та домени')
  if(!pm&&(executive||['worker','affiliate','affiliate_manager','sales_head'].includes(role))){
    if(!executive&&role!=='worker')add('delivery','leads',role==='affiliate'?'Мої заявки':'Заявки','operations','leads','crm leads')
    if(!['affiliate','affiliate_manager'].includes(role))add('delivery','jobs','Виїзні роботи','operations','jobs')
    if(executive||role==='affiliate_manager'||role==='affiliate')add('delivery','partners','Партнери','operations','partners')
    if(role==='affiliate')add('delivery','intake','Передати заявку','operations','intake')
    if(role==='buying_head')add('ads','allocation','Розподіл трафіку','operations','buying')
  }
  if(executive||role==='tech'){
    add('delivery','projects','Проєкти','tech','projects')
    add('delivery','teams','Партнерські команди','tech','teams')
    add('delivery','sources','Джерела','tech','sources')
    add('tools','tools','Технічні сервіси','tech','tools')
  }
  if(desk.review)add('delivery','review','Приймання роботи','team','review','стандарт результати перевірка credits XP review')
  core('delivery','goals','Цілі')
  core('delivery','planning','Плани й звіти')
  core('delivery','node-work','Документи й нотатки')
  add('money','finance',assistant?'Фінанси':'Фінансові запити','team','finance','approval витрати погодження')
  if(session.managed&&session.flexCard&&(owner||role==='finance'))add('money','flexcard','FlexCard','team','flexcard','cards картки BIN баланси транзакції')
  if(desk.wallets&&(full||role==='finance'))add('money','wallets','Гаманці','team','wallets','TRC20 TRON USDT')
  core('money','finance','Платежі й облік')
  core('money','budget','Бюджет')
  core('money','growth','Фінансовий результат')
  if(full){
    add('people','staff','Команда')
    if(!mailService)add('people','directory','Google Admin','team','directory','workspace aliases аліаси')
  }
  if(owner){
    add('people','rights','Ролі та доступи','owner','members')
    add('tools','control','Контроль процесів','owner','overview')
    add('tools','assistant','Налаштування асистента','owner','dot')
  }
  core('people','community','Спільнота')
  core('people','onboarding','Навчання')
  if(!admin)core('tools','telephony','Телефонія')
  if(session.chatgptLinked)core('tools','handoffs','Передача доручень')
  core('tools','audit','Історія змін')
  add('tools','resources','Стандарти та процеси','team','resources',owner?'vault сховище стандарти quality platinum':'стандарти quality platinum')
  // Each workflow gets one menu entry. Child pages are sections, addressable
  // for saved filters, alerts, tools and keyboard search.
  const parent:Record<string,string>={
    'core-inbox':'plan','core-updates':'plan','core-goals':'plan','core-planning':'plan',review:'plan',
    'core-handoffs':'plan',salesPlan:'calls',callbacks:'calls',consultations:'calls',deskLeads:'calls',
    performance:'leads',shiftReview:'leads','core-client-handoffs':'leads',
    traffic:'insights',partnerTracker:'insights',quality:'insights',spend:'insights',adLeads:'insights',
    studio:'campaigns',library:'campaigns',adTasks:'campaigns','core-materials':'campaigns','core-publishing':'campaigns',
    flexcard:'finance',wallets:'finance','core-finance':'finance','core-budget':'finance','core-growth':'finance',
    accounts:'staff',rights:'staff',access:full?'staff':'accounts',assignments:full?'staff':'accounts',directory:'staff',channels:'staff',
    desks:'projects',teams:'projects',sources:'projects',salesSources:'projects',
    integrations:'tools',numbers:'tools','core-telephony':'tools','core-audit':'tools',control:'tools',assistant:'tools',
    'core-community':'resources','core-onboarding':'resources','core-node-work':'resources',
  }
  const ids=new Set(items.map(p=>p.id))
  for(const page of items){
    if(ids.has(parent[page.id]))page.parent=parent[page.id]
    if(['profile','deskLeads','salesSources','suite'].includes(page.id))page.contextual=true
  }
  return items.filter(page=>!['visitors','consultations','partnerTracker','library'].includes(page.id))
}
// Preserve a selected task, decision, campaign source or recipient.
export function canonicalWorkspaceUrl(input:URL,pages?:readonly Page[]){
  const url=new URL(input.href),q=url.searchParams,path=url.pathname.replace(/\/$/,'')
  const view=q.get('view'),tab=q.get('tab')
  function personal(id:string,mode?:string){
    url.pathname='/crm';q.delete('tab');q.set('view',id)
    if(mode)q.set('mode',mode)
  }
  if(path==='/crm'&&view==='outside'){
    personal(q.get('pane')==='adspower'?'adspower':'aio');q.delete('pane')
  }
  if(path==='/manager/consultations')personal('consultations')
  if(path==='/manager'&&(tab==='garage'||view==='garage'))personal('visitors')
  if(path==='/operations'&&tab==='dot'){personal('plan');q.set('focus','assignments')}
  if(path==='/finance'){personal('finance');q.set('show','reports')}
  if(path==='/core'){
    if(tab==='telephony'&&pages?.some(page=>page.id==='numbers')){
      url.pathname='/admin'
      if(!q.has('phone'))q.set('phone','settings')
    }
    if(tab==='messenger'||tab==='mail')personal(tab==='mail'?'mail':'chat','personal')
    if(tab==='chat')personal('chat','copilot')
    if(tab==='today'||tab==='modules')personal('overview')
  }
  if(path==='/crm'||!path){
    if(view==='journey'||view==='dot'||view==='copilot')personal('chat','copilot')
    if(view==='arena'){personal('plan');q.delete('mode');q.set('pane','standings')}
  }
  if(path==='/buyer'&&view==='overview')q.set('view','insights')
  return url
}
export function menuPages(pages:Page[]){return pages.filter(p=>!p.parent&&!p.contextual)}
export function canMonitor(session:Session){return fullWorkspace(session)||monitoring(session)||buyingLead(session)}

// Keep the first three destinations and chat within thumb reach. Only pages
// already exposed to this seat can be promoted. Custom pins stay in order.
export function officeFavorites(session:Session,pages:Page[],pins:string[]){
  const role=session.appRole
  const main=role==='owner'?['aio','finance','adspower','plan']:
    role==='affiliate'||role==='buying_head'?['aio','adspower','plan']:
    role==='finance'?['finance','plan']:['plan','calendar']
  return [...new Set(['overview',...pins,...main,'chat'])].flatMap(id=>
    pages.filter(p=>p.id===id&&!p.contextual&&(!p.parent||pins.includes(id))))
}

export function availablePins(pages:Page[],saved:string[]=[]){
  const valid=new Set(pages.filter(p=>!p.contextual).map(p=>p.id))
  const pins=saved.map(id=>id==='core-telephony'&&valid.has('numbers')?'numbers':id)
  return [...new Set(pins)].filter(id=>valid.has(id))
}
// Fixed workspace launchers and personal pins follow the same rules in
// Classic, in the thread rail and on the 3D application shelf.
export function launchers(pages:Page[],office:boolean,saved:string[]=[]){
  const officeMap=office&&pages.some(p=>p.id==='space')
  const permanent=office?pages.filter(p=>p.id==='aio'||p.id==='adspower'):[]
  const configurable=pages.filter(p=>!permanent.includes(p)&&(!officeMap||p.id!=='space'))
  return {officeMap,permanent,configurable,pins:availablePins(configurable,saved)}
}
export function favorites(session:Session,pages:Page[],saved:string[]=[]){
  const byRole:Partial<Record<NonNullable<Session['appRole']>,string[]>>={
    owner:['plan','leads','insights','finance','chat','calendar'],
    admin:['leads','plan','core-inbox','performance','chat','accounts'],
    manager:['leads','callbacks','calls','plan','chat','calendar'],
    buying_head:['insights','campaigns','finance','leads','chat','plan'],
    affiliate:['insights','campaigns','adLeads','plan','chat','finance'],
    affiliate_manager:['partners','leads','plan','chat','mail'],
    tech:['projects','sources','tools','plan','chat','calendar'],
    worker:['jobs','plan','calendar','chat','mail'],
    sales_head:['leads','core-client-handoffs','jobs','plan','chat','calendar'],
    finance:['finance','wallets','core-finance','core-budget','plan','chat'],
  }
  const preferred=monitoring(session)?['plan','chat','calendar','mail','finance','resources']:
    buyingLead(session)?['insights','campaigns','plan','chat','calendar','finance']:
    fullWorkspace(session)?byRole.owner:byRole[session.appRole!]
  const ids=['overview',...saved,...preferred??[],...personal,...menuPages(pages).map(p=>p.id)]
  const result=[...new Set(ids)].flatMap(id=>pages.filter(p=>p.id===id&&!p.contextual&&(!p.parent||saved.includes(id)))).slice(0,7)
  const chat=pages.find(p=>p.id==='chat')
  if(chat&&!result.includes(chat))result.splice(6,1,chat)
  return result
}

export function resolvePage(pages:readonly Page[],url:URL){
  url=canonicalWorkspaceUrl(url,pages)
  const path=url.pathname.replace(/\/$/,'').slice(1)
  const q=url.searchParams
  let tab=q.get('tab')||''
  const byId=(id:string)=>pages.find(p=>p.id===id)
  if(!path||path==='crm')return byId(q.get('view')||'overview')
  if(path==='core'){
    if(!tab)return byId('overview')
    if(tab==='tracker')return byId('partnerTracker')||byId('insights')
  }
  if(path==='finance')return byId('finance')
  if(path==='access')return byId('access')
  if(path==='admin'){
    if(q.has('lead')&&tab!=='dashboard'&&tab!=='review')tab='leads'
    if(tab==='projects')tab='desks'
    tab||='dashboard'
  }
  if(path==='manager'){
    tab=tab||q.get('view')||'leads'
    if(tab==='pipeline'||q.get('focus')==='duplicate')tab='leads'
  }
  if(path==='operations'){
    if((q.has('lead')||tab==='leads')&&byId('leads')?.panel==='admin')return byId('leads')
    if(q.has('job'))tab='jobs'
    else if(q.has('lead'))tab='leads'
    else if(!tab)return byId('allocation')||byId('intake')||pages.find(p=>p.panel===path)
  }
  if(path==='buyer/tracker')return byId('partnerTracker')
  if(path==='buyer')tab=q.get('view')||'insights'
  if(path==='owner')tab||='overview'
  if(path==='tech')tab||='projects'
  return pages.find(p=>p.panel===path&&p.tab===tab)
}
