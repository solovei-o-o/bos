import {useEffect,useRef,useState} from 'react'
import {words,type Language} from '../../../../lib/journey'
import {watchReads} from '../../../../lib/refresh-loop'
import {resultsOf,winLabels} from './personal'
import {zones,type useWorkLog} from '../work-log'
import {readReport,visibleChannels,conversion,funnel,type Channel,type Report,type Snapshot} from '../cloud'
import type {Area} from '../activity'
import type {Filter} from '../Relations'
import type {Lens} from './projector'

export const tones=['#87bdff','#83eed9','#ffba89','#d4afff','#ff95bc']
export const channels={meta:'Meta',google:'Google',tiktok:'TikTok',chatgpt:'ChatGPT'}
const count=(n:unknown):n is number=>Number.isSafeInteger(n)&&(n as number)>=0

export type Log=ReturnType<typeof useWorkLog>
export type Board='plan'|'dot'|'activity'|'team'|'wins'|'links'|'traffic'|'leads'|'finance'|'expenses'|'standards'
export type ProjectionRequest={board:Board;lens:Lens;channel:Channel;metric?:number}
export type ProjectionChoice={board:Board;channel:Channel;metric:number}
export type Discuss=(choice:ProjectionChoice,draft:string)=>void
type Projection={name:string;amount:number;before?:number}

export function boardChoices(s:Snapshot,w:ReturnType<typeof words>){
  const {role}=s.user
  const rooms=zones(role,w,s.user.rooms)
  const choices:[Board,string][]=[
    ['plan',w('Завдання','Задачи','Tasks','משימות')],['dot','Dot'],
    ['activity',w('Активність','Активность','Activity','פעילות')],
    ['team',w('Команда','Команда','Team','צוות')],
    ['links',w('Зв’язки','Связи','Links','קשרים')]
  ]
  if(resultsOf(s.plan.progress))choices.splice(1,0,['wins',w('Мої результати','Мои результаты','My results','התוצאות שלי')])
  for(const z of rooms){
    if(z.id==='traffic'&&!visibleChannels(s).length)continue
    if(z.id==='traffic'||z.id==='leads'||z.id==='standards')choices.push([z.id,z.name])
    if(z.id==='finance'||z.id==='expenses')choices.push([z.id,w('Запити на витрати','Заявки на расходы','Expenses','הוצאות')])
  }
  return choices.filter(([id])=>!['plan','team'].includes(id)||rooms.some(r=>r.id===id))
}
export function boardArea(key:Board):Exclude<Board,'links'|'activity'|'wins'>{
  return key==='links'||key==='wins'?'plan':key==='activity'?'team':key
}

export function boardScope(board:Board,index:number,channel:Channel):Filter|undefined{
  return board==='links'?(['mine','assigned','blocks','parent'] as const)[index]:
    board==='team'&&index>0?'unread':board==='expenses'||board==='finance'?([undefined,'requested','submitted'] as const)[index]:
    board==='plan'?(['planned','active','blocked'] as const)[index]:
    board==='standards'?(['principle','process'] as const)[index]:
    board==='dot'?([undefined,'review','answered','applied'] as const)[index]:board==='traffic'?channel:undefined
}

function valid(r:Report,role:Snapshot['user']['role'],board:Board,channel:Channel){
  if(board==='standards')return r.source==='bOS'&&Array.isArray(r.sections)&&r.sections.every(x=>['principle','process'].includes(x.kind??''))
  if(r.source!=='workspace'||r.role!==role||r.view!==board||!Number.isFinite(Date.parse(r.asOf)))return false
  if(board==='traffic')return r.channel===channel&&conversion.every(k=>count(r[k]))&&
    Number.isFinite(Date.parse(r.from))&&Number.isFinite(Date.parse(r.to))
  return board==='leads'&&funnel.every(k=>count(r.today?.[k])&&count(r.yesterdayAtSameTime?.[k]))
}

function useSlice(s:Snapshot,board:Board,channel:Channel,locale:string){
  const key=[s.user.id,s.user.role,board,channel,locale].join('/')
  const [stamp,save]=useState<{key:string;report?:Report}>()
  const reload=useRef(()=>{})
  const {role}=s.user
  useEffect(()=>{
    save(undefined)
    if(!(board==='standards'||board==='leads'&&role==='owner'||board==='traffic'&&(role==='owner'||role==='buyer')))return
    const handle=watchReads(async signal=>{
      try{
        const r=await readReport(board,locale,signal,channel)
        if(!signal.aborted)save({key,report:valid(r,role,board,channel)?r:undefined})
      }catch{if(!signal.aborted)save({key})}
    },()=>60000,{focus:true,online:true,paused:()=>save(undefined)})
    reload.current=handle.refresh
    return ()=>{handle.stop();reload.current=()=>{}}
  },[key,role,board,channel,locale])
  return {data:stamp?.key===key?stamp.report:undefined,error:stamp?.key===key&&!stamp.report,retry:()=>reload.current()}
}

export function useBoard(snapshot:Snapshot,board:Board,channel:Channel,pointer:number,log:Log,locale:Language){
  return projectBoard(snapshot,board,pointer,log,locale,useSlice(snapshot,board,channel,locale))
}

// Search and room instruments read exactly the same projection as the board.
// Passing no feed is intentional in local search. No extra reads as you type.
export function projectBoard(snapshot:Snapshot,board:Board,pointer:number,log:Log,locale:Language,
  feed:ReturnType<typeof useSlice>={data:undefined,error:false,retry:()=>{}}){
  const {plan,queue}=snapshot,w=words(locale)
  const pulse=log.live.data?.totals
  const work=plan.work
  const rows:Projection[]=[]
  const format=(n:number)=>n.toLocaleString(locale)
  const label=log.team?w('Уся команда','Вся команда','Whole team','כל הצוות'):w('Мої дії','Мои действия','My activity','הפעילות שלי')
  const remote=board==='traffic'||board==='leads'||board==='standards'
  const {data:r}=feed
  let subtitle='',note=''
  let problem=false
  const sold=w('Продажі','Продажи','Sold','מכירות')
  const confirmed=w('Підтверджені','Подтверждены','Confirmed','אושרו')
  const record=(name:string,amount:number,before?:number)=>rows.push({name,amount,before})
  if(board==='activity'){
    if(pulse){
      const k=pulse.kinds
      record('Dot',k.agent)
      record(w('Зміни','Изменения','Updates','עדכונים'),k.committed)
      record(w('Переходи','Переходы','Navigation','מעברים'),k.navigation)
      record(w('Відмітки','Отметки','Check-ins','דיווחים'),k.declared)
      subtitle=w('Подій','Событий','Events','אירועים')+' · '+format(pulse.total)
      note=w('Учасники','Участники','People','משתתפים')+' · '+format(pulse.participants)
    }
    problem=log.live.unavailable
  }else if(board==='dot'){
    const q=queue.stats
    record(snapshot.host?w('Відкриті','Открытые','Open','פתוחות'):w('У черзі','В очереди','Queued','בתור'),q.pending)
    record(w('Перевірити','Проверить','Review','לבדיקה'),q.review)
    record(w('Відповіді','Ответы','Answered','נענו'),q.answered)
    record(w('Застосовано','Применено','Applied','יושמו'),q.applied)
    subtitle=w('Мої запити','Мои запросы','My requests','הבקשות שלי')
  }else if(board==='plan'){
    if(work){
      record(w('У плані','В плане','Planned','מתוכנן'),work.planned)
      record(w('У роботі','В работе','In progress','בתהליך'),work.active)
      record(w('Перешкоди','Блокеры','Blocked','חסום'),work.blocked)
      subtitle=w('Відкриті завдання','Открытые задачи','Open tasks','משימות פתוחות')+' · '+format(work.planned+work.active+work.blocked)
      if(count(plan.progress.done))note=w('Виконано мною','Выполнено мной','Completed by me','השלמתי')+' · '+format(plan.progress.done)
    }else problem=true
  }else if(board==='wins'){
    const wins=resultsOf(plan.progress)
    if(wins&&wins.periods[pointer]){
      winLabels(w).forEach((label,i)=>record(label,wins.periods[i].done))
      subtitle=w('Виконано мною · Київ','Выполнено мной · Киев','Tasks completed by me · Kyiv','משימות שהשלמתי · קייב')
      const day=(i:number)=>new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',timeZone:'UTC'}).format(Date.parse(wins.days[i].day))
      const range=pointer===3?'':pointer===2?day(0)+' – '+day(6):day(6-pointer)
      note=[format(wins.periods[pointer].xp)+' XP',range].filter(Boolean).join(' · ')
    }else problem=true
  }else if(board==='links'){
    const a=plan.relations
    if(a){
      record(w('Призначено мені','Назначены мне','Assigned to me','הוקצו לי'),a.mine)
      record(w('Завдання колег','Задачи коллег','Team tasks','משימות הצוות'),a.assigned)
      record(w('Залежності','Зависимости','Dependencies','תלויות'),a.blocks)
      record(w('Підзавдання','Подзадачи','Subtasks','משימות משנה'),a.parent)
      note=w('Одне завдання може мати кілька зв’язків','У задачи может быть несколько связей','One task can have several links','למשימה אחת יכולים להיות כמה קשרים')
    }else problem=true
  }else if(board==='finance'||board==='expenses'){
    const a=plan.relations
    if(a){
      record(w('Відкриті','Открытые','Open','פתוחות'),a.expenses)
      record(w('Мої','Мои','Mine','שלי'),a.requested)
      record(w('Від колег','От коллег','From teammates','מעמיתים'),a.submitted)
      subtitle=w('Запити на витрати','Заявки на расходы','Expense requests','בקשות הוצאה')
      note=w('Очікують рішення або звірки','Ожидают решения или сверки','Awaiting review or reconciliation','ממתינות לאישור או התאמה')
    }else problem=true
  }else if(board==='team'){
    const peers=snapshot.floor.peers
    record(w('Контакти','Контакты','Contacts','אנשי קשר'),peers.length)
    record(w('Непрочитані чати','Непрочитанные чаты','Unread chats','שיחות שלא נקראו'),peers.filter(v=>v.unread).length)
    record(w('Непрочитані повідомлення','Непрочитанные сообщения','Unread messages','הודעות שלא נקראו'),peers.reduce((n,v)=>n+v.unread,0))
    subtitle=w('Мої розмови','Мои беседы','My conversations','השיחות שלי')
    note=w('Приватні повідомлення видимі лише учасникам','Личные сообщения видны только участникам','Only participants see private messages','ההודעות גלויות למשתתפים בלבד')
  }else if(board==='standards'){
    if(r){
      record(w('Принципи','Принципы','Principles','עקרונות'),r.sections.filter(x=>x.kind==='principle').length)
      record(w('Процеси','Процессы','Processes','נהלים'),r.sections.filter(x=>x.kind==='process').length)
      subtitle=w('Довідник bOS','Справочник bOS','bOS playbook','מדריך bOS')
      note=r.sections.find(x=>x.kind===(pointer===0?'principle':'process'))?.title??''
    }else problem=feed.error
  }else if(r){
    const stamp=r.asOf.slice(11,16)+' UTC'
    if(board==='traffic'){
      const titles=[w('Візити','Визиты','Visits','ביקורים'),w('Заявки','Заявки','Submitted','פניות'),confirmed,sold]
      conversion.forEach((key,i)=>record(titles[i],r[key]))
      subtitle=r.from.slice(0,10)+' – '+r.to.slice(0,10)+' · UTC'
      note=w('Події за 7 днів','События за 7 дней','Events in 7 days','אירועים בשבוע')+' · '+stamp
    }else{
      const titles=[w('Заявки','Заявки','Leads','פניות'),w('Валідні','Валидные','Valid','תקינות'),confirmed,w('Зустрічі','Встречи','Meetings','פגישות'),sold]
      funnel.forEach((key,i)=>record(titles[i],r.today[key],r.yesterdayAtSameTime[key]))
      subtitle=w('Сьогодні до','Сегодня до','Today until','היום עד')+' '+stamp
    }
  }else problem=feed.error
  const chosen=board==='activity'&&pointer===-1&&pulse?{
    name:w('Усі події','Все события','All events','כל הפעולות'),amount:pulse.total,before:undefined
  }:rows[pointer]
  const hasData=!!chosen&&rows.every(row=>count(row.amount))
  if(chosen?.before!==undefined){
    const delta=chosen.amount-chosen.before
    note=w('Учора в цей час','Вчера в это время','Yesterday at this time','אתמול באותה שעה')+' · '+format(chosen.before)+' ('+(delta>0?'+':'')+format(delta)+')'
  }
  const ceiling=Math.max(...rows.map(row=>row.amount),1)
  return {rows,chosen,hasData,ceiling,subtitle,note,format,label,remote,problem,report:r,retry:remote?feed.retry:log.live.retry}
}

// The physical projector and the board it opens must have the same scope.
// Reuse the room's response, never previous channel values or task counts
// as placeholders for an unavailable report.
export function panoramaBoard(snapshot:Snapshot,area:Area,report:Report|undefined,channel:Channel|undefined,
  log:Log,locale:Language){
  const board=boardChoices(snapshot,words(locale)).find(([id])=>id===area)?.[0]
  if(!board)return
  const remote=board==='traffic'||board==='leads'||board==='standards'
  if(remote&&(!report||board==='traffic'&&!channel||!valid(report,snapshot.user.role,board,channel??'meta')))return
  const model=projectBoard(snapshot,board,0,log,locale,{data:remote?report:undefined,error:false,retry:()=>{}})
  if(!model.hasData||model.problem||model.rows.length>tones.length)return
  return {board,columns:model.rows.map(row=>row.amount/model.ceiling),
    legend:model.rows.map((row,index)=>({key:row.name,value:model.format(row.amount),tone:tones[index]}))}
}
export type Panorama=ReturnType<typeof panoramaBoard>

// Keep the report hand-off explicit and text-only. Only values that are
// already on screen can enter the editable draft, never the underlying rows.
export function boardPrompt(locale:Language,choice:ProjectionChoice,title:string,model:ReturnType<typeof useBoard>,log:Log,figuresOnly=false){
  const {board,channel}=choice
  const {hasData,chosen,format,subtitle}=model
  if(!hasData||!chosen||board==='finance'||board==='expenses')return
  const w=words(locale)
  const point=[title,board==='traffic'?channels[channel]:'',chosen.name,format(chosen.amount),board==='wins'?model.note:''].filter(Boolean).join(' · ')
  const source=model.report?.asOf
  const at=source?source.slice(0,16).replace('T',' ')+' UTC':
    w('Знімок','Снимок','Snapshot','צילום מצב')+' · '+new Date().toISOString().slice(0,16).replace('T',' ')+' UTC'
  const window=board==='activity'?log.period+' min · '+
    (log.live.data?.filter?w('За фільтром','По фильтру','Filtered','מסונן'):model.label):board==='leads'?'':subtitle
  const before=chosen.before===undefined?'':w('Учора в цей час','Вчера в это время','Yesterday at this time','אתמול באותה שעה')+' · '+format(chosen.before)
  const ask=w('Що перевірити далі? Запропонуй один крок і як оцінити результат.',
    'Что проверить дальше? Предложи один шаг и как оценить результат.',
    'What should I check next? Suggest one action and how to measure the result.',
    'מה כדאי לבדוק עכשיו? הצע פעולה אחת ואיך למדוד את התוצאה.')
  return [point,[window,at,before].filter(Boolean).join(' · '),figuresOnly?'':ask].filter(Boolean).join('\n')
}
