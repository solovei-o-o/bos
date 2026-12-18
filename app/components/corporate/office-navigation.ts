import {ukText} from '../i18n/uk.ts'
import type {Locale} from '../i18n/core'
import type {AppRole} from '../leadgen/types'
import type {LaunchWord} from './launch-copy'

export const sections = [
  {label:'workspace',items:['today','inbox','node-work','goals','planning','client-handoffs','updates']},
  {label:'communications',items:['chat','messenger','mail','telephony','community','handoffs']},
  {label:'tools',items:['modules','publishing','materials']},
  {label:'control',items:['finance','budget','growth','onboarding','audit']},
] as const satisfies readonly {label:LaunchWord;items:readonly string[]}[]

export type Area = (typeof sections)[number]['items'][number]
const allAreas: Area[] = sections.flatMap(group=>[...group.items] as Area[])
const financial: readonly AppRole[] = ['owner','admin','finance']
const permissions: Partial<Record<Area,readonly AppRole[]>> = {
  growth:financial, budget:financial, finance:financial,
  'client-handoffs':['owner','admin','manager','sales_head'],
  publishing:['owner','admin'], telephony:['owner','admin'],
  materials:['owner','admin','affiliate_manager','affiliate','buying_head'],
}

export function allowedAreas(role:AppRole) {
  return allAreas.filter(id=>{
    if(role==='affiliate'&&(id==='community'||id==='node-work'))return false
    const roles=permissions[id]
    return !roles||roles.includes(role)
  })
}

export function quickAreas(role:AppRole):Area[] {
  switch(role) {
    case 'finance':return ['chat','finance','budget','inbox']
    case 'owner':return ['chat','today','inbox','planning']
    case 'admin':return ['chat','inbox','planning','onboarding']
    case 'manager':case 'sales_head':return ['chat','today','inbox','client-handoffs']
    case 'buying_head':case 'affiliate_manager':case 'affiliate':return ['chat','today','inbox','materials']
    default:return ['chat','today','inbox','node-work']
  }
}

const keywords: Partial<Record<Area,Record<Locale,string>>> = {
  finance:{uk:ukText('календарь платежи оплаты проводки зарплата выплаты расходы транзакции источники отчёт'), en:'payments transaction ledger payroll costs payouts calendar revenue source report',ru:'календарь платежи оплаты проводки зарплата выплаты расходы транзакции источники отчёт',he:'תשלומים שכר הוצאות עסקה עסקאות יומן לוח שנה מקורות דוח'},
  planning:{uk:ukText('календарь задачи спринты расписание проекты'), en:'calendar schedule tasks sprints projects',ru:'календарь задачи спринты расписание проекты',he:'לוח שנה משימות ספרינטים לו״ז פרויקטים'},
  publishing:{uk:ukText('лендинг домены ссылки'), en:'landing pages domain links',ru:'лендинг домены ссылки',he:'דפי נחיתה דומיין קישורים'},
  materials:{uk:ukText('креативы реклама'), en:'creatives ad assets media',ru:'креативы реклама',he:'יצירות מודעות פרסום'},
  budget:{uk:ukText('финансовый план прогноз'), en:'financial plan forecast',ru:'финансовый план прогноз',he:'תכנית פיננסית תחזית'},
  telephony:{uk:ukText('звонки телефон провайдеры Twilio SIP'), en:'voice calls phone providers Twilio SIP',ru:'звонки телефон провайдеры Twilio SIP',he:'טלפון שיחות ספקים Twilio SIP'},
  messenger:{uk:ukText('чат сообщения команда'), en:'chat messages team',ru:'чат сообщения команда',he:'צ׳אט הודעות צוות'},
  onboarding:{uk:ukText('обучение команда'), en:'team training',ru:'обучение команда',he:'הדרכת צוות'},
  today:{uk:ukText('bOS Core моя работа главная'), en:'bOS Core my work home',ru:'bOS Core моя работа главная',he:'bOS Core העבודה שלי בית'},
  chat:{uk:ukText('Dot CRM ассистент агент'), en:'Dot CRM assistant agent',ru:'Dot CRM ассистент агент',he:'Dot CRM עוזר סוכן'},
}

export function findAreas(permitted:Area[],query:string,locale:Locale,name:(id:Area)=>string) {
  const words=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return permitted.filter(id=>{
    const terms=[name(id),id,keywords[id]?.[locale]??''].join(' ').toLocaleLowerCase()
    return words.every(word=>terms.includes(word))
  })
}

// The last position belongs to the section directory when a deep link is outside the four shortcuts.
export function adjacentShortcut(pinned:Area[], current:Area, step:'previous'|'next'):Area|undefined {
  const found = pinned.indexOf(current)
  const index = found === -1 ? pinned.length : found
  return pinned[index + (step === 'next' ? 1 : -1)]
}
