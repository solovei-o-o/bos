import {api} from '../../api'
import {team,type Desk} from '../tools'
import type {Page} from '../../../lib/team-navigation'
import type {Daily} from '../../../lib/daily'
import type {Language} from '../../../lib/journey'
import {ui} from '../../i18n/interface'
import {currencies,endpoint,printer,portal,stamp,type Book,type Label} from '../ledger/model'
import type {MapInfo} from './catalogue'

// Only a known local command may choose a view. Neither provider text, a
// pasted URL nor the action of another person can be executed as a command.
export const shortcutsFor=(w:Label)=>[
  ['finance',w('Касовий розрив','Кассовый разрыв','Cash shortfall','פער תזרימי')],
  ['leads',w('Огляд заявок','Обзор заявок','Lead overview','סקירת פניות')],
  ['service',w('Діалоги з клієнтами','Диалоги с клиентами','Customer chats','שיחות עם לקוחות')],
  ['traffic',w('Мій трекер','Мой трекер','My tracker','מעקב תנועה')],
  ['plan',w('План на день','План на день','Plan my day','תכנון היום שלי')],
  ['calendar',ui('Календар')],['chat',ui('Чат')],['docs',ui('Документи')],
  ['suite','bOS Core'],['aio','AIO'],['adspower','AdsPower'],
] as const

const topics:[string,RegExp][]=[
  ['finance',/фінанс|финанс|кас[оа]|cash|income|budget|finance|розрив|разрыв|заборг|витрат|расход|תזרימ|תקציב|כספ/iu],
  ['calendar',/календар|зустріч|встреч|мітинг|meeting|calendar|פגיש|יומן/iu],
  ['leads',/(?<!\p{L})лід(?:и|ів|а|у|ами|ах)?(?!\p{L})|заяв[ок]|(?<!\p{L})лид(?:ы|а|ов|у|ами|ах)?(?!\p{L})|\bleads?\b|передзвон|перезвон|\bcall[ -]?backs?\b|פניות|ליד/iu],
  ['service',/\bcrm\b|клієнт|клиент|customer|לקוחות/iu],
  ['adspower',/ads\s?power/iu],['aio',/\baio\b/iu],
  ['traffic',/траф[іи]к|кампан[іи]|трекер|tracker|traffic|campaign|קמפיי|תנועה/iu],
  ['plan',/план|задач|завдан|термінов|task|today|plan|משימ|תכנון/iu],
  ['chat',/команд|чат|team|chat|צוות|שיח/iu],['docs',/документ|docs?|מסמכ/iu],
  ['suite',/\bcore\b|ядро|ליבה/iu],['trading',/трейдинг|trading|מסחר/iu]
]
export function destination(text:string,pages:Page[],forced?:string){
  const clean=text.trim().toLowerCase()
  const exact=pages.find(p=>p.id!=='space'&&[p.id,p.name,ui(p.name)].some(v=>v.toLowerCase()===clean))
  const target=forced??exact?.id??topics.find(([,pattern])=>pattern.test(clean))?.[0]
  if(target==='space')return
  return pages.find(p=>p.id===target)
}
type Cohort={received:number;valid:number;new:number;contacting:number;noAnswer:number;callback:number;confirmed:number;other:number}
type Snapshot={current:Cohort;previous:Cohort}
export type Insight={heading:string;detail:string;cta?:string;href?:string;source:string;
  compare?:{now:string;before:string;lines:{label:string;value:number;earlier:number}[]}}
function leadAnswer({current:c,previous:p}:Snapshot,w:Label,href:string):Insight{
  const label=w('Заявки за 24 год','Заявки за 24 ч','Leads in 24h','פניות ב־24 שעות')
  const lines:[keyof Cohort,string][]=[
    ['received',w('Надійшло','Поступило','Received','התקבלו')],
    ['valid',w('Валідні','Валидные','Valid','תקינות')],
    ['new',w('Нові','Новые','New','חדשות')],
    ['contacting',w('В роботі','В работе','Contacting','בטיפול')],
    ['noAnswer',w('Без відповіді','Нет ответа','No answer','ללא מענה')],
    ['callback',w('Передзвонити','Перезвонить','Callback','חזרה')],
    ['confirmed',w('Підтверджені','Подтверждены','Confirmed','מאושרות')],
    ['other',w('Інші статуси','Другие статусы','Other statuses','שאר המצבים')]
  ]
  const delta=c.received-p.received
  return {
    heading:label+' · '+c.received+(delta!==0?' ('+(delta>0?'+':'−')+Math.abs(delta)+')':''),
    detail:w('Поточні статуси валідних заявок. Тестові записи виключено.',
      'Текущие статусы валидных заявок. Тестовые записи исключены.',
      'Current statuses of valid leads. Test records are excluded.',
      'מצב נוכחי של פניות תקינות. רשומות בדיקה הוחרגו.'),
    source:'bOS CRM',cta:w('Відкрити заявки','Открыть заявки','Open leads','פתיחת פניות'),href,
    compare:{now:w('Останні 24 год','За 24 ч','Last 24h','24 ש׳ אחרונות'),
      before:w('Попередні 24 год','Прошлые 24 ч','Prior 24h','24 ש׳ קודמות'),
      lines:lines.map(([key,label])=>({label,value:c[key],earlier:p[key]}))}
  }
}
export async function inspect(page:Page,text:string,d:Desk,locale:Language,w:Label,signal:AbortSignal):Promise<Insight>{
  const heading=ui(page.name),cta=w('Відкрити','Открыть','Open','פתיחה')+' · '+heading,href='/crm?view='+encodeURIComponent(page.id)
  if(d.owner&&page.id==='leads')return leadAnswer(await api<Snapshot>('/api/bos/core?lead-brief',{signal}),w,href)
  if(page.id==='finance'&&(d.owner||d.role==='finance')){
    const currency=currencies.find(k=>new RegExp('\\b'+k+'\\b','i').test(text))??'USD'
    const day=(n:number)=>new Date(Date.now()+n*86400000).toISOString().slice(0,10)
    const b=await api<Book>(endpoint+'?'+new URLSearchParams({currency,from:day(-29),to:day(0),page:'0',month:day(0).slice(0,7)}),{signal})
    const gap=b.forecast.shortfall,f=printer(locale,currency)
    const fmt=(v:number)=>f(Math.abs(v))+' '+currency
    const title=gap?w('Не вистачить','Не хватит','Shortfall','חוסר')+' '+fmt(gap.amount)+' · '+stamp(locale)(gap.date):
      w('Прогноз без касового розриву','Прогноз без кассового разрыва','No projected cash shortfall','לא צפוי פער תזרימי')
    const detail=[w('На рахунках','На счетах','Cash','מזומן')+' '+f(b.cashFlow.closing)+' '+currency,
      w('Прострочено','Просрочено','Overdue','בפיגור')+' '+fmt(b.forecast.overdue),
      gap?w('Порівняй сценарії перед рішенням.','Сравни сценарии перед решением.','Compare scenarios before deciding.','כדאי להשוות תרחישים לפני החלטה.'):undefined
    ].filter(Boolean).join('  ·  ')
    return {heading:title,detail,source:'bOS Finance',cta:gap?w('Порівняти сценарії','Сравнить сценарии','Compare scenarios','השוואת תרחישים'):cta,href:portal+'&currency='+currency}
  }
  if(page.id==='plan'||page.id==='overview'){
    const day=await api<Daily>(team+'day?lang='+locale,{signal})
    const n=day.counts
    return {heading,cta,href,source:'Workspace',detail:[w('Відкриті','Открытые','Open','פתוחות')+' '+n.open,
      w('Термінові','Срочные','Urgent','דחופות')+' '+n.urgent,w('На сьогодні','На сегодня','Due today','להיום')+' '+n.due].join('  ·  ')}
  }
  if(d.owner&&['service','traffic','suite'].includes(page.id)){
    const c=(await api<MapInfo>('/api/bos/core?space',{signal})).counts
    if(c){
      const detail=page.id==='traffic'?w('Активні кампанії','Активные кампании','Active campaigns','קמפיינים פעילים')+' · '+c.campaigns:
        page.id==='service'?ui('Заявки')+' · '+c.leads+'   /   '+w('Продажі','Продажи','Sales','מכירות')+' · '+c.sold:
        w('Активні учасники','Активные участники','Active members','חברים פעילים')+' · '+c.members
      return {heading,detail,source:'Core',cta,href}
    }
  }
  const detail=page.id==='calendar'?w('Майбутні зустрічі','Будущие встречи','Upcoming meetings','פגישות קרובות')+' · '+d.meetings.length:
    w('Можеш продовжити в цьому розділі.','Можно продолжить в этом разделе.','Continue in this section.','אפשר להמשיך בחלק הזה.')
  return {heading,detail,source:'Workspace',cta,href}
}
