import {ArrowRight,ChevronRight,Link2,Plus,Trash2,UsersRound} from 'lucide-react'
import {useState} from 'react'
import {approvals,canAdd,duties,handles,isChoice,type Blueprint,type Step,type Verb} from '../../../lib/enterprise/graph'
import type {Organization,RoleNode} from '../../../lib/enterprise/organization'
import {Btn,Icon,Pick,useApp} from './shared'
import {choices,issueDetails,nodes,refFor,type Problem} from './drawing'
import {labelsFor,dutiesFor} from './labels'
import {decimal,parseMoney,type Diagram} from './model'

export function PickEntry({body,add}:{body:Diagram;add:(op:Verb)=>void}){
  const {t}=useApp()
  const labels=labelsFor(t),choicesFor=body.cycle==='organization'?[]:choices(body.cycle)
  const [op,set]=useState<Verb>('task')
  const disabled=nodes(body).length>=(op==='branch'?62:64)
  return <div className="ep-add">{body.cycle!=='organization'&&<select value={op} aria-label={t('Тип блоку','Тип блока','Block type','סוג בלוק')}
    onChange={e=>set(e.target.value as Verb)}>{choicesFor.map(item=><option key={item} value={item}>{labels[item]}</option>)}</select>}
    <Btn onClick={()=>add(op)} disabled={disabled}><Plus size={16}/>{body.cycle==='organization'?t('Додати роль','Добавить роль','Add role','הוספת תפקיד'):
      t('Додати крок','Добавить шаг','Add step','הוספת שלב')}</Btn></div>
}
export function Warnings({body,issues,select}:{body:Diagram;issues:Problem[];select:(id:string)=>void}){
  const {t,home}=useApp()
  const labels=dutiesFor(t),all=nodes(body)
  if(!issues.length)return null
  return <div className="ep-warnings" role="status">{issues.map((issue,i)=>{
    const who='member' in issue?issue.member:null
    const id=refFor(issue)??(who&&body.cycle==='organization'?body.roles.find(r=>r.members.includes(who))?.id:'')
    const name=who?home.seats.find(s=>s.id===who)?.name??who.slice(0,6):all.find(n=>n.id===id)?.title
    return <button type="button" key={i} disabled={!id} onClick={()=>id&&select(id)}>
      <span>{name&&<bdi>{name} · </bdi>}{issueDetails(t,issue.code)}
      {'grants' in issue&&issue.grants&&<small>{issue.grants.map(g=>labels[g]).join(' + ')}</small>}</span>
      {id&&<ChevronRight size={14}/>}</button>
  })}</div>
}
export function StepEditor({s,body,save,start,remove,currency}:{s:Step;body:Blueprint;save:(v:Partial<Step>)=>void;start:()=>void;remove:()=>void;currency:string}){
  const {t,home}=useApp()
  const labels=labelsFor(t),access=dutiesFor(t),canRemove=canAdd(body.cycle,s.op)
  const choice=isChoice(s.op),approve=approvals.includes(s.op)
  const targets=body.steps.filter(n=>n.id!==s.id)
  return <>
    <div className="ep-between"><span className="ep-kicker">{labels[s.op]}</span>
      {canRemove&&<Icon danger title={t('Видалити крок','Удалить шаг','Delete step','מחיקת שלב')} onClick={remove}><Trash2 size={15}/></Icon>}</div>
    <label>{t('Назва кроку','Название шага','Step name','שם שלב')}
      <input required maxLength={84} dir="auto" value={s.title} onChange={e=>save({title:e.target.value})}/></label>
    <label>{t('Опис дії','Описание действия','Instructions','הוראות')}
      <textarea maxLength={320} dir="auto" value={s.note} rows={2} placeholder={t('Що має зробити виконавець?','Что сделать?','What needs to happen?','מה נדרש?')} onChange={e=>save({note:e.target.value})}/></label>
    <div className="ep-two"><label>{t('Час, хв','Время, мин','Minutes','דקות')}
      <input dir="ltr" type="number" min={0} max={525600} value={s.minutes} onFocus={e=>e.target.select()}
      onChange={e=>save({minutes:Math.floor(Math.max(0,Math.min(+e.target.value,525600)))})}/></label>
      {s.op==='stage'&&<label>{t('Конверсія, %','Конверсия, %','Conversion %','המרה %')}<input dir="ltr" type="number" min={0} max={100}
        step=".01" value={s.rate/100} onChange={e=>save({rate:Math.round(Math.max(0,Math.min(100,+e.target.value))*100)})}/></label>}
      {s.op==='branch'&&<label>≥ {currency}<input dir="ltr" type="number" step={currency==='USDT'?'.000001':'.01'} min={0}
        value={Number(decimal(s.threshold,currency))} onChange={e=>{const amount=parseMoney(e.target.value||'0',currency)
          if(Number.isFinite(amount))save({threshold:amount})}}/></label>}
    </div>
    <label>{t('Виконавець','Исполнитель','Assigned role','תפקיד אחראי')}
      <select value={s.role} onChange={e=>save({role:e.target.value})}>
        <option value="">{t('За повноваженням','По полномочию','By permission','לפי הרשאה')} · {access[handles[s.op]]}</option>
        {home.roles.map(role=><option key={role.id} value={role.id}>{role.title}</option>)}
      </select></label>
    {s.role&&<small>{t('Також потрібне право','Нужно право','Also requires','נדרשת הרשאה')} · {access[handles[s.op]]}</small>}
    {approve&&<p className="ep-hint">{t('Погодження виконує інша людина.','Согласует другой человек.','An independent reviewer must approve.','נדרש אישור של אדם אחר.')}</p>}
    {s.op!=='stop'&&<label>{approve?t('Погоджено','Согласовано','Approved','אושר'):s.op==='branch'?
      t('На рівні порога або вище','Не ниже порога','At or above threshold','בסף או מעליו'):t('Наступний крок','Следующий шаг','Next step','השלב הבא')}
      <select value={s.next} onChange={e=>save({next:e.target.value})}><option value="">{t('Завершення','Завершение','Finish','סיום')}</option>
        {targets.map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select></label>}
    {choice&&<label>{approve?t('Відхилено','Отклонено','Declined','נדחה'):t('Нижче порога','Ниже порога','Below threshold','מתחת לסף')}
      <select value={s.otherwise} onChange={e=>save({otherwise:e.target.value})}>
        <option value="">{approve?t('Зупинити','Остановить','Stop','עצירה'):'—'}</option>
        {targets.filter(x=>!approve||x.op==='stop').map(x=><option key={x.id} value={x.id}>{x.title}</option>)}
      </select></label>}
    {s.op!=='stop'&&<label className="ep-check"><input type="radio" name="entry" checked={body.start===s.id} onChange={start}/>{t('Перший крок','Первый шаг','Entry point','שלב ראשון')}</label>}
  </>
}
const toggle=<T,>(set:T[],key:T)=>set.includes(key)?set.filter(i=>i!==key):[...set,key]
export function RoleEditor({r,body,save,remove}:{r:RoleNode;body:Organization;save:(v:Partial<RoleNode>)=>void;remove:()=>void}){
  const {t,home}=useApp(),labels=dutiesFor(t)
  const [q,filter]=useState('')
  const people=home.seats.filter(s=>s.name.toLowerCase().includes(q.trim().toLowerCase()))
  return <>
    <div className="ep-between"><span className="ep-kicker"><UsersRound size={15}/>{t('Роль','Роль','Role','תפקיד')}</span>
      <Icon title={t('Видалити роль','Удалить роль','Remove role','מחיקת תפקיד')} danger onClick={remove}><Trash2 size={15}/></Icon></div>
    <label>{t('Назва ролі','Название роли','Role name','שם תפקיד')}<input dir="auto" maxLength={84} value={r.title} required onChange={e=>save({title:e.target.value})}/></label>
    <Pick kinds={['unit']} label={t('Підрозділ','Подразделение','Business unit','יחידה')} value={r.unit} set={unit=>save({unit})} optional/>
    {(['parent','inherits'] as const).map(field=><label key={field}>{field==='parent'?t('Керівник','Руководитель','Reports to','כפיפות'):
      t('Успадкувати права від','Наследовать права от','Inherit grants from','ירושה מתפקיד')}
      <select value={r[field]} onChange={e=>save({[field]:e.target.value})}><option value="">—</option>
        {body.roles.filter(o=>o.id!==r.id).map(o=><option key={o.id} value={o.id}>{o.title}</option>)}</select></label>)}
    <details open><summary>{t('Повноваження ERP','Полномочия ERP','ERP permissions','הרשאות ERP')} · {r.grants.length}</summary>
      <div className="ep-checklist">{duties.map(g=><label className="ep-check" key={g}><input type="checkbox" checked={r.grants.includes(g)}
        onChange={()=>save({grants:toggle(r.grants,g)})}/>{labels[g]}</label>)}</div></details>
    <details open><summary>{t('Учасники','Участники','Members','משתמשים')} · {r.members.length}</summary>
      {home.seats.length>7&&<input type="search" value={q} aria-label={t('Пошук людей','Поиск людей','Find people','איתור משתמשים')} onChange={e=>filter(e.target.value)}/>}
      {people.map(p=><label className="ep-check" key={p.id}><input type="checkbox" checked={r.members.includes(p.id)}
        onChange={()=>save({members:toggle(r.members,p.id)})}/><bdi>{p.name} · {p.role}</bdi></label>)}
      {r.members.filter(m=>!home.seats.some(s=>s.id===m)).map(m=>
        <Btn key={m} danger onClick={()=>save({members:toggle(r.members,m)})}>{t('Вилучити неактивного','Исключить неактивного','Remove inactive','הסרת משתמש לא פעיל')} {m.slice(0,6)}</Btn>)}
    </details>
  </>
}
export function ReadBlock({body,id,select}:{body:Diagram;id:string;select:(id:string)=>void}){
  const {t}=useApp()
  if(body.cycle==='organization')return null
  const s=body.steps.find(n=>n.id===id)
  if(!s)return null
  return <><span className="ep-kicker"><Link2 size={14}/>{labelsFor(t)[s.op]}</span>
    <h3 dir="auto">{s.title}</h3><span dir="auto">{s.note}</span><small>{dutiesFor(t)[handles[s.op]]} · {s.minutes} min</small>
    {[s.next,s.otherwise].filter(Boolean).map(step=><Btn key={step} onClick={()=>select(step)}><ArrowRight size={15}/>{body.steps.find(n=>n.id===step)?.title}</Btn>)}</>
}
