import {dayOffset,kyivDay} from '../../lib/team.ts'
import {kyivMinutes,minuteText} from '../../lib/workday.ts'
import {crmProjects} from '../../lib/team-roles.ts'
import dictionary from '../../lib/astra-strings/strings.json' with { type: 'json' }
import {words,languages,type Language} from '../../lib/journey.ts'
import {leadScope} from '../leadgen.ts'
import {manualContactSql} from '../manual-contact.ts'
import type {Team} from './access.ts'
import {midnight} from './expedition.ts'
import {buyingScope} from './outcomes.ts'

export type Business=keyof typeof crmProjects
export const canSeeIntake=(_team:Team):boolean=>false
export const businessFor=(t:Team,request?:Business):Business=>request??(t.position==='adu'?'adu':'garage')

// Compare intake after the same elapsed part of each Kyiv day. On a clock
// change a window may be shorter. Never let it run into the next local day.
export function periods(at:Date){
  const date=kyivDay(at),elapsed=at.getTime()-Date.parse(midnight(date))
  return Array.from({length:8},(_,i)=>{
    const day=dayOffset(date,-i),from=midnight(day)
    const ends=Date.parse(midnight(dayOffset(day,1)))
    const to=new Date(Math.min(ends-1,Date.parse(from)+elapsed)).toISOString()
    return {day,from,to}
  })
}
type Intake={day:string;total:number;fresh:number;contacting:number;na:number;callback:number;confirmed:number;rejected:number;other:number;due:number}
const round=(n:number)=>Math.round(n*10)/10

export async function leadUpdate(t:Team,requested?:Business,at=new Date()){
  if(!canSeeIntake(t))return null
  const business=businessFor(t,requested),buyer=!t.full&&t.buyer
  if(!buyer&&!t.full&&t.position!==business)return null
  const project=crmProjects[business]
  const scope=buyer?await buyingScope(t,project):leadScope(t.actor)
  if(!scope)return null
  const windows=periods(at)
  // Status is the current outcome of each intake cohort, not a reconstruction
  // of yesterday's queue. A callback due is a subset of callback, never added.
  const {results}=await t.db.prepare(`WITH span AS (
      SELECT json_extract(value,'$.day') AS day,json_extract(value,'$.from') AS start,
        json_extract(value,'$.to') AS finish FROM json_each(?)
    ), leads AS (SELECT span.day,l.id,l.confirmation_status AS status,
      l.confirmation_status='callback' AND l.callback_at<=? AND ${manualContactSql('l')} AS due
      FROM span LEFT JOIN lg_leads l ON l.workspace_id=? AND l.project_id=?
        AND l.created_at BETWEEN span.start AND span.finish
        AND l.is_test=0 AND l.quality_status='valid' AND l.duplicate_of IS NULL AND (${scope.sql}))
    SELECT day,count(id) AS total,
      count(id) FILTER(WHERE status IN ('new','pending','not_started')) AS fresh,
      count(id) FILTER(WHERE status='contacting') AS contacting,
      count(id) FILTER(WHERE status='no_answer') AS na,
      count(id) FILTER(WHERE status='callback') AS callback,
      count(id) FILTER(WHERE status='confirmed') AS confirmed,
      count(id) FILTER(WHERE status='rejected') AS rejected,
      count(id) FILTER(WHERE due) AS due
    FROM leads GROUP BY day ORDER BY day DESC`).bind(JSON.stringify(windows),at.toISOString(),
      t.workspace,project,...scope.args).all<Omit<Intake,'other'>>()
  const days=results.map(r=>({...r,other:r.total-r.fresh-r.contacting-r.na-r.callback-r.confirmed-r.rejected}))
  const [today,yesterday]=days
  const expected=round(days.slice(1).reduce((n,d)=>n+d.total,0)/7)
  const operator=t.actor.appRole==='manager'||t.full
  const aim=today.due&&operator?'callbacks':today.fresh&&operator?'intake':today.na?'contact':
    expected>=2&&today.total<expected*0.7?'volume':today.rejected>today.confirmed?'fit':'observe'
  return {business,days,today,expected,delta:today.total-yesterday.total,aim:aim as typeof aim,
    asOf:at.toISOString(),time:minuteText(kyivMinutes(at)),sources:buyer,studio:t.full||buyer,
    actions:{
      leads:buyer?'/buyer?view=leads':t.full?'/admin?tab=leads':operator?'/manager?tab=leads':'/operations?tab=leads',
      callbacks:operator?'/manager?tab=callbacks':null,
      compare:t.full||buyer?'/buyer?view=insights':null,
    }}
}
export type LeadUpdate=NonNullable<Awaited<ReturnType<typeof leadUpdate>>>

export function explainIntake(r:LeadUpdate,lang:Language){
  const w=words(lang),{today:d,days,expected,delta}=r
  const hypothesis=dictionary[`intake_${r.aim}`][languages.indexOf(lang)]
  const scope=r.sources?' · '+w('твої джерела','твои источники','your sources','המקורות שלך'):''
  return [(r.business==='garage'?'Client services':'Partnerships')+scope+' · '+d.day+' · '+r.time+' Kyiv',
    w('Заявки за сьогодні','Заявки за сегодня','Leads today','פניות היום')+' · '+d.total+' ('+(delta>0?'+':'')+delta+')   '+
    w('Вчора','Вчера','Yesterday','אתמול')+' · '+days[1].total+'   '+w('Середнє за 7 днів','Среднее за 7 дней','7-day average','ממוצע 7 ימים')+' · '+expected,
    'NA · '+d.na+'   '+w('Передзвонити','Перезвонить','Callback','לחזור')+' · '+d.callback+
    '   '+w('Підтверджено','Подтверждено','Confirmed','אושרו')+' · '+d.confirmed,
    hypothesis]
}
