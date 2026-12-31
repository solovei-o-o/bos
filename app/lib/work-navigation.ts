import {defaultSettings,layouts,type Layout,type SavedView,type Settings} from './work-views.ts'

export type Target={
  saved?:string; layout?:Layout; group?:'owner'|'priority'|'status'|'sprint'|'dueGroup'
  scope?:'mine'|'blocked'|'late'|'today'|'week'; range?:'week'|'month'|'quarter'|'year'
}
export type Phrase={name?:string;pin?:boolean;target?:Target}
const begin=/^(?:відкрий|покажи|покажіть|перемкни|відобрази|открой|переключи|open|show|switch to|view|פתח|הצג|הראה)\s+/iu
const link=/^(?:додай|добавь|закріпи|закрепи|прикріпи|постав|pin|add|הצמד|הוסף)\s+/iu
const types:[Layout,RegExp][]=[
  ['workload',/навантаженн|завантажен[ні]|нагрузк|загруженност|workload|team capacity|עומס/iu],
  ['gantt',/гант|gantt|графік задач|шкал[уа] час|timeline|גאנט|ציר זמן/iu],
  ['dashboard',/дашборд (?:план|завдан|задач|спринт)|(?:task|work|sprint|planner) dashboard|לוח מחוונים (?:למשימות|של המשימות)/iu],
  ['calendar',/календар.+(?:завдан|задач|спринт|дедлайн)|(?:task|sprint|deadline)s? calendar|יומן משימות/iu],
  ['board',/канбан|дошк[ау] (?:по |з |із )?(?:завдан|задач|спринт)|доск[ау] (?:с |по )?(?:задач|спринт)|kanban|(?:task|sprint) board|לוח משימות|קנבן/iu],
  ['table',/таблиц\p{L}* (?:по |із |з |с )?(?:завдан|задач)|(?:завдан|задач).*таблиц|task(?:s in a)? table|spreadsheet view|טבלת משימות/iu],
  ['list',/список (?:моїх |моих )?(?:завдан|задач)|(?:my )?task list|רשימת (?:ה)?משימות/iu],
]
export const normalizedTitle=(s:string)=>s.normalize('NFC').toLowerCase().trim().replace(/\s+/gu,' ')
export function workRequest(input:string):Phrase|undefined{
  if(input.length>172||/[\r\n]/u.test(input))return
  const text=normalizedTitle(input).replace(/[?!.…]+$/gu,'')
  const pin=link.test(text)
  if(!begin.test(text)&&!pin)return
  const query=text.replace(pin?link:begin,'').replace(/^(?:мені |мне |me |the |лі |לי )/iu,'')
  const named=/^(?:(?:моє|моё|мое|saved|my|збережене|сохраненное)\s+)?(?:подання|представление|вид|view|תצוגה|תצוגת|dashboard|дашборд|לוח מחוונים)\s+[«“"„'׳]([^»”"׳]{1,72})[»”"'׳](?: (?:на головн[уі]|на главную|to home|on home|לדף הבית))?$/iu.exec(query)
  if(named?.[1])return {name:named[1],pin}
  if(pin)return
  const choice=/^(?:подання|представление|сохранённое представление|saved view|view|תצוגה)\s+(.{1,72})$/iu.exec(query)
  if(choice)return {name:choice[1]}
  const layout=types.find(([,pattern])=>pattern.test(query))?.[0]
  if(!layout)return
  const target:Target={layout}
  if(/(?:за |по |by )(?:виконав|исполнител|люд|assignee|person|member)|לפי אחראי/iu.test(query))target.group='owner'
  else if(/(?:за |по |by )(?:пріоритет|приоритет|priorit)|לפי עדיפות/iu.test(query))target.group='priority'
  else if(/(?:за |по |by )(?:статус|status)|לפי סטטוס/iu.test(query))target.group='status'
  else if(/(?:за |по |by )(?:дедлайн|термін|срок|due)|לפי תאריך/iu.test(query))target.group='dueGroup'
  else if(/(?:за |по |by )(?:спринт|sprint)|לפי ספרינט/iu.test(query))target.group='sprint'
  if(/простроч|просроч|overdue|באיחור/iu.test(query))target.scope='late'
  else if(/заблок|blocked|חסומ/iu.test(query))target.scope='blocked'
  else if(/сьогодні|сегодня|today|היום/iu.test(query))target.scope='today'
  else if(/мої|моє|моих|мои |^my |mine|שלי/iu.test(query))target.scope='mine'
  if(/тиж|недел|week|שבוע/iu.test(query))target.range='week'
  else if(/місяц|месяц|month|חודש/iu.test(query))target.range='month'
  else if(/квартал|quarter|רבעון/iu.test(query))target.range='quarter'
  else if(/рік|год$|year|שנה/iu.test(query))target.range='year'
  return {target}
}
export function workLink(target:Target){
  const params=new URLSearchParams({view:'plan'})
  if(target.saved)params.set('saved',target.saved)
  else if(target.layout&&layouts.includes(target.layout)){
    params.set('layout',target.layout)
    if(target.group)params.set('group',target.group)
    if(target.scope)params.set('slice',target.scope)
    if(target.range)params.set('period',target.range)
  }
  return '/crm?'+params.toString()
}
export function fromLocation(params:URLSearchParams):Settings|undefined{
  const layout=layouts.find(k=>k===params.get('layout'))
  const scope=params.get('status')==='overdue'?'late':params.get('slice')
  if(!layout&&scope!=='late')return
  const settings=defaultSettings(layout??'list')
  const group=params.get('group'),range=params.get('period')
  if(group&&['status','owner','priority','sprint','dueGroup'].includes(group))settings.group=group
  if(range==='week'||range==='month'||range==='quarter'||range==='year')settings.range=range
  if(scope==='mine')settings.rules.push({key:'owner',op:'mine',value:''})
  if(scope==='late')settings.rules.push({key:'due',op:'overdue',value:''})
  if(scope==='blocked')settings.rules.push({key:'status',op:'is',value:'blocked'})
  if(scope==='today')settings.rules.push({key:'due',op:'today',value:''})
  return settings
}
export function primaryDashboard(views:SavedView[],id?:string){
  return views.find(v=>!v.archived&&v.options.layout==='dashboard'&&v.id===id)
}
