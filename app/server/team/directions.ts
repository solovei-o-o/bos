import {ownerRequest,ownerActions} from '../../lib/owner-actions.ts'
import {knownIntent} from '../core-chat-facts.ts'
import {businessIn,topicFor} from '../../lib/assistant.ts'
import {workRequest,normalizedTitle} from '../../lib/work-navigation.ts'
import {visibleViews} from './work-views.ts'
import {applyLayout,createRequest,layoutRequest,namedPage,openNow,studioRequest,widgetName} from '../../lib/workspace-agent.ts'
import {catalog,homeLayout} from './catalog.ts'
import {navigationRequest,stops} from '../../lib/orbit.ts'
import {dayOffset} from '../../lib/team.ts'
import {daysFor,talentCards,words,type Direction,type Language,type Notebook,type Talent} from '../../lib/journey.ts'
import {sha,type Team,type TeamEnv} from './access.ts'
import {describeSlot,proposeSlots} from './slots.ts'
import type {Bench} from './expedition.ts'
import type {CompanionState} from './astra.ts'
import {parseDue,validDay,type Intent} from './coach.ts'

type State={book:Notebook;work:Bench;pet:CompanionState}
type Reply={awaitingDate?:boolean;reply:string;engine:'guided';instruction?:Notebook['instruction']}
export function current(book:Notebook,work:Bench){
  const g=book.goal
  const jobs=g?.ids.map(id=>work.tasks.find(j=>j.id===id))??[]
  const missing=jobs.some(j=>!j||j.node!=='core'||j.sprint!==null||j.protected||j.needsReport||j.linked)
  const done=jobs.filter(j=>j?.status==='done').length
  const next=missing?null:jobs.find(j=>j?.status!=='done')??null
  const finished=!missing&&!!g&&done===jobs.length
  const blocked=!missing&&next?.status==='blocked'
  const needsSync=!!g&&!missing&&!g.paused&&!blocked&&(finished?!g.ended:next?.id!==g.last||!!g.ended)
  return {missing,done,next,finished,blocked,needsSync}
}
function changes(s:State,deadline:string){
  const g=s.book.goal
  if(!g||!validDay(deadline)||deadline<s.work.day||deadline>dayOffset(s.work.day,365))return []
  const tasks=g.ids.map(id=>s.work.tasks.find(j=>j.id===id)).filter(j=>j!==undefined).filter(j=>j.status!=='done')
  const dates=daysFor({title:g.title,items:tasks.map(j=>j.title),deadline},s.work.day,true)
  if(tasks.some((j,i)=>dates[i]<j.start||dates[i]>dayOffset(j.start,366)))return []
  return tasks.map((job,i)=>({job,day:dates[i]}))
}
// The server, never the language model, owns the allowlist and the preview.
// Store references and a digest. Re-resolve titles under the current grants.
function signature(s:State,d:Direction){
  const {book,pet,work}=s
  if(d.kind==='department'||d.kind==='briefing'||d.kind==='locate'||d.kind==='review')return sha(JSON.stringify([work.day,d]))
  const jobs=work.tasks.filter(j=>book.goal?.ids.includes(j.id)||j.id===d.job)
    .map(j=>[j.id,j.revision,j.status,j.day,j.protected,j.node,j.sprint,j.needsReport,j.linked])
  const enabled=talentCards('uk',work.evidence,book.talents).map(a=>[a.eligible,a.active])
  return sha(JSON.stringify([work.day,d,d.kind==='reserve'?[work.hours.revision,work.hours.settings]:null,book.goal,jobs,pet.revision,pet.focus,enabled,work.bookings]))
}
export function pending(s:State){
  const item=s.book.instruction
  if(item?.request.kind==='reserve'&&item.request.slots?.some(r=>Date.parse(r.starts)<=Date.now()))return null
  return item&&signature(s,item.request)===item.signature?item.request:null
}
export function shifted(s:State,d:Direction){
  if(d.kind!=='pace'||!d.deadline||current(s.book,s.work).missing)return []
  const card=talentCards('uk',s.work.evidence,s.book.talents).find(a=>a.id==='pace')
  return card?.active?changes(s,d.deadline):[]
}
export function showDirection(s:State,lang:Language){
  const d=pending(s)
  if(!d)return null
  const t=words(lang),job=s.work.tasks.find(j=>j.id===d.job)
  const goal=s.book.goal,skills=talentCards(lang,s.work.evidence,s.book.talents)
  const skill=skills.find(a=>a.id===d.talent)
  function card(label:string,lines:string[],kind:'apply'|'open'|'tree'='apply'){
    return {label,lines,kind,job:kind==='open'?job?.id:null}
  }
  switch(d.kind){
    case 'powers':{
      const a=skills.find(a=>a.id===d.talent)??skills.find(a=>a.eligible&&!a.selected)??skills.find(a=>!a.eligible)
      const lines=a?[a.title+' · '+a.metric+' '+a.value+'/'+a.threshold,a.details]:skills.filter(a=>a.active).map(a=>a.title)
      return card(t('Відкрити гілки','Открыть ветки','View skill tree','פתיחת עץ המיומנויות'),lines,'tree')
    }
    case 'view':{
      if(!job)return null
      const tip=job.steps.find(step=>!step.done)
      return card(t('Відкрити завдання','Открыть задачу','Open task','פתיחת משימה'),
        [job.title,job.day+(job.points?' · '+job.points+' XP':''),...(tip?[tip.label]:[])],'open')
    }
    case 'pause':
      return goal?card(t('Призупинити','Приостановить','Pause','השהיה'),[goal.title]):null
    case 'resume':
      return goal?card(t('Відновити','Возобновить','Resume','חידוש'),[goal.title,...skills.filter(a=>a.active).map(a=>a.title)]):null
    case 'timer':
      return job?card(t('Почати фокус','Начать фокус','Start focus','התחלת מיקוד')+' · '+d.minutes+' '+t('хв','мин','min','דק׳'),[job.title]):null
    case 'enable':case 'disable':
      return skill?card(d.kind==='enable'?t('Увімкнути','Включить','Enable','הפעלה'):t('Вимкнути','Выключить','Disable','כיבוי'),
        [skill.title,skill.details,...skills.filter(a=>d.kind==='disable'&&a.root===skill.root&&a.tier>skill.tier&&a.selected).map(a=>a.title)]):null
    case 'department':case 'briefing':case 'review':return null
    case 'locate':
      return d.spot&&stops.includes(d.spot)?{kind:'locate' as const,spot:d.spot,tool:d.tool,job:null,
        lines:[t('Перед збереженням чи відправкою зупинюся.','Остановлюсь перед сохранением или отправкой.',
          'I’ll stop before saving or sending.','אעצור לפני שמירה או שליחה.')],
        label:t('Показати на екрані','Показать на экране','Show on screen','הצגה במסך')}:null
    case 'reserve':{
      if(!d.slots?.length||!goal)return null
      return card(t('Додати в календар','Добавить в календарь','Add to calendar','הוספה ליומן'),
        [goal.title+' · '+t('Київ','Киев','Kyiv','קייב'),...d.slots.map(slot=>describeSlot(slot)+' · '+s.work.tasks.find(j=>j.id===slot.job)?.title),
          t('Без запрошень. Події видно у підписках на мій календар.','Без приглашений. События видны в подписках на мой календарь.',
            'No invitations. Calendar feed subscribers can see these events.','ללא הזמנות. המנויים ליומן יוכלו לראות את האירועים.')])
    }
    case 'pace':{
      const rows=shifted(s,d)
      return goal&&rows.length?card(t('Перенести дедлайни','Изменить сроки','Reschedule','עדכון מועדי היעד'),
        [goal.title+' · '+goal.deadline+' → '+d.deadline,...rows.map(r=>r.job.title+' · '+r.job.day+' → '+r.day),
          ...(s.work.bookings.length?[t('Час у календарі залишиться без змін.','Бронирования в календаре останутся без изменений.',
            'Calendar bookings will keep their current times.','השעות שנקבעו ביומן יישארו ללא שינוי.')]:[])]):null
    }
  }
}

const normalize=(text:string)=>text.toLowerCase().trim().replace(/^[\s«"'“]+|[?!.…»"'”\s]+$/gu,'')
  .replace(/^(?:(?:будь ласка|пожалуйста|please|привіт|привет|hi|hello|שלום|можеш|можешь|can you|בבקשה)[, ]+)+/iu,'')
  .replace(/\s+/gu,' ')
const aliases:Record<Talent,RegExp>={
  buffer:/день запасу|день запаса|review day|יום בקרה/iu,
  shield:/тиха година|тихий час|quiet shield|שעה שקטה/iu,
  handoff:/передача результат|handoff|העברת התוצאה/iu,
  relay:/естафет|эстафет|relay|שליחים/iu,pace:/розподіл|распределени|pacing|חלוקת זמן/iu,
  focus:/потік|поток|фокус|flow|focus|רצף|מיקוד/iu,adaptive:/свій ритм|свой ритм|adaptive|адаптив|קצב אישי/iu,
  guide:/навігатор|навигатор|navigator|ניווט/iu,brief:/літопис|летопись|field notes|יומן מסע/iu,
}
const adjust=/^(?:перенес[иіть]|посунь|переплануй|зміни (?:дат|строк|дедлайн)|измени (?:дат|срок|дедлайн)|перепланируй|сдвинь|reschedule|move (?:my |the )?(?:goal|deadlines?|plan)|change (?:my |the )?deadline|דחה|שנה את (?:מועד|תאריך))/iu
const toggle=/^(увімкни|ввімкни|включи|активуй|активируй|вимкни|выключи|enable|turn on|activate|disable|turn off|הפעל|כבה)\s+(.+)$/iu
const timer=/^(?:(?:запусти|почни|увімкни|начни|постав|start|set|התחל)(?: мені| мне| a| the)? )?(?:фокус|таймер|focus|timer|מיקוד|טיימר)(?: (?:на |for |ל)?(\d{1,3})(?:\s*(?:хвилин|минут|мин|хв|min|minutes?|דקות))?)?$/iu
const reserve=/^(?:(?:знайди|виділи|заплануй|забронюй|зарезервуй) (?:вільний )?час|(?:найди|выдели|запланируй|забронируй) (?:свободное )?время|(?:find|block|reserve|schedule) (?:some )?(?:free |focus )?time|(?:מצא|שריין) זמן(?: פנוי)?)(?: (?:для (?:мого |моего )?план[уа]|[ув] календар[ііе]|for (?:my |the )?plan|in (?:my |the )?calendar|ביומן|לתוכנית))*$/iu
export async function direct(team:Team,s:State,lang:Language,raw:string,intent:Intent,env:TeamEnv):Promise<Reply|undefined>{
  if(intent==='plan'||intent==='revise')return
  const {book,work,pet}=s,{goal}=book,{evidence:e,day}=work
  const t=words(lang),text=normalize(raw),status=current(book,work)
  const skills=talentCards(lang,e,book.talents)
  const say=(reply:string,request?:Direction):Reply=>({reply,engine:'guided',instruction:request?{request,signature:signature(s,request)}:undefined})
  const focus=work.tasks.find(j=>j.id===pet.focus?.task)
  const pick=work.tasks.find(j=>j.id===pet.next[0]?.id&&(j.start<=day||j.status==='active'))
  const first=focus??(pick?.urgent?pick:null)??status.next??pick??work.tasks.find(j=>j.status==='active')??work.tasks.find(j=>j.status==='planned')
  const noGoal=()=>say(t('Спершу опиши ціль і погодь її кроки.','Сначала опиши цель и утверди шаги.','Describe your goal and approve its steps first.','תחילה יש לתאר את היעד ולאשר את השלבים.'))
  const unavailable=()=>say(t('Склад плану змінився. Перевір завдання перед делегуванням.','Состав плана изменился. Проверь задачи перед делегированием.','The plan changed. Check the tasks before delegating.','התוכנית השתנתה. יש לבדוק את המשימות לפני הפעלה.'))
  const needSkill=(talent:Talent)=>{
    const a=skills.find(a=>a.id===talent)!
    const requires=skills.find(p=>p.id===a.requires&&!p.active)
    return say((!a.eligible?t('Спершу відкрий здібність','Сначала открой навык','Unlock this skill first','קודם יש לפתוח את המיומנות'):
      t('Увімкни здібність','Включи навык','Enable the skill','יש להפעיל את המיומנות'))+' «'+(requires??a).title+'».',
      {kind:'powers',talent:requires?.id??talent})
  }
  if(intent==='talk'){
    const change=layoutRequest(text),studio=studioRequest(text),create=createRequest(text)
    const denied=()=>say(t('Цей інструмент недоступний у твоїй ролі.','Этот инструмент недоступен для твоей роли.',
      'This tool is outside your current access.','הכלי אינו זמין בתפקיד הנוכחי שלך.'))
    const workspace=workRequest(raw)
    if(workspace){
      const allowed=(await catalog(team,env)).pages.some(p=>p.id==='plan')
      if(!allowed)return denied()
      const matches=workspace.name?(await visibleViews(team)).filter(v=>normalizedTitle(v.name)===workspace.name):[]
      if(workspace.name&&matches.length!==1)return say(t(
        'Не знайшов одного доступного подання з цією назвою. Звір її у списку збережених подань.',
        'Не нашёл единственного доступного представления с этим названием. Проверь его в списке.',
        'I need one accessible view with this exact name. Check your list of saved views.',
        'דרושה תצוגה זמינה אחת עם השם המדויק. בדקו ברשימת התצוגות השמורות.'))
      const view=matches[0]
      if(workspace.pin){
        if(view?.layout!=='dashboard')return say(t('Для головної збережи подання як дашборд.',
          'Для главной сохрани представление как дашборд.','Save this view as a dashboard to pin it to Home.',
          'שמרו תצוגה כלוח מחוונים כדי להצמיד אותה לדף הבית.'))
        book.homeView=view.id
        const board=await homeLayout(team,book,env)
        if(!board.work)return denied()
        book.home=['work',...board.visible.filter(k=>k!=='work')]
        return say(t('Закріпив на головній','Закрепил на главной','Pinned to home','הוצמד לדף הבית')+' · '+view.name)
      }
      return say(t('Відкриваю подання','Открываю представление','Opening the view','פותח את התצוגה')+(view?' · '+view.name:'.'),
        {kind:'department',panel:'plan',workView:view?{saved:view.id}:workspace.target})
    }
    if(change){
      const layout=await homeLayout(team,book,env)
      const next=applyLayout(layout,change)
      if(!next)return denied()
      if(change.op==='reset')delete book.home
      else book.home=next
      return say(change.widget?(change.op==='hide'?t('Прибрав з головної','Убрал с главной','Removed from home','הוסר מדף הבית'):
        t('Закріпив на головній','Закрепил на главной','Pinned to home','הוצמד לדף הבית'))+' · '+widgetName(change.widget,lang):
        t('Повернув стандартний дашборд.','Восстановил стандартный дашборд.','Restored the default dashboard.','לוח הבקרה אופס.'))
    }
    if(studio&&!create){
      if(!team.buyer||!(await catalog(team,env)).pages.some(p=>p.id==='studio'))return denied()
      return say(t('Відкриваю студію. Обери зразок і перевір бриф.','Открываю студию. Выбери образец и проверь бриф.',
        'Opening the studio. Pick a reference and check the brief.','פותח את הסטודיו. אפשר לבחור דוגמה ולבדוק את הבריף.'),
        {kind:'department',studio:true,panel:'studio'})
    }
    const key=team.owner?ownerRequest(text):undefined
    if(key){
      const action=ownerActions((await catalog(team,env)).pages,lang).find(a=>a.id===key)
      if(!action)return denied()
      return say(t('Відкриваю','Открываю','Opening','פותח')+' · '+action.name,
        {kind:'department',panel:action.section,ownerKey:key})
    }
    if(create||openNow(text)){
      const tools=await catalog(team,env)
      const target=create?tools.create.find(p=>p.id===create||create==='leads'&&p.id==='intake'):namedPage(text,tools.pages)
      if(target)return say(create?t('Підготую форму. Перевір дані перед збереженням.','Подготовлю форму. Проверь данные перед сохранением.',
        'I’ll prepare the form. Review the details before saving.','אכין טופס. יש לבדוק את הפרטים לפני השמירה.'):
        t('Відкриваю потрібний розділ.','Открываю нужный раздел.','Opening the workspace section.','פותח את האזור המתאים.'),
        {kind:'department',panel:target.id,create:!!create})
      if(create)return denied()
    }
    const topic=topicFor(text)
    if(topic)return say(t('Перевіряю поточні дані твого відділу.','Проверяю текущие данные отдела.',
      'Here is the latest from your department.','הנה המצב העדכני במחלקה שלך.'),
      {kind:'department',topic,business:businessIn(text),late:/просроч|простроч|overdue|באיחור/iu.test(text)})
    if(/^(?:розбери мій день|разбери мой день|проаналізуй (?:мій )?день|проанализируй (?:мой )?день|review my day|סקור את היום שלי)$/iu.test(text))
      return say(t('Ось твій огляд на сьогодні.','Вот твой обзор на сегодня.','Here is your review for today.','הנה הסקירה שלך להיום.'),{kind:'review'})
    const {spot,tool}=navigationRequest(text,pet.pilot.name)??{}
    if(spot==='tools')return say(t('Знайду серед доступних тобі розділів.','Посмотрю в доступных тебе разделах.',
      'I’ll check the sections you can access.','אבדוק באזורים שזמינים לך.'),{kind:'locate',spot,tool})
    if(spot)return say(t('Проведу тебе крок за кроком.','Проведу тебя шаг за шагом.',
      'I’ll walk you through it.','אדריך אותך צעד אחר צעד.'),{kind:'locate',spot})
  }
  if(/^(?:огляд дня|зведення на сьогодні|як справи сьогодні|обзор дня|сводка на сегодня|daily briefing|brief me|daily summary|סקירה יומית)$/iu.test(text)){
    return say(t('Зібрав огляд за доступними тобі даними.','Собрал обзор по доступным тебе данным.',
      'Here is your day across the areas you can access.','הכנתי סקירה לפי המידע הזמין לך.'),{kind:'briefing'})
  }
  if(intent==='today'||/^(?:що (?:у мене |в мене )?(?:далі|на сьогодні|робити далі|робити сьогодні)|з чого почати|покажи (?:план|мої завдання)|що по плану|мій прогрес|який прогрес|что (?:дальше|на сегодня)|мой прогресс|какой план на сегодня|what(?:.s| is) next|show (?:my )?(?:progress|tasks|plan)|my progress|מה (?:עכשיו|הלאה|המשימה הבאה)|ההתקדמות שלי)$/iu.test(text)){
    const open=work.open
    const counts=t(`Сьогодні виконано ${e.today}. Відкритих завдань — ${open}.`,`Сегодня выполнено ${e.today}. Открытых задач — ${open}.`,
      `You finished ${e.today} today. Open tasks · ${open}.`,`היום סיימת ${e.today}. משימות פתוחות · ${open}.`)
    const progress=goal&&!status.missing?' '+t('Ціль','Цель','Goal','יעד')+' · '+status.done+'/'+goal.ids.length+'.':''
    const next=!first?t('Яку ціль заплануємо?','Какую цель запланируем?','What shall we plan next?','מה היעד הבא?'):
      first.status==='blocked'?t('Спершу усунь блокування.','Сначала устрани препятствие.','Resolve this blocker first.','ראשית יש להסיר את החסימה.'):
      focus?t('Зараз триває сеанс фокусу.','Сейчас идёт сеанс фокуса.','Your focus session is running.','זמן המיקוד שלך פעיל כעת.'):
      first.day<day?t('Почни з простроченого завдання.','Начни с просроченной задачи.','Start with the overdue task.','כדאי להתחיל במשימה באיחור.'):
      t('Пропоную наступний крок.','Предлагаю следующий шаг.','Here’s the next step.','זה הצעד הבא.')
    const xp=t('За день','За день','Today','היום')+' +'+work.dailyXP+' XP. '+
      t('До наступного рівня','До следующего уровня','To the next level','לרמה הבאה')+' · '+pet.progress.left+' XP.'
    return say(counts+progress+' '+xp+' '+next,first?{kind:'view',job:first.id}:undefined)
  }
  if(intent==='skills'||/^(?:здібності|що ти (?:можеш|вмієш)|навыки|что ты умеешь|abilities|skills|what can you do|מיומנויות|מה אתה יודע לעשות)$/iu.test(text)){
    const n=skills.filter(a=>a.eligible).length
    return say(t(`Відкрито ${n} із 6 здібностей. Я можу планувати кроки, тримати фокус і підготувати звіт. Ти обираєш, що делегувати.`,
      `Открыто ${n} из 6 навыков. Я могу планировать шаги, держать фокус и готовить отчёт. Ты выбираешь, что поручить.`,
      `You’ve unlocked ${n} of 6 skills. I can plan steps, time focus sessions and report on finished work. You choose what to delegate.`,
      `פתחת ${n} מתוך 6 מיומנויות. אוכל לתכנן שלבים, לתזמן מיקוד ולהכין דוח. הבחירה מה להפעיל בידיך.`),{kind:'powers'})
  }
  if(reserve.test(text)){
    if(!goal||status.finished)return noGoal()
    if(status.missing)return unavailable()
    for(const id of ['pace','focus'] as const)if(!skills.some(a=>a.id===id&&a.active))return needSkill(id)
    if(goal.paused)return say(t('Ціль на паузі. Спершу віднови її.','Цель на паузе. Сначала возобнови её.',
      'The goal is paused. Resume it first.','היעד מושהה. יש להפעיל אותו תחילה.'),{kind:'resume'})
    const jobs=goal.ids.map(id=>work.tasks.find(j=>j.id===id)!).filter(j=>j.status!=='done')
    if(jobs.some(j=>j.status==='blocked'))return say(t('Спершу усунь блокування завдань цієї цілі.','Сначала сними блокировку задач этой цели.',
      'Resolve blocked tasks in this goal first.','יש להסיר חסימות במשימות של היעד תחילה.'))
    const slots=await proposeSlots(team,jobs,day,pet.minutes,skills.some(a=>a.id==='adaptive'&&a.active),work.hours.week,work.hours.pause)
    if(!slots)return say(t('У календарі вже є час для цього плану. Переглянь події перед повторним плануванням.',
      'В календаре уже есть время для этого плана. Проверь события перед повторным планированием.',
      'This plan already has time on your calendar. Review those events before booking again.',
      'כבר שוריין זמן לתוכנית. כדאי לבדוק את האירועים לפני קביעה מחדש.'))
    if(!slots.length)return say(t('На найближчі 14 днів не вистачає вільних робочих годин до всіх дедлайнів. Зміни строк або скороти фокус.',
      'В ближайшие 14 дней не хватает свободного рабочего времени до всех сроков. Измени даты или сократи фокус.',
      'The tasks do not fit before their deadlines in the next 14 days. Change the dates or shorten focus sessions.',
      'אין די זמן פנוי לפני כל המועדים ב־14 הימים הקרובים. אפשר לשנות את המועדים או לקצר את המיקוד.'))
    return say(t('Знайшов вільний час у календарі Workspace bOS. Перевір години перед додаванням.',
      'Нашёл свободное время в календаре Workspace bOS. Проверь часы перед добавлением.',
      'I found openings in your Workspace bOS calendar. Check the times before adding them.',
      'מצאתי זמן פנוי ביומן Workspace bOS. יש לבדוק את השעות לפני ההוספה.'),{kind:'reserve',slots})
  }
  const time=text.match(timer)
  if(time){
    const minutes=Number(time[1]||pet.minutes)
    if(![15,25,45].includes(minutes))return say(t('Обери 15, 25 або 45 хвилин.','Выбери 15, 25 или 45 минут.','Choose 15, 25 or 45 minutes.','יש לבחור 15, 25 או 45 דקות.'))
    if(focus)return say(t('Таймер уже працює.','Таймер уже запущен.','Your focus timer is already running.','טיימר המיקוד כבר פועל.'),{kind:'view',job:focus.id})
    if(!first)return noGoal()
    if(first.status==='blocked')return say(t('Завдання заблоковане.','Задача заблокирована.','This task is blocked.','המשימה חסומה.'),{kind:'view',job:first.id})
    return say(t('Готовий запустити таймер для цього завдання.','Готов запустить таймер для этой задачи.','Ready to start a timer for this task.','אפשר להתחיל טיימר למשימה זו.'),{kind:'timer',job:first.id,minutes})
  }
  const power=text.match(toggle)
  if(power){
    const target=skills.find(a=>a.id==='adaptive'&&aliases.adaptive.test(power[2]))??skills.find(a=>aliases[a.id].test(power[2]))
    if(!target)return say(t('Яку здібність змінити?','Какой навык изменить?','Which skill should change?','איזו מיומנות לשנות?'),{kind:'powers'})
    const enable=!/^(?:вимк|выкл|disable|turn off|כבה)/iu.test(power[1])
    if(enable&&(!target.eligible||target.requires&&!skills.find(a=>a.id===target.requires)?.active))return needSkill(target.id)
    if(target.selected===enable)return say(t('Уже налаштовано.','Уже настроено.','Already set.','כבר הוגדר.'),{kind:'powers',talent:target.id})
    return say(t('Перевір, які здібності зміняться.','Проверь, какие навыки изменятся.','Review the affected skills.','בדיקת המיומנויות שישתנו.'),
      {kind:enable?'enable':'disable',talent:target.id})
  }
  const pause=/^(?:пауза|стоп|призупини|постав на паузу|останови|приостанови|pause|stop|השהה)(?: (?:план|ціль|цель|автоматизацію|автоматизацию|автопілот|автопилот|роботу|керування|делегування|авто|дії|(?:the |my )?(?:plan|automation|autopilot)|את התוכנית))?$/iu.test(text)
  const resume=/^(?:продовжуй|віднови|продолжай|возобнови|resume|continue|המשך)(?: (?:план|ціль|делегування|автоматизацію|автоматизацию|автопілот|автопилот|роботу|керування|(?:the |my )?(?:plan|automation|autopilot)|את התוכנית))?$/iu.test(text)
  if(pause||resume||adjust.test(text)||book.awaitingDate&&parseDue(text,day,'')){
    if(!goal||status.finished)return noGoal()
    if(status.missing)return unavailable()
    if(pause||resume){
      if(goal.paused===pause)return say(pause?t('План уже на паузі.','План уже на паузе.','Your plan is already paused.','התוכנית כבר מושהית.'):
        t('План уже активний.','План уже активен.','The plan is already active.','התוכנית כבר פעילה.'))
      if(resume&&!skills.some(a=>a.active))return say(t('Обери здібності для автоматизації.','Выбери навыки для автоматизации.','Choose which skills to automate.','יש לבחור אילו מיומנויות להפעיל.'),{kind:'powers'})
      return say(pause?t('Призупиню автоматизацію цілі й зупиню її таймер. Завдання залишаться в планері.',
        'Приостановлю автоматизацию цели и её таймер. Задачи останутся в планере.',
        'I’ll pause automation and its timer. Your tasks will stay in the planner.','אשהה את האוטומציה ואת הטיימר. המשימות יישארו ביומן.'):
        t('Після підтвердження продовжу з відкритого кроку.','После подтверждения продолжу с открытого шага.',
          'Once confirmed I’ll resume from the next open step.','אחרי אישור אמשיך מהשלב הפתוח הבא.'),{kind:pause?'pause':'resume'})
    }
    if(!skills.find(a=>a.id==='pace')?.active)return needSkill('pace')
    const deadline=parseDue(text,day,'')
    if(!deadline||!changes(s,deadline).length)return {awaitingDate:true,...say(t('На яку дату перенести план? Вкажи РРРР-ММ-ДД у межах року від початку завдань.',
      'На какую дату перенести план? Укажи ГГГГ-ММ-ДД в пределах года от начала задач.',
      'Which date? Use YYYY-MM-DD within a year of the task start dates.','לאיזה תאריך? יש לציין YYYY-MM-DD בטווח שנה מתחילת המשימות.'))}
    return say(t('Розподілю відкриті завдання від сьогодні до нової дати. Виконані залишаться без змін.',
      'Распределю открытые задачи от сегодня до новой даты. Завершённые останутся без изменений.',
      'I’ll spread open tasks from today to the new deadline. Finished tasks will stay unchanged.',
      'אפרוס את המשימות הפתוחות מהיום ועד המועד החדש. משימות שהסתיימו לא ישתנו.'),{kind:'pace',deadline})
  }
  const fact=knownIntent(text)
  if(fact)return say(t('Звірив із робочими записами.','Сверил с рабочими записями.',
    'Here is what I found in your workspace.','הנה העדכון מסביבת העבודה.'),{kind:'department',fact})
}
