'use client'
import {ChevronDown,ChevronUp,Plus,X} from 'lucide-react'
import {customId,type Filter} from '../../../lib/work-views'
import type {Workspace} from './state'
import {choices,columns,dateKey,fieldTitle,numeric,word} from './terms'
export function Options({list,fields}:{list:readonly string[];fields:Workspace['fields']}){
  return <>{list.map(k=><option value={k} key={k}>{fieldTitle(k,fields)}</option>)}</>
}
export function swap<T>(list:T[],index:number,to:number){
  if(index<0||to<0||index>=list.length||to>=list.length)return list
  const next=list.slice()
  next.splice(to,0,...next.splice(index,1))
  return next
}
export function Stepper({name,index,length,move,remove}:{name:string;index:number;length:number;move:(n:number)=>void;remove?:()=>void}){
  return <div className="yw-stepper">
    <button type="button" title={word('moveUp')} aria-label={word('moveUp')+' · '+name} disabled={!index} onClick={()=>move(index-1)}><ChevronUp size={14}/></button>
    <button type="button" title={word('moveDown')} aria-label={word('moveDown')+' · '+name} disabled={index===length-1} onClick={()=>move(index+1)}><ChevronDown size={14}/></button>
    {remove&&<button type="button" title={word('remove')} aria-label={word('remove')+' · '+name} onClick={remove}><X size={14}/></button>}
  </div>
}
export function Filters({work:w,rules,change,max=16}:{work:Workspace;rules:Filter[];change:(value:Filter[])=>void;max?:number}){
  const {t,plan,fields,all}=w
  const possible=columns(fields)
  const alter=(i:number,next:Partial<Filter>)=>change(rules.map((r,n)=>n===i?{...r,...next}:r))
  return <div className="yw-form">
    {rules.map((r,i)=>{
      const options=choices(r.key,plan,fields,all)
      const date=dateKey(r.key,fields),isNumber=numeric(r.key,fields)
      const ops:Filter['op'][]=['is','not','missing','filled']
      if(isNumber||date)ops.push('gt','lt','gte','lte')
      if(!isNumber&&!date&&!options.length||r.key==='tags')ops.push('contains')
      if(date)ops.push('today','next7')
      if(r.key==='due')ops.push('overdue')
      if(r.key==='owner')ops.push('mine')
      const withValue=!['missing','filled','today','next7','overdue','mine'].includes(r.op)
      const invalid=!!customId(r.key)&&!possible.includes(r.key)
      return <div className="yw-filter-line" key={i}>
        <select aria-label={t('Поле','Поле','Field','שדה')+' '+(i+1)} value={r.key}
          onChange={e=>{const key=e.target.value,values=choices(key,plan,fields,all)
            alter(i,{key,op:values.length||numeric(key,fields)||dateKey(key,fields)?'is':'contains',value:values[0]?.[0]??''})
          }}>
          {invalid&&<option value={r.key}>{word('archive')}</option>}
          <Options list={possible} fields={fields}/>
        </select>
        <select aria-label={t('Умова','Условие','Condition','תנאי')} value={r.op}
          onChange={e=>alter(i,{op:e.target.value as Filter['op']})}><Options list={ops} fields={fields}/></select>
        {withValue?(options.length&&r.op!=='contains'?<select value={r.value} aria-label={t('Значення','Значение','Value','ערך')}
          onChange={e=>alter(i,{value:e.target.value})}>
          <option value="">{word('empty')}</option>{options.map(([v,label])=><option key={v} value={v}>{label}</option>)}
        </select>:<input value={r.value} maxLength={512} type={date?'date':isNumber?'number':'text'} step="any"
          aria-label={t('Значення','Значение','Value','ערך')} onChange={e=>alter(i,{value:e.target.value})}/>):<span/>}
        <button type="button" className="ym-icon" aria-label={word('remove')} onClick={()=>change(rules.filter((_,n)=>n!==i))}><X size={15}/></button>
      </div>
    })}
    {rules.length<max&&<button className="ym-btn" type="button" onClick={()=>change([...rules,{key:'status',op:'is',value:'active'}])}><Plus size={14}/>
      {t('Додати умову','Добавить условие','Add condition','הוספת תנאי')}</button>}
  </div>
}
