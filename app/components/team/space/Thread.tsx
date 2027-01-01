import {Activity,CheckCheck,Clock3,Inbox,LoaderCircle,MessagesSquare,ShieldCheck} from 'lucide-react'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
import type {Brief} from './cloud'
import type {TaskStep} from './dot-queue'
import {phaseNames,type Frame,type Phase} from './Signal'

export type Pulse={phase:Phase;frames?:Frame[]}

// Do not conflate an open private brief, a Codex desktop event, and a
// verified server action. They can exist at the same time and are unrelated.
export function Thread({local=false,pulse,pending,review,inbox,filter,busy }:{local?:boolean;pulse?:Pulse;pending:number;review:number;inbox:boolean;filter:(v:boolean)=>void;busy:boolean}){
  const {locale}=useI18n(),w=words(locale),labels=phaseNames(w)
  const history=pulse?.frames?.slice(-6)??[]
  const queued=local?w('Відкриті','Открытые','Open','פתוחות'):w('У черзі','В очереди','Queued','בתור')
  const all=w('Усі запити Dot','Все запросы Dot','All Dot requests','כל הבקשות של Dot')
  return <div className="cw-thread">
    <div className="cw-thread-summary">
      <button type="button" aria-pressed={inbox} disabled={busy} onClick={()=>filter(!inbox)} data-queue>
        {inbox?<MessagesSquare/>:<Inbox/>}{inbox?all:queued+' · '+pending}
      </button>
      {inbox&&<span>{queued} · {pending}</span>}
      {!!review&&<span className="cw-review-count"><ShieldCheck/>{w('На перевірку','На проверку','For review','לבדיקה')} · {review}</span>}
      {busy&&<span role="status"><LoaderCircle className="cw-spin"/>{w('Надсилаю','Отправляю','Sending','בשליחה')}</span>}
      {pulse&&<details className="cw-frames">
        <summary><Activity/>Codex · {labels[pulse.phase]}</summary>
        <ol>{history.map(f=><li key={f.at} data-phase={f.phase}><time>{new Date(f.at).toLocaleTimeString(locale,{hour12:false})}</time>{labels[f.phase]}</li>)}</ol>
      </details>}
    </div>
  </div>
}
export function Receipt({q,trail}:{q:Brief;trail?:TaskStep[]}){
  const {locale}=useI18n(),w=words(locale)
  const time=(at?:number)=>at?new Date(at).toLocaleTimeString(locale,{hour12:false}):''
  const applied=q.applied?.at
  const answered=q.status==='answered'
  const names={planned:w('Заплановано','Запланировано','Planned','מתוכנן'),active:w('У роботі','В работе','Active','בעבודה'),
    blocked:w('Заблоковано','Заблокировано','Blocked','חסום'),done:w('Виконано','Выполнено','Done','הושלם')}
  return <div className="cw-receipt" data-receipt={applied?'applied':!answered?'queued':q.proposal?'review':'answered'}>
    <span><Clock3/>{answered?w('Запит','Запрос','Requested','בקשה'):w('У черзі Dot','В очереди Dot','In Dot’s queue','בתור של Dot')} <time>{time(q.at)}</time></span>
    {answered&&<span><CheckCheck/>{w('Відповідь','Ответ','Reply','תשובה')} <time>{time(q.answered)}</time></span>}
    {q.proposal&&<span><ShieldCheck/>{applied?w('Збережено','Сохранено','Saved','נשמר'):w('На перевірку','На проверку','For review','לבדיקה')} <time>{time(applied)}</time></span>}
    {trail?.map((t,i)=><span key={i} data-task-step={t.phase}>{names[t.phase]} <time>{time(t.at)}</time></span>)}
  </div>
}
