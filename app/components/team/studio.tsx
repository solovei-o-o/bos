'use client'
import Image from 'next/image'
import {useRef,useState} from 'react'
import {ChevronDown,Copy,Files,Layers,LoaderCircle,Monitor,Plus,Save,SlidersHorizontal,Smartphone,Sparkles,WandSparkles,X} from 'lucide-react'
import {assistantPath} from '../../lib/assistant'
import {currentLocale} from '../i18n/core'
import {ui} from '../i18n/interface'
import type {StudioDetail,StudioIndex} from '../../server/team/studio'
import type {GarageVariant} from '../../lib/garage-campaigns'
import {previewSize,previewFor,projectFor,sourceTitle} from '../../lib/funnel-templates'
import {changeSet,isVariant,studioLabels,suggestedTemplate,template,type Design,type Market} from '../../lib/studio'
import {openLink,Pagination,readError,send,stamp,State,uid,useDraftGuard,useLoad} from './tools'
import {useFeedback} from './feedback'
import {useThreadDraft} from './messenger-state'
import {showMe} from './orbit-actions'
import {Editor,Review} from './studio-editor'
import {StudioPreview} from './studio-preview'
import './studio.css'

const path=assistantPath+'?operation=studio'
type Row=StudioIndex['rows'][number]
const url=(row:Pick<Row,'id'|'business'>)=>'/crm?view=studio&project='+row.business+'&draft='+row.id
type Select={id:string;rev?:number}
const examples=[
  'Спрости до трьох полів і додай зручний час дзвінка',
  'Зроби темний чат, кнопка «Request a call»',
  'Додай покроковий квіз, тип послуги й коментар',
]
type Props={index:StudioIndex;d?:StudioDetail;switchTo:(choice?:Select)=>void;accept:(row:StudioDetail)=>void;onSaved:()=>void}
function Bench({index,d,switchTo,accept,onSaved}:Props){
  const params=new URLSearchParams(location.search)
  const {cue,notify}=useFeedback()
  const brief=useThreadDraft('studio-brief')
  const preselect=params.get('template'),requested=params.get('project')
  const [business,market]=useState<Market>(()=>d?.business??index.projects.find(k=>k===requested)??index.projects[0])
  const [chosen,choose]=useState<GarageVariant>(()=>d?.source??(isVariant(preselect)&&projectFor(preselect)===business&&index.sources.includes(preselect)?
    preselect:suggestedTemplate(business,brief.text,index.sources)))
  const [page,selectPage]=useState('')
  const [editing,edit]=useState(false)
  const [pending,update]=useState<{revision?:number;design:Design}>()
  const conflict=!!pending&&pending.revision!==d?.revision
  const next=pending?.design
  const change=(design?:Design)=>update(design?{revision:pending?.revision??d?.revision,design}:undefined)
  const [mobile,phone]=useState(true)
  const [busy,wait]=useState(false),[issue,warn]=useState('')
  const token=useRef<{key:string;nonce:string}|undefined>(undefined)
  const lock=useRef(false)
  const [shelf,show]=useState(index.rows.length>0&&!brief.text&&!d)
  const seed=d?.spec??template(chosen),spec=next??seed
  const diff=changeSet(seed,spec)
  const dirty=diff.length>0
  const latest=!d||d.latest===d.revision
  const editable=!!d&&latest&&d.stage!=='review'&&!conflict
  const canTest=!!d&&editable&&d.ready&&(d.stage==='draft'||d.stage==='returned')&&!dirty
  useDraftGuard(dirty||busy)
  const l=studioLabels(currentLocale())
  const activePage=index.pages.find(p=>p.id===page&&p.business===business)
  const data=activePage?{id:activePage.id,revision:activePage.revision}:undefined
  async function run(action:string,patch:Record<string,unknown>={}){
    if(lock.current||busy||conflict)return
    const change=action==='build'?{action,brief:brief.text.trim()||sourceTitle(chosen),source:chosen,page:data}:
      {action,id:d?.id,revision:d?.latest,...patch}
    const body=JSON.stringify(change)
    if(!token.current||body!==token.current.key)token.current={key:body,nonce:uid()}
    const nonce=token.current.nonce
    lock.current=true;wait(true);warn('')
    try{
      const row=await send<StudioDetail>(path,{...change,nonce})
      const nothing=action==='revise'&&d?.signature===row.signature
      if(['build','clone','revise'].includes(action)&&!nothing)brief.sent()
      token.current=undefined
      accept(row);onSaved()
      if(nothing){notify(ui('Не розпізнав змін. Вкажи текст у лапках або відкрий редактор.'),'error');return}
      cue('saved')
      requestAnimationFrame(()=>{
        if(!document.querySelector('.ym.ya[data-page=studio]'))return
        showMe('tools',{local:true,section:'studio',result:['test','submit','return','check'].includes(action)?'review':'draft'})
      })
    }catch(e){warn(readError(e))}
    finally{lock.current=false;wait(false)}
  }
  function pick(m:Market){
    market(m);choose(suggestedTemplate(m,brief.text,index.sources));selectPage('')
  }
  const available=index.sources.filter(k=>projectFor(k)===business)
  const pages=index.pages.filter(p=>p.business===business)
  const allowed=(text:string)=>!busy&&text.trim().length<=900
  const clone=()=>run('clone',{brief:brief.text.trim()||sourceTitle(chosen)})
  return <>
    <header className="st-head ym-between ym-wrap">
      <div className="ym-row ym-wrap">
        <button className="ym-btn" type="button" aria-expanded={shelf} onClick={()=>show(!shelf)}>
          <Files size={16}/>{ui('Мої версії')}<ChevronDown size={14}/></button>
        <button type="button" className="ym-link" disabled={busy||dirty} onClick={()=>openLink('/buyer?view=library')}>{ui('Воронки')}</button>
        {d&&<button className="ym-btn" type="button" disabled={busy||dirty} onClick={()=>switchTo()}><Plus size={14}/>{ui('Нова воронка')}</button>}
      </div>
      <span className="st-local">{ui('Лише чернетки')}</span>
    </header>
    {shelf&&<Shelf index={index} d={d} choose={r=>{switchTo({id:r.id});show(false)}} locked={busy||dirty}/>}
    <div className="st-grid">
      <div className="st-rail">
        <form className="ym-card ym-stack st-build" onSubmit={e=>{
          e.preventDefault()
          if(d&&!editable){void clone();return}
          if(d)void run('revise',{brief:brief.text.trim()})
          else void run('build')
        }}>
          {d?<div className="st-origin">
            <div className="ym-between"><b>{business==='adu'?'Group B':'Group A'} · v{d.revision}</b>
              <span>{l[d.stage]}</span></div>
            <h2 dir="auto">{d.title}</h2><small>{ui(sourceTitle(chosen))}</small>
            <details><summary>{ui('Завдання для цієї версії')}</summary><p dir="auto">{d.brief}</p></details>
          </div>:<>
            <div className="ym-between ym-wrap"><h2 className="ym-row"><Layers size={16}/>{ui('Зразок')}</h2>
              <div className="st-switch" role="group" aria-label={ui('Проєкт')}>
                {index.projects.map(k=><button type="button" key={k} disabled={busy}
                  onClick={()=>pick(k)} aria-pressed={k===business}>{k==='garage'?'Group A':'Group B'}</button>)}
              </div>
            </div>
            <div className="st-picks">
              {available.map(k=><button type="button" disabled={busy} key={k} aria-pressed={k===chosen} title={ui(sourceTitle(k))}
                aria-label={ui(sourceTitle(k))} data-reference={k} onClick={()=>choose(k)}><Image unoptimized {...previewSize(k)} src={previewFor(k)} alt=""/></button>)}
            </div>
            <label><select value={chosen} disabled={busy} aria-label={ui('Зразок сторінки')}
              onChange={e=>{if(isVariant(e.target.value))choose(e.target.value)}}>
              {available.map(k=><option key={k} value={k}>{ui(sourceTitle(k))}</option>)}
            </select></label>
            {pages.length>0&&<label><span>{ui('Текст із сайту')}</span><select value={page} disabled={busy} onChange={e=>selectPage(e.target.value)}>
              <option value="">{ui('Залишити текст зразка')}</option>
              {pages.map(p=><option key={p.id} value={p.id}>{p.slug} · v{p.revision}</option>)}
            </select></label>}
          </>}
          <label className="st-message">
            <span className="ym-row"><Sparkles size={16}/>{ui(d?'Що змінити?':'Яку воронку зібрати?')}</span>
            <textarea name="brief" data-studio-brief rows={4} dir="auto" value={brief.text} disabled={busy||dirty} maxLength={900}
              placeholder={ui('Наприклад, коротка форма без пошти, кнопка «Request a visit»')} onChange={e=>brief.set(e.target.value)}/>
          </label>
          {!brief.text&&!dirty&&<div className="st-chips">
            {examples.map(line=><button type="button" key={line} disabled={busy} onClick={()=>brief.set(ui(line))}>{ui(line)}</button>)}
          </div>}
          <button className="ym-btn ym-primary" data-build type="submit"
            disabled={dirty||!allowed(brief.text)||!!d&&(!latest||editable&&(!brief.text.trim()||!d.ready))}>
            {busy?<LoaderCircle size={16}/>:!d||editable?<WandSparkles size={16}/>:<Copy size={16}/>}
            {ui(busy?'Обробляю…':!d?'Розробити':editable?'Застосувати зміни':'Зробити копію')}
          </button>
          {d&&<div className="ym-between ym-wrap">
            {editable&&<button type="button" className="ym-link" aria-expanded={editing} disabled={busy||!d.ready} onClick={()=>edit(!editing)}>
              <SlidersHorizontal size={15}/>{ui(editing?'Згорнути редактор':'Редагувати вручну')}</button>}
            {editable&&<button type="button" className="ym-link" disabled={dirty||busy} onClick={()=>void clone()}>
              <Copy size={14}/>{ui('Зробити копію')}</button>}
          </div>}
        </form>
        {(issue||conflict)&&<div className="ym-warning ym-stack" role="alert"><p>{ui(conflict?'Версія змінилася. Скопіюй свої правки й онови редактор.':issue)}</p>
          <button type="button" className="ym-link" onClick={()=>{if(!dirty||window.confirm(ui('Залишилися незбережені зміни. Вийти без збереження?')))switchTo(d?{id:d.id}:undefined)}}>{ui('Оновити')}</button></div>}
        {editing&&(editable||conflict)&&<form className="st-manual ym-card ym-stack" onSubmit={e=>{e.preventDefault();void run('edit',{design:spec})}}>
          <Editor spec={spec} project={business} change={change} disabled={busy||conflict}/>
          <div className="st-buttons ym-row ym-wrap">
            <button type="submit" className="ym-btn ym-primary" disabled={!dirty||busy||conflict}><Save size={15}/>{ui('Зберегти')} · {diff.length}</button>
            <button type="button" className="ym-btn" disabled={busy} onClick={()=>{edit(false);change(undefined)}}><X size={14}/>{ui('Скасувати')}</button>
          </div>
        </form>}
        {d&&<Review d={d} owner={index.owner} locked={busy||dirty||conflict} run={run}
          view={rev=>switchTo({id:d.id,rev:rev===d.latest?undefined:rev})}/>}
      </div>
      <div className="st-output" data-phone={mobile}>
        <div className="ym-between ym-wrap st-devices">
          <h3>{ui(!d?'Перегляд зразка':dirty?'Незбережені зміни':'Перегляд версії')}</h3>
          <div className="st-switch">
            <button aria-label={ui('Телефон')} type="button" aria-pressed={mobile} onClick={()=>phone(true)}><Smartphone size={16}/></button>
            <button aria-label={ui('Комп’ютер')} type="button" aria-pressed={!mobile} onClick={()=>phone(false)}><Monitor size={16}/></button>
          </div>
        </div>
        <StudioPreview spec={spec} market={business} cid={d?.cid??'ym-preview-000000000000'}
          key={[chosen,d?.signature,d?.stage,dirty,spec.format,spec.fields.join('/')].join(':')} busy={busy} tested={!!d&&!dirty&&['tested','review','checked'].includes(d.stage)}
          onTest={canTest?()=>void run('test',{cid:d.cid}):undefined}/>
      </div>
    </div>
  </>
}
function Shelf({index,d,choose,locked}:{index:StudioIndex;d?:StudioDetail;choose:(r:Row)=>void;locked:boolean}){
  const [page,turn]=useState(1)
  const query=useLoad<StudioIndex>(page>1?path+'&page='+page:null)
  const data=page>1?query.data:index,l=studioLabels(currentLocale())
  if(!data)return <State query={query}/>
  return <div className="ym-card st-list">
    {!data.rows.length&&<p>{ui('Тут з’являться створені воронки.')}</p>}
    {data.rows.map(r=><button type="button" disabled={locked} key={r.id} aria-pressed={r.id===d?.id} onClick={()=>choose(r)}>
      <span>{r.business==='adu'?'Group B':'Group A'} · v{r.revision}</span><b dir="auto">{r.title}</b>
      <span data-stage={r.stage}>{l[r.stage]}</span><small>{stamp(r.at)}</small>
    </button>)}
    {(page>1||data.more)&&<Pagination page={page} more={data.more} onPage={turn}/>}
  </div>
}
export default function Studio(){
  const index=useLoad<StudioIndex>(path,20000)
  const [choice,select]=useState<Select|undefined>(()=>{
    const id=new URLSearchParams(location.search).get('draft')
    return id?{id}:undefined
  })
  const [recent,remember]=useState<StudioDetail>()
  const doc=useLoad<StudioDetail>(choice?path+'&id='+encodeURIComponent(choice.id)+(choice.rev?'&revision='+choice.rev:''):null,20000)
  const [epoch,restart]=useState(0)
  const selected=doc.error&&!doc.data?undefined:!choice?.rev&&recent&&choice?.id===recent.id&&(!doc.data||doc.data.revision<recent.revision)?recent:doc.data
  function set(choice?:Select,row?:StudioDetail){
    select(choice);remember(row);restart(n=>n+1)
    const current=row??index.data?.rows.find(r=>r.id===choice?.id)
    const href=current?url(current):choice?'/crm?view=studio&draft='+encodeURIComponent(choice.id):'/crm?view=studio'
    history.replaceState(history.state,'',href)
    window.dispatchEvent(new Event('ym:section'))
  }
  if(!index.data)return <><State query={index}/><button className="ym-btn" onClick={()=>openLink('/crm')}>{ui('Мій день')}</button></>
  if(choice&&!selected)return <><State query={doc}/>{doc.error&&<button className="ym-btn" onClick={()=>set()}>{ui('Нова воронка')}</button>}</>
  return <div className="ym-studio ym-stack">
    <Bench key={epoch+':'+(selected?.id??'new')} index={index.data} d={selected}
      switchTo={s=>{set(s);doc.retry()}} accept={row=>set({id:row.id},row)} onSaved={()=>{index.retry();doc.retry()}}/>
  </div>
}
