import type { ResolvedSiteActor } from './accounts.ts';
import {readProfitSummary} from './core-finance.ts';
import { readPaymentCalendar } from './payment-calendar.ts';
import { readWorkInbox } from './core-inbox.ts';
import { readCommsUnread } from './core-comms.ts';
import { readCoreFeed } from './core-desk.ts';
import { planningCatalog } from './core-planning.ts';
import { officeFocus } from './core-supervision.ts';
import {isLaunchFollowup,symText} from '../components/corporate/symbiotic-copy.ts';
import { dotCopy } from '../components/dot/copy.ts';
import type { SymbioticAction } from './symbiotic-monitor.ts';

export type ChatIntent='focus'|'tasks'|'updates'|'inbox'|'payments'|'profit';
export type ChatLocale='uk'|'en'|'ru'|'he';
export function assignmentReference(text:string) {
  const parts=text.split('\n\nCRM task ID: ');
  if(parts.length!==2 || !/^dot-followup-[0-9a-f]{32}$/.test(parts[1]))return null;
  const locale=(Object.keys(dotCopy) as ChatLocale[]).find(lang=>dotCopy[lang].discuss===parts[0]);
  return locale?{id:parts[1],locale}:null;
}
const assignmentCopy={
  uk:{missing:'Цього завдання немає серед твоїх доручень.',next:'Наступний крок',task:'Початкове завдання',callbackTask:'Передзвонити',
    due:'Початковий дедлайн',sourceProgress:'Оновлення завдання',progress:'Твій прогрес',empty:'Оновлень поки немає.',
    onboarding:'Продовж знайомство з командою з наступного відкритого кроку.',
    budget_draft:'Перевір припущення в чернетці бюджету й передай готовий план на погодження.',
    budget_review:'Перевір переданий бюджет, погодь його або поверни з коментарем.',
    callback:'Переглянь історію контакту, передзвони та запиши результат або час наступної розмови.',
    blocked:'З’ясуй причину блокування та погодь наступний крок із відповідальним.',
    overdue:'Уточни, що залишилося зробити. Заверши задачу або погодь новий термін.'},
  en:{missing:'This task is unavailable in your current assignments.',next:'Next step',task:'Original task',callbackTask:'Callback',
    due:'Original due date',sourceProgress:'Original task update',progress:'Your progress',empty:'No progress recorded yet.',
    onboarding:'Open onboarding and complete the next unchecked step for your role or the launch objective.',
    budget_draft:'Open the operating budget, review the draft assumptions and submit the plan when it is complete.',
    budget_review:'Open the submitted budget. Review the plan and record your approval or requested changes.',
    callback:'Check the contact history, make the overdue call and record the outcome or the next agreed time.',
    blocked:'Review the blocker in the original task. Ask the person who can resolve it for a decision and record the agreed next step.',
    overdue:'Check what remains on the original task. Complete it or record the remaining work and agree a new deadline.'},
  ru:{missing:'Этой задачи нет среди ваших текущих поручений.',next:'Следующий шаг',task:'Исходная задача',callbackTask:'Перезвон',
    due:'Срок в исходной записи',sourceProgress:'Обновление исходной задачи',progress:'Ваш прогресс',empty:'Пока нет записи о ходе работы.',
    onboarding:'Откройте онбординг и пройдите следующий незавершённый шаг по своей роли или цели запуска.',
    budget_draft:'Откройте операционный бюджет, проверьте предположения в черновике и передайте готовый план на утверждение.',
    budget_review:'Откройте переданный бюджет. Проверьте план и утвердите его либо верните с замечаниями.',
    callback:'Посмотрите историю контакта, сделайте просроченный звонок и запишите результат или согласованное время следующего звонка.',
    blocked:'Посмотрите, что мешает выполнить исходную задачу. Запросите решение у ответственного и запишите согласованный следующий шаг.',
    overdue:'Проверьте, что осталось по исходной задаче. Завершите её или запишите оставшуюся работу и согласуйте новый срок.'},
  he:{missing:'המשימה אינה זמינה ברשימת המשימות הנוכחית שלך.',next:'הצעד הבא',task:'משימת המקור',callbackTask:'שיחה חוזרת',
    due:'המועד ברשומת המקור',sourceProgress:'עדכון ממשימת המקור',progress:'ההתקדמות שלך',empty:'עדיין לא נרשמה התקדמות.',
    onboarding:'יש לפתוח את מסך הקליטה ולהשלים את השלב הבא הנוגע לתפקיד או ליעד ההשקה.',
    budget_draft:'יש לפתוח את התקציב התפעולי, לבדוק את הנחות העבודה ולהגיש את התוכנית לאחר השלמתה.',
    budget_review:'יש לפתוח את התקציב שהוגש, לבדוק את התוכנית ולאשר או להחזיר עם הערות.',
    callback:'יש לבדוק את היסטוריית הקשר, לבצע את השיחה החוזרת ולתעד את התוצאה או את המועד הבא שסוכם.',
    blocked:'יש לבדוק מה מעכב את משימת המקור, לבקש החלטה ממי שיכול להסיר את החסם ולתעד את הצעד הבא שסוכם.',
    overdue:'יש לבדוק מה נותר במשימת המקור, להשלים אותה או לתעד את העבודה שנותרה ולתאם מועד חדש.'}
};
export function assignmentFacts(locale:ChatLocale,item?:SymbioticAction) {
  const l=assignmentCopy[locale];
  if(!item)return l.missing;
  const deadline=new Date(item.sourceDue);
  const timed=item.sourceDue.length>10;
  const formatted=Number.isFinite(deadline.getTime())?new Intl.DateTimeFormat(locale,{
    year:'numeric',month:'short',day:'numeric',timeZone:'UTC',
    ...(timed?{hour:'numeric',minute:'2-digit',timeZoneName:'short'} as const:{})
  }).format(deadline):item.sourceDue;
  const title=isLaunchFollowup(item.kind)?symText(locale,item.kind):item.kind==='callback'?l.callbackTask:item.title;
  const lines=[l.next+' · '+(item.advice||l[item.kind]),l.task+' · '+title];
  if(item.sourceDue)lines.push(l.due+' · '+formatted);
  if(item.sourceProgress)lines.push(l.sourceProgress+' · '+item.sourceProgress);
  lines.push(l.progress+' · '+(item.progress||l.empty));
  return lines.join('\n');
}
const phrases:Record<ChatIntent,string[]>={
  profit:['booked profit','прибыль по учёту','רווח לפי הרישומים','чистий прибуток за обліком'],
  payments:['зведення платежів','календар платежів','payment calendar summary','сводка платежей','סיכום תשלומים'],
  inbox:['моя черга','мої вхідні','моє наступне доручення','моё следующее действие','мое следующее действие','הצעד הבא שלי','my inbox','what is next in my inbox','my next action','show my inbox','моя рабочая очередь','мои входящие','покажи мои входящие','моя робоча черга','мої вхідні','הפעולה הבאה שלי','התיבה שלי'],
  focus:['current priorities','текущие приоритеты','סדרי עדיפויות','my focus','what should i do next','what is my priority','с чего начать','что мне делать дальше','что у меня в приоритете','що мені робити далі','з чого почати','מה עליי לעשות עכשיו','מה הצעד הבא שלי','מה העדיפות שלי'],
  tasks:['my tasks','what are my tasks','show my tasks','какие у меня задачи','мои задачи','покажи мои задачи','які мої задачі','які в мене завдання','мої завдання','מה המשימות שלי','המשימות שלי'],
  updates:['що нового','мої оновлення','останні зміни','recent updates','последние изменения','עדכונים אחרונים','my updates','what is new','what changed','what\'s new','show my updates','что нового','мои обновления','что изменилось','що нового','що змінилося','מה חדש','מה השתנה'],
};
export function knownIntent(text:string):ChatIntent|undefined {
  const normalized=text.normalize('NFKC').toLowerCase().replace(/’/g,"'").replace(/[?!.؟]+$/u,'').replace(/\s+/g,' ').trim();
  return (Object.keys(phrases) as ChatIntent[]).find(intent=>phrases[intent].includes(normalized));
}
const copy={
  uk:{inbox:'Дії у твоїй черзі',snoozed:'Відкладено',next:'Перший крок',callback:'Передзвонити',onboarding:'Знайомство з командою',job:'Виїзд майстра',task:'Завдання',budget:'Фінансовий план',goal:'Поточна ціль',noGoal:'Ще немає опублікованих цілей у доступних тобі розділах.',role:'Ознайомся зі своєю роллю та підтвердь її.',ack:'Підтвердь поточну ціль під час знайомства з командою.',ready:'Знайомство з командою завершено.',team:'Готовність команди',open:'Відкриті завдання',late:'Прострочено',due:'Найближчий дедлайн',dm:'Непрочитані повідомлення',mail:'Непрочитана пошта',updates:'Нові події',capped:'40 або більше',latest:'Остання подія',none:'Усі оновлення прочитано.'},
  en:{inbox:'Actions in your inbox',snoozed:'Snoozed',next:'First in your queue',callback:'Call back',onboarding:'Onboarding',job:'Field work',task:'Planning task',budget:'Financial plan',goal:'Current goal',noGoal:'There are no published goals in your current scope.',role:'Read your role and confirm it in Onboarding.',ack:'Confirm the current goal in Onboarding.',ready:'Your onboarding is complete.',team:'Team onboarding',open:'Open personal planning tasks',late:'Overdue',due:'Earliest open due date',dm:'Unread messages',mail:'Unread internal mail',updates:'Unread updates',capped:'40 or more',latest:'Most recent',none:'You have no unread updates.'},
  ru:{inbox:'Активные действия в вашей очереди',snoozed:'Отложено',next:'Первое в очереди',callback:'Перезвон',onboarding:'Онбординг',job:'Выездная работа',task:'Задача плана',budget:'Финансовый план',goal:'Текущая цель',noGoal:'В вашей области пока нет опубликованных целей.',role:'Следующий шаг — прочитать и подтвердить свою роль в онбординге.',ack:'Следующий шаг — подтвердить текущую цель в онбординге.',ready:'Ваш онбординг завершён.',team:'Онбординг команды',open:'Открытые личные задачи в плане',late:'Просрочено',due:'Ближайший срок открытой задачи',dm:'Непрочитанные сообщения',mail:'Непрочитанные внутренние письма',updates:'Непрочитанные обновления',capped:'40 и более',latest:'Последнее',none:'У вас нет непрочитанных обновлений.'},
  he:{inbox:'פעולות פעילות בתיבה שלך',snoozed:'נדחו למועד מאוחר יותר',next:'ראשון בתור',callback:'שיחה חוזרת',onboarding:'קליטה לצוות',job:'עבודת שטח',task:'משימת תכנון',budget:'תוכנית פיננסית',goal:'היעד הנוכחי',noGoal:'אין כרגע יעדים שפורסמו בתחום הגישה שלך.',role:'הצעד הבא הוא לקרוא ולאשר את התפקיד שלך במסך הקליטה.',ack:'הצעד הבא הוא לאשר את היעד הנוכחי במסך הקליטה.',ready:'הקליטה שלך הושלמה.',team:'קליטת הצוות',open:'משימות תכנון אישיות פתוחות',late:'באיחור',due:'מועד היעד המוקדם ביותר',dm:'הודעות שלא נקראו',mail:'מכתבים פנימיים שלא נקראו',updates:'עדכונים שלא נקראו',capped:'40 או יותר',latest:'העדכון האחרון',none:'אין עדכונים שלא נקראו.'}
};
export async function chatFacts(db:D1Database,a:ResolvedSiteActor,intent:ChatIntent,locale:ChatLocale):Promise<string>{
  const l=copy[locale];
  if(intent==='profit'){
    const result=await readProfitSummary(db,a);
    const labels={
      uk:['Обліковий результат','За період немає проведених доходів або витрат.','Заявки без розподіленої вартості реклами','У розрахунку лише зафіксовані витрати.'],
      en:['Booked result','No booked revenue or expenses in this period.','Leads without allocated ad cost','The result includes recorded costs only.'],
      ru:['Результат по учёту','За период нет проведённых доходов или расходов.','Лиды без учтённой стоимости трафика','В расчёт вошли только учтённые расходы.'],
      he:['תוצאה לפי הרישומים','אין הכנסות או הוצאות רשומות בתקופה זו.','לידים ללא עלות פרסום משויכת','התוצאה כוללת רק הוצאות שנרשמו.'],
    }[locale];
    const rows=[labels[0]+' · '+result.from+' – '+result.to];
    for(const r of result.rows)rows.push(new Intl.NumberFormat(locale,{style:'currency',currency:r.currency,currencyDisplay:'code'}).format(r.netMinor/100));
    if(!result.rows.length)rows.push(labels[1]);
    if(result.uncoveredLeads)rows.push(labels[2]+' · '+result.uncoveredLeads);
    return [...rows,labels[3]].join('\n');
  }
  if(intent==='payments'){
    const calendar=await readPaymentCalendar(db,a,{});
    const label={
      uk:['Період платежів','Заплановано','Проведено','За цей період немає платежів.'],
      en:['Payment window','Planned','Recorded','No payments for this period.'],
      ru:['Период платежей','Запланировано','Проведено','За этот период платежей нет.'],
      he:['תקופת התשלומים','מתוכנן','נרשם','אין תשלומים בתקופה זו.']
    }[locale];
    const date=new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeZone:'UTC'});
    const range=date.format(new Date(calendar.from))+' – '+date.format(new Date(calendar.to));
    const lines=[label[0]+' · '+range];
    for(const total of calendar.totals){
      const format=new Intl.NumberFormat(locale,{style:'currency',currency:total.currency,currencyDisplay:'code'});
      lines.push(label[1]+' · '+format.format(total.planned/100),label[2]+' · '+format.format(total.recorded/100));
    }
    if(!calendar.totals.length)lines.push(label[3]);
    return lines.join('\n');
  }
  if(intent==='inbox'){
    const inbox=await readWorkInbox(db,a),first=inbox.items[0];
    const rows=[l.inbox+' · '+inbox.counts.active,l.snoozed+' · '+inbox.counts.snoozed];
    if(first)rows.push(l.next+' · '+l[first.kind]);
    return rows.join('\n');
  }
  if(intent==='focus'){
    const f=await officeFocus(db,a);
    const goal=f.direction??f.goals.goals.find(g=>g.id===f.launchGoalId)??f.goals.goals[0];
    const rows=[goal?l.goal+' · '+goal.title:l.noGoal, f.me.ready?l.ready:!f.me.roleRead?l.role:l.ack];
    if(f.roster)rows.push(l.team+' · '+f.roster.ready+' / '+f.roster.total);
    return rows.join('\n');
  }
  if(intent==='tasks'){
    const {nodes}=await planningCatalog(db,a);
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const tasks=await db.prepare(`SELECT count(*) AS open,count(CASE WHEN end_date<? THEN 1 END) AS late,min(end_date) AS due
      FROM lg_core_plan_entries WHERE workspace_id=? AND assignee_id=? AND kind='task' AND status<>'done'
      AND node_id IN (SELECT value FROM json_each(?))`).bind(today,a.workspaceId,a.appRole==='owner'?'@owner':a.membershipId!,JSON.stringify(nodes.map(n=>n.id)))
      .first<{open:number;late:number;due:string|null}>();
    const rows=[l.open+' · '+(tasks?.open??0),l.late+' · '+(tasks?.late??0)];
    if(tasks?.due)rows.push(l.due+' · '+tasks.due);
    return rows.join('\n');
  }
  const [feed,unread]=await Promise.all([readCoreFeed(db,a,{unread:'1'}),readCommsUnread(db,a)]);
  const rows:string[]=[],latest=feed.events[0];
  if(latest){
    const time=new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Kyiv'}).format(new Date(latest.at));
    rows.push(l.updates+' · '+(feed.next?l.capped:feed.events.length),l.latest+' · '+time+' (Europe/Kyiv)');
  }
  if(unread.chat)rows.push(l.dm+' · '+unread.chat);
  if(unread.mail)rows.push(l.mail+' · '+unread.mail);
  return rows.length?rows.join('\n'):l.none;
}
