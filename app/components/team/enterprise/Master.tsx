import {useState,type FormEvent} from 'react'
import {Archive,Boxes,BriefcaseBusiness,Building2,ChartNoAxesCombined,Check,ContactRound,FolderGit2,Link2,Network,Pencil,Plus,Search,Tag as Product,UsersRound} from 'lucide-react'
import {fieldsFor} from './labels'
import {Btn,Empty,Icon,Next,Pages,Pending,Pick,Sheet,Tag,useApp,useDebounce,useRemote} from './shared'
import {clean,kinds,labelFor,route,tree,type Card,type RecordKind,type Records} from './model'

const marks={legal:Building2,unit:Network,cost:Boxes,profit:ChartNoAxesCombined,project:FolderGit2,party:ContactRound,service:Product,employee:UsersRound}
export function Structure({onDone}:{onDone?:()=>void}){
  const {home,t,busy,post,clear}=useApp()
  const [setup,show]=useState(false),[changed,edit]=useState(false)
  const fields=[
    ['entity',t('Юридична особа','Юридическое лицо','Legal entity','ישות משפטית')],
    ['unit',t('Бізнес-одиниця','Подразделение','Business unit','יחידה עסקית')],
    ['cost',t('Центр витрат','Центр затрат','Cost center','מרכז עלות')],
    ['profit',t('Центр прибутку','Центр прибыли','Profit center','מרכז רווח')]
  ]
  const [items,set]=useState<Record<string,string>>({})
  const title=t('Створити структуру','Создать структуру','Set up company','הקמת מבנה חברה')
  if(!home.owner||home.coverage.some(c=>c.kind==='legal'))return null
  return <>
    <div className="ep-setup">
      <span className="ep-symbol"><Network size={20}/></span>
      <div><h3>{t('Додайте компанію до довідника','Добавьте компанию в справочник','Set up your organization','הגדירו את הארגון')}</h3>
        <p>{t('Чотири назви для обліку доходів і витрат. Решту можна додати пізніше.','Четыре названия для учёта доходов и расходов.',
          'Start with four names to track revenue and costs. Add other units later.','ארבעה שמות למעקב אחר הכנסות ועלויות.')}</p></div>
      <Btn onClick={()=>{clear();show(true)}}>{title}<Next/></Btn>
    </div>
    {setup&&<Sheet title={title} close={()=>{show(false);edit(false);set({})}} dirty={changed}>
      <form className="ep-stack" onSubmit={async e=>{
        e.preventDefault()
        if(await post({action:'setup',...items},t('Структуру створено','Структура создана','Company structure created','המבנה נוצר'))){show(false);onDone?.()}
      }}>{fields.map(([id,label],i)=><label key={id}>{label}<input required maxLength={140} autoFocus={!i} name={id} dir="auto"
        value={items[id]??''} onChange={e=>{set({...items,[id]:e.target.value});edit(true)}} onBlur={e=>set({...items,[id]:clean(e.target.value)})}/></label>)}
        <small>{t('Створимо чотири пов’язані записи. Акаунти та банківські рахунки не створюються.','Только четыре связанные записи, без создания аккаунтов и счетов.',
          'Only four linked directory records will be created. No logins or bank accounts.','ייווצרו ארבע רשומות בלבד. לא ייפתחו חשבונות.')}</small>
        <div className="ep-end"><Btn type="submit" disabled={busy||!fields.every(([id])=>items[id]?.trim())} primary><Check size={16}/>{title}</Btn></div>
      </form>
    </Sheet>}
  </>
}
function CardForm({kind,row,close}:{kind:RecordKind;row?:Card;close:()=>void}){
  const {t,home,post,busy}=useApp()
  const [name,set]=useState(row?.name??''),[code,ref]=useState(row?.code??'')
  const [parent,choose]=useState(row?.parent??''),[anchor,link]=useState(row?.anchor??'')
  const [dirty,mark]=useState(false)
  const labels=fieldsFor(t)
  const source=home.owner&&['employee','project','party','profit','cost'].includes(kind)
  const masters=useRemote<{sources:{id:string;name:string}[]}>(source?route('sources',{kind}):'')
  const parents=tree[kind],requiresName=!anchor||kind==='cost'||kind==='profit'
  async function submit(e:FormEvent){
    e.preventDefault()
    const result=await post({action:'saveCard',kind,id:row?.id??null,revision:row?.revision??0,code:clean(code),name:clean(name),parent:parent||null,anchor:anchor||null},
      t('Запис збережено','Запись сохранена','Record saved','הרשומה נשמרה'))
    if(result)close()
  }
  return <Sheet title={labels[kind]} close={close} dirty={dirty}>
    <form className="ep-stack" onSubmit={submit} onChange={()=>mark(true)}>
      <label>{t('Код','Код','Code','קוד')}<input dir="ltr" name="code" autoComplete="off" disabled={!!row} required maxLength={32}
        pattern={String.raw`[A-Za-z0-9][A-Za-z0-9_.\-]{0,31}`} placeholder="OPS-01" value={code} onChange={e=>ref(e.target.value.toUpperCase())}/></label>
      {!!parents.length&&<Pick kinds={parents} value={parent} set={choose} disabled={!!row}
        label={parents.map(k=>labels[k]).join(' / ')}/>}
      {source&&<label>{t('Зв’язок із записом bOS','Связь с записью bOS','Link a bOS record','קישור לרשומת bOS')}
        <select value={anchor} disabled={!!row?.anchor||!masters.data} onChange={e=>link(e.target.value)}>
          <option value="">{t('Окремий запис','Отдельная запись','Standalone record','רשומה עצמאית')}</option>
          {masters.data?.sources.map(s=><option key={s.id} value={s.id}>{s.name} · {s.id.slice(0,8)}</option>)}
          {row?.anchor&&!masters.data?.sources.some(s=>s.id===row.anchor)&&<option value={row.anchor}>{row.anchor.slice(0,8)}</option>}
        </select></label>}
      {masters.error&&<Pending error={masters.error}/>}
      {requiresName&&<label>{t('Назва або ім’я','Название или имя','Name','שם')}
        <input required value={name} name="name" dir="auto" maxLength={140} onChange={e=>set(e.target.value)}/></label>}
      {kind==='employee'&&!anchor&&<small>{t('Новий запис починається зі статусу кандидата. Доступ до bOS видається окремо через IAM.',
        'Новая карточка начинается с кандидата. Вход выдаётся через IAM.','Standalone records start as candidates. Workspace sign-in is controlled in IAM.','רשומה עצמאית מתחילה כמועמד. כניסה נקבעת ב-IAM.')}</small>}
      <small>{t('Код, підпорядкування і вибране джерело фіксуються для збереження історії.',
        'Код, иерархия и выбранный источник сохраняются для истории.','Code, parent and linked source are fixed to preserve history.','הקוד, שיוך ומקור לא ישתנו כדי לשמור על ההיסטוריה.')}</small>
      <div className="ep-end"><Btn primary type="submit" disabled={busy}>{t('Зберегти запис','Сохранить запись','Save record','שמירת רשומה')}</Btn></div>
    </form>
  </Sheet>
}
export function Master({initial}:{initial?:RecordKind}){
  const {t,home,clear,post,busy,view,stamp}=useApp()
  const [kind,pick]=useState<RecordKind>(initial??'legal'),[search,query]=useState(''),[page,set]=useState(0)
  const [dialog,open]=useState<{row?:Card;remove?:boolean}>()
  const text=useDebounce(search.trim())
  const rows=useRemote<Records>(route('registry',{kind,page,search:text}))
  const labels=fieldsFor(t),Mark=marks[kind]
  const canEdit=home.limits&&home.limits.registry!==2?false:kind==='employee'?home.canHire:['legal','unit','cost','profit'].includes(kind)?home.owner:home.canMaster
  const newLabel=t('Додати запис','Новая запись','Add record','הוספת רשומה')
  const removal=dialog?.remove?dialog.row:undefined
  const change=(k:RecordKind)=>{pick(k);query('');set(0)}
  return <>
    <Structure onDone={()=>change('unit')}/>
    <div className="ep-split">
      <nav className="ep-menu" aria-label={t('Довідники','Справочники','Directory','מדריך')}>
        {kinds.filter(k=>k!=='employee'||home.canHire).map(k=>{
          const Symbol=marks[k]
          return <button type="button" key={k} aria-current={k===kind?'page':undefined} onClick={()=>change(k)}>
            <Symbol size={16}/><span>{labels[k]}</span><bdi>{home.coverage.find(c=>c.kind===k)?.n??0}</bdi></button>
        })}
      </nav>
      <section className="ep-stack">
        <div className="ep-between"><h2><Mark size={22}/>{labels[kind]}</h2>
          {canEdit&&<Btn primary onClick={()=>{clear();open({})}}><Plus size={16}/>{newLabel}</Btn>}</div>
        <div className="ep-search"><Search size={16}/><input type="search" maxLength={80}
          placeholder={t('Код або назва','Код или название','Search code or name','חיפוש קוד או שם')} value={search}
          aria-label={t('Пошук записів','Поиск записей','Search records','חיפוש רשומות')} onChange={e=>{query(e.target.value);set(0)}}/></div>
        {!rows.data?<Pending error={rows.error}/>:<>
          {!rows.data.cards.length?<Empty heading={text?t('Збігів немає','Ничего не найдено','No matches','אין התאמות'):
            t('Записів поки немає','Записей пока нет','No records yet','עדיין אין רשומות')}/>:<div className="ep-table">
            <table><thead><tr><th>{t('Код','Код','Code','קוד')}</th><th>{t('Назва','Название','Name','שם')}</th>
              <th>{t('Належить до','Подчинение','Parent','שיוך')}</th><th>{t('Статус','Статус','Status','סטטוס')}</th>
              <th>{t('Оновлено','Обновлено','Updated','עודכן')}</th><th/></tr></thead>
              <tbody>{rows.data.cards.map(r=><tr key={r.id}>
                <td><bdi>{r.code}</bdi></td><td><bdi>{r.name}</bdi> {r.anchor&&<Link2 size={13}/>}</td>
                <td><bdi>{labelFor(home,r.parent)}</bdi></td><td><Tag value={r.disconnected?'conflict':r.state} label={r.state==='active'?
                  t('Активний','Активный','Active','פעיל'):undefined}/></td><td>{stamp(new Date(r.updated))}</td>
                <td><div className="ep-end">
                  {canEdit&&['active','candidate'].includes(r.state)&&<Icon quiet title={t('Редагувати','Изменить','Edit','עריכה')+' · '+r.code}
                    onClick={()=>{clear();open({row:r})}}><Pencil size={14}/></Icon>}
                  {home.owner&&<Icon quiet title={t('Історія','История','History','היסטוריה')+' · '+r.code} onClick={()=>view({page:'history',audit:r.id})}><FolderGit2 size={15}/></Icon>}
                  {home.owner&&r.state!=='archived'&&!(kind==='employee'&&r.state==='active')&&<Icon quiet title={t('Архів','Архив','Archive','ארכיון')+' · '+r.code}
                    onClick={()=>{clear();open({row:r,remove:true})}}><Archive size={14}/></Icon>}
                </div></td>
              </tr>)}</tbody></table></div>}
          <Pages {...rows.data} onPage={set}/>
        </>}
      </section>
    </div>
    {removal?<Sheet title={t('Перемістити до архіву?','В архив?','Archive record?','העברה לארכיון?')} close={()=>open(undefined)}>
      <p dir="auto">{removal.name} · {removal.code}</p>
      <div className="ep-end"><Btn danger disabled={busy} onClick={async()=>{
        if(await post({action:'archiveCard',id:removal.id,revision:removal.revision})){open(undefined);set(0)}
      }}>{t('Архівувати','В архив','Archive','ארכוב')}</Btn></div>
    </Sheet>:dialog?<CardForm kind={kind} row={dialog.row} close={()=>open(undefined)}/>:null}
  </>
}
