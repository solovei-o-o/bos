import type {LucideIcon} from 'lucide-react'
import {Bell,Box,ChartNoAxesColumn,CheckSquare2,ClipboardList,Feather,Grid2X2,Hexagon,Layers3,MessagesSquare,PackageOpen,Radio,SlidersHorizontal,Sparkles,Medal,Network,Plug,SquarePen,SquareTerminal,UserRound} from 'lucide-react'
import {words,type Language} from '../../../../lib/journey'
import {kyivDay} from '../../../../lib/team'
import {fingerprint,weight,queryOf,guidedTerm,serviceScore} from '../../../../lib/discovery'
import {links} from '../../../../lib/connector-names'
import {clientName} from '../../../../lib/frontier'
import {namedApp,rankApp} from '../../catalog-names'
import {ui} from '../../../i18n/interface'
import {icon} from '../../commands'
import type {Setup} from '../../connections'
import type {Area} from '../activity'
import {type Snapshot,type Brief,type Task} from '../cloud'
import {zones} from '../work-log'
import {sceneIntent,type Visit} from './scene-intent'
import {threadMatches,speaking,type Passage} from './thread-matches'
import {stationKey} from '../orbit/conversations'
import {boardArea,boardChoices,channels,projectBoard,type Log,type ProjectionRequest} from '../orbit/board-data'
import type {Instrument,ShelfTarget} from '../orbit/stations'
import {localClients,type Scope,type Desktop} from './route'
import {queryTasks,type reportQuery,type activityIntents} from './indices'
import {firstMine,guideTarget,overviewRequest} from './direct'
import {reports,focusReport,wantsProjection} from './reports'
import type {TaskDraft} from './intent'

export type Preview={rows:{name:string;amount:number}[];selected?:number}
type Chart=Pick<Desktop,'board'|'metric'|'channel'>
import {productFlows} from '../../../../lib/product-flows'
export type Entry={project?:()=>void;preview?:Preview;snippet?:Passage;key:string;label:string;detail:string;Icon:LucideIcon;score:number;run:()=>void;n?:number}
export type Actions={workflow?:(id?:string)=>void;chart?:(choice:ProjectionRequest)=>void;pointTo?:(app:ShelfTarget)=>void;beside?:(choice:Chart)=>void;select:(room:Area)=>void;go:(nav:Desktop)=>void;launch:(app:Instrument)=>void;
  contact:(id:string)=>void;task:(v:Task)=>void;log:Log;prepare:(draft:TaskDraft)=>void;invite?:()=>void;scene?:Visit}
type Arguments={s:Snapshot;scope?:Scope;apps?:Instrument[]|null;available?:Setup;locale:Language;input:string;older:Brief[];tasks:Task[]}
export function lookup({s,scope,apps,available,locale,input,older,tasks}:Arguments,events:Actions){
  const q=queryOf(input),w=words(locale)
  const out:Entry[]=[]
  const rooms=zones(s.user.role,w,s.user.rooms)
  const label=(area?:Area)=>rooms.find(r=>r.id===area)?.name??'bOS'
  const peer=(id?:string)=>s.floor.peers.find(p=>p.id===id)?.label??''
  const {go,select,launch,log}=events
  const near=scope?.room??(scope?.board?boardArea(scope.board):undefined)
  const room=stationKey(near),where=scope?.board??scope?.room
  const plain=!q.input
  const headings={
    dashboards:w('Дашборди','Дашборды','Dashboards','לוחות בקרה'),
    connectors:w('Конектори','Коннекторы','Connectors','מחברים'),
    mcp:'MCP',apps:w('Застосунки','Приложения','Apps','יישומים'),
    thread:w('Новий тред','Новый тред','New thread','שיחה חדשה')
  }
  const quick=w('Швидкі дії','Быстрые действия','Quick actions','פעולות מהירות')
  const iconFor={dashboards:ChartNoAxesColumn,apps:Grid2X2,connectors:Plug,mcp:Layers3,thread:SquarePen}
  const keys={thread:'new thread',dashboards:'dashboard',apps:'app',connectors:'connector',mcp:'MCP agent'}
  const add=(key:string,label:string,detail:string,Icon:LucideIcon,score:number,run:()=>void,n?:number,preview?:Preview,project?:()=>void)=>{
    if(score>0)out.push({key,label,detail,Icon,score,run,n,preview,project})
  }
  if(events.workflow&&apps&&q.input.length>=3){
    const header=w('Робочі процеси','Рабочие процессы','Workflows','תהליכי עבודה')
    if(/^(?:flows?|workflows?|робочі процеси|процеси|рабочие процессы|процессы|תהליכי עבודה|תהליכים)$/u.test(q.input))
      add('workflows',header,headings.apps,ClipboardList,170,()=>events.workflow?.())
    for(const f of productFlows(locale,apps.map(a=>a.page.id))){
      const name=queryOf(f.name).input
      if(name===q.input||q.input.length>=5&&name.includes(q.input))
        add('flow-'+f.id,f.name,header,ClipboardList,name===q.input?160:38,()=>events.workflow?.(f.id))
    }
  }
  // Resolve a report only on activation. Activity selection updates the
  // shared actor and date range and must never run while ranking results.
  const beside=(report:()=>Chart)=>events.beside?()=>events.beside?.(report()):undefined
  const onlyHere=q.has('context')&&!!near
  const today=kyivDay()
  const date=new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
  const due=new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
  const dueLabel=(s?:string)=>s&&Number.isFinite(Date.parse(s))?due.format(new Date(s)):s
  const recent=w('Особистий тред','Личный тред','Private thread','שיחה פרטית')
  const history=()=>threadMatches(q,[...s.briefs,...older],s.user.role,{room:near,thread:scope?.thread},label)
    .map((row,i):Entry=>({
      key:'thread-'+i,label:row.label,detail:[recent,label(row.room),date.format(row.at)].join(' · '),Icon:MessagesSquare,
      score:row.score,get snippet(){return row.snippet},
      run:()=>go({page:'thread',room:row.room,thread:row.thread,anchor:row.anchor,span:row.range})
    }))
  const officeBoards=boardChoices(s,w)
  const addReports=(matches:ReturnType<typeof reports>,guided=false)=>{
    let personIndex=0
    for(const match of matches){
      const {proj,actor}=match
      const {minutes,board,score,name,network}=proj
      const span=minutes&&({15:'15 min',60:'1 h',480:'8 h',1440:'24 h'}[minutes])
      const info=boardInfo(proj,s,locale,log,actor)
      const {chart}=events
      const route=guided?(events.beside??(chart?(choice:ReturnType<typeof focusReport>)=>
        chart({board:choice.board,lens:'orbit',metric:Math.max(choice.metric,0),channel:choice.channel??'meta'}):undefined)):undefined
      const title=route?(events.beside?w('Поруч із тредом','Рядом с тредом','Beside thread','לצד השיחה'):'3D'):headings.dashboards
      const open=()=>focusReport(match,log)
      add('board-'+board+(actor.label?'-'+personIndex++:''),actor.label?name+' · '+actor.label:name,
        [title,network&&channels[network],span,info.caption].filter(Boolean).join(' · '),route?Box:ChartNoAxesColumn,score,
        route?()=>route(open()):()=>go({page:'dashboards',...open()}),info.n,info.preview,route?undefined:beside(open))
    }
  }
  const guided=guidedTerm(input)
  const aim=guided?guideTarget(guided,apps,near):undefined
  const target=events.scene&&!aim?.exact&&!aim?.area?sceneIntent(aim?.term??q,w,!!aim):undefined
  if(target){
    const {kind,client,label}=target
    const open=()=>events.scene?.(kind,client)
    if(kind==='agents')add('scene-agents',label,client?headings.mcp+' · 3D':localClients.map(id=>clientName[id]).join(' · '),
      Box,guided||q.has('space')||q.has('self')?132:94,open)
    else if(kind==='rewards')add('scene-rewards',label,'Dot · '+w('Колекція','Коллекция','Collection','אוסף'),Medal,124,open)
    else if(kind==='level')add('scene-level',label,'Dot · '+s.plan.progress.xp.toLocaleString(locale)+' XP',Sparkles,122,open)
    else add('scene-settings',label,'3D · Orbit',SlidersHorizontal,122,open)
    if(guided)return out
  }
  if(aim&&events.pointTo){
    const show=events.pointTo
    const {area,term,eligible,exact}=aim
    const visit=w('Показати в кімнаті','Показать в комнате','Show in room','הצגה בחדר')
    if(area){
      add('shelf-all',headings.apps,visit+' · '+label(area),Box,1,()=>show({area}))
      return out
    }
    // A guide shows an object. Don't let a service (e.g. Google Workspace)
    // match "space", jump the queue during loading or start a sign-in.
    // Only the chosen result may change the log window or its actor.
    // Exact app names win over a report with similar words.
    if(!exact&&wantsProjection(term)){
      addReports(reports(term,s,officeBoards,scope,log),true)
      if(out.length)return out.sort((a,b)=>b.score-a.score)
    }
    if(exact||!term.has('agent','connector','mcp','thread','dashboard','appearance','rewards','progress')){
      for(const app of exact?[exact]:eligible??[]){
        const name=ui(app.page.name)
        const rank=app===exact?400:rankApp(term,app.page,label(app.area),name)
        if(rank)add('app-'+app.page.id,name,visit+' · '+label(app.area),Box,rank+(app.area===near?7:0),()=>show(app))
      }
      if(out.length)return out.sort((a,b)=>b.score-a.score)
    }
  }
  if(speaking(q))return history().sort((a,b)=>b.score-a.score)
  if(overviewRequest(input))add('quick-overview',
    w('Огляд роботи','Обзор работы','Workspace overview','סקירה כללית'),
    headings.dashboards,ChartNoAxesColumn,138,()=>go({page:'dashboards',overview:true}))
  if(!plain){
    // Presence is opt-in. Login, activity and messages never imply availability.
    const all=(...tokens:string[])=>q.terms.every(t=>tokens.includes(t))
    if(q.has('presence')&&all('presence','team')){
      const people=s.floor.peers.filter(p=>p.beacon==='talk'||p.beacon==='free')
      const detail=w('Статус, яким поділилися колеги','Статус, который указали коллеги','Status shared by teammates','מצב ששותף על ידי חברי הצוות')
      for(const [index,p] of people.entries())add('signal-'+index,p.label,
        (p.beacon==='free'?w('На зв’язку','На связи','Available','זמין'):w('Обговорімо','Обсудим','Let’s talk','נדבר'))+' · '+detail,
        Radio,120,()=>events.contact(p.id))
      add('shared-status',people.length?label('team'):w('Ніхто не позначив себе вільним','Никто не отметил себя свободным',
        'No one has marked themselves available','איש לא סימן זמינות'),detail,UserRound,98,()=>select('team'),people.length)
    }
    if(q.has('thread')&&q.has('context')&&all('thread','context')){
      add('here-thread',w('Поточний тред','Текущая ветка','Current thread','שיחה נוכחית'),label(room),MessagesSquare,
        scope?.room?120:35,()=>go({page:'thread',room,thread:scope?.thread}))
    }
    if(q.has('new')&&q.has('thread')&&all('new','thread'))add('start-thread',headings.thread,label(room),SquarePen,112,
      ()=>go({page:'thread',room,thread:crypto.randomUUID()}))
    if(q.has('alerts')&&all('alerts','connector','self','new')&&!apps?.some(a=>a.page.id==='core-updates'&&namedApp(a.page,q.input))){
      const host=apps?.find(a=>a.page.id==='overview')??apps?.find(a=>a.page.id==='profile')
      const settings=q.has('connector')
      if(host)add('alerts',settings?w('Налаштування сповіщень','Настройки уведомлений','Notification settings','הגדרות התראה'):
        w('Центр сповіщень','Центр уведомлений','Notifications','התראות'),quick,Bell,122,
        ()=>launch({...host,alerts:settings?'settings':'list'}))
    }
    if(q.has('selfhost')&&all('selfhost'))add('kit-server',
      w('bOS на власному сервері','bOS на своём сервере','Self-host bOS','אירוח עצמי של bOS'),
      'b10s.click · '+w('Інструкція та комплекти','Инструкция и комплекты','Guide and kits','מדריך וערכות'),PackageOpen,118,
      ()=>window.open('https://b10s.click/cloud/#local','_blank','noopener,noreferrer'))
  }
  if(plain||!onlyHere){
    for(const key of Object.keys(headings) as (keyof typeof headings)[]){
      if(key==='thread'&&out.some(e=>e.key==='start-thread'))continue
      const title=headings[key]
      const score=weight(q,fingerprint(title),fingerprint(keys[key]))
      if(score)add('go-'+key,title,(key==='thread'?label(room):quick)+' · /'+(key==='thread'?'new':key),
        iconFor[key],plain?5:score+(q.terms.length===1?10:0),()=>go(key==='thread'?{page:key,room,thread:crypto.randomUUID()}:{page:key}))
    }
  }
  if(plain){
    const board=officeBoards.find(([id])=>id===where)
    if(board){
      const choice=()=>({board:board[0],channel:scope?.channel,metric:scope?.metric})
      add('board-'+board[0],board[1],headings.dashboards,ChartNoAxesColumn,100,()=>go({page:'dashboards',...choice()}),undefined,undefined,beside(choice))
    }
    const nearest=firstMine(tasks)
    if(nearest)add('task-0',nearest.title,[label('plan'),dueLabel(nearest.due)].filter(Boolean).join(' · '),
      CheckSquare2,near==='plan'?95:75,()=>events.task(nearest))
    const p=s.floor.peers.find(p=>p.unread)
    if(p)add('peer-0',p.label,w('Непрочитані','Непрочитанные','Unread','לא נקראו'),UserRound,near==='team'?97:80,()=>events.contact(p.id),p.unread)
    if(s.queue.stats.review)add('next-review',w('Перевірити пропозиції','Проверить предложения','Review proposals','בדיקת הצעות'),
      'Dot',ClipboardList,85,()=>go({page:'dashboards',board:'dot',metric:1}),s.queue.stats.review)
  }
  if(!plain&&!onlyHere){
    if(s.host&&s.user.role==='owner'&&events.invite&&(q.has('invite')||q.has('new')&&q.has('team'))){
      const title=w('Запросити в команду','Пригласить в команду','Invite a teammate','הזמנה לצוות')
      const score=weight(q,fingerprint(title),fingerprint('invite team new employee співробітника користувача user people сотрудника'))
      if(score)add('invite',title,quick,UserRound,score+85,events.invite)
    }
    if(s.host&&s.user.role==='owner'){
      const label=w('ШІ для тредів','ИИ для тредов','AI for threads','בינה מלאכותית לשיחות')
      const score=weight(q,fingerprint(label),fingerprint('local ai model bOS Local чат локальна модель локальну модель локальную модель מודל מקומי'))
      if(score)add('local-model',label,headings.connectors+' · bOS Local',Plug,score+24,()=>go({page:'connectors',service:'local-model'}))
    }
    const icons={codex:SquareTerminal,openclaw:Network,hermes:Feather,qwencode:Hexagon}
    for(const key of localClients){
      const name=clientName[key]
      const score=weight(q,fingerprint(name),fingerprint(key+' agent mcp stdio connector local локальний'))
      if(score)add('agent-'+key,name,headings.connectors+' · MCP',icons[key],score+(q.has('connector')||q.has(key)?63:0),()=>go({page:'mcp',client:key}))
    }
    if(!guided&&s.user.role==='owner')for(const p of available?.providers??[]){
      const name=links[p.id]??p.id
      const score=serviceScore(q,p.id,name)
      if(score)add('link-'+p.id,name,headings.connectors,Plug,score+(q.has('connector')?62:0),()=>go({page:'connectors',service:p.id}))
    }
  }
  if(!plain){
    addReports(reports(q,s,officeBoards,scope,log))
    if((!onlyHere||near==='plan')&&!q.has('thread')){
      const matches=queryTasks(q,tasks,today,peer)
      let k=0
      for(const {task:t,score} of matches){
        const owner=t.assignedToMe?w('Моє завдання','Моя задача','My task','המשימה שלי'):peer(t.person)||label('plan')
        const status=t.status==='blocked'?w('Заблоковано','Заблокировано','Blocked','חסום'):
          t.priority==='urgent'?w('Термінове','Срочно','Urgent','דחוף'):undefined
        add('task-'+k++,t.title,[owner,dueLabel(t.due),t.due&&t.due<today?w('Прострочено','Просрочено','Overdue','באיחור'):undefined,status].filter(Boolean).join(' · '),CheckSquare2,score+(near==='plan'?9:0),()=>events.task(t))
      }
    }
    if(!onlyHere||near==='team'){
      const nameTerms=q.terms.filter(t=>!['unread','chat','team','context','self'].includes(t))
      let ordinal=0
      for(const p of s.floor.peers){
        if(!p.label||q.has('unread')&&!p.unread)continue
        const score=nameTerms.length?weight(q,fingerprint(p.label),fingerprint(p.role),nameTerms):q.has('unread')?52:q.has('chat')?4:0
        if(score)add('peer-'+ordinal++,p.label,label('team'),UserRound,score+(near==='team'?10:0)+(q.has('chat')?10:0),()=>events.contact(p.id),p.unread||undefined)
      }
    }
    for(const r of rooms){
      if(onlyHere&&r.id!==near)continue
      const score=weight(q,fingerprint(r.name+' '+r.id),fingerprint('room space 3d '+(r.id==='plan'?'task':'')))
      if(score)add('room-'+r.id,r.name,w('Кімната','Комната','Room','חדר')+' · 3D',Box,score+(q.has('room','space')?58:1),()=>select(r.id))
    }
    for(const a of apps??[]){
      if((onlyHere&&near!==a.area)||q.has('thread')&&!namedApp(a.page,q.input)||a.page.id==='core-updates'&&out.some(e=>e.key==='alerts'))continue
      const name=ui(a.page.name),p=a.page
      const score=rankApp(q,p,label(a.area),name)
      if(score)add('app-'+p.id,name,headings.apps+' · '+label(a.area),icon(p.id),score+(near===a.area?7:0),()=>launch(a),
        undefined,undefined,events.pointTo?()=>events.pointTo?.(a):undefined)
    }
  }
  out.push(...history())
  return out.sort((a,b)=>b.score-a.score)
}

// Export only counts which refer to the exact view that Enter will open.
// Don't fetch remote reports for a preview or show an old filtered activity count.
function boardInfo({board,metric,explicit,minutes}:ReturnType<typeof reportQuery>[number],s:Snapshot,
  locale:Language,log:Log,actor:ReturnType<typeof activityIntents>[number]):{caption?:string;n?:number;preview?:Preview}{
  const w=words(locale)
  if(board==='leads')return {caption:w('Сьогодні й учора до тієї ж години UTC','Сегодня и вчера до того же часа UTC',
    'Today and yesterday through the same time UTC','היום ואתמול עד אותה השעה UTC')}
  if(board==='traffic')return {caption:w('7 днів','7 дней','7 days','7 ימים')+' · UTC'}
  if(board==='standards'||board==='finance'||board==='expenses')return {}
  const p=projectBoard(s,board,metric,log,locale)
  const preview={rows:p.rows,selected:explicit?metric:undefined}
  if(board==='activity'){
    const who=actor.label?'':actor.filter==='@owner'?w('Мої дії','Мои действия','My activity','הפעילות שלי'):actor.filter==='agent'?'Dot':p.label
    const caption=[who,minutes?'':log.period===15?'15 min':(log.period/60)+' h'].filter(Boolean).join(' · ')
    if(!p.hasData||p.problem||log.filter!==actor.filter||minutes&&log.period!==minutes)return {caption}
    return explicit?{caption:caption+' · '+p.chosen.name,n:p.chosen.amount,preview}:{caption:caption+' · '+p.subtitle,preview}
  }
  if(!p.hasData||p.problem)return {}
  if(board==='wins')return {caption:p.chosen.name+' · '+p.note,n:p.chosen.amount,preview}
  if(explicit)return {caption:p.chosen.name,n:p.chosen.amount,preview}
  if(board==='plan')return {caption:p.subtitle,preview}
  return {caption:p.subtitle||p.note,preview}
}
