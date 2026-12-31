import {words,type Language} from '../../../lib/journey.ts'
import {dayOffset,kyivDay,money} from '../../../lib/team.ts'
import {hoursText} from '../../../lib/workday.ts'
import {providerName} from '../../../lib/connected-agents.ts'
import {opText,type Reading,type Choice,type Resource} from '../../../lib/operations.ts'
import {buyingLead} from '../../../lib/team-roles.ts'
import {forbidden,sha,invalid,type Team,type TeamEnv} from '../access.ts'
import {leadUpdate,canSeeIntake,explainIntake} from '../leads.ts'
import {salesPulse} from '../outcomes.ts'
import {teamProgress} from '../control.ts'
import {midnight,workbench} from '../expedition.ts'
import {focusToday} from '../slots.ts'
import {connections} from '../google.ts'
import {googleRange} from '../calendar.ts'
import {planningHours} from '../rhythm.ts'
import {requestSummary,requests} from '../requests.ts'
import {completedTurn} from '../connected-agent.ts'
import {inspectOperationDraft} from '../studio.ts'

export type Input={lang:Language;source:Resource;prompt:string;turn?:string;business?:'garage'|'adu';at:string;draft?:string;choice?:Choice}
export function available(t:Team){
  const sources:Resource[]=['tasks','agenda']
  if(t.full||t.monitor||buyingLead(t.actor))sources.push('team')
  if(canSeeIntake(t))sources.push('intake')
  if(t.position==='garage'||t.full||t.buyer||t.finance)void 0
  if(t.finance||t.approver)sources.push('finance')
  return sources
}
const fig=(label:string,value:number)=>({label,value})
function result(key:unknown,view:Reading,verified=true){
  if(!view.figures.every(n=>Number.isFinite(n.value)))throw invalid()
  return {fingerprint:sha(JSON.stringify([key,view])),view,verified}
}
// Re-read through the same ACLs as a human opening the module. Apart from
// encrypted instructions we only persist a digest of the displayed result.
export async function observe(t:Team,env:TeamEnv,p:Input){
  const w=words(p.lang),copy=opText(p.lang),time=new Date(p.at),day=kyivDay(time)
  const choice=p.choice
  const none=w('За цим фільтром нічого немає.','По этому фильтру ничего нет.','No items match this filter.','אין פריטים במסנן הזה.')
  const due=w('Сьогодні','Сегодня','Today','היום')
  const open=w('В роботі','В работе','Open','פתוחות')
  const late=w('Прострочено','Просрочено','Overdue','באיחור')
  const per=w('За твоїми правами','По твоим правам','Your access scope','במסגרת ההרשאות שלך')
  const sameDay=day===kyivDay()
  if(p.source==='model'){
    if(!p.turn)throw invalid()
    const r=await completedTurn(t,env,p.turn),answer=r.answer!
    const links=new Set<string>()
    for(const m of answer.matchAll(/https:\/\/[^\s<>"\u0000-\u001f]+/gu)){
      const url=URL.parse(m[0].replace(/[).,;?!\]]+$/u,''))
      if(url&&!url.username&&!url.password&&url.hostname.includes('.'))links.add(url.href)
    }
    const list=Array.from(links)
    const caution=w('Перевір факти й посилання перед використанням.','Проверь факты и ссылки перед использованием.',
      'Verify claims and sources before use.','יש לבדוק עובדות וקישורים לפני השימוש.')
    return result([r.id,r.finished,r.model,answer],{figures:[fig(w('Символи','Символы','Characters','תווים'),answer.length),
      fig(w('Посилання','Ссылки','Links','קישורים'),links.size)],
      choices:['answer','sources'],provider:r.engine,lines:choice==='sources'?(list.length?list.slice(0,30):[none]):[answer],
      checks:[providerName[r.engine],w('Відповідь повна за записом','Ответ соответствует записи','Matches saved response','התשובה תואמת לרשומה')],
      conclusion:caution})
  }
  if(!available(t).includes(p.source))throw forbidden()
  if(p.source==='intake'){
    const r=await leadUpdate(t,p.business,time)
    if(!r)throw forbidden()
    const d=r.today
    const valid=r.days.every(n=>n.fresh+n.contacting+n.na+n.callback+n.confirmed+n.rejected+n.other===n.total&&
      n.due<=n.callback&&n.other>=0)&&r.days.length===8
    const options:Choice[]=['trend','contact']
    if(t.buyer&&r.studio)options.push('funnel')
    const detail=explainIntake(r,p.lang)
    const base:Reading={
      choices:options,link:r.actions.leads,conclusion:detail.at(-1)!,
      checks:[w('8 зіставних періодів','8 сопоставимых периодов','8 matching windows','8 חלונות תואמים'),
        w('Статуси звірено','Статусы сверены','Statuses reconciled','הסטטוסים הותאמו')],
      figures:[fig(due,d.total),fig('NA',d.na),fig(w('Передзвонити','Перезвонить','Callback','לחזור'),d.callback),
        fig(w('Підтверджено','Подтверждено','Confirmed','אושרו'),d.confirmed)],
      chart:r.days.slice().reverse().map(v=>fig(v.day,v.total)),
      lines:choice==='contact'?[detail[0],detail[2],
        w('Нові','Новые','New','חדשות')+' · '+d.fresh+'   '+w('Зв’язуються','В работе','Contacting','יצירת קשר')+' · '+d.contacting,
        w('Час дзвінка настав','Пора перезвонить','Due callbacks','הגיע הזמן לחזור')+' · '+d.due,
        w('Відхилено','Отклонено','Rejected','נדחו')+' · '+d.rejected+'   '+w('Інші','Другие','Other','אחרים')+' · '+d.other]:
        [detail[0],detail[1],w('Поточні статуси заявок за однаковий час від початку кожного дня.',
          'Текущие статусы заявок за одинаковую часть каждого дня.','Current outcomes for leads received over equal portions of each day.',
          'סטטוסים נוכחיים של פניות שהתקבלו בפרקי זמן זהים בכל יום.')]}
    if(choice==='contact'&&r.actions.callbacks&&d.due)base.link=r.actions.callbacks
    if(choice==='funnel'&&p.draft){
      const f=await inspectOperationDraft(t,p.draft)
      if(f.business!==r.business||!f.mine)throw forbidden()
      base.draft={id:f.id,revision:f.revision}
      base.link='/crm?view=studio&project='+f.business+'&draft='+f.id
      base.lines=[...new Set([f.title,f.spec.headline]),f.spec.cta+' · '+f.spec.fields.length+' '+w('полів','полей','fields','שדות')]
      base.conclusion=w('Перевір форму та пропозицію у студії. Чернетка не опублікована.',
        'Проверь форму и предложение в студии. Черновик не опубликован.',
        'Review the form and offer in Studio. This draft is unpublished.','יש לבדוק את הטופס וההצעה בסטודיו. הטיוטה לא פורסמה.')
      if(f.ready)base.checks.push(w('Форма, згода та CID','Форма, согласие и CID','Form, consent and CID','טופס, הסכמה ו־CID'))
      return result([r.days,f.signature,f.stage],base,valid&&f.ready&&f.latest===f.revision)
    }
    return result([r.business,r.days,r.sources],base,valid)
  }
  if(p.source==='visits'){
    const m=await salesPulse(t,time)
    if(!m)throw forbidden()
    const diff=m.finished-m.previous
    const hand=w('Без призначеного майстра','Без назначенного мастера','Awaiting dispatch','טרם שובץ טכנאי')
    const traffic=w('Надійшло за 7 днів','Поступило за 7 дней','7-day intake','פניות ב־7 ימים')
    const queue=w('Передзвін настав','Пора перезвонить','Calls due','שיחות למועד הנוכחי')
    const total=w('Завершені виїзди зі звітом','Выезды с отчётом','Completed visits with a report','ביקורים שבוצעו עם דוח')
    const next=m.handoff?hand+' · '+m.handoff:m.callbacks?queue+' · '+m.callbacks:
      w('У нових заявках за цей період немає пропущеної передачі майстру.','Среди новых заявок за период нет пропущенных передач мастеру.',
        'No pending dispatch gaps in this intake cohort.','אין פערי שיבוץ לפניות החדשות בתקופה הזאת.')
    return result(m,{
      choices:['handoff','trend'],figures:[fig(traffic,m.received),fig(w('Кваліфіковано','Квалифицировано','Qualified','אושרו'),m.qualified),
        fig(w('Зі слотом','Со слотом','Time booked','תואם מועד'),m.booked),fig(hand,m.handoff)],
      lines:[m.from+' → '+m.through+' · Kyiv',...choice==='handoff'?[hand+' · '+m.handoff,queue+' · '+m.callbacks]:
        [total+' · '+m.finished,w('Попередні 7 днів','Предыдущие 7 дней','Previous 7 days','7 ימים קודמים')+' · '+m.previous+'   Δ '+(diff>0?'+':'')+diff]],
      checks:[per,w('Виїзди за датою завершення','Выезды по дате завершения','Visits by completion date','ביקורים לפי תאריך סיום')],
      conclusion:next,link:m.order??m.callback??'/crm'
    },m.booked<=m.qualified&&m.qualified<=m.received&&m.handoff<=m.booked)
  }
  if(p.source==='finance'){
    const m=await requestSummary(t)
    if(!m)throw forbidden()
    const filter=choice==='approval'?'pending':'unpaid'
    const approval=w('Очікують рішення','Ожидают решения','Pending approval','ממתינות לאישור')
    const pay=w('Без звірки','Без сверки','Unreconciled','ללא התאמה')
    const next=choice==='approval'?approval+' · '+m.pending:pay+' · '+m.unmatched
    const page=await requests(new Request('https://workspace.invalid/?filter='+filter),t)
    if(!page.rows)throw invalid()
    const rows=page.rows.slice().sort((a,b)=>a.due.localeCompare(b.due)||a.id.localeCompare(b.id))
    const count=choice==='approval'?m.pending:m.unmatched
    const types={
      'Реклама':w('Реклама','Реклама','Advertising','פרסום'),'Сервіси':w('Сервіси','Сервисы','Services','שירותים'),
      'Оплата роботи':w('Оплата роботи','Оплата труда','Labor','שכר עבודה'),'Обладнання':w('Обладнання','Оборудование','Equipment','ציוד'),
      'Інше':w('Інше','Прочее','Other','אחר')
    }
    return result([m,rows.map(r=>[r.id,r.revision,r.due,r.currency,r.amount,r.stage])],{
      choices:['reconcile','approval'],figures:[fig(approval,m.pending),fig(pay,m.unmatched),fig(w('Звірено','Сверено','Matched','מותאמות'),m.matched)],
      lines:[next,...page.more?[w('З останніх 50 записів','Из последних 50 записей','Of the 50 latest items','מתוך 50 הפריטים האחרונים')]:[],
        ...rows.slice(0,4).map(r=>r.due+' · '+(types[r.category as keyof typeof types]??types['Інше'])+' · '+money(r.amount,r.currency).replaceAll(' ','\u00a0'))],
      checks:[per,w('Без погоджень і проводок','Без согласований и проводок','No approvals or postings','ללא אישורים או רישומי יומן')],
      conclusion:!count?none:choice==='approval'?w('Звір підставу, суму й відповідального за погодження.',
        'Проверь основание, сумму и согласующего.','Check the reason, amount and designated approver.','יש לבדוק את הסיבה, הסכום והמאשר המיועד.'):
        w('Перевір первинний документ та підтвердження оплати кожного запиту.','Проверь первичный документ и подтверждение оплаты каждого запроса.',
          'Check the source document and proof of payment for each request.','יש לבדוק את מסמך המקור ואישור התשלום לכל בקשה.'),
      link:rows.length?'/crm?view=finance&request='+encodeURIComponent(rows[0].id):'/crm?view=finance'
    },m.review<=m.pending&&rows.length===Math.min(count,50))
  }
  if(p.source==='agenda'){
    const [hours,items]=await Promise.all([planningHours(t),t.db.prepare(`SELECT id,title,starts,ends FROM lg_team_meetings
      WHERE workspace_id=? AND (member_id=? OR EXISTS(SELECT 1 FROM json_each(guests) WHERE value=?))
      AND ends>? AND starts<? ORDER BY starts,id LIMIT 1001`).bind(t.workspace,t.key,t.key,midnight(day),midnight(dayOffset(day,1)))
      .all<{id:string;title:string;starts:string;ends:string}>()])
    const linked=(await connections(t,env)).connected.includes('calendar')
    const google=linked?await googleRange(t,env,midnight(day),midnight(dayOffset(day,1))):null
    if(google?.more)throw invalid()
    const when=(at:string)=>at.length===10?midnight(at):at
    const list=[...items.results,...(google?.rows??[]).filter(e=>!e.free)
      .map(e=>({id:'google:'+e.id,title:e.title,starts:when(e.starts),ends:when(e.ends)}))]
      .sort((a,b)=>a.starts.localeCompare(b.starts)||a.id.localeCompare(b.id))
    const conflicts=list.filter((v,i)=>list.some((m,j)=>j!==i&&v.starts<m.ends&&m.starts<v.ends))
    const focus=focusToday(day,hours.week,list,30,time.getTime(),hours.pause)
    const focusLine=w('Вікно на 30 хв','Окно на 30 мин','30 min opening','חלון של 30 דקות')+' · '+(focus?hoursText(focus)+' Kyiv':'—')
    const chosen=choice==='conflicts'?conflicts:list
    const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Kyiv',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
    const busy=w('З перетинами','С пересечениями','Overlapping meetings','פגישות חופפות')
    return result([day,hours.week,hours.pause,list],{choices:['free','conflicts'],
      figures:[fig(copy.agenda,list.length),fig(busy,conflicts.length)],
      lines:[day+' · Kyiv',...chosen.slice(0,4).map(m=>fmt.format(Date.parse(m.starts))+'–'+fmt.format(Date.parse(m.ends))+' · '+m.title),
        ...choice==='conflicts'?[]:[focusLine]],
      conclusion:choice==='conflicts'?(conflicts.length?busy+' · '+conflicts.length:none):focusLine,
      checks:[...(linked?['Google Calendar']:[]),w('Календар простору','Календарь пространства','Workspace calendar','לוח השנה של סביבת העבודה'),
        w('Графік і перерва','График и перерыв','Hours and break','שעות עבודה והפסקה')],link:'/crm?view=calendar&day='+day
    },sameDay&&list.length<=1000&&list.every(m=>m.ends>m.starts)&&(!focus||choice==='conflicts'||Date.now()-time.getTime()<5*60_000))
  }
  const group=p.source==='team'
  const m=group?await teamProgress(t,choice==='risks'?'all':'open'):await workbench(t,[],day)
  const stats='totals' in m?{open:m.totals.total-m.totals.done,late:m.totals.late,due:m.totals.today}:m
  const rows=('rows' in m?m.rows.map(v=>({...v,urgent:0})):m.tasks.map(j=>({...j,due:j.day,person:'',urgent:j.urgent})))
    .filter(j=>j.status!=='done'&&(choice!=='risks'||j.status==='blocked'||j.due<=day))
    .sort((a,b)=>Number(b.status==='blocked')-Number(a.status==='blocked')||b.urgent-a.urgent||
      a.due.localeCompare(b.due)||a.id.localeCompare(b.id))
  const notes=rows.slice(0,5).map(j=>[j.status==='blocked'?'⏸':'',j.due,j.person,j.title].filter(Boolean).join(' · '))
  return result([day,rows],{
    choices:['order','risks'],figures:[fig(open,stats.open),fig(late,stats.late),fig(due,stats.due)],
    lines:notes.length?notes:[none],checks:[per,w('Строк і статус','Срок и статус','Date and status','מועד וסטטוס')],
    conclusion:notes.length?w('Почни з','Начни с','Start with','כדאי להתחיל עם')+' '+notes[0]:none,
    link:'/crm?view=plan'+(group?'&pane=control':'')
  },sameDay&&stats.open>=stats.late+stats.due)
}
