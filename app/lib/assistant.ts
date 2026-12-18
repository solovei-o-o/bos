import {words,type Language} from './journey.ts'
import type {Position} from './team-roles.ts'

export type Topic='leads'|'sales'|'delivery'|'invoices'|'calls'|'ads'|'priority'
export {assistantPath} from './assistant-adapters.ts'
export const assistantChat='/crm?view=chat&mode=copilot'
export const taskControl='/crm?view=plan&pane=control'
export const standingsPath='/crm?view=plan&pane=standings'

export function priorities(position:Position,lang:Language){
  const t=words(lang)
  const sales=t('Мій план на день','Мой план на день','My daily plan','תוכנית היום שלי')
  const control=t('Що блокує команду?','Что блокирует команду?','What is blocking the team?','מה חוסם את הצוות?')
  const focus=t('Мій пріоритет','Мой приоритет','My priority','העדיפות שלי')
  const calls=t('Кому передзвонити?','Кому перезвонить?','Who needs a callback?','למי לחזור?')
  const finance=t('Що потребує звірки?','Что требует сверки?','What needs reconciliation?','מה דורש התאמה?')
  const ads=t('Результат Meta Ads','Результат Meta Ads','Meta Ads performance','ביצועי Meta Ads')
  switch(position){
    case 'founder':case 'founder_assistant':return [sales,control,finance]
    case 'devops':return [focus,sales,control]
    case 'project_manager':return [control,t('Прострочені задачі команди','Просроченные задачи команды','Overdue team tasks','משימות צוות באיחור')]
    case 'meta_ads':return [ads,sales,control]
    case 'garage':return [sales,calls]
    case 'adu':return [calls,focus]
    case 'finance':return [finance,sales]
    case 'staff':return [focus]
  }
}
// Do not take over a task title, a dated plan or an explicit action request.
// These are read-only conversations; an LLM never resolves grants or actions.
export function topicFor(value:string):Topic|undefined{
  if(intakeQuery(value))return 'leads'
  if(value.length<160&&/^(?:покажи|покажіть|покажите|show me|tell me about|дай) /iu.test(value)&&
    /(?:виїзд|выезд|garage (?:sales|visits)|tech(?:nician)? visits)/iu.test(value))return 'sales'
  if(value.length>160||/^(?:де\s|где\s|покажи\s|відкрий\s|открой\s|where\b|show me\b|open\b|איפה\s|פתח\s)/iu.test(value)||/\n|\d{4}-\d\d-\d\d|^(?:створи|создай|заплан|додай|добавь|create|add |plan |schedule |צור |הוסף )/iu.test(value))return
  if(/^(?:мій пріоритет|мой приоритет|my priority|העדיפות שלי|що важливо зараз|який пріоритет|наш пріоритет|our priority|що важливого в моєму відділі)$/iu.test(value))return 'priority'
  if(/(?:блокує команду|блокирует команду|заблоковані задачі|заблоковані завдання|blocked tasks|blocking the team|прострочен[іи].*(?:команд|задач|завдан)|просрочен.*(?:команд|задач)|overdue team tasks|team progress|виконання (?:задач|завдань)|משימות צוות|חוסם את הצוות)/iu.test(value))return 'delivery'
  if(/(?:передзвонити|перезвонить|передзвони|перезвоны|needs a callback|callbacks due|למי לחזור)/iu.test(value))return 'calls'
  if(/(?:звірки|звірити платежі|сверки|reconciliation|unmatched payments|דורש התאמה)/iu.test(value))return 'invoices'
  if(/(?:результат.*meta|meta (?:ads )?(?:performance|results)|показники реклами|реклама meta|бюджет meta|ביצועי meta)/iu.test(value))return 'ads'
  if(/(?:виїзд|виізд|выезд|garage (?:doors )?(?:sales|visits|bookings|performance)|tech(?:nician)? (?:visits|callouts)|продаж.*(?:garage|гараж)|(?:гараж|garage).*(?:продаж|заявк|візит|бронюван)|ביקורים של garage|ביקורי טכנאים)/iu.test(value))return 'sales'
}

export const intakePrompt=(lang:Language)=>words(lang)('Дай апдейт по лідах','Дай сводку по лидам','Give me a lead update','עדכון על הפניות')
export function intakeQuery(text:string){
  if(text.length>360||/\n|\d{4}-\d\d-\d\d|^(?:створи|создай|відкрий|открой|де |где |заплан|додай|добавь|create|where |open |add |plan |schedule |פתח |צור |הוסף )/iu.test(text))return false
  return /(?:(?:^|[^\p{L}])[лЛ][іи]д|\bleads?\b|заяв(?:ок|к|о[кч])|פניות|לידים)/iu.test(text)&&
    /(?:апдейт|апдэйт|оновлення|по ліда|по ліду|звіт|зведення|сводк|отчет|отчёт|по лида|порівняй|сравни|ск[іо]льк|статус|зайшло|надійшло|сьогодні|сегодня|нових|новых|кількість|динамік|сравнен|надійшл|змінил|оперативн|сколько|\b(?:compare|how many|status|statuses|update|report|overview|summary|breakdown|today|new|incoming)\b|עדכון|כמה|מצב|היום|סטטוס|^(?:(?:garage|adu) )?(?:ліди|лиды|leads|заявки|פניות|לידים)$)/iu.test(text)
}
export const businessIn=(value:string)=>/(?:\badu\b|аду)/iu.test(value)?'adu' as const:/(?:garage|гараж)/iu.test(value)?'garage' as const:undefined
