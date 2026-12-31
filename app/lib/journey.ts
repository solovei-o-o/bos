import type {Tool} from './orbit-tools.ts'
import type {Stop} from './orbit.ts'
import {dayOffset} from './team.ts'

export const languages=['uk','ru','en','he'] as const
export type Language=typeof languages[number]
const stamps=new Map<string,Intl.DateTimeFormat>()
export function timelineStamp(locale:Language,timeZone?:string){
  const key=locale+'/'+(timeZone??'')
  if(!stamps.has(key))stamps.set(key,new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short',timeZone}))
  return stamps.get(key)!.format
}
export function words(lang:Language){
  return (uk:string,ru:string,en:string,he:string)=>({uk,ru,en,he})[lang]
}

export const talents=['relay','pace','buffer','focus','adaptive','shield','guide','brief','handoff'] as const
export type Talent=typeof talents[number]
export type Evidence={done:number;onTime:number;withSteps:number;today:number;ticks:number;early:number}
export type PathGoal={language:Language;title:string;deadline:string;start:string;ids:string[];paused:boolean;last:string|null;ended:string|null;report:boolean}
export type Proposal={title:string;deadline:string;items:string[]}
export type Spoken={who:'me'|'pilot';text:string;time:string;engine?:'local'|'openai'|'guided'}
export type Slot={job:string;starts:string;ends:string}
export type Moment={kind:Talent|'booked'|'approved'|'paused'|'resumed'|'finished'|'released'|'reward'|'enabled'|'disabled';time:string;value?:string}
export type Direction={
  kind:'department'|'pause'|'resume'|'enable'|'disable'|'timer'|'pace'|'view'|'powers'|'reserve'|'briefing'|'locate'|'review'
  workView?:import('./work-navigation.ts').Target
  ownerKey?:import('./owner-actions.ts').OwnerKey;panel?:string;create?:boolean;studio?:boolean;fact?:'tasks'|'profit'|'payments'|'inbox'|'updates'|'focus'
  business?:'garage'|'adu';topic?:import('./assistant.ts').Topic;late?:boolean;spot?:Stop;tool?:Tool;job?:string;minutes?:number;talent?:Talent;deadline?:string;slots?:Slot[]
}
export type Notebook={
  orbit?:{seat:string;step:number;quiet:boolean;anchors?:import('./orbit-rooms.ts').Anchors}
  homeView?:string
  home?:import('./workspace-agent.ts').Widget[]
  clearedAt?:string;instruction?:{request:Direction;signature:string};awaitingDate?:boolean
  talents:Talent[];goal:PathGoal|null;proposal:Proposal|null;thread:Spoken[];log:Moment[]
  datePrompt?:{text:string;revise:boolean};pinnedBadge?:boolean
  asking:boolean;badge:number|null;album:number[];drops:number;claimed:string;mission:number|null
}
export function blankBook():Notebook{
  return {talents:[],goal:null,proposal:null,thread:[],asking:false,log:[],badge:null,album:[],drops:0,claimed:'',mission:null}
}
export type StepSnapshot={id:string;label:string;done:boolean;revision:number}
export type Job={
  id:string;title:string;day:string;start:string;status:'active'|'planned'|'done'|'blocked';revision:number;steps:StepSnapshot[]
  protected:boolean;needsReport:boolean;linked:boolean;progress:string;node:string;sprint:string|null
}
export function talentCards(lang:Language,e:Evidence,enabled:Talent[]){
  const t=words(lang)
  const routes=[
    t('Планування','Планирование','Planning','תכנון'),
    t('Фокус','Фокус','Focus','מיקוד'),
    t('Майстерність','Мастерство','Mastery','מיומנות'),
  ]
  const def:Array<[Talent,string,string,string,number,number]>= [
    ['relay',t('Естафета','Эстафета','Relay','מרוץ שליחים'),
      t('Беру перше завдання в роботу. Після його завершення запускаю наступне.','Беру первое задание в работу. Когда вы его закончите, запускаю следующее.','I start the first task and move to the next when you finish it.','אתחיל במשימה הראשונה ואעבור לבאה לאחר סיומה.'),
      t('Завершені завдання','Завершённые задачи','Completed tasks','משימות שהושלמו'),e.done,1],
    ['pace',t('Розподіл часу','Распределение времени','Pacing','חלוקת זמן'),
      t('Розподіляю дедлайни до дати цілі. Напиши «Перенеси план до п’ятниці», щоб змінити дати відкритих завдань.','Распределяю сроки до даты цели. Напиши «Перенеси план на пятницу», чтобы изменить сроки открытых задач.','I spread deadlines across the days until your target date. Say “Reschedule the plan by Friday” to update open tasks.','אחלק את מועדי המשימות עד לתאריך היעד. כדי לשנות את מועדי המשימות הפתוחות אפשר לכתוב ״דחה את התוכנית עד יום שישי״.'),
      t('Виконані вчасно','Выполнены вовремя','Finished on time','הושלמו בזמן'),e.onTime,3],
    ['buffer',t('День запасу','День запаса','Review day','יום בקרה'),
      t('У новому автоплані від трьох днів залишаю останній день для перевірки. Строк цілі зберігається.',
        'В новом автоплане от трёх дней оставляю последний день на проверку. Срок цели сохраняется.',
        'In new automatic plans of three days or longer I reserve the last day for review. The goal keeps its deadline.',
        'בתוכנית אוטומטית חדשה של שלושה ימים ומעלה אשמור את היום האחרון לבדיקה בלי לשנות את מועד היעד.'),
      t('Виконані вчасно','Выполнены вовремя','Finished on time','הושלמו בזמן'),e.onTime,7],
    ['focus',t('Потік','Поток','Flow','רצף'),
      t('На старті кожного завдання запускаю таймер фокусу. Зберігаю активний таймер іншого завдання. З «Розподілом часу» відкривається команда «Знайди вільний час» у календарі.','В начале каждой задачи запускаю таймер фокуса, если нет другого активного таймера. С «Распределением времени» открывается команда «Найди свободное время» в календаре.','I start a focus timer for each new task, keeping any other running timer. Pair with Pacing to unlock “Find free time” in your calendar.','אפעיל טיימר מיקוד בתחילת כל משימה אם אין טיימר פעיל אחר. יחד עם חלוקת זמן ניתן לבקש ״מצא זמן פנוי״ ביומן.'),
      t('Завершені завдання','Завершённые задачи','Completed tasks','משימות שהושלמו'),e.done,2],
    ['adaptive',t('Свій ритм','Свой ритм','Adaptive focus','קצב אישי'),
      t('Обираю 15, 25 або 45 хвилин за кількістю відкритих кроків і строком.','Выбираю 15, 25 или 45 минут по числу открытых шагов и сроку.','I choose 15, 25 or 45 minutes based on remaining steps and deadline.','אבחר 15, 25 או 45 דקות לפי השלבים שנותרו ומועד היעד.'),
      t('Завершені завдання','Завершённые задачи','Completed tasks','משימות שהושלמו'),e.done,5],
    ['shield',t('Тиха година','Тихий час','Quiet shield','שעה שקטה'),
      t('Під час таймера показую у вікні тільки строки, зустрічі, дзвінки та прямі звернення. Інші події є у стрічці. Системні сповіщення не змінюю.',
        'Во время таймера показываю только сроки, встречи, звонки и прямые обращения. Остальное есть в ленте. Системные уведомления сохраняются.',
        'While a timer runs, I only show in-app alerts for deadlines, meetings, callbacks and direct mentions. All alerts stay in the inbox. Device notifications stay as configured.',
        'בזמן הטיימר אציג בחלון רק מועדים, פגישות, שיחות ופניות ישירות. כל האירועים נשארים בתיבה. הגדרות המכשיר נשמרות.'),
      t('Завершені завдання','Завершённые задачи','Completed tasks','משימות שהושלמו'),e.done,10],
    ['guide',t('Навігатор','Навигатор','Navigator','ניווט'),
      t('Додаю до кожного нового завдання два кроки перевірки результату.','Добавляю к каждой новой задаче два шага проверки результата.','I add two steps to verify the result of each new task.','אוסיף שני שלבים לבדיקת התוצאה לכל משימה חדשה.'),
      t('Завдання із завершеним кроком','Задачи с выполненным шагом','Tasks finished with a checked step','משימות שהושלמו עם שלב שסומן'),e.withSteps,1],
    ['brief',t('Літопис','Летопись','Field notes','יומן מסע'),
      t('Після завершення цілі складаю підсумок у планері. Підсумок бачать також керівники з доступом до плану.','После достижения цели создаю отчёт в планере. Его видят также руководители с доступом к плану.','I create a planner report on completion. Managers with plan access can read it too.','בסיום היעד אכין דוח ביומן התכנון. מנהלים עם גישה לתוכנית יוכלו לקרוא אותו.'),
      t('Завдання із завершеним кроком','Задачи с выполненным шагом','Tasks finished with a checked step','משימות שהושלמו עם שלב שסומן'),e.withSteps,3],
    ['handoff',t('Передача результату','Передача результата','Handoff','העברת התוצאה'),
      t('У звіті за завершеною ціллю додаю строк і кількість звірених кроків для кожного завдання.',
        'В отчёт о завершённой цели добавляю срок и число проверенных шагов по каждой задаче.',
        'I add each task’s due date and checked step count to the completed goal report.',
        'בדוח הסיום אוסיף את מועד היעד ומספר השלבים שנבדקו לכל משימה.'),
      t('Завдання із завершеним кроком','Задачи с выполненным шагом','Tasks finished with a checked step','משימות שהושלמו עם שלב שסומן'),e.withSteps,7],
  ]
  return def.map(([id,title,details,metric,value,threshold],i)=>{
    const tier=i%3,root=def[i-tier][0],requires=tier?def[i-1][0]:null
    const path=def.slice(i-tier,i+1)
    const eligible=path.every(a=>a[4]>=a[5])
    const selected=enabled.includes(id)
    const active=eligible&&path.every(a=>enabled.includes(a[0]))
    return {id,title,details,metric,value,threshold,requires,tier,root,branch:routes[Math.floor(i/3)],eligible,selected,active}
  })
}
export type TalentCard=ReturnType<typeof talentCards>[number]

export function daysFor(plan:Proposal,day:string,pace:boolean,reserve=false){
  const total=Math.round((Date.parse(plan.deadline)-Date.parse(day))/86400000)
  const buffer=pace&&reserve&&total>=2
  const span=total-(buffer?1:0)
  return plan.items.map((_,i)=>pace&&plan.items.length>1?dayOffset(day,Math.round(span*i/(plan.items.length-1))):buffer?dayOffset(plan.deadline,-1):plan.deadline)
}
export function focusLength(job:Pick<Job,'steps'|'day'>,day:string){
  const n=job.steps.filter(s=>!s.done).length
  return n===1||job.day<day?15:n>=3||(!n&&job.day>day)?45:25
}

// Identity, day and draw number are supplied by the server. Ranking, XP,
// membership and access permissions never depend on a draw.
function shuffled<T>(items:readonly T[],seed:string){
  let x=2166136261
  for(const c of seed)x=Math.imul(x^c.charCodeAt(0),16777619)
  const result=[...items]
  for(let i=result.length-1;i>0;--i){
    x^=x<<13;x^=x>>>17;x^=x<<5
    const j=(x>>>0)%(i+1)
    ;[result[i],result[j]]=[result[j],result[i]]
  }
  return result
}
const constellations=[
  ['Ліра','Лира','Lyra','נבל'],['Вітрила','Паруса','Vela','מפרש'],['Лебідь','Лебедь','Cygnus','ברבור'],
  ['Дельфін','Дельфин','Dolphin','דולפין'],['Пегас','Пегас','Pegasus','פגסוס'],['Компас','Компас','Compass','מצפן'],
  ['Оріон','Орион','Orion','אוריון'],['Кит','Кит','Cetus','לווייתן'],['Стріла','Стрела','Arrow','חץ'],
  ['Фенікс','Феникс','Phoenix','עוף החול'],['Дракон','Дракон','Draco','דרקון'],['Корона','Корона','Crown','כתר'],
] as const
export function emblemName(lang:Language,id:number){return constellations[id]?.[languages.indexOf(lang)]??''}
export function nextEmblem(identity:string,book:Notebook){
  const round=book.album.length===constellations.length?[]:book.album
  const pool=constellations.map((_,i)=>i).filter(id=>!round.includes(id))
  // One rare per group of four. Complete sets grant another star to every
  // badge. Keep only the order of the current set to bound personal storage.
  const rare=pool.filter(id=>id>=9)
  const group=Math.floor(book.drops/4)
  const gotRare=round.slice(Math.floor(round.length/4)*4).some(id=>id>=9)
  const rareAt=shuffled([0,1,2,3],identity+'/rare/'+group)[0]
  const choices=!gotRare&&book.drops%4>=rareAt?rare:pool.filter(id=>id<9)
  const fresh=choices.length>1?choices.filter(id=>id!==book.album.at(-1)):choices
  return shuffled(fresh.length?fresh:pool,identity+'/sky/'+(book.drops+1))[0]
}
export function earnEmblem(identity:string,book:Notebook){
  const emblem=nextEmblem(identity,book)
  if(book.album.length===constellations.length)book.album=[]
  book.album.push(emblem)
  book.drops++
  if(!book.pinnedBadge)book.badge=emblem
  return emblem
}
export function ownsEmblem(book:Notebook,id:number){
  return Number.isInteger(id)&&id>=0&&id<constellations.length&&(book.drops>=constellations.length||book.album.includes(id))
}
export function expedition(lang:Language,identity:string,day:string,e:Evidence,book:Notebook){
  const t=words(lang)
  const missions=[
    {id:0,title:t('Завершіть одне завдання','Завершите одну задачу','Finish one task','סיימו משימה אחת'),value:e.today,threshold:1},
    {id:1,title:t('Виконайте два кроки чекліста','Выполните два шага чек-листа','Check off two steps','סמנו שני שלבים'),value:e.ticks,threshold:2},
    {id:2,title:t('Вкладіться в дедлайн','Уложитесь в срок','Meet a deadline','עמדו במועד היעד'),value:e.early,threshold:1},
    {id:3,title:t('Закрийте два завдання','Закройте две задачи','Finish two tasks','סיימו שתי משימות'),value:e.today,threshold:2},
    {id:4,title:t('Виконайте крок і завершіть завдання','Выполните шаг и завершите задачу','Check a step and finish a task','סמנו שלב וסיימו משימה'),value:Number(e.today>0)+Number(e.ticks>0),threshold:2},
  ]
  const choices=shuffled([missions[0],...shuffled(missions.slice(1),identity+'/'+day).slice(0,2)],identity+'/order/'+day)
  const claimed=book.claimed===day
  return {day,choices,claimed,mission:claimed?book.mission:null,badge:book.badge,
    collection:constellations.map((_,id)=>{
      const stars=Math.floor((book.drops-book.album.length)/constellations.length)+Number(book.album.includes(id))
      const title=emblemName(lang,id)+(stars>1?' · ★'+stars:'')
      return {id,title,stars,rare:id>=9,owned:ownsEmblem(book,id)}
    }),
    round:Math.max(1,Math.ceil(book.drops/constellations.length)),drawn:book.album.length,
    drops:book.drops,last:book.album.at(-1)??null}
}
