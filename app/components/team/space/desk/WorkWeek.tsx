import {useState,type CSSProperties} from 'react'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import type {Snapshot} from '../cloud'
import {resultsOf} from '../orbit/personal'
import {LevelPilot} from './ThreadStart'
import './work-week.css'

// One server calendar, including rows with no activity. Selecting a date
// inspects it locally. No event names, task text or URLs are needed here.
export function WorkWeek({s,index,level}:{s:Snapshot;index:number;level?:()=>void}){
  const {locale}=useI18n(),w=words(locale)
  const [picked,inspect]=useState<string>()
  const wins=resultsOf(s.plan.progress)
  if(!wins)return null
  const days=wins.days
  const focus=days.find(d=>d.day===picked)??days[index===1?5:6]
  const short=new Intl.DateTimeFormat(locale,{weekday:'short',timeZone:'UTC'})
  const date=new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',timeZone:'UTC'})
  const ceiling=Math.max(...days.map(d=>d.xp),1)
  const format=(n:number)=>n.toLocaleString(locale)
  const selected=(d:typeof focus)=>[date.format(Date.parse(d.day)),
    w('Виконано','Выполнено','Completed','הושלמו')+' · '+format(d.done),format(d.xp)+' XP'].join(' · ')
  const week=w('Останні 7 днів','Последние 7 дней','Last 7 days','7 ימים אחרונים')
  return <div className="wd-wins" data-earned-days>
    <div className="wd-priority"><LevelPilot s={s} level={level}/>
      <div>
        <h3>{week} · <bdi dir="ltr">{format(wins.periods[2].xp)} XP</bdi></h3>
        <p aria-live="polite" aria-atomic><bdi>{selected(focus)}</bdi></p>
      </div>
    </div>
    <div role="group" aria-label={week+' · XP'}>
      {days.map(d=><button type="button" data-earned-day={d.day} key={d.day} aria-pressed={focus===d}
        aria-label={selected(d)} title={selected(d)} onClick={()=>inspect(d.day)}>
        <bdi>{format(d.xp)}</bdi>
        <i aria-hidden style={{'--value':d.xp/ceiling} as CSSProperties}/>
        <time dateTime={d.day}>{short.format(Date.parse(d.day))}</time>
      </button>)}
    </div>
    <p>{w('XP за завершені завдання. У періоді враховано день першого виконання за Києвом.',
      'XP за завершённые задачи. Учитывается день первого выполнения по Киеву.',
      'XP from completed tasks. Each task counts on the date it was first completed, Kyiv time.',
      'נקודות ממשימות שהושלמו. כל משימה נספרת ביום ההשלמה הראשון לפי שעון קייב.')}</p>
  </div>
}
