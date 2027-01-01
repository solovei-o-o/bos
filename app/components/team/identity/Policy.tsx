import {useMemo,useState} from 'react'
import {Check,Eye,LoaderCircle,ShieldAlert,ShieldCheck} from 'lucide-react'
import {calculate,features,fields,layouts,modes,native,scopes,selected,signIns,writable,sameTarget,
  type Layout,type Rule,type User,type Directory,type Level} from '../../../lib/identity/access'
import {Btn,Panel} from './controls'
import {refName,labels,sections,role,type Catalog,type T,type Editor,type TargetRef} from './labels'
type Args={t:T;data:Catalog;editor:Editor;close:()=>void;save:(data:object)=>void;busy:boolean;error:string}
const toggle=<T,>(set:T[],v:T)=>set.includes(v)?set.filter(x=>x!==v):[...set,v]

export function Audience({data,scope}:{data:Directory;scope:TargetRef}){
  return data.users.filter(u=>scope.target==='all'?u.id!=='@owner':scope.target==='role'?u.role===scope.id:
    scope.target==='member'?u.id===scope.id:scope.target==='device'?data.devices.some(d=>d.id===scope.id&&d.member===u.id):
      data.groups.some(g=>g.id===scope.id&&g.members.includes(u.id)))
}
function summary(e:ReturnType<typeof calculate>,t:T){
  const l=labels(t)
  if(e.blocked==='conflict'||e.blocked==='disabled')return l.disabled
  return [l.fronts[e.front],e.mode==='native'?l.baseline:features.filter(f=>e.rights[f]).length+' / '+features.length,
    ...(e.requiresProof?[l.device]:[])].join(' · ')
}
function preview(d:Directory,people:User[],ref:TargetRef,rule:Rule|null,t:T){
  const rows=d.rules.filter(r=>!sameTarget(r,ref))
  if(rule)rows.push({target:ref.target,id:ref.id,rule})
  const after={...d,rules:rows,devices:ref.target==='device'?d.devices.map(v=>v.id===ref.id?{...v,status:'approved' as const}:v):d.devices}
  const items=people.map(u=>{
    const device=ref.target==='device'?ref.id:''
    const result=calculate(after,u,device)
    const combinations=device?[result]:[result,...after.devices.filter(v=>v.status==='approved'&&v.member===u.id)
      .map(v=>calculate(after,u,v.id))]
    return {user:u,out:summary(result,t),blocked:combinations.some(e=>e.blocked==='disabled'||e.blocked==='conflict'),
      proof:result.requiresProof&&!d.devices.some(v=>v.member===u.id&&v.status==='approved')&&!device}
  })
  return {items,blocked:items.filter(i=>i.blocked).length,wait:items.filter(i=>i.proof&&!i.blocked).length}
}
function Example({scope,draft,data,t}:{scope:TargetRef;draft:Rule|null;data:Directory;t:T}){
  const people=Audience({data,scope})
  const info=useMemo(()=>preview(data,people,scope,draft,t),[data,people,scope,draft,t])
  return <section className="ia-preview">
    <strong><Eye size={16}/>{t('Після застосування','После применения','After applying','לאחר החלה')} · {info.items.length}</strong>
    {!info.items.length&&<p>{t('Діятиме для майбутніх учасників.','Для будущих участников.','Applies to future members.','יחול על משתמשים עתידיים.')}</p>}
    {!!info.blocked&&<div className="ep-notice"><ShieldAlert size={16}/>{t('Заблоковані входи','Закрытые входы','Blocked sign-ins','כניסות חסומות')} · {info.blocked}</div>}
    {!!info.wait&&<small>{t('Чекатимуть підтвердження браузера','Будут ждать подтверждения','Will need browser approval','נדרש אישור דפדפן')} · {info.wait}</small>}
    <div>{info.items.map(({user,out,blocked})=><div key={user.id} className="ep-between" data-blocked={blocked}><bdi>{user.name}</bdi><span>{out}</span></div>)}</div>
  </section>
}

function Rights({t,rule,change,active}:{t:T;rule:Rule;change:(part:Partial<Rule>)=>void;active:Directory['active']}){
  const l=labels(t),names=sections(t)
  return <>
    <div className="ep-two">
      <label>{t('Обсяг записів','Объём данных','Records','רשומות')}
        <select value={rule.scope} onChange={event=>change({scope:event.target.value as Rule['scope']})}>
          {scopes.map(s=><option key={s} value={s}>{s==='mine'?l.mine:l.baseline}</option>)}
        </select>
      </label>
      <div className="ia-toggles">{fields.map(f=><label key={f} className="ep-check"><input type="checkbox" checked={rule.fields.includes(f)}
        onChange={()=>change({fields:toggle(rule.fields,f)})}/>{l.fields[f]}</label>)}</div>
    </div>
    <div className="ia-levels">
      {features.map(f=><div role="group" aria-label={names[f]} key={f}>
        <strong>{names[f]}</strong>{active.includes(f)?
          [0,1,2].map(n=><button type="button" key={n} aria-pressed={rule.rights[f]===n}
            disabled={n===2&&!writable(f)} aria-label={names[f]+' · '+l.levels[n]}
            onClick={()=>change({rights:{...rule.rights,[f]:n as Level}})}>{n===2&&!writable(f)?'—':l.levels[n]}</button>):
          <small>{t('Не встановлено','Не установлено','Not installed','לא מותקן')}</small>}
      </div>)}
    </div>
    <small>{t('Решта розділів закриті. «Лише мої» ховає команду, довідники й головну книгу. Без сум або деталей доступне лише зведення процесів, Studio й книга закриті.',
      'Остальные разделы закрыты. «Только мои» скрывает команду, справочники и главную книгу. Без сумм или деталей видны только статусы процессов, Studio и книга закрыты.',
      'Other apps stay closed. My records hides Team, Master data and Ledger. Hiding amounts or notes limits processes to a summary and hides Studio and Ledger.',
      'שאר היישומים חסומים. מצב אישי מסתיר צוות, נתוני אב וספר ראשי. הסתרת סכומים או פרטים מגבילה מידע ומסתירה את Studio והספר.')}</small>
  </>
}
function RuleEditor({t,editor:r,data,busy,error,save,close}:Args){
  const existing=data.rules.find(a=>sameTarget(a,r))
  const [rule,set]=useState<Rule>(()=>existing?.rule??native())
  const [reset,clear]=useState(false),[code,enter]=useState('')
  const [changed,touch]=useState(false)
  const l=labels(t),approval=r.mode==='approve',name=refName(r,data,t)
  const device=r.target==='device'?data.devices.find(d=>d.id===r.id):null
  const root=device?.member==='@owner'
  const edit=(part:Partial<Rule>)=>{touch(true);set(v=>({...v,...part}))}
  const value=reset?null:rule
  const title=(approval?l.authorize:l.rules)+' · '+name
  const apply=()=>save(approval?{action:'approve',id:r.id,code:code.replaceAll(' ','').toLowerCase(),rule:value}:
    {action:'rule',target:r.target,id:r.id,rule:value})
  return <Panel t={t} title={title} close={close} wide busy={busy} dirty={changed}>
    <form className="ep-stack" onSubmit={e=>{e.preventDefault();if(!busy&&(reset||rule.methods.length))apply()}}>
      {approval&&<label>{t('Введіть 12 символів з екрана працівника','Введите 12 символов с экрана сотрудника',
        'Enter the 12 characters shown on the employee’s screen','הזינו 12 תווים ממסך העובד')}
        <input required autoComplete="off" dir="ltr" value={code} onChange={e=>enter(e.target.value)}
          maxLength={14} pattern="[a-fA-F0-9]{4} ?[a-fA-F0-9]{4} ?[a-fA-F0-9]{4}" placeholder="xxxx xxxx xxxx"/></label>}
      {!reset&&<>
        <div className="ep-two"><label>{l.front}
          <select value={rule.front} data-iam="front" onChange={e=>edit({front:e.target.value as Layout})}>
            {layouts.map(f=><option key={f} value={f}>{l.fronts[f]}</option>)}
          </select></label>
          {!root&&<label>{l.permissions}<select value={rule.mode} data-iam="mode" onChange={e=>{
            const mode=e.target.value as Rule['mode']
            if(mode==='selected'&&rule.mode!=='selected'&&existing?.rule.mode!=='selected')edit({...selected(),front:rule.front,verified:rule.verified,methods:rule.methods})
            else edit({mode})
          }}>{modes.map(m=><option key={m} value={m}>{l.mode[m]}</option>)}</select></label>}
        </div>
        {root?<p>{t('Власник завжди зберігає керування офісом.','Владелец сохраняет управление.','The owner retains control of this office.','הבעלים שומר על שליטה.')}</p>:
          rule.mode!=='blocked'&&<>
          <fieldset className="ep-stack compact"><legend>{l.methods}</legend><div className="ia-toggles">
            {signIns.map(m=><label className="ep-check" key={m}><input type="checkbox" checked={rule.methods.includes(m)}
              onChange={()=>edit({methods:toggle(rule.methods,m)})}/>{l.methodsList[m]}</label>)}
          </div><small>{t('Лише вже підключені способи працюватимуть.','Работают только уже подключённые способы.','Only configured sign-in methods will work.','רק אמצעי כניסה שהוגדרו יפעלו.')}</small>
          </fieldset>
          {device?<p>{t('Обмеження на пристрої вимагатимуть підтвердження кожного нового браузера цього працівника.',
             'Ограничения устройства требуют одобрения новых браузеров сотрудника.','Restricting a device requires approval of this person’s other browsers.','הגבלות יחייבו אישור דפדפנים נוספים.')}</p>:
           <label className="ep-check"><input type="checkbox" checked={rule.verified} onChange={e=>edit({verified:e.target.checked})}/>
             {t('Дозволити тільки підтверджені браузери','Только подтверждённые браузеры','Require an approved browser','נדרש דפדפן מאושר')}</label>}
          {rule.mode==='selected'&&<Rights t={t} rule={rule} change={edit} active={data.active}/>}
        </>}
      </>}
      {existing&&<label className="ep-check"><input type="checkbox" checked={reset} onChange={e=>{clear(e.target.checked);touch(true)}}/>
        {t('Прибрати це правило й застосувати решту','Удалить это правило и применить остальные','Remove this rule and keep the others','הסרת כלל זה בלבד')}</label>}
      <Example scope={r} draft={value} t={t} data={data}/>
      {error&&<div role="alert" className="ep-notice">{error}</div>}
      <div className="ep-end"><Btn type="button" quiet disabled={busy} onClick={close}>{l.cancel}</Btn>
        <Btn type="submit" disabled={busy||!reset&&!rule.methods.length} primary={!reset} danger={reset}>
          {busy?<LoaderCircle className="ep-spin" size={16}/>:<ShieldCheck size={16}/>}{approval?l.authorize:reset?l.remove:l.save}
        </Btn>
      </div>
    </form>
  </Panel>
}
function GroupForm({editor:r,data,t,busy,error,save,close}:Args){
  const l=labels(t),old=data.groups.find(g=>g.id===r.id)
  const [name,edit]=useState(old?.name??''),[members,set]=useState(old?.members.filter(id=>data.users.some(u=>u.id===id))??[])
  const [find,search]=useState('')
  const list=data.users.filter(u=>u.id!=='@owner'&&(u.name+' '+role(t,u.role)).toLocaleLowerCase().includes(find.trim().toLocaleLowerCase()))
  return <Panel title={old?l.group+' · '+old.name:l.newGroup} t={t} busy={busy} close={close}
    dirty={name!==(old?.name??'')||JSON.stringify(members)!==JSON.stringify(old?.members??[])}>
    <form className="ep-stack" onSubmit={e=>{
      e.preventDefault()
      if(!busy&&name.trim())save({action:'group',id:old?.id??null,name:name.trim(),members})
    }}>
      <label>{t('Назва категорії','Название категории','Category name','שם קטגוריה')}
        <input required value={name} onChange={e=>edit(e.target.value)} maxLength={66} data-iam="group-name"/></label>
      <label>{l.team} · {members.length}<input type="search" value={find} onChange={e=>search(e.target.value)}
        placeholder={t('Знайти працівника','Поиск сотрудника','Find someone','חיפוש עובד')}/></label>
      <div className="ia-people">
        {list.map(u=><label key={u.id} className="ep-check">
          <input type="checkbox" checked={members.includes(u.id)} onChange={()=>set(toggle(members,u.id))}/>
          <span><bdi>{u.name}</bdi><small>{role(t,u.role)}</small></span></label>)}
        {!list.length&&<p>{t('Нікого не знайдено','Никого не найдено','No matches','לא נמצאו תוצאות')}</p>}
      </div>
      {old&&data.rules.some(a=>sameTarget(a,r))?<div className="ep-hint">{t('Вилучення людини з категорії також зніме обмеження цієї категорії.',
        'Удаление из категории снимает её ограничения.','Removing people also removes these restrictions.','הסרה מהקטגוריה תסיר גם את מגבלותיה.')}</div>:
        <p>{t('Права не зміняться, доки не додасте правило.','Права изменит только правило.','Membership has no effect until you add a rule.','ההרשאות ישתנו רק לאחר הוספת כלל.')}</p>}
      {error&&<div className="ep-notice" role="alert">{error}</div>}
      <div className="ep-end"><Btn type="button" quiet disabled={busy} onClick={close}>{l.cancel}</Btn>
        <Btn primary type="submit" disabled={busy||!name.trim()}><Check size={15}/>{l.save}</Btn></div>
    </form>
  </Panel>
}
export function PolicyForm(args:Args){
  const {editor:r,data,t,busy,error,save,close}=args,l=labels(t)
  if(r.mode==='rule'||r.mode==='approve')return <RuleEditor {...args}/>
  if(r.mode==='group')return <GroupForm {...args}/>
  const question=r.mode==='signOut'?t('Завершити всі входи цього користувача? Повторний вхід перевірить актуальні правила.',
      'Завершить все сеансы пользователя?','End every session for this user? Their next login will use current rules.','לסיים את כל החיבורים של המשתמש?'):
    r.mode==='remove'?t('Категорію та її правило буде видалено. Це може розширити доступ учасників.',
      'Удаление правила может расширить доступ сотрудников.','Removing this category and its rule may broaden member access.','מחיקת הקטגוריה עלולה להרחיב גישה.'):
    t('Прибрати прив’язку? Для повернення потрібен новий запит. Це не блокує вхід з інших дозволених браузерів.',
      'Отозвать привязку? Останутся доступны другие разрешённые браузеры.','Revoke the pairing? Other allowed browsers keep their access.','לבטל את השיוך? דפדפנים אחרים ימשיכו לפעול.')
  return <Panel title={refName(r,data,t)} t={t} busy={busy} close={close}>
    <div className="ep-stack"><p>{question}</p>{error&&<div className="ep-notice" role="alert">{error}</div>}
      <div className="ep-end"><Btn quiet disabled={busy} onClick={close}>{l.cancel}</Btn>
        <Btn danger disabled={busy} onClick={()=>save({action:r.mode,id:r.id})}>{l[r.mode]}</Btn></div>
    </div>
  </Panel>
}
