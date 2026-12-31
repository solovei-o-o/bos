import {useDraftField} from '../../../useDraftField'
import {keywordMatch} from '../../../../lib/discovery'
import type {ReactNode} from 'react'
import {ChevronRight,LoaderCircle,Search,X} from 'lucide-react'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'

export function Heading({children}:{children:ReactNode}){
  return <h2 className="wd-heading">{children}</h2>
}
export function SearchBox({value,change,label,focus=false}:{value:string;change:(text:string)=>void;label:string;focus?:boolean}){
  const w=words(useI18n().locale)
  const input=useDraftField<HTMLInputElement>(value)
  return <div className="wd-find"><Search aria-hidden/>
    <input type="search" autoFocus={focus} autoComplete="off" maxLength={96} ref={input}
      placeholder={label} aria-label={label} onChange={e=>change(e.target.value)}/>
    {!!value&&<button aria-label={w('Очистити','Очистить','Clear','ניקוי')} onClick={e=>{
      change('');e.currentTarget.parentElement?.querySelector('input')?.focus()
    }}><X/></button>}
  </div>
}
export function Filter<T extends string>({items,current,onChange}:{items:[T,string][];current:T;onChange:(id:T)=>void}){
  return <div className="wd-filter">{items.map(([id,text])=><button type="button" key={id}
    data-option={id} aria-pressed={id===current} onClick={()=>onChange(id)}>{text}</button>)}</div>
}
export function Row({title,icon,details,badge,click,live=false,id}:{title:string;icon:ReactNode;details?:string;badge?:string;click:()=>void;live?:boolean;id:string}){
  return <button type="button" className="wd-row" data-item={id} onClick={click}>
    <span className="wd-symbol">{icon}</span>
    <span className="wd-line"><b><bdi>{title}</bdi></b>{details&&<small>{details}</small>}</span>
    {badge&&<span className="wd-status" data-on={live||undefined}>{badge}</span>}
    <ChevronRight className="wd-chevron" aria-hidden/>
  </button>
}
export function matches(text:string,query:string){
  return keywordMatch(text,query)
}
export function Empty({clear}:{clear?:()=>void}){
  const w=words(useI18n().locale)
  return <p className="wd-empty" role="status">{w('Нічого не знайдено','Ничего не найдено','No results','אין תוצאות')}
    {clear&&<button className="wd-button" onClick={clear}>{w('Скинути фільтри','Сбросить фильтры','Clear filters','ניקוי מסננים')}</button>}</p>
}
export function Waiting({retry}:{retry?:(()=>void)|false}){
  const w=words(useI18n().locale)
  return retry?<p className="wd-empty" role="alert">{w('Не вдалося отримати дані','Не удалось получить данные','Could not load data','טעינת הנתונים נכשלה')}
    <button className="wd-button" onClick={retry}>{w('Повторити','Повторить','Retry','ניסיון חוזר')}</button></p>:
    <div className="wd-empty" role="status"><LoaderCircle className="cw-spin"/>{w('Завантажую…','Загружаю…','Loading…','טוען…')}</div>
}
