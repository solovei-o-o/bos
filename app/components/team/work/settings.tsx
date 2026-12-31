'use client'
import {useState,type FormEvent} from 'react'
import {Archive,ArrowDownNarrowWide,ArrowUpNarrowWide,Check,ChevronDown,Copy,Eye,EyeOff,House,Pencil,Pin,Plus,RotateCcw,Save} from 'lucide-react'
import {currentLocale} from '../../i18n/core'
import {words} from '../../../lib/journey'
import {departments} from '../../../lib/team'
import {custom,fieldTypes,sizes,type Field,type SavedView,type Settings} from '../../../lib/work-views'
import {Modal,uid} from '../tools'
import type {Controller,Workspace} from './state'
import {choices,columns,fieldTitle,grouping,word} from './terms'
import {FormulaPanel} from './formula'
import {Filters,Options,Stepper,swap} from './rules'

export const sections=['filters','groups','sort','columns','style','formulas','fields'] as const
export type Section=typeof sections[number]
const text=()=>words(currentLocale())
export function Saved({ctrl:c}:{ctrl:Controller}){
  const {view,action,library,dirty}=c
  const [menu,set]=useState<'save'|'copy'|'views'|null>(null)
  const t=text()
  if(!library)return null
  const close=()=>set(null)
  const write=!view||view.mine||library.full&&view.visibility!=='private'
  const active=library.views.filter(v=>!v.archived)
  return <>
    <div className="yw-saved">
      <button type="button" data-views className="ym-btn" onClick={()=>set('views')} aria-label={word('views')}>
        <bdi>{view?.name??word('views')}</bdi>{dirty&&<i/>}<ChevronDown size={14}/></button>
      <button className="ym-icon" type="button" data-view-save aria-label={write?word('save'):word('copy')} title={write?word('save'):word('copy')} onClick={()=>set(write?'save':'copy')}>
        {write?<Save size={15}/>:<Copy size={15}/>}</button>
      {dirty&&<button type="button" className="ym-icon" aria-label={word('reset')} title={word('reset')} onClick={c.reset}><RotateCcw size={14}/></button>}
    </div>
    {menu==='views'&&<Modal title={word('views')} busy={action.busy} onClose={close}>
      <div className="yw-form">
        <div className="ym-row ym-wrap">
          <button className="ym-btn ym-primary" type="button" onClick={()=>set('copy')}><Plus size={16}/>
            {t('Нове подання','Новое представление','New view','תצוגה חדשה')}</button>
          <button type="button" className="ym-btn" onClick={()=>{c.choose('');close()}}>{t('Базове подання','Базовый вид','Default view','תצוגת בסיס')}</button>
        </div>
        {active.map(item=><div className="yw-view" data-selected={view?.id===item.id} key={item.id}>
          <button type="button" onClick={()=>{c.choose(item.id);close()}}>
            <bdi>{item.name}</bdi><small>{word(item.visibility)} · {word(item.options.layout)}</small></button>
          <button type="button" className="ym-icon" disabled={action.busy} aria-label={t('Прикріпити','Закрепить','Pin','הצמדה')+' · '+item.name}
            aria-pressed={library.selection.pinned.includes(item.id)} title={t('Швидкий доступ','Быстрый доступ','Quick access','גישה מהירה')}
            onClick={()=>void c.pin(item.id)}><Pin size={15}/></button>
          <button type="button" className="ym-icon" disabled={action.busy} aria-pressed={item.id===library.selection.view}
            aria-label={t('Відкривати першим','Открывать первым','Open by default','פתיחה כברירת מחדל')+' · '+item.name}
            title={t('Стартове подання','Начальный вид','Default view','ברירת מחדל')} onClick={()=>void c.pin(item.id,true)}><House size={15}/></button>
          {item.mine&&<button type="button" className="ym-icon" aria-label={word('archive')+' · '+item.name} title={word('archive')}
            onClick={()=>void c.edit({action:'archive',id:item.id,revision:item.revision,archived:true}).then(ok=>{if(ok&&view?.id===item.id)c.choose('',true)})}><Archive size={15}/></button>}
        </div>)}
        {library.views.some(v=>v.archived)&&<details><summary>{t('Архів','Архив','Archive','ארכיון')}</summary>
          {library.views.filter(v=>v.archived).map(v=><div className="yw-view" key={v.id}><bdi>{v.name}</bdi>
            <button type="button" className="ym-link" onClick={()=>void c.edit({action:'archive',id:v.id,revision:v.revision,archived:false})}>{word('restore')}</button>
          </div>)}</details>}
        {action.feedback}
      </div>
    </Modal>}
    {(menu==='save'||menu==='copy')&&<SaveView c={c} source={view} close={close} duplicate={menu==='copy'}/>}
  </>
}
function SaveView({c,source,close,duplicate}:{c:Controller;source:SavedView|null;close:()=>void;duplicate:boolean}){
  const [name,rename]=useState(duplicate?'':source?.name??'')
  const [access,limit]=useState(duplicate?'private':source?.visibility??'private')
  const [home,open]=useState(!source||duplicate||source?.id===c.library?.selection.view)
  const t=text(),roles=c.library?.full?['private','workspace',...departments]:['private',c.library!.department]
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(name.trim())void c.save(name.trim(),access,duplicate,home).then(ok=>{if(ok)close()})
  }
  return <Modal title={t('Зберегти подання','Сохранить представление','Save view','שמירת תצוגה')} busy={c.action.busy} onClose={close}>
    <form className="ym-form yw-form" data-save-view onSubmit={submit}>
      <label>{word('name')}<input required maxLength={72} autoFocus name="name" value={name} onChange={e=>rename(e.target.value)} placeholder={word(c.cfg.layout)}/></label>
      <label>{word('visible')}<select name="visibility" disabled={!!source&&!duplicate&&!source.mine} value={access} onChange={e=>limit(e.target.value)}>
        {roles.map(r=><option value={r} key={r}>{word(r)}</option>)}</select></label>
      {access!=='private'&&<small>{t('Колеги побачать ці налаштування та лише доступні їм задачі.','Коллеги увидят настройки и только доступные им задачи.',
        'Colleagues see these settings and only tasks they can access.','עמיתים יראו את ההגדרות ורק משימות שיש להם גישה אליהן.')}</small>}
      <label className="yw-check"><input type="checkbox" checked={home} onChange={e=>open(e.target.checked)}/>
        {t('Відкривати першим на моїх пристроях','Открывать первым на моих устройствах','Default on my devices','ברירת המחדל במכשירים שלי')}</label>
      <div className="ym-row ym-wrap"><button type="submit" className="ym-btn ym-primary" disabled={c.action.busy||!name.trim()}><Save size={15}/>{word('save')}</button>
        {source&&!duplicate&&<button type="button" className="ym-btn" disabled={c.action.busy||!name.trim()}
          onClick={()=>void c.save(name.trim(),'private',true,false).then(ok=>{if(ok)close()})}><Copy size={15}/>{word('copy')}</button>}</div>
      {c.action.feedback}
    </form>
  </Modal>
}
export function Pins({c}:{c:Controller}){
  const links=c.library?.selection.pinned.flatMap(id=>c.library?.views.find(x=>x.id===id)??[])??[]
  if(!links.length||links.length===1&&links[0].id===c.view?.id)return null
  return <div className="yw-pins"><Pin size={13}/>{links.map(v=><button key={v.id} type="button" aria-pressed={v.id===c.view?.id} onClick={()=>c.choose(v.id)}><bdi>{v.name}</bdi></button>)}</div>
}
function GroupOptions({w}:{w:Workspace}){
  const {controls:{cfg,change},t,fields}=w,keys=grouping(fields)
  const options=choices(cfg.group,w.plan,fields,w.rows)
  const [palette,pick]=useState('')
  const key=cfg.group+'/'+(options.find(([id])=>id===palette)?.[0]??options[0]?.[0]??'')
  return <>
    <div className="ym-pair">
      <label>{word('groups')}<select value={cfg.group} onChange={e=>change({group:e.target.value,lane:e.target.value===cfg.lane?'none':cfg.lane,folded:[]})}>
        <Options list={keys} fields={fields}/></select></label>
      <label>{t('Підгрупа','Подгруппа','Subgroup','תת קבוצה')}<select value={cfg.lane} onChange={e=>change({lane:e.target.value,folded:[]})}>
        <Options list={keys.filter(k=>k==='none'||k!==cfg.group)} fields={fields}/></select></label>
    </div>
    {options.length>0&&<div className="ym-pair">
      <label>{t('Група','Группа','Group','קבוצה')}<select value={key.slice(cfg.group.length+1)} onChange={e=>pick(e.target.value)}>
        {options.map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
      <label>{t('Колір','Цвет','Color','צבע')}<input type="color" value={cfg.colors[key]??'#9584fa'} onChange={e=>change({colors:{...cfg.colors,[key]:e.target.value}})}/></label>
    </div>}
    <label className="yw-check"><input type="checkbox" checked={cfg.showEmpty} onChange={e=>change({showEmpty:e.target.checked})}/>
      {t('Показувати порожні групи','Показывать пустые группы','Show empty groups','הצגת קבוצות ריקות')}</label>
    <label>{t('Ліміт активних задач на колонку · 0 без ліміту','Лимит открытых задач в колонке · 0 без лимита','Column work limit · 0 for unlimited','מגבלת משימות בעמודה · 0 ללא הגבלה')}
      <input type="number" min={0} max={1000} value={cfg.wip} onChange={e=>change({wip:Math.max(0,Math.min(1000,Math.floor(Number(e.target.value))))})}/></label>
  </>
}
function SortEditor({w}:{w:Workspace}){
  const {controls:{cfg:{sort},change},fields,t}=w
  const keys=columns(fields),unused=keys.filter(k=>!sort.some(s=>s.key===k))
  return <>
    {sort.map(({key,desc},i)=><div key={key} className="yw-option">
      <select aria-label={word('sort')+' '+(i+1)} value={key} onChange={e=>change({sort:sort.map(v=>v.key===key?{...v,key:e.target.value}:v)})}>
        <Options fields={fields} list={[key,...unused]}/></select>
      <button className="ym-btn" type="button" aria-label={t('Напрям сортування','Направление сортировки','Sort direction','כיוון מיון')}
        onClick={()=>change({sort:sort.map(v=>v.key===key?{...v,desc:!desc}:v)})}>
        {desc?<ArrowDownNarrowWide size={16}/>:<ArrowUpNarrowWide size={16}/>}{desc?'Z → A':'A → Z'}</button>
      <Stepper name={fieldTitle(key,fields)} index={i} length={sort.length} move={n=>change({sort:swap(sort,i,n)})} remove={()=>change({sort:sort.filter(v=>v.key!==key)})}/>
    </div>)}
    {sort.length<5&&!!unused.length&&<button className="ym-btn" type="button" onClick={()=>change({sort:[...sort,{key:unused[0],desc:false}]})}>
      <Plus size={14}/>{word('sort')}</button>}
  </>
}
function ColumnEditor({w}:{w:Workspace}){
  const [key,drag]=useState(''),[search,find]=useState('')
  const {controls:{cfg:{columns:visible,rollup},change},fields,t}=w
  const options=columns(fields)
  const all=[...visible.filter(k=>options.includes(k)),...options.filter(k=>!visible.includes(k))]
  return <>
    <input type="search" placeholder={t('Пошук поля','Поиск поля','Find field','חיפוש שדה')} value={search} onChange={e=>find(e.target.value)}/>
    <div className="yw-fields">
      {all.filter(k=>fieldTitle(k,fields).toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(k=>{
        const i=visible.indexOf(k),on=i!==-1,name=fieldTitle(k,fields)
        return <div className="yw-option" key={k} draggable={on} onDragStart={e=>{drag(k);e.dataTransfer.setData('text/plain',k)}}
          onDragOver={e=>{if(key&&on)e.preventDefault()}} onDragEnd={()=>drag('')} onDrop={e=>{
            if(key&&on){e.preventDefault();change({columns:swap(visible,visible.indexOf(key),i)})}drag('')
          }}>
          <button type="button" aria-pressed={on} disabled={k==='title'} onClick={()=>change({columns:on?visible.filter(name=>name!==k):[...visible,k]})}>
            {on?<Eye size={15}/>:<EyeOff size={15}/>} <bdi>{name}</bdi></button>
          {on&&<Stepper index={i} name={name} length={visible.length} move={n=>change({columns:swap(visible,i,n)})}/>}
        </div>
      })}
    </div>
    <label>{t('Підсумки числових колонок','Итоги числовых столбцов','Column totals','סיכומי עמודות')}<select value={rollup} onChange={e=>change({rollup:e.target.value as Settings['rollup']})}>
      <Options fields={fields} list={['sum','mean','min','max']}/><option value="none">—</option></select></label>
    <button type="button" className="ym-link" onClick={()=>change({widths:{}})}>{t('Скинути ширину','Сбросить ширину','Reset widths','איפוס רוחב')}</button>
  </>
}

function FieldEditor({w}:{w:Workspace}){
  const {controls:c,t}=w
  const [field,edit]=useState<Field|null>(null),[choices,options]=useState('')
  const open=(f?:Field)=>{
    edit(f??{id:uid(),revision:0,name:'',kind:'text',unit:'',choices:[],archived:false})
    options(f?.choices.join(', ')??'')
  }
  if(!c.library?.full)return null
  const push=async(f:Field)=>{
    if(await c.edit({action:'field',...f})){
      edit(null)
      if(f.revision===0)c.change({columns:[...c.cfg.columns.slice(0,63),custom(f.id)]})
    }
  }
  if(field){
    const list=choices.split(',').map(s=>s.trim()).filter(Boolean)
    const valid=field.kind==='choice'?list.length>0&&list.length<=36&&list.every(x=>x.length<=40)&&new Set(list.map(x=>x.toLowerCase())).size===list.length&&field.choices.every(v=>list.includes(v)):
      field.kind!=='money'||/^[A-Z]{3,5}$/.test(field.unit)
    return <form className="yw-form ym-form" onSubmit={e=>{e.preventDefault();if(valid)void push({...field,choices:field.kind==='choice'?list:[]})}}>
      <label>{word('name')}<input name="fieldName" value={field.name} maxLength={45} autoFocus required onChange={e=>edit({...field,name:e.target.value})}/></label>
      <label>{t('Тип поля','Тип поля','Field type','סוג שדה')}<select name="fieldType" value={field.kind} disabled={!!field.revision}
        onChange={e=>edit({...field,kind:e.target.value as Field['kind'],unit:e.target.value==='money'?'USD':''})}>
        <Options list={fieldTypes} fields={w.fields}/></select></label>
      {field.kind==='choice'&&<label>{t('Варіанти через кому','Варианты через запятую','Choices, separated by commas','אפשרויות מופרדות בפסיקים')}
        <textarea name="choices" rows={3} required value={choices} onChange={e=>options(e.target.value)}/>
        {field.revision>0&&<small>{t('Старі значення потрібно залишити.','Старые значения нужно сохранить.','Keep the existing choices.','יש להשאיר את האפשרויות הקיימות.')}</small>}
      </label>}
      {['money','number'].includes(field.kind)&&<label>{t('Одиниця або валюта','Единица или валюта','Unit or currency','יחידה או מטבע')}
        <input maxLength={field.kind==='money'?5:12} value={field.unit} disabled={!!field.revision&&field.kind==='money'}
          onChange={e=>edit({...field,unit:field.kind==='money'?e.target.value.toUpperCase():e.target.value})}/></label>}
      <div className="ym-row ym-wrap">
        <button type="submit" className="ym-btn ym-primary" disabled={c.action.busy||!valid||!field.name.trim()}>{word('save')}</button>
        <button type="button" className="ym-btn" onClick={()=>edit(null)}>{word('cancel')}</button>
      </div>
    </form>
  }
  return <>
    <small>{t('Поля спільні для компанії. Значення видно лише тим, кому доступна задача.','Поля общие для компании. Значения видят только те, у кого есть доступ к задаче.',
      'Field definitions are shared. Only people with task access see the values.','הגדרות השדות משותפות. הערכים מוצגים רק למי שיש לו גישה למשימה.')}</small>
    <button type="button" data-field-new className="ym-btn" onClick={()=>open()}><Plus size={16}/>{t('Додати поле','Добавить поле','Add field','הוספת שדה')}</button>
    {c.library.fields.map(f=><div key={f.id} className="yw-view">
      <button type="button" onClick={()=>open(f)}><bdi>{f.name}</bdi><small>{word(f.kind)} {f.unit}</small></button>
      {!f.archived&&<button type="button" className="ym-icon" aria-label={word('edit')} onClick={()=>open(f)}><Pencil size={14}/></button>}
      <button type="button" className="ym-link" onClick={()=>void push({...f,archived:!f.archived})}>{word(f.archived?'restore':'archive')}</button>
    </div>)}
  </>
}
export function SettingsPanel({w,initial,close}:{w:Workspace;initial:Section;close:()=>void}){
  const {controls:{cfg,change,action,library},t}=w
  const [section,switchTo]=useState<Section>(initial)
  return <Modal title={t('Налаштувати подання','Настроить представление','Customize view','התאמת תצוגה')} onClose={close} busy={action.busy}>
    <nav className="yw-settings-nav">{sections.filter(s=>s!=='fields'||library?.full).map(s=>
      <button type="button" aria-pressed={section===s} key={s} onClick={()=>switchTo(s)} data-setting={s}>{word(s)}</button>)}</nav>
    <div className="yw-form" data-setting-panel={section}>
      {section==='filters'&&<>
        <div className="ym-row ym-wrap">
          <select value={cfg.logic} aria-label={word('filters')} onChange={e=>change({logic:e.target.value as Settings['logic']})}>
            <option value="all">{t('Усі умови','Все условия','All conditions','כל התנאים')}</option>
            <option value="any">{t('Будь-яка умова','Любое условие','Any condition','תנאי כלשהו')}</option>
          </select>
          <button type="button" className="ym-link" onClick={()=>change({rules:[],hideDone:false})}>{word('reset')}</button>
        </div>
        <Filters work={w} rules={cfg.rules} change={rules=>change({rules})}/>
        <label className="yw-check"><input type="checkbox" checked={cfg.hideDone} onChange={e=>change({hideDone:e.target.checked})}/>
          {t('Приховати завершені','Скрыть выполненные','Hide completed','הסתרת משימות שהושלמו')}</label>
      </>}
      {section==='groups'&&<GroupOptions w={w}/>}
      {section==='sort'&&<SortEditor w={w}/>}
      {section==='columns'&&<ColumnEditor w={w}/>}
      {section==='formulas'&&<FormulaPanel w={w}/>}
      {section==='fields'&&<FieldEditor w={w}/>}
      {section==='style'&&<>
        <label>{t('Щільність','Плотность','Density','צפיפות')}<select value={cfg.density} onChange={e=>change({density:e.target.value as Settings['density']})}>
          <Options fields={w.fields} list={sizes}/></select></label>
        <label className="yw-check"><input type="checkbox" checked={cfg.wrap} onChange={e=>change({wrap:e.target.checked})}/>
          {t('Переносити довгий текст','Переносить длинный текст','Wrap text','גלישת טקסט')}</label>
        <label>{t('Початок тижня','Начало недели','Week starts on','היום הראשון בשבוע')}
          <select value={cfg.weekStart} onChange={e=>change({weekStart:e.target.value==='0'?0:1})}>
            <option value="0">{t('Неділя','Воскресенье','Sunday','ראשון')}</option><option value="1">{t('Понеділок','Понедельник','Monday','שני')}</option>
          </select></label>
        <label>{t('Доступні години в робочий день','Доступные часы в рабочий день','Available hours per weekday','שעות זמינות ביום עבודה')}
          <input type="number" min={0.25} max={24} step={0.25} value={cfg.capacity} onChange={e=>change({capacity:Math.min(24,Math.max(.25,Number(e.target.value)))})}/></label>
      </>}
      {action.feedback}
      {section!=='fields'&&<button type="button" className="ym-btn ym-primary" onClick={close}><Check size={16}/>
        {t('Показати','Показать','Show','הצגה')} · {w.rows.length}</button>}
    </div>
  </Modal>
}
