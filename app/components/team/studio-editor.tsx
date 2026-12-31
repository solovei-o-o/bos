'use client'
import Image from 'next/image'
import {ArrowDown,ArrowUp,Check,ChevronDown,History,RotateCcw,ShieldCheck} from 'lucide-react'
import {useState} from 'react'
import {currentLocale} from '../i18n/core'
import {ui} from '../i18n/interface'
import type {StudioDetail} from '../../server/team/studio'
import {asset,photoSize,fields,fixedFields,formats,looks,photosFor,studioLabels,type Design,type Field,type Market} from '../../lib/studio'
import {stamp} from './tools'

type Props={spec:Design;project:Market;change:(design:Design)=>void;disabled:boolean}
export function Editor({spec,project,change,disabled}:Props){
  const labels=studioLabels(currentLocale())
  const edit=(patch:Partial<Design>)=>change({...spec,...patch})
  const move=(k:Field,n:number)=>{
    const draft=[...spec.fields],current=draft.indexOf(k)
    draft.splice(current,1)
    draft.splice(current+n,0,k)
    edit({fields:draft})
  }
  const all=[...spec.fields,...fields.filter(k=>!spec.fields.includes(k)&&(k!=='property'||project==='adu'))]
  return <fieldset disabled={disabled} className="st-editor ym-stack">
    <legend>{ui('Вміст і вигляд')}</legend>
    {(['brand','headline','intro','cta','thanks'] as const).map(key=>{
      const limit={brand:45,headline:95,intro:320,cta:50,thanks:150}[key]
      const shared={name:key,value:spec[key],required:true,maxLength:limit}
      return <label key={key}><span>{labels[key]}</span>
        {key==='intro'||key==='thanks'?<textarea dir="auto" rows={key==='intro'?4:2} {...shared} onChange={e=>edit({[key]:e.target.value})}/>:
          <input dir="auto" {...shared} onChange={e=>edit({[key]:e.target.value})}/>}</label>
    })}
    <label><span>{labels.format}</span>
      <select value={spec.format} onChange={e=>edit({format:e.target.value as Design['format']})}>
        {formats.map(f=><option key={f} value={f}>{labels[f]}</option>)}
      </select>
    </label>
    <div className="st-palette"><span>{labels.look}</span><div className="ym-row ym-wrap">
      {looks.map(k=><button key={k} data-design={k} type="button" aria-pressed={spec.look===k} title={k} aria-label={k}
        onClick={()=>edit({look:k})}>{spec.look===k&&<Check size={16}/>}</button>)}
    </div></div>
    <div className="st-photos"><span>{labels.image}</span><div>
      {photosFor(project).map((k,index)=><button type="button" aria-pressed={spec.image===k}
        key={k} onClick={()=>edit({image:k})} aria-label={labels.image+' '+(index+1)}>
        <Image unoptimized {...photoSize(k)} src={asset(k)} alt="" loading="lazy"/>
      </button>)}
    </div></div>
    <details open className="st-fields">
      <summary>{labels.fields}<ChevronDown size={15}/></summary>
      <p className="ym-muted">{ui('Ім’я, телефон і ZIP потрібні для передачі заявки.')}</p>
      {all.map(k=>{
        const i=spec.fields.indexOf(k),present=i>=0
        return <div key={k} className="ym-between">
          <label className="ym-row">
            <input type="checkbox" checked={present} disabled={fixedFields.includes(k)}
              onChange={e=>edit({fields:e.target.checked?[...spec.fields,k]:spec.fields.filter(x=>x!==k)})}/>
            {labels[k]}
          </label>
          {present&&<div className="ym-row">
            <button type="button" className="ym-icon" disabled={i===0} aria-label={labels[k]+' · '+ui('Вгору')} onClick={()=>move(k,-1)}><ArrowUp size={16}/></button>
            <button type="button" className="ym-icon" disabled={i===spec.fields.length-1} aria-label={labels[k]+' · '+ui('Вниз')} onClick={()=>move(k,1)}><ArrowDown size={16}/></button>
          </div>}
        </div>
      })}
    </details>
  </fieldset>
}
type Run=(action:string,data?:Record<string,unknown>)=>void
const checkLabels={
  version:'Версія зразка',routing:'Поля CRM',attribution:'Атрибуція cid',contact:'Телефон і ZIP',consent:'Згода на зв’язок',isolation:'Тест без надсилання',
}
export function Review({d,owner,locked,run,view}:{d:StudioDetail;owner:boolean;locked:boolean;run:Run;view:(n:number)=>void}){
  const [note,reason]=useState('')
  const l=studioLabels(currentLocale())
  const old=d.revision<d.latest
  const state=d.history[0].stage
  return <div className="st-review ym-stack">
    <div className="ym-between ym-wrap"><h3 className="ym-row"><ShieldCheck size={17}/> CORE</h3>
      <b data-good={d.ready}>{l[d.stage]}</b></div>
    <ul data-studio-review>{Object.entries(d.checks).map(([key,ok])=><li key={key} data-good={ok}>{ok?'✓':'!'} {ui(checkLabels[key as keyof typeof checkLabels])}</li>)}</ul>
    <small dir="ltr">{d.version} · {d.signature}</small>
    {!d.ready&&<p role="alert" className="ym-warning">{ui('Зразок або правила змінилися. Збери нову версію перед перевіркою.')}</p>}
    {d.comment&&<blockquote dir="auto">{d.comment}</blockquote>}
    {old?<div className="ym-row ym-wrap">
      <button className="ym-btn" type="button" disabled={locked} onClick={()=>view(d.latest)}>{ui('До останньої версії')}</button>
      {state!=='review'&&<button className="ym-btn" disabled={locked} type="button" onClick={()=>run('restore',{from:d.revision})}><RotateCcw size={14}/>{ui('Відновити версію')}</button>}
    </div>:<>
      {['draft','returned'].includes(d.stage)&&d.ready&&<p>{ui('Заповни й перевір тестову форму в перегляді. Після цього зможеш передати зміни на розгляд.')}</p>}
      {d.stage==='tested'&&<button type="button" className="ym-btn ym-primary" disabled={locked||!d.ready} onClick={()=>run('submit')} data-submit-review>
        {ui('Передати на розгляд')}</button>}
      {d.stage==='review'&&(owner?<div className="ym-stack">
        <button type="button" className="ym-btn ym-primary" data-check-review disabled={locked||!d.ready} onClick={()=>run('check')}>
          {ui('Підтвердити перевірку')}</button>
        <label><span>{ui('Що допрацювати')}</span>
          <textarea dir="auto" value={note} rows={2} maxLength={480} onChange={e=>reason(e.target.value)}/></label>
        <button type="button" className="ym-btn" disabled={locked||!note.trim()} onClick={()=>run('return',{note:note.trim()})}>{ui('Повернути автору')}</button>
      </div>:<small>{ui('Очікує перевірки власником')}</small>)}
    </>}
    <small>{ui('Перевірка локальна. Публікація вимкнена.')}</small>
    <details className="st-diff">
      <summary>{ui('Зміни від зразка')} · {d.changes.length}</summary>
      {d.changes.map(k=><div className="ym-stack" key={k}><b>{l[k]}</b>
        <del dir="auto">{String(d.seed[k])}</del><span dir="auto">{String(d.spec[k])}</span></div>)}
    </details>
    <details className="st-log">
      <summary><History size={15}/> {ui('Історія версій')} · {d.latest}</summary>
      {d.history.map(row=><button key={row.revision} aria-pressed={row.revision===d.revision} type="button" disabled={locked} onClick={()=>view(row.revision)}>
        <span>v{row.revision} · {l[row.stage]}</span><small>{stamp(row.at)}</small>
      </button>)}
    </details>
  </div>
}
