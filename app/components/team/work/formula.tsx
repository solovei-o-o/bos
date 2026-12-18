'use client'
import {useState} from 'react'
import {Calculator,Check,Minus,Plus,Trash2} from 'lucide-react'
import {bindings,evaluate,formulaKey,variable,withoutFormula,type Formula} from '../../../lib/work-formula'
import {uid} from '../tools'
import type {Workspace} from './state'
import {fieldTitle,num,word} from './terms'

export function FormulaPanel({w}:{w:Workspace}){
  const {controls:{cfg,change},fields,t,today,all}=w
  const [draft,set]=useState<Formula>()
  const existing=cfg.formulas??[]
  const used=draft&&existing.some(f=>f.id===draft.id)
  const open=()=>set({id:uid(),unit:'',name:'',expr:'A - B',args:['estimate','tracked']})
  const items=bindings(fields)
  if(!draft)return <>
    <small>{t('Формули належать цьому поданню. Їх можна використовувати в таблицях, фільтрах і на графіках.',
      'Формулы сохраняются в представлении и доступны в таблицах, фильтрах и на графиках.',
      'Formulas belong to this view and work in tables, filters and charts.',
      'הנוסחאות נשמרות בתצוגה זו וזמינות בטבלאות, במסננים ובתרשימים.')}</small>
    <button className="ym-btn" type="button" data-formula-new disabled={existing.length>=12} onClick={open}>
      <Plus size={15}/>{t('Додати формулу','Добавить формулу','Add formula','הוספת נוסחה')}</button>
    {existing.map(f=><div key={f.id} className="yw-view">
      <button type="button" onClick={()=>set(f)}><bdi>{f.name}</bdi><small dir="ltr">{f.expr} {f.unit}</small></button>
      <button type="button" aria-label={word('remove')+' · '+f.name} className="ym-icon" onClick={()=>{
        if(!window.confirm(t('Прибрати формулу, її фільтри та пов’язані графіки з цього подання?',
          'Убрать формулу, её фильтры и связанные графики из этого представления?',
          'Remove this formula, its filters and dependent charts from this view?',
          'להסיר את הנוסחה, המסננים והתרשימים התלויים בה מתצוגה זו?')))return
        change(withoutFormula(cfg,f.id))
      }}><Trash2 size={15}/></button>
    </div>)}
  </>
  const run=evaluate(draft,fields,today)
  const sample=run?all.find(row=>run(row)!==null):null
  const name=draft.name.trim()
  const key=formulaKey(draft.id)
  const taken=!!name&&fields.some(f=>f.name.toLowerCase()===name.toLowerCase()&&'f:'+f.id!==key)
  const save=()=>{
    if(!run||!name||taken)return
    const next={...draft,name,expr:draft.expr.trim(),unit:draft.unit.trim()}
    const columns=cfg.columns.includes(key)||cfg.columns.length>=64?cfg.columns:[...cfg.columns,key]
    change({formulas:used?existing.map(f=>f.id===draft.id?next:f):[...existing,next],columns})
    set(undefined)
  }
  return <form className="ym-form yw-form" data-formula-editor onSubmit={e=>{e.preventDefault();save()}}>
    <div className="ym-pair">
      <label>{word('name')}<input required name="name" autoFocus value={draft.name} maxLength={64} onChange={e=>set({...draft,name:e.target.value})}/></label>
      <label>{t('Одиниця','Единица','Unit','יחידה')}<input name="unit" placeholder="USD, %, h" value={draft.unit} maxLength={12}
        onChange={e=>set({...draft,unit:e.target.value})}/></label>
    </div>
    {taken&&<small role="alert">{t('Така назва вже є','Такое имя уже есть','This name is taken','השם כבר קיים')}</small>}
    <div className="yw-bindings">
      {draft.args.map((k,i)=><label key={i}><b dir="ltr">{variable(i)}</b>
        <select name={'variable-'+variable(i)} value={k}
          onChange={e=>set({...draft,args:draft.args.map((v,j)=>j===i?e.target.value:v)})}>
          {!items.includes(k)&&<option value={k}>{word('archive')}</option>}
          {items.map(id=><option value={id} key={id}>{fieldTitle(id,fields)}</option>)}
        </select>
      </label>)}
    </div>
    <div className="ym-row ym-wrap">
      <button type="button" className="ym-link" disabled={draft.args.length>=8}
        onClick={()=>set({...draft,args:[...draft.args,'points']})}><Plus size={14}/>{t('Змінна','Переменная','Variable','משתנה')}</button>
      {draft.args.length>1&&<button type="button" className="ym-link" onClick={()=>set({...draft,args:draft.args.slice(0,-1)})}>
        <Minus size={14}/>{variable(draft.args.length-1)}</button>}
    </div>
    <label>{word('formulas')}<input dir="ltr" required name="expression" type="text" spellCheck={false} maxLength={180} value={draft.expr}
      onChange={e=>set({...draft,expr:e.target.value})}/></label>
    <small dir="ltr">+ &nbsp; − &nbsp; * &nbsp; / &nbsp; ( ) &nbsp; MIN(A,B) &nbsp; MAX(A,B) &nbsp; ABS(A) &nbsp; ROUND(A/B, 2)</small>
    {!run?<small className="ym-warning" role="alert">{t('Перевірте змінні та вираз','Проверьте переменные и выражение',
      'Check the variables and expression','בדקו את המשתנים ואת הביטוי')}</small>:<div className="yw-preview-calc" data-formula-preview>
      <Calculator size={17}/><bdi>{sample?.title??word('empty')}</bdi><strong dir="ltr">{sample?num(run(sample)!,4)+' '+draft.unit:'—'}</strong>
    </div>}
    <small>{t('Якщо значення немає або дільник нульовий, результат порожній.','Пустое значение или деление на ноль оставляют результат пустым.',
      'Missing values and division by zero leave the result blank.','ערך חסר או חלוקה באפס משאירים את התוצאה ריקה.')}</small>
    <div className="ym-row">
      <button className="ym-btn ym-primary" type="submit" disabled={!run||!name||taken}><Check size={16}/>{word('save')}</button>
      <button className="ym-btn" type="button" onClick={()=>set(undefined)}>{word('cancel')}</button>
    </div>
  </form>
}
