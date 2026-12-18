import {useCallback,useRef,useState} from 'react'
import {ArrowRight,Check,FilePenLine,FilePlus2,FileText,LockKeyhole,Trash2,Users} from 'lucide-react'
import {Back,Loading,Notice,errorMessage,usePolling,useTerms} from './common'
import type {DeskProps} from './types'

type Base={title:string;body:string}
type Field='reference'|'result'|'date'|'due'
type Item={id:string;scope:'mine'|'staff';revision:number;title:string;updated:string}
type Form=Base&{scope:Item['scope'];id?:string;revision:number}
type Layout=Form&{editable:boolean;fields:Field[]}
type Index={items:Item[];publish:boolean}
type Props=DeskProps&{apply:(doc:Base)=>void;back:()=>void}
type Page={name:'list'}|{name:'edit';data:Form;publish?:boolean}|{name:'prepare';data:Layout}
const dateString=(val:Date)=>new Date(+val-val.getTimezoneOffset()*60000).toISOString().slice(0,10)
const marker=(id:string)=>'{{'+id+'}}'

export function Templates(p:Props){
  const {w,c}=useTerms(),{send,run,loading}=p
  const [page,set]=useState<Page>({name:'list'})
  const read=useCallback((signal:AbortSignal)=>send<Index>('templates',{},signal),[send])
  const {data,error,refresh}=usePolling(read,0,page.name==='list')
  const list=()=>{p.warn('');set({name:'list'})}
  const fields={
    company:w('Компанія','Компания','Company','חברה'),client:w('Клієнт','Клиент','Client','לקוח'),
    agent:w('Відправник','Отправитель','Sender','שולח'),subject:w('Звернення','Обращение','Inquiry','פנייה'),
    reference:w('Номер','Номер','Reference','אסמכתה'),date:w('Дата','Дата','Date','תאריך'),
    result:w('Результат','Результат','Outcome','תוצאה'),due:w('Виконати до','Выполнить до','Due date','מועד סיום')
  }
  const audience=w('Для команди продажів','Для отдела продаж','Sales team','לצוות המכירות')
  const newLayout=()=>{
    const body=['{{company}}  ·  {{date}}','{{client}}','',fields.subject+' — {{subject}}','',
      fields.result+'\n{{result}}','',fields.due+' — {{due}}','{{agent}}'].join('\n')
    set({name:'edit',publish:!!data?.publish,data:{revision:0,title:w('План роботи','План работы','Work plan','תכנית עבודה')+' · {{client}}',body,scope:'mine'}})
  }
  const open=async(id:string)=>{
    const item=await run<Layout>('getTemplate',{id})
    if(item)set({name:'prepare',data:item})
    else refresh()
  }
  const label=(row:Form|Item)=>row.scope==='mine'?c.private:audience
  if(page.name==='edit')return <Edit {...p} value={page.data} names={fields} publish={!!page.publish||page.data.scope==='staff'}
    list={list} saved={open}/>
  if(page.name==='prepare')return <Prepare {...p} value={page.data} names={fields} onEdit={()=>set({name:'edit',data:page.data})}
    list={list} subtitle={label(page.data)}/>
  return <div className="bs-block bs-template">
    <Back go={p.back}/>
    <div className="bs-between">
      <h3>{w('Шаблони документів','Шаблоны документов','Document templates','תבניות מסמכים')}</h3>
      <button type="button" data-bs="new-template" className="bs-primary" disabled={!data||loading} onClick={newLayout}>
        <FilePlus2 size={15}/>{w('Новий шаблон','Новый шаблон','New template','תבנית חדשה')}</button>
    </div>
    <p className="bs-hint">{w('Вибери шаблон і заповни поля. Тільки ти побачиш чернетку до передачі клієнту.',
      'Выбери шаблон и заполни поля. Черновик виден только тебе до передачи клиенту.',
      'Choose a template and complete the fields. Only you see the draft until you issue it.',
      'יש לבחור תבנית ולמלא את השדות. עד השליחה ללקוח הטיוטה פרטית.')}</p>
    {error?<Notice message={errorMessage(w,error)} retry={refresh}/>:!data?<Loading/>:
      data.items.map(row=><button className="bs-line-item bs-record-card" type="button" key={row.id} disabled={loading}
        data-bs="open-template" onClick={()=>void open(row.id)}>
        {row.scope==='mine'?<LockKeyhole size={17}/>:<Users size={17}/>}
        <span className="bs-compact"><bdi>{row.title}</bdi><small>{label(row)} · v{row.revision}</small></span>
        <ArrowRight className="bs-flip" size={16}/>
      </button>)}
  </div>
}
type Names=Record<string,string>
function Edit({value,names,list,publish,saved,run,loading}:Props&{value:Form;names:Names;list:()=>void;publish:boolean;saved:(id:string)=>Promise<void>}){
  const {w,c}=useTerms()
  const [title,setTitle]=useState(value.title),[body,setBody]=useState(value.body),[scope,share]=useState(value.scope)
  const [acknowledge,agree]=useState(false)
  const input=useRef<HTMLTextAreaElement>(null)
  const insert=(id:string)=>{
    const el=input.current
    if(!el)return
    const a=el.selectionStart,b=el.selectionEnd,s=marker(id)
    const text=body.slice(0,a)+s+body.slice(b)
    if(text.length>12000)return
    setBody(text)
    requestAnimationFrame(()=>{if(el.isConnected){el.focus();el.setSelectionRange(a+s.length,a+s.length)}})
  }
  return <form className="bs-block bs-template" onSubmit={async e=>{
    e.preventDefault()
    const out=await run<{id:string}>('saveTemplate',{id:value.id,scope,title:title.trim(),body:body.trim(),revision:value.revision,acknowledge})
    if(out)await saved(out.id)
  }}>
    <Back go={list}/>
    <h3>{w('Редактор шаблону','Редактор шаблона','Template editor','עריכת תבנית')}</h3>
    <p className="bs-hint">{w('Для повторного використання залиш у тексті поля для підстановки. Вилучи імена, реквізити та приватні умови.',
      'Для повторного использования оставь поля подстановки. Удали имена, реквизиты и частные условия.',
      'Keep reusable fields in the text. Remove customer names, account details and private terms.',
      'השאירו שדות למילוי חוזר. הסירו שמות לקוחות, פרטי חשבון ותנאים אישיים.')}</p>
    <label>{c.title}<input dir="auto" required data-bs="template-title" maxLength={142} value={title}
      onChange={e=>{setTitle(e.target.value);agree(false)}}/></label>
    <div className="bs-row bs-markers">
      {Object.entries(names).map(([id,name])=><button type="button" data-bs={'insert-'+id} key={id}
        title={marker(id)} onClick={()=>{insert(id);agree(false)}}>{name}</button>)}
    </div>
    <label>{w('Текст шаблону','Текст шаблона','Template text','נוסח התבנית')}
      <textarea data-bs="template-body" dir="auto" ref={input} maxLength={12000} minLength={8} required
        value={body} rows={10} onChange={e=>{setBody(e.target.value);agree(false)}}/></label>
    {publish&&!value.id&&<label className="bs-tick"><input type="checkbox" data-bs="template-scope" checked={scope==='staff'}
      onChange={e=>{share(e.target.checked?'staff':'mine');agree(false)}}/>
      {w('Додати до бібліотеки команди продажів','Добавить в библиотеку отдела продаж','Add to the sales team library','הוספה לספריית צוות המכירות')}</label>}
    {scope==='staff'?<label className="bs-tick"><input data-bs="template-ack" type="checkbox" required checked={acknowledge} onChange={e=>agree(e.target.checked)}/>
      {w('Перевірено. Усі фахівці з доступом до клієнтських діалогів бачитимуть цей текст.',
        'Проверено. Текст увидят все сотрудники с доступом к диалогам клиентов.',
        'Reviewed. Everyone with customer conversation access can read this template.',
        'נבדק. כל מי שיש לו גישה לשיחות לקוחות יוכל לראות את התבנית.')}</label>:
      <small><LockKeyhole size={13}/> {c.private}</small>}
    <button type="submit" className="bs-primary" data-bs="save-template" disabled={loading||scope==='staff'&&!acknowledge}>
      <Check size={16}/>{w('Зберегти шаблон','Сохранить шаблон','Save template','שמירת התבנית')}</button>
  </form>
}
function Prepare({value,names,list,onEdit,subtitle,run,loading,apply,d}:Props&{value:Layout;names:Names;subtitle:string;list:()=>void;onEdit:()=>void}){
  const {w,c}=useTerms()
  const [retire,arm]=useState(false)
  const [preview,review]=useState<Base>()
  const [input,set]=useState<Record<string,string>>(()=>({
    date:dateString(new Date()),reference:'',due:'',result:''
  }))
  const id={id:value.id,revision:value.revision}
  if(preview)return <div className="bs-block bs-template">
    <Back go={()=>review(undefined)}/>
    <span className="bs-eyebrow"><LockKeyhole size={14}/>{c.private}</span>
    <article className="bs-inset bs-block" data-bs="template-preview"><h3 dir="auto">{preview.title}</h3>
      <p className="bs-pre" dir="auto">{preview.body}</p></article>
    <p className="bs-hint">{w('Цей текст замінить вміст редактора. Вкладення потрібно вибрати знову. Збережена чернетка лишиться без змін до збереження.',
      'Текст заменит содержимое редактора. Вложение нужно выбрать заново. Сохранённый черновик не изменится до сохранения.',
      'This replaces the editor text. Reselect any attachment. The saved draft stays unchanged until you save.',
      'הטקסט יחליף את תוכן העורך. יש לבחור שוב קובץ מצורף. הטיוטה השמורה תישאר ללא שינוי עד השמירה.')}</p>
    <button type="button" className="bs-primary" data-bs="apply-template" onClick={()=>apply(preview)}>
      <FileText size={16}/>{w('Вставити в чернетку','Вставить в черновик','Use in draft','הוספה לטיוטה')}</button>
  </div>
  return <div className="bs-block bs-template">
    <Back go={list}/>
    <div className="bs-between"><small>{subtitle} · v{value.revision}</small>
      {value.editable&&<div className="bs-row">
        <button type="button" data-bs="edit-template" onClick={onEdit}><FilePenLine size={15}/>{w('Редагувати','Править','Edit','עריכה')}</button>
        <button type="button" data-bs="remove-template" onClick={()=>arm(!retire)}><Trash2 size={15}/>{w('Вилучити','Удалить','Remove','הסרה')}</button>
      </div>}
    </div>
    {retire&&<div className="bs-block bs-inset">
      <p>{w('Прибрати шаблон із бібліотеки? Попередні документи збережуться.','Удалить шаблон из библиотеки? Старые документы сохранятся.',
        'Remove from this library? Previous documents will be kept.','להסיר מהספרייה? המסמכים הקודמים יישמרו.')}</p>
      <div className="bs-row">
        <button type="button" data-bs="remove-confirm" disabled={loading} onClick={async()=>{
          if(await run('retireTemplate',{...id,confirm:true}))list()
        }}>{w('Вилучити шаблон','Удалить шаблон','Remove template','הסרת התבנית')}</button>
        <button type="button" onClick={()=>arm(false)}>{c.cancel}</button>
      </div>
    </div>}
    <details className="bs-inset"><summary dir="auto">{value.title}</summary><p className="bs-pre" dir="auto">{value.body}</p></details>
    <bdi>{d.case.name} · {d.brand.company}</bdi>
    <form className="bs-block" onSubmit={async e=>{
      e.preventDefault()
      const fields=Object.fromEntries(value.fields.map(k=>[k,input[k].trim()]))
      const text=await run<Base>('prepareTemplate',{...id,fields})
      if(text)review(text)
    }}>
      {value.fields.map(key=><label key={key}>{names[key]}
        {key==='result'?<textarea data-bs="field-result" dir="auto" rows={4} required maxLength={1600} value={input[key]}
          onChange={e=>set({...input,[key]:e.target.value})}/>:
          <input data-bs={'field-'+key} required type={key==='reference'?'text':'date'} min={key==='reference'?undefined:'2000-01-01'}
            max={key==='reference'?undefined:'2099-12-31'} maxLength={74} dir="ltr" value={input[key]}
            onChange={e=>set({...input,[key]:e.target.value})}/>}
      </label>)}
      <button className="bs-primary" data-bs="prepare-template" type="submit" disabled={loading}>
        {w('Переглянути заповнений документ','Проверить заполненный документ','Preview completed document','תצוגה מקדימה של המסמך')}</button>
    </form>
  </div>
}
