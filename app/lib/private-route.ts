// A tiny deterministic pre-router used in the native owner's private pipe.
// Only an approved intent reaches the office. A typed create command stays
// in the local editor. It is never answered by a model or submitted by it.
import {messageRequest} from './message-request.ts'
import {topicFor,businessIn} from './assistant.ts'
import {ownerIndex,ownerRequest,type OwnerKey} from './owner-actions.ts'
import {createRequest,layoutRequest,studioRequest,openNow} from './workspace-agent.ts'

export const officeShortcuts=(Object.keys(ownerIndex) as OwnerKey[]).map(id=>`owner${id}` as const)
export const nativeCommands=['leads','adu','visits','plan','studio','calendar','team','traffic','campaigns','calls',
  'finance','review','progress','inbox','mail','services','dashboard','autopilot','owner','pilot','business','operations','businessweek','businessmonth','personalusage',...officeShortcuts] as const
export type NativeCommand=typeof nativeCommands[number]
export function localEditor(text:string){
  const q=text.trim()
  if(!q||q.includes('[[')||q.length>900||/^(?:як |как |how |what |can you explain |איך |не |do not |don't |אל )/iu.test(q))return
  if(messageRequest(q))return 'message'
  const form=createRequest(q)
  if(form)return form
  if(studioRequest(q)&&!openNow(q))return 'studio'
  if(layoutRequest(q))return 'layout'
}
export function officeRead(text:string):NativeCommand|undefined{
  const q=text.trim().toLowerCase()
  if(q.length>420||q.includes('[[')||/\n|(?:^|\s)(?:не (?:показуй|показывай|відкривай|открывай)|don['’]t|do not open|אל תפתח)/iu.test(q))return
  if(/^(?:покажи |відкрий |покажи мне |show |open |הצג )?(?:мої токени|мої ліміти|токени (?:codex|core)|токены (?:codex|core)|codex (?:usage|tokens)|טוקנים של codex)$/u.test(q))return 'personalusage'
  if(/^(?:покажи |відкрий |открой |show |open |הצג )?(?:робочі дані|дані компанії|реальні дані|данные компании|company data|live data|נתוני החברה)$/u.test(q))return 'business'
  if(/(?:статус[иы]? |огляд |сводк[ау] |черг[ау] |статистик[ау] |прочитан[^ ]* |queue |status |תור )(?:[\p{L} ]{0,24})?(?:crm|срм)|(?:crm|срм)\s+(?:status|статус[иы]?|queue|огляд|черг[ау])|(?:непрочитан|unread|לא נקרא).*(?:crm|срм)/u.test(q))return 'operations'
  if(/^(?:(?:покажи|відкрий|открой|show|open|הצג|פתח) )?(?:дії власника|меню власника|действия владельца|owner actions|פעולות בעלים)$/u.test(q))return 'owner'
  const action=ownerRequest(q)
  if(action==='messages')return 'team'
  if(action==='talk')return 'pilot'
  if(action)return `owner${action}`
  if(studioRequest(q)&&!openNow(q))return
  const topic=topicFor(q)
  if((topic==='sales'||topic==='leads')&&!/(?:тест|test|בדיק)/u.test(q)){
    if(/тижд|7 дн|недел|7 days|week|שבוע/u.test(q))return 'businessweek'
    if(/30 дн|30 days|30 יום/u.test(q))return 'businessmonth'
  }
  if(topic==='leads')return businessIn(q)==='adu'?'adu':'leads'
  if(topic==='sales')return 'visits'
  if(topic==='delivery')return 'progress'
  if(topic==='invoices')return 'finance'
  if(topic==='ads')return 'traffic'
  if(/^(?:автопілот|автопилот|autopilot|טייס אוטומטי)$/.test(q))return 'autopilot'
  if(openNow(q)){
    const keys:[NativeCommand,RegExp][]=[
      ['team',/діалог|диалог|команд|чат|месе|месс|team|chats?|צוות|צ[׳’'״]?אט/u],
      ['dashboard',/головн|главн|дашборд|dashboard|home|דף הבית/u],
      ['studio',/студі|студи|studio|סטודיו/u],['calendar',/календар|calendar|יומן/u],
      ['plan',/план|задач|завдан|tasks|planner|משימות/u],['finance',/фінанс|финанс|finance|כספים/u],
      ['traffic',/траф[іи]к|traffic|ביצועים/u],['campaigns',/кампан|campaign|קמפיין/u],
      ['mail',/пошт|почт|mail|דואר/u],['calls',/дзвінк|звонк|calls|שיחות/u],
      ['services',/сервіс|сервис|services|שירות/u],
    ]
    return keys.find(([,rx])=>rx.test(q))?.[0]
  }
}
