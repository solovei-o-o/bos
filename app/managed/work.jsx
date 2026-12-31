import {useState} from 'react'
import {useDesk,Field,formData,Sheet,today,Send,ScopeLine} from './shared'
const currencies=['USD','EUR','UAH','USDT']
export function Form({finance,options}){
 const {s,t,w,save,close}=useDesk()
 const [due,set]=useState(options.due||today())
 const [to,assign]=useState(options.assignee||s.me.id)
 const title=w(finance?'newExpense':'task')
 const submit=async e=>{
   const form=formData(e)
   const ok=await save(finance?'cost':'task',{...form,brief:options.brief},w('doneLabel'))
   if(ok)close()
 }
 return <Sheet title={title}>
 <form onSubmit={submit} className="stack">
   <Field label={w('title')}><input data-initial required name="title" placeholder={finance?t('На що потрібні кошти?','What is this for?','На что нужны средства?','מטרת ההוצאה'):t('Що має бути готово?','What should be ready?','Что должно быть готово?','מה צריך להיות מוכן?')} maxLength={finance?155:160} defaultValue={options.title||''}/></Field>
   <div className="fields">
   {finance?<><Field label={w('amount')}><input inputMode="decimal" name="amount" required placeholder="0.00" pattern="[0-9]{1,8}([.,][0-9]{1,2})?" autoComplete="off"/></Field>
    <Field label={w('currency')}><select name="currency" defaultValue={options.code||'USD'}>{currencies.map(c=><option key={c}>{c}</option>)}</select></Field>
    <Field label={w('category')}><select name="category">{['media','services','ops','other'].map(k=><option key={k} value={k}>{w(k)}</option>)}</select></Field></>:
    <><Field label={w('assigned')}><select name="assignee" value={to} onChange={e=>assign(e.target.value)}>{s.people.filter(m=>m.active&&(s.me.role==='owner'||m.id===s.me.id)).map(m=><option key={m.id} value={m.id}>{m.name} · {w(m.role)}</option>)}</select></Field>
    <Field label={w('priority')}><select name="priority" defaultValue={options.priority||'normal'}>{(s.me.role!=='owner'?['normal']:['normal','focus','urgent']).map(k=><option key={k} value={k}>{w(k)}</option>)}</select></Field></>}
    <Field label={w(finance?'duePay':'due')}><input type="date" min="2000-01-01" max="2099-12-31" required name="due" value={due} onChange={e=>set(e.target.value)}/></Field>
    {finance?<Field label={w('campaign')} full><input name="campaign" maxLength={72} placeholder="ID"/></Field>:
    <div className="chips date-chips">{[0,1].map(n=><button type="button" key={n} aria-pressed={due===today(n)} onClick={()=>set(today(n))}>{w(n?'tomorrow':'today')}</button>)}</div>}
   </div>
   <Field label={w('details')}><textarea name="notes" maxLength={finance?570:900} rows={3} defaultValue={options.notes||''}/></Field>
   <ScopeLine>{finance?t('Видно автору, фінансисту й власнику.','Visible to the requester, finance and the owner.','Видят автор, финансист и владелец.','גלוי למבקש, לכספים ולבעלים.'):
    t('Доступ мають автор, виконавець і власник.','Visible to the creator, assignee and owner.','Видят автор, исполнитель и владелец.','גלוי ליוצר, לאחראי ולבעלים.')}</ScopeLine>
   <Send>{w('new')}</Send>
 </form></Sheet>
}
