import {dayOffset} from '../../lib/team.ts'
import {words,type Language} from '../../lib/journey.ts'
import {ratio} from '../../lib/team-insights.ts'
import {buyerCampaignScope,resolveBuyerCabinet} from '../buyer-cabinets.ts'
import {buyerChannels} from '../buyer-channels.ts'
import {conflict,type Team} from './access.ts'
import {advertisingChannels,personalSources} from './navigation.ts'
import {channels} from './messages.ts'
import {requestSummary} from './requests.ts'
import {midnight,type Bench} from './expedition.ts'

const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Kyiv',hourCycle:'h23',hour:'2-digit',minute:'2-digit'})
// Only retrieve aggregates for authorized sources, just as in campaignPerformance.
// Separate channels may overlap with a personal cabinet, so never add them together.
export async function campaigns(team:Team,lang:Language){
  if(!team.buyer)return []
  const t=words(lang),grants=await advertisingChannels(team)
  const scopes:{query:string;name:string}[]=grants.map(id=>({query:'?channel='+id,name:buyerChannels.find(c=>c.id===id)!.name}))
  if(await personalSources(team))scopes.push({query:'',name:t('Мої кампанії','Мои кампании','My campaigns','הקמפיינים שלי')})
  if(!scopes.length)return []
  const {db,actor}=team
  const current=new Date().toISOString().slice(0,10),from=dayOffset(current,-6),until=dayOffset(current,1)
  const checks=await Promise.all(scopes.map(async item=>{
    const cabinet=await resolveBuyerCabinet(new Request('https://astra.invalid/'+item.query),db,actor)
    const scope=buyerCampaignScope(cabinet)
    return db.prepare(`SELECT count(*) AS submitted,count(l.confirmed_at) AS qualified FROM lg_garage_campaigns c
      JOIN lg_sources s ON s.workspace_id=c.workspace_id AND s.id=c.source_id
      JOIN lg_garage_campaign_leads l ON l.workspace_id=c.workspace_id AND l.campaign_id=c.id
      WHERE ${scope.sql} AND l.submitted_at>=? AND l.submitted_at<? AND ${cabinet.fence.sql}`)
      .bind(...scope.values,from+'T00:00:00.000Z',until+'T00:00:00.000Z',...cabinet.fence.values)
  }))
  team.endChecks.add(async()=>{
    if(!team.full&&(await advertisingChannels(team)).join()!==grants.join())throw conflict()
  })
  const result=await db.batch<{submitted:number;qualified:number}>(checks)
  const title=t('Кваліфіковані / заявки','Квалифицированные / заявки','Qualified / submitted','כשירים / פניות')+' · '+from+' → '+current+' UTC'
  return [title,...result.map(({results},i)=>{
    const {qualified,submitted}=results[0]
    const rate=ratio(qualified,submitted)
    return scopes[i].name+' · '+qualified+' / '+submitted+(rate===null?' · —':' · '+rate.toFixed(1)+'%')
  })]
}

// Never persist this card in the message history or give it to a language model.
// Each render resolves current grants and refreshes counts from the user's desk.
export async function briefing(team:Team,work:Bench,lang:Language){
  const {db,key,workspace}=team
  const t=words(lang)
  const [rooms,finance,meetings,buying]=await Promise.all([
    channels(team),requestSummary(team),
    db.prepare(`SELECT title,starts FROM lg_team_meetings WHERE workspace_id=? AND ends>? AND starts<?
      AND (member_id=? OR EXISTS(SELECT 1 FROM json_each(guests) WHERE value=?))
      ORDER BY starts,id LIMIT 2`)
      .bind(workspace,new Date().toISOString(),midnight(dayOffset(work.day,1)),key,key)
      .all<{title:string;starts:string}>(),
    campaigns(team,lang),
  ])
  if(!finance)throw conflict()
  const unread=rooms.reduce((n,r)=>n+r.unread,0)
  const lines=[
    t('Огляд дня','Обзор дня','Daily briefing','סקירה יומית')+' · '+work.day,
    t('Виконано сьогодні','Завершено сегодня','Completed today','הושלמו היום')+' · '+work.evidence.today+'  (+'+work.dailyXP+' XP)'+
      '   /   '+t('Чекають до кінця дня','До конца дня','Due today','להיום')+' · '+work.due+
      '   /   '+t('Прострочено','Просрочено','Overdue','באיחור')+' · '+work.late,
    ...buying,
    team.approver?t('Чекають твого рішення','Ждут твоего решения','Need your approval','ממתינים לאישורך')+' · '+finance.review:
      t('Запити на погодженні','Запросы на согласовании','Pending requests','בקשות ממתינות')+' · '+finance.pending,
    ...(team.finance?[t('Погоджено без звірки','Одобрено без сверки','Approved, not reconciled','אושרו וממתינים להתאמה')+' · '+finance.unmatched]:[]),
    t('Непрочитані повідомлення','Непрочитанные сообщения','Unread messages','הודעות שלא נקראו')+' · '+unread,
    ...meetings.results.map(m=>time.format(Date.parse(m.starts))+' · '+t('Київ','Киев','Kyiv','קייב')+' · '+m.title),
  ]
  const kind:'finance'|'plan'|'calendar'|'chat'=finance.review>0?'finance':work.late?'plan':meetings.results.length?'calendar':unread?'chat':'plan'
  const labels={finance:t('Відкрити запити','Открыть запросы','View requests','פתיחת בקשות'),
    calendar:t('Календар','Календарь','Calendar','יומן'),chat:t('Відкрити чат','Открыть чат','Open chat','פתיחת הצ׳אט'),
    plan:t('Мої завдання','Мои задачи','My tasks','המשימות שלי')}
  return {kind,lines,label:labels[kind],job:null}
}
