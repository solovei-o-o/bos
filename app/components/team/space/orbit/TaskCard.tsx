import {useDraftField} from '../../../useDraftField'
import {type CSSProperties,type KeyboardEvent,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {CheckCheck,ClipboardCheck,ListTodo,Play,RefreshCw,ShieldAlert,Sparkles} from 'lucide-react'
import {useI18n} from '../../../i18n'
import {useDraftGuard} from '../../../draft-guard'
import {words} from '../../../../lib/journey'
import {invalidate} from '../../../../lib/workspace-sync'
import type {Snapshot,Task} from '../cloud'
import {levelFor} from '../../../../lib/astra'
import {Hologram,Angles,type Renderer} from './Hologram'
import type {Sound} from './acoustics'
import type {Lens} from './projector'
import {OrbitWindow,office,WorkError} from './window'

export type Step='active'|'blocked'|'done'
type Card=Pick<Task,'id'|'title'>&{assigneeId:string;kind:string;status:Step|'planned';body:string;launchFollowup:number|boolean;
  endDate:string;progress:string;revision:number;points:number;goalId:string|null}
export function TaskKey({open}:{open:()=>void}){
  const w=words(useI18n().locale)
  const label=w('Оновити завдання','Обновить задачу','Update task','עדכון משימה')
  return <button type="button" className="orb-modify" data-task-editor onClick={open} aria-label={label} title={label}>
    <ClipboardCheck aria-hidden/><span>{label}</span>
  </button>
}

const actions=[
  {id:'active',tone:'#88e5ff',Icon:Play},
  {id:'done',tone:'#82fddb',Icon:CheckCheck},
  {id:'blocked',tone:'#ffc376',Icon:ShieldAlert}
] as const
const index=(step:Step)=>actions.findIndex(a=>a.id===step)
function shift(e:KeyboardEvent<HTMLButtonElement>){
  if(e.ctrlKey||e.altKey||e.shiftKey||e.metaKey||!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return
  const all=Array.from(e.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>('[data-orb-point]'))
  const n=all.length,dir=e.key==='ArrowRight'?1:-1
  const next=e.key==='Home'?0:e.key==='End'?n-1:(all.indexOf(e.currentTarget)+dir+n)%n
  e.preventDefault();all[next].focus({preventScroll:true})
}

// A wall card has no body or progress text. Request just the selected entry
// from the existing permission-checked planner and freeze its revision.
export function TaskCard({task,stage,progress,sound,close,saved,reload}:{
  task:Task;stage?:Renderer;progress:Snapshot['plan']['progress'];sound:(cue:Sound)=>void
  close:()=>void;saved:(step:Step)=>void;reload:()=>void
}){
  const w=words(useI18n().locale)
  const [lens,angle]=useState<Lens>('orbit')
  const [picked,select]=useState<Step>()
  const [pointer,highlight]=useState<Step>()
  const panel=useRef<HTMLDivElement>(null)
  const [card,read]=useState<Card>()
  // A blocker and a result are separate drafts. The most recent server
  // note can be a previous blocker, even after the owner resumed work.
  const [drafts,note]=useState({done:'',blocked:''})
  const [leaving,ask]=useState(false)
  const edit=picked&&picked!=='active'?drafts[picked]:''
  const noteField=useDraftField<HTMLTextAreaElement>(edit)
  const [busy,working]=useState(false)
  const [error,fail]=useState<'load'|'changed'|'uncertain'|'removed'>()
  const [attempt,retry]=useState(0)
  const dirty=error!=='removed'&&!!(drafts.done||drafts.blocked)
  useDraftGuard(dirty||busy)
  const lock=useRef<AbortController|null>(null)
  const stamp=useRef<{key:string;requestId:string}|null>(null)
  useEffect(()=>{
    const request=new AbortController()
    const {id,due}=task
    const params=new URLSearchParams({from:due,to:due,entryId:id,focus:'tasks'})
    office<{selfId:string;entries:Card[]}>(`/api/core/planning?${params}`,request.signal).then(result=>{
      if(request.signal.aborted)return
      const found=result.entries?.find(e=>e.id===id&&e.kind==='task'&&e.assigneeId===result.selfId)
      if(!task.assignedToMe||!found||found.launchFollowup||found.status==='done'||!Number.isSafeInteger(found.revision)){
        fail('removed');reload();return
      }
      read(found)
    }).catch(()=>{if(!request.signal.aborted)fail('load')})
    return ()=>{request.abort();lock.current?.abort()}
  },[task,attempt])
  const title=w('Картка завдання','Карточка задачи','Task card','כרטיס המשימה')
  const labels={
    planned:w('Заплановано','Запланировано','To do','לביצוע'),active:w('У роботі','В работе','In progress','בעבודה'),
    blocked:w('Заблоковано','Заблокировано','Blocked','חסום'),done:w('Виконано','Выполнено','Done','הושלם')
  }
  const go={
    active:card?.status==='blocked'?w('Продовжити','Продолжить','Resume','להמשיך'):w('Взяти в роботу','Взять в работу','Start work','להתחיל'),
    done:w('Завершити','Завершить','Complete','סיום'),
    blocked:w('Вказати перешкоду','Указать препятствие','Report blocker','דיווח על חסם')
  }
  const hint=picked==='blocked'?w('Що заважає?','Что мешает?','What is blocking you?','מה החסם?'):
    w('Результат роботи','Результат работы','Work result','תוצאת העבודה')
  const needed=picked==='blocked'||!!card?.goalId&&picked==='done'
  const canWrite=!!card&&!!picked&&!error&&!busy&&(!needed||!!edit.trim())
  async function submit(){
    if(!card||!picked||!canWrite||lock.current)return
    const command={action:'update_task',id:card.id,revision:card.revision,status:picked,
      progress:picked==='active'?card.progress:edit.trim()}
    const key=JSON.stringify(command)
    if(stamp.current?.key!==key)stamp.current={key,requestId:crypto.randomUUID()}
    const ac=new AbortController()
    lock.current=ac;working(true)
    try{
      const data=await office<{id:string}>('/api/core/planning',ac.signal,{...command,requestId:stamp.current.requestId})
      if(ac.signal.aborted)return
      if(data.id!==card.id)throw Error()
      invalidate(false,true)
      saved(picked)
    }catch(cause){
      if(ac.signal.aborted)return
      fail(cause instanceof WorkError&&[403,404,409].includes(cause.status)?'changed':'uncertain')
      reload()
    }finally{
      if(!ac.signal.aborted)working(false)
      lock.current=null
    }
  }
  const choices=actions.filter(a=>a.id!==card?.status)
  const projection=!!card&&!!stage&&!error&&!leaving
  const {look,xp}=progress
  const focus=choices.findIndex(a=>a.id===(pointer??picked))
  const send=choices.findIndex(a=>a.id===picked)
  const guide=busy?w('Зберігаю…','Сохраняю…','Saving…','בשמירה…'):
    picked?w('Перевір дію','Проверь действие','Review action','בדיקת הפעולה'):
    w('Обери дію','Выбери действие','Choose an action','בחירת פעולה')
  function choose(step:Step|undefined){
    if(busy||error||lock.current)return
    sound('snap');highlight(undefined);select(step)
  }
  useLayoutEffect(()=>{
    if(!picked||!panel.current||error||leaving)return
    const el=panel.current.querySelector<HTMLElement>('textarea,[data-back-step]')
    if(el){el.focus({preventScroll:true});el.scrollIntoView({block:'nearest'})}
  },[picked,leaving,error])
  function dismiss(){
    if(leaving){ask(false);return}
    if(dirty)ask(true)
    else close()
  }
  return <OrbitWindow name="task" title={title} icon={ListTodo} close={dismiss} locked={busy}
    tools={projection?<Angles lens={lens} onChange={next=>{angle(next);sound('glass')}}/>:undefined}>
    {projection&&stage&&<Hologram stage={stage} model={{kind:'steps',lens,
      look:{...look,level:levelFor(xp).level,wave:0},colors:choices.map(a=>a.tone),ratios:choices.map(a=>index(a.id)),
      focus:busy?send:focus,pulse:busy?send:undefined}}>
      <span className="orb-step-guide" role="status">{guide}</span>
      {choices.map(({id,tone,Icon})=><button type="button" key={id} dir="auto" data-stage={id} data-orb-point
        aria-pressed={id===picked} disabled={busy} style={{'--tone':tone} as CSSProperties}
        onFocus={()=>highlight(id)} onBlur={()=>highlight(undefined)}
        onKeyDown={shift} onClick={()=>choose(id)}><Icon aria-hidden/>{go[id]}</button>)}
    </Hologram>}
    <div className={projection?'orb-body orb-foot orb-step-body':'orb-body'} ref={panel}>
      <h2 dir="auto">{card?.title??task.title}</h2>
      {!card&&!error&&<p role="status">{w('Завантажую…','Загружаю…','Loading…','בטעינה…')}</p>}
      {leaving?<div role="alert" data-unsaved-step>
        <p>{w('Закрити картку без збереження чернеток?','Закрыть карточку без сохранения черновиков?','Close this card and discard the drafts?','לסגור את הכרטיס ולמחוק את הטיוטות?')}</p>
        <div className="orb-actions">
          <button type="button" className="orb-action" data-return-step autoFocus onClick={()=>ask(false)}>{w('Повернутися','Вернуться','Keep editing','חזרה לעריכה')}</button>
          <button type="button" className="orb-action" data-discard-step onClick={close}>{w('Закрити без збереження','Закрыть без сохранения','Discard and close','מחיקה וסגירה')}</button>
        </div>
      </div>:card&&error!=='removed'&&<>
        <div className="orb-summary"><span>{labels[card.status]}</span><time dir="ltr">{card.endDate}</time>
          {card.points>0&&<bdi dir="ltr" title={w('Бали завдання','Баллы задачи','Task value','ערך המשימה')}><Sparkles/>{card.points} XP</bdi>}</div>
        {card.body&&<p dir="auto">{card.body}</p>}
        {card.progress&&(picked&&picked!=='active'?
          <details data-previous-note><summary>
            {w('Попередній запис буде замінено','Предыдущая запись будет заменена','This will replace the previous note','הרשומה הקודמת תוחלף')}
          </summary><p dir="auto">{card.progress}</p>
          {!edit&&!busy&&!error&&<button className="orb-action" data-reuse-step type="button"
            onClick={()=>note(d=>({...d,[picked]:card.progress}))}>{w('Взяти за основу','Взять за основу','Use as draft','שימוש כטיוטה')}</button>}
          </details>:<p dir="auto">{card.progress}</p>)}
        {!projection&&!picked&&!error&&<div className="orb-actions">
          {choices.map(({id,Icon})=><button key={id} type="button" className="orb-action" data-primary={id==='done'||undefined}
            onClick={()=>choose(id)} data-stage={id}><Icon aria-hidden/>{go[id]}</button>)}
        </div>}
        {picked&&!error&&<>
          {picked!=='active'&&<label>{hint}{needed?' *':''}
            <textarea dir="auto" required={needed} disabled={busy} maxLength={3000} rows={3}
              ref={noteField} onChange={e=>note({...drafts,[picked]:e.target.value})}/></label>}
          <div className="orb-actions">
            <button type="button" className="orb-action" disabled={busy} data-back-step onClick={()=>{choose(undefined);panel.current?.parentElement?.querySelector<HTMLButtonElement>('[data-stage="'+picked+'"]')?.focus({preventScroll:true})}}>{w('Назад','Назад','Back','חזרה')}</button>
            <button type="button" className="orb-action" data-primary data-commit={picked} disabled={!canWrite} onClick={()=>void submit()}>
              <CheckCheck/>{busy?w('Зберігаю…','Сохраняю…','Saving…','בשמירה…'):go[picked]+' · '+w('Підтвердити','Подтвердить','Confirm','אישור')}</button>
          </div>
        </>}
      </>}
      {error&&!leaving&&<>
        <p role="alert">{error==='changed'?w('Завдання змінилося. Перевір актуальну версію.','Задача изменилась. Проверь актуальную версию.','Task changed. Review the latest version.','המשימה השתנתה. כדאי לעיין בגרסה העדכנית.'):
          error==='uncertain'?w('Немає підтвердження. Перевір стан перед повтором.','Нет подтверждения. Проверь статус перед повтором.','No confirmation. Check the status before trying again.','אין אישור. יש לבדוק את המצב לפני ניסיון חוזר.'):
          error==='removed'?w('Завдання завершене або більше недоступне.','Задача завершена или больше недоступна.','Task completed or no longer available.','המשימה הושלמה או אינה זמינה עוד.'):
          w('Не вдалося завантажити завдання.','Не удалось загрузить задачу.','Could not load the task.','טעינת המשימה נכשלה.')}</p>
        {picked&&error!=='removed'&&edit.trim()&&<p dir="auto">{edit}</p>}
        {error!=='removed'&&<button type="button" className="orb-action" onClick={()=>{fail(undefined);read(undefined);select(undefined);retry(n=>n+1)}}><RefreshCw/>
          {w('Перевірити стан','Проверить статус','Check status','בדיקת מצב')}</button>}
      </>}
    </div>
  </OrbitWindow>
}
