import type {CSSProperties} from 'react'
import {ArrowUpRight,Trophy,ChartNoAxesColumn,ListTodo,Plus,Search} from 'lucide-react'
import {levelFor,paint} from '../../../../lib/astra'
import {kyivDay} from '../../../../lib/team'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import {Pilot} from '../../pilot'
import type {Snapshot,Task} from '../cloud'
import {boardChoices,type Board} from '../orbit/board-data'
import type {Subject} from '../orbit/conversations'
import './thread-start.css'

export type StartActions={locked:boolean;after:boolean;nearest?:Task;next?:()=>void;add:()=>void}
type Props=StartActions&{
  snapshot:Snapshot;room:Subject;level?():void;find():void;graph:(board:Board)=>void
  shown?:Board;setup?:()=>void
}

export function LevelPilot({s,level,locked}:{s:Snapshot;level?:()=>void;locked?:boolean}){
  const {locale}=useI18n(),w=words(locale)
  const {look,xp}=s.plan.progress
  const rank=levelFor(xp)
  const title=w('Рівень','Уровень','Level','רמה')+' '+rank.level+' · '+rank.xp+' / '+rank.goal+' XP'
  const style={'--charge':rank.percent+'%','--energy':paint[look.color][1]} as CSSProperties
  const avatar=<><span><Pilot pilot={{...look,name:'Dot'}} badge={look.badge} level={rank.level}/></span><bdi>{title}</bdi></>
  return level?<button type="button" className="wd-mascot" style={style} data-start-level onClick={level} disabled={locked} title={title}>{avatar}</button>
    :<div className="wd-mascot" style={style}>{avatar}</div>
}

// Use the same signed-in pilot, XP and assigned task as the world. The
// empty state never starts a model or requests a broader scope on its own.
export function ThreadStart({snapshot:s,room,locked,after,nearest,next,add,graph,shown,level,find,setup}:Props){
  const {locale}=useI18n(),w=words(locale)
  const choices=boardChoices(s,w)
  const tasks=choices.some(([id])=>id==='plan')
  const personal=tasks&&(room==='plan'||room==='dot')
  const showTask=next&&nearest&&personal
  const clear=personal&&after&&!nearest&&(s.plan.relations?.mine===0||!s.plan.truncated)
  const award=clear?choices.find(([id])=>id==='wins'):undefined
  const [board,label]=award??choices.find(([id])=>id===(room==='dot'&&tasks?'plan':room))??choices[0]
  return <div className="wd-first">
    <LevelPilot s={s} locked={locked} level={level}/>
    {showTask?
      <button type="button" className="wd-next" disabled={locked} data-start-next onClick={next}>
        <span><ListTodo/>{after?w('Наступне завдання','Следующая задача','Next task','המשימה הבאה'):w('Моє завдання','Моя задача','My task','המשימה שלי')}
          {Number.isFinite(Date.parse(nearest.due))&&<time dateTime={nearest.due}>{new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',year:nearest.due.slice(0,4)!==kyivDay().slice(0,4)?'numeric':undefined,timeZone:'UTC'}).format(new Date(nearest.due))}</time>}
        </span>
        <strong><bdi dir="auto">{nearest.title}</bdi><ArrowUpRight/></strong>
      </button>:clear?<h2 data-plan-clear>{w('Усі твої завдання виконано!','Все свои задачи выполнены!','You’re all caught up!','סיימת את כל המשימות שלך!')}</h2>
      :<h2>{w('З чого почнемо?','С чего начнём?','Where shall we start?','במה נתחיל?')}</h2>}
    <div className="wd-start">
      {shown!==board&&<button type="button" data-start-chart={board} disabled={locked} onClick={()=>graph(board)}>
        {award?<Trophy/>:<><ChartNoAxesColumn/>{w('Зведення','Сводка','Overview','סקירה')} · </>}{label}</button>}
      {tasks&&<button type="button" disabled={locked} onClick={add} data-start-task>
        <Plus/>{w('Додати завдання','Добавить задачу','Add task','הוספת משימה')}
      </button>}
      <button type="button" disabled={locked} onClick={find} data-start-search>
        <Search/>{w('Знайти в bOS','Найти в bOS','Find in bOS','חיפוש ב־bOS')}</button>
    </div>
    {s.host&&!s.host.model&&<p>
      {w('Для цього треду доступні приватні чернетки.','В этом треде доступны личные черновики.','Private drafts are available in this thread.','טיוטות פרטיות זמינות בשיחה זו.')}
      {setup&&<> <button type="button" data-start-local onClick={setup} disabled={locked}>{w('Підключити ШІ','Подключить ИИ','Set up AI','הגדרת בינה מלאכותית')}</button></>}
    </p>}
  </div>
}
