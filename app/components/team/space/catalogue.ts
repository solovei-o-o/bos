import type {LucideIcon} from 'lucide-react'
import {Blocks,BookOpen,CalendarDays,ChartNoAxesCombined,ChartCandlestick,ContactRound,
  Layers3,MessagesSquare,Network,ShieldCheck,Sparkles,Wallet,ClipboardCheck,Sun} from 'lucide-react'
import {ui,localizedDate} from '../../i18n/interface'
import {kyivDay} from '../../../lib/team'
import type {Desk} from '../tools'
import type {Summary} from '../suite'
import type {Page} from '../../../lib/team-navigation'
import type {words} from '../../../lib/journey'
import {taskPath} from '../../../lib/messenger'
import type {Daily} from '../../../lib/daily'
import type {Shape,SceneName} from './layout'

export type MapInfo=Pick<Summary,'company'|'release'|'counts'|'owner'|'standards'>&{configured?:number}
export type Door={label:string;page:string;href?:string;action?:string}
export type Place={shape:Shape;id:string;icon:LucideIcon;name:string;note:string;links:Door[];count?:number}
type Args={pages:Page[];desk:Desk;badges:Record<string,number>;scene:SceneName;failed:boolean;
  today?:Daily;summary?:MapInfo;w:ReturnType<typeof words>}

export function places({pages,desk,badges,scene,summary,today,failed,w}:Args):Place[]{
  const visible=new Map(pages.map(p=>[p.id,p]))
  const has=(id:string)=>visible.has(id)
  const to=(id:string)=>({page:id,label:ui(visible.get(id)?.name??'')})
  const links=(...ids:string[])=>ids.filter(has).map(to)
  const c=summary?.owner&&desk.owner?summary.counts:undefined
  const teamUnread=failed?undefined:Math.max(0,badges.chat-badges.service)
  const unread=w('Непрочитаних','Непрочитанных','Unread','לא נקראו')
  const pending=failed?undefined:desk.finance?.pending
  const review=w('Чекають рішення','Ожидают решения','Pending approval','בהמתנה לאישור')
  const count=(value:number|undefined,label:string,fallback:string)=>value==null?fallback:label+' · '+value
  const office=w('Робоче місце','Рабочее место','My desk','שולחן העבודה')
  const act=w('До робочого дня','К рабочему дню','Open my day','פתיחת היום שלי')
  const meet=!failed?desk.meetings[0]:undefined
  const schedule=meet?'/crm?view=calendar&'+new URLSearchParams({day:kyivDay(new Date(meet.starts)),meeting:meet.id}):undefined
  const calendar:Place={id:'calendar',shape:'agenda',name:ui('Календар'),icon:CalendarDays,
    note:meet?w('Найближча зустріч','Ближайшая встреча','Next meeting','הפגישה הבאה')+' · '+
      localizedDate({day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(meet.starts)):
      w('Зустрічі й вільний час','Встречи и свободное время','Meetings and availability','פגישות וזמן פנוי'),
    links:[{...to('calendar'),href:schedule},...links('docs')]}
  const pocket=(label:string)=>scene==='workspace'&&has('chat')&&has('plan')&&has('calendar')?[{page:'pocket',label}]:[]
  if(calendar.links.length)calendar.links.splice(1,0,...pocket(w('Розклад','Расписание','Schedule','לוח זמנים')))
  const team:Place={id:'chat',shape:'team',name:w('Команда','Команда','Team','צוות'),icon:MessagesSquare,
    note:count(teamUnread,unread,w('Розмови з колегами','Диалоги с коллегами','Conversations with colleagues','שיחות עם עמיתים')),
    count:teamUnread,links:[...pocket(w('Поговорити','Обсудить','Talk here','שיחה כאן')),...links('chat','staff')]}
  const first=today?.focus[0]
  const next=first?taskPath(first.id,first.day):undefined
  const tasks:Place={id:'plan',shape:'tasks',name:ui('Завдання'),icon:ClipboardCheck,
    note:today?w('Відкриті','Открытые','Open','פתוחות')+' · '+today.counts.open+'   /   '+
      w('Термінові','Срочные','Urgent','דחופות')+' · '+today.counts.urgent:
      w('План дня та спринти','План дня и спринты','My plan and sprints','תכנית יומית וספרינטים'),
    links:[...pocket(w('Фокус','Фокус','Focus','מיקוד')),...links('plan'),...next?[{page:'plan',href:next,label:w('До першої задачі','К первой задаче','First task','משימה ראשונה')}]:[],...links('review')].slice(0,3),
    count:today?.counts.urgent}
  const notes:Place={id:'docs',shape:'notes',name:w('Бібліотека','Библиотека','Library','ספרייה'),icon:BookOpen,
    note:count(summary?.standards,w('Розділи стандартів','Разделы стандартов','Standards sections','סעיפי נהלים'),
      w('Документи та правила команди','Документы и правила команды','Team documents and policies','מסמכי צוות ונהלים')),
    links:links('resources','docs','mail')}
  const finance:Place={id:'finance',shape:'ledger',icon:Wallet,name:ui('Фінанси'),
    note:count(pending,review,ui('Фінансові запити')),links:[...(has('finance')&&(desk.owner||desk.role==='finance')?[{page:'finance',action:'finance-ledger',label:'bOS Finance',href:'/crm?view=finance&show=ledger'}]:[]),...links('finance','flexcard','wallets','core-budget')],count:failed?undefined:badges.finance}
  const sales:Place={id:'service',shape:'sales',icon:ContactRound,name:'CRM',
    note:c?ui('Заявки')+' · '+c.leads+'   /   '+w('Продажі','Продажи','Sales','מכירות')+' · '+c.sold:
      count(has('service')&&!failed?badges.service:undefined,unread,ui('Клієнтські діалоги')),
    count:failed?undefined:badges.service,links:links('service','leads','performance','calls').slice(0,3)}
  const traffic:Place={id:'traffic',shape:'traffic',icon:ChartNoAxesCombined,name:'Tracker',
    note:count(c?.campaigns,w('Активні кампанії','Активные кампании','Active campaigns','קמפיינים פעילים'),ui('Аналіз трафіку')),
    links:links('traffic','studio','campaigns','quality')}
  const profile:Place={id:'profile',shape:'access',icon:ShieldCheck,name:w('Доступ','Доступ','Access','גישה'),
    note:count(c?.members,w('Активні учасники','Активные участники','Active members','חברים פעילים'),ui('Мій профіль')),
    links:links('rights','accounts','profile')}
  if(scene==='core')return [
    {id:'suite',shape:'nucleus',icon:Blocks,name:'bOS Core',note:summary?summary.company+'  ·  v'+summary.release:
        w('Простір компанії','Пространство компании','Company workspace','מרחב החברה'),
      links:[{page:'suite',label:w('Усі модулі','Все модули','All modules','כל המודולים')},...links('resources')]},
    has('service')?sales:finance,
    has('traffic')?traffic:notes,
    has('trading')?{id:'trading',shape:'trading',icon:ChartCandlestick,name:'Trading',
      note:w('Навчальний режим','Учебный режим','Practice mode','מצב תרגול'),links:links('trading')}:calendar,
    {id:'workspace',shape:'office',icon:Layers3,name:'Workspace',
      note:count(c?.projects,w('Активні проєкти','Активные проекты','Active projects','פרויקטים פעילים'),office),
      links:[{page:'space',href:'/crm?view=space',label:w('До офісу','В офис','Enter office','כניסה למשרד')},...links('overview','chat')]},
    profile,
    {id:'connect',shape:'links',icon:Network,name:w('Підключення','Подключения','Connections','חיבורים'),
      note:count(summary?.configured,w('Налаштування сервісів на сервері','Настройки сервисов на сервере','Configured server options','אפשרויות שרת שהוגדרו'),
        w('Облікові записи та інтеграції','Аккаунты и интеграции','Accounts and integrations','חשבונות וחיבורים')),
      links:[{page:'suite',href:'/crm?view=suite&pane=connections',label:w('Сервіси','Сервисы','Services','שירותים')},
        {page:'profile',href:'/crm?view=profile&pane=links',label:w('Мої акаунти','Мои аккаунты','My accounts','החשבונות שלי')}]}
  ]
  const work=has('traffic')&&desk.role!=='owner'&&desk.role!=='admin'?traffic:has('service')?sales:has('traffic')?traffic:finance
  const other=work===finance||(!desk.owner&&desk.role!=='finance'&&!desk.approver&&!has('traffic'))?notes:work!==traffic&&has('traffic')?traffic:finance
  return [
    {id:'assistant',shape:'agent',icon:Sparkles,name:w('Помічник','Помощник','Assistant','עוזר'),
      note:w('Обери робочу зону або відкрий особистий чат','Выбери зону или открой личный чат','Pick a station or open your private chat','בחירת תחנה או פתיחת צ׳אט אישי'),
      links:[{page:'copilot',label:w('До помічника','К помощнику','Ask assistant','שיחה עם העוזר')},{page:'guide',label:w('Проведи мене','Проведи меня','Guide me','סיור אישי')}]},
    tasks,calendar,work,team,
    {id:'overview',shape:'focus',icon:Sun,name:ui('Мій день'),
      note:count(today?.counts.due,w('Дедлайн сьогодні','Срок сегодня','Due today','לביצוע היום'),office),
      links:[{page:'overview',label:act},...links('mail','docs')]},
    other
  ]
}

// Local, deterministic and permissions-scoped. A tour can highlight a place.
// Only the person can open its actual CTA, send a draft or make a decision.
export function itinerary(stops:Place[],desk:Desk,today:Daily|undefined,disabled:boolean){
  const entries=stops.map(s=>s.id).slice(1)
  if(disabled)return entries
  const soon=desk.meetings[0]&&Date.parse(desk.meetings[0].starts)<=Date.now()+30*60000
  const count=(id:string)=>stops.find(s=>s.id===id)?.count
  const queue=[
    soon?'calendar':'',
    count('service')?'service':'',
    count('finance')?'finance':'',
    today&&(today.counts.urgent||today.counts.late||today.counts.due)?'plan':'',
    count('chat')?'chat':'',
    'overview','plan','calendar',...entries
  ]
  return [...new Set(queue)].filter(id=>entries.includes(id))
}
