import {ownerActions} from '../../lib/owner-actions.ts'
import {chatFacts} from '../core-chat-facts.ts'
import {taskControl,type Topic} from '../../lib/assistant.ts'
import {words,type Direction,type Language} from '../../lib/journey.ts'
import {workLink} from '../../lib/work-navigation.ts'
import {visibleViews} from './work-views.ts'
import {buyingLead} from '../../lib/team-roles.ts'
import {leadScope} from '../leadgen.ts'
import {manualContactSql} from '../manual-contact.ts'
import {catalog} from './catalog.ts'
import {type Team,now,type TeamEnv} from './access.ts'
import {campaigns} from './briefing.ts'
import {teamProgress} from './control.ts'
import type {Bench} from './expedition.ts'
import {explainIntake,leadUpdate,type LeadUpdate} from './leads.ts'
import {salesPulse} from './outcomes.ts'
import {requestSummary} from './requests.ts'

export type DepartmentCard={
  kind:'department';job:null;lines:string[];label:string;href:string;report?:LeadUpdate
  launch?:{id:string;create:boolean;studio:boolean;direct?:boolean}
}
function card(lines:string[],label:string,href:string):DepartmentCard{
  return {kind:'department' as const,job:null,lines,label,href}
}
function primary(t:Team):Topic{
  if(t.monitor)return 'delivery'
  if(t.full)return 'sales'
  if(t.position==='finance')return 'invoices'
  if(t.buyer)return 'ads'
  if(t.actor.appRole==='manager')return t.position==='garage'?'sales':'calls'
  return 'priority'
}

// Persist only the question category. This response belongs to the viewer
// at this moment. Never add it to the model input, the saved chat or a push.
export async function department(t:Team,work:Bench,lang:Language,d:Direction,env:TeamEnv):Promise<DepartmentCard>{
  const w=words(lang),topic=d.topic==='priority'?primary(t):d.topic
  const tasks=w('До завдань','К задачам','Open tasks','למשימות')
  const tracker=w('Порівняти джерела','Сравнить источники','Compare sources','השוואת מקורות')
  const finance=w('Перейти до запитів','Открыть запросы','Review requests','לפתיחת בקשות')
  const canControl=t.full||t.monitor||buyingLead(t.actor)
  const opening=w('Відкрити заявку','Открыть заявку','Open lead','פתיחת הפנייה')
  if(d.panel){
    const tools=await catalog(t,env)
    if(d.ownerKey){
      const action=t.owner&&ownerActions(tools.pages,lang).find(v=>v.id===d.ownerKey&&v.section===d.panel)
      if(action)return {...card([],action.name,action.href),launch:{id:action.section,create:false,studio:false,direct:true}}
      return card([w('Доступ змінився.','Доступ изменился.','Your access changed.','הגישה השתנתה.')],tasks,'/crm?view=plan')
    }
    const page=(d.create?tools.create:tools.pages).find(p=>p.id===d.panel)
    if(page?.id==='plan'&&d.workView&&!d.create){
      const saved=d.workView.saved
      if(saved&&!(await visibleViews(t)).some(v=>v.id===saved))
        return card([w('Доступ змінився.','Доступ изменился.','Your access changed.','הגישה השתנתה.')],tasks,'/crm?view=plan')
      return {...card([],tasks,workLink(d.workView)),launch:{id:page.id,create:false,studio:false,direct:true}}
    }
    if(page&&(!d.studio||t.buyer)){
      const href=page.href
      const title=d.create?w('Перевірити форму','Проверить форму','Review form','בדיקת טופס'):w('Відкрити','Открыть','Open','פתיחה')
      return {...card([],title,href),launch:{id:page.id,create:!!d.create,studio:!!d.studio}}
    }
    return card([w('Доступ змінився.','Доступ изменился.','Your access changed.','הגישה השתנתה.')],tasks,'/crm?view=plan')
  }
  if(d.fact&&(!['profit','payments'].includes(d.fact)||t.finance||t.actor.appRole==='admin')){
    const lines=(await chatFacts(t.db,t.actor,d.fact,lang)).split('\n')
    const next={
      updates:[w('Оновлення','Обновления','Updates','עדכונים'),'/core?tab=updates'],
      focus:[w('Цілі','Цели','Goals','יעדים'),'/core?tab=goals'],
      inbox:[w('Моя черга','Моя очередь','Inbox','התיבה שלי'),'/core?tab=inbox'],
      tasks:[tasks,'/crm?view=plan'],
      payments:[w('Платежі','Платежи','Payments','תשלומים'),'/core?tab=finance'],
      profit:[w('Фінансовий результат','Финансовый результат','Financial result','תוצאה כספית'),'/core?tab=growth'],
    }[d.fact]
    return card(lines,next[0],next[1])
  }
  if(topic==='leads'){
    const report=await leadUpdate(t,d.business)
    if(report)return {...card(explainIntake(report,lang),w('Усі заявки','Все заявки','View leads','לכל הפניות'),report.actions.leads),report}
  }
  if(topic==='delivery'&&canControl){
    const {totals,rows,scope}=await teamProgress(t,d.late?'late':'open')
    const first=rows[0]
    const filter=d.late?'late':totals.blocked?'blocked':totals.late?'late':'open'
    const lines=[
      (scope==='buying'?'Meta Ads':w('Командні завдання','Задачи команды','Team tasks','משימות הצוות'))+
        ' · '+totals.done+' / '+totals.total+' '+w('виконано','выполнено','done','הושלמו'),
      w('Заблоковано','Заблокировано','Blocked','חסומות')+' · '+totals.blocked+'   '+w('Прострочено','Просрочено','Overdue','באיחור')+' · '+totals.late+
        '   '+w('На сьогодні','На сегодня','Due today','להיום')+' · '+totals.today,
      ...(first?[first.person+' · '+first.title+' · '+first.due,
        w('Уточни у виконавця, що заважає завершити задачу, і погодьте наступний крок.',
          'Уточни у исполнителя, что мешает завершить задачу, и согласуйте следующий шаг.',
          'Ask the assignee what they need to finish, then agree on the next step.',
          'כדאי לשאול מה חסר לסיום המשימה ולהסכים על הצעד הבא.')]:
        [w('У цій вибірці відкритих задач немає.','В этой группе нет открытых задач.','No open tasks in this view.','אין משימות פתוחות בתצוגה זו.')]),
    ]
    return card(lines,w('Контроль виконання','Контроль выполнения','Track progress','מעקב ביצוע'),taskControl+'&filter='+filter)
  }
  if(topic==='invoices'&&t.finance){
    const summary=await requestSummary(t)
    if(summary)return card([
      w('Погоджено без звірки','Одобрено без сверки','Approved, awaiting reconciliation','אושרו וממתינים להתאמה')+' · '+summary.unmatched,
      w('Чекають погодження','Ждут согласования','Awaiting approval','ממתינות לאישור')+' · '+summary.pending,
      summary.unmatched?w('Перевір суму, мережу й хеш транзакції, перш ніж прив’язати її до запиту.',
        'Проверь сумму, сеть и хеш транзакции до привязки к запросу.',
        'Check the amount, network and transaction hash before linking a transfer to the request.',
        'לפני קישור העברה לבקשה יש לבדוק את הסכום, הרשת ומזהה העסקה.'):
        w('Немає погоджених запитів без звірки.','Все одобренные запросы сверены.','All approved requests are reconciled.','כל הבקשות שאושרו הותאמו.')
    ],finance,'/crm?view=finance'+(summary.unmatched?'&filter=approved':''))
  }
  if(topic==='calls'&&t.actor.appRole==='manager'){
    const a=t.actor,scope=leadScope(a,'l','assigned')
    const r=await t.db.prepare(`SELECT l.id,l.callback_at AS due,count(*) OVER() AS total FROM lg_leads l
      WHERE l.workspace_id=? AND l.operator_id=? AND l.confirmation_status='callback' AND l.is_test=0
        AND julianday(l.callback_at)<=julianday(?) AND ${manualContactSql('l')} AND ${scope.sql}
      ORDER BY l.callback_at,l.id LIMIT 1`).bind(t.workspace,a.userId,now(),...scope.args).first<{id:string;due:string;total:number}>()
    if(r)return card([
      w('Твої передзвони на цей момент','Твои перезвоны на этот момент','Your callbacks due now','שיחות חוזרות שממתינות לך')+' · '+r.total,
      w('Найдавніший','Самый ранний','Earliest','המוקדמת ביותר')+' · '+
        new Intl.DateTimeFormat(lang,{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Kyiv'}).format(new Date(r.due))+' · Kyiv',
      w('Перевір історію контакту, зателефонуй та зафіксуй результат.','Проверь историю контакта, позвони и запиши результат.',
        'Review the contact history, call and log the outcome.','בדיקת ההיסטוריה, חזרה ללקוח ותיעוד התוצאה.')
    ],opening,'/manager?tab=leads&lead='+encodeURIComponent(r.id))
    return card([w('Передзвонів на цей момент немає. Перевір нові заявки.',
      'Сейчас нет запланированных перезвонов. Проверь новые заявки.','No callbacks due. Check incoming leads.',
      'אין כרגע שיחות חוזרות. כדאי לבדוק פניות חדשות.')],w('До заявок','К заявкам','View leads','לפניות'),'/manager?tab=leads')
  }
  if(topic==='sales'||topic==='ads'&&t.buyer){
    const stats=await salesPulse(t)
    if(stats){
      const p=stats,change=p.finished-p.previous
      const lines=[
        'Client services · '+p.from+' – '+p.through+' · Kyiv'+(p.scope==='sources'?' · '+w('твої джерела','твои источники','your sources','המקורות שלך'):''),
        w('Виконані виїзди зі звітом','Выполненные выезды с отчётом','Completed visits with reports','ביקורים שהושלמו עם דיווח')+
          ' · '+p.finished+'   ('+(change>0?'+':'')+change+' '+w('до попередніх 7 днів','к прошлым 7 дням','vs previous 7 days','לעומת 7 הימים הקודמים')+')',
        w('Нові заявки','Новые заявки','New leads','פניות חדשות')+' · '+p.received+'  →  '+
          w('Погоджено час','Время согласовано','Time booked','נקבע מועד')+' · '+p.booked,
        w('Без наряду','Без наряда','Missing work order','ללא הזמנת עבודה')+' · '+p.handoff+'    '+
          w('Очікують передзвону','Ожидают звонка','Callbacks due','ממתינים לשיחה')+' · '+p.callbacks,
      ]
      if(t.position==='devops'&&d.topic==='priority')lines.push(w('Перевір передачу від підтвердження до створення наряду та звіту.',
        'Проверь путь от подтверждения до наряда и отчёта.','Check the handoff from confirmation to work order to report.',
        'כדאי לבדוק את המעבר מאישור להזמנת עבודה ולדוח.'))
      if((topic==='ads'||p.scope==='sources')&&t.buyer){
        if(topic==='ads')lines.push(...await campaigns(t,lang))
        lines.push(w('Перевір, які кампанії доводять заявку до виїзду. Почни з тих, де заявки є, а бронювань немає.',
          'Сравни кампании по выездам. Начни с тех, где есть заявки без бронирований.',
          'Compare campaigns by visits. Start with sources that bring leads but no bookings.',
          'כדאי להשוות קמפיינים לפי ביקורים ולהתחיל במקורות עם פניות ללא הזמנות.'))
        return card(lines,tracker,'/buyer?view=insights')
      }
      if(p.order||p.callback){
        lines.push(p.order?w('Час уже погоджено. Перевір адресу й передай заявку майстру.',
          'Время уже согласовано. Проверь адрес и передай заявку мастеру.',
          'The time is booked. Verify the address and assign a technician.',
          'המועד נקבע. יש לאמת את הכתובת ולשייך טכנאי.'):
          w('Почни з найдавнішого передзвону.','Начни с самого раннего перезвона.',
            'Start with the oldest callback.','כדאי להתחיל בשיחה המוקדמת ביותר.'))
        return card(lines,opening,p.order??p.callback!)
      }
      if(t.position==='finance')return card([...lines,w('Звіт майстра ще не підтверджує оплату.',
        'Отчёт мастера не подтверждает оплату.','A technician report does not confirm payment.',
        'דיווח של טכנאי אינו אישור תשלום.')],finance,'/crm?view=finance')
      return card(lines,tasks,'/crm?view=plan')
    }
    if(topic==='ads'&&t.buyer){
      const lines=await campaigns(t,lang)
      if(lines.length)return card(lines,tracker,'/buyer?view=insights')
    }
  }
  const next=work.tasks.find(row=>row.status!=='done')
  return card([
    ...(topic!=='priority'?[w('Ці дані недоступні для твоєї ролі.','Эти данные недоступны для твоей роли.',
      'This information is outside your current access.','אין לך גישה למידע זה.')]:[]),
    w('У твоєму плані','В твоём плане','Your plan','בתוכנית שלך')+' · '+work.open+' '+w('відкритих','открытых','open','פתוחות'),
    ...(next?[next.title+' · '+next.day]:[]),
  ],tasks,'/crm?view=plan')
}
