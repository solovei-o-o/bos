'use client'
import {useEffect,useId,useRef,useState,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {ArrowLeft,ArrowRight,Boxes,BriefcaseBusiness,CalendarDays,ChartCandlestick,Check,ChevronRight,CircleCheck,Download,FileUp,
  Grid2x2,Layers3,LoaderCircle,LockKeyhole,PackagePlus,Plug,Search,Settings2,
  UsersRound,Wallet,Workflow,X,Undo2,ArrowUpRight,ChartNoAxesCombined,CheckCheck} from 'lucide-react'
import {workflowCatalog} from '../../../lib/product-flows.ts'
import {appPackages,forFlow,languages,changes,combine,dependencies,foundations,full,moduleApps,packagePresets,
  pairs,products,resolveSelection,selection,serviceIds,without,
  type Installed,type Product,type Service,type Selection} from '../../../lib/package-catalog.ts'
import {labels,type Text,type Notice} from './labels'
import {readFiles,download} from './files'
const glyph={Workspace:CalendarDays,CRM:BriefcaseBusiness,Tracker:ChartNoAxesCombined,Finance:Wallet,
  Team:UsersRound,Operations:Workflow,Core:Boxes,Trading:ChartCandlestick}
const profiles=packagePresets()
const baseline=resolveSelection(selection())
const all=resolveSelection(full())
type Pane='modules'|'apps'|'connectors'|'review'
const tabs=[['modules',Layers3],['apps',Grid2x2],['connectors',Plug]] as const
const norm=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim()
const matches=(q:string,...words:string[])=>{
  const scope=norm(words.join(' '))
  return norm(q).split(/\s+/).every(t=>scope.includes(t))
}
const total=(s:Installed)=>s.apps.length+s.connectors.length
export function Counts({value,lang}:{value:Installed;lang:string}){
  const {word}=labels(lang)
  return <span className="xpk-counts"><span>{word('apps')} <b>{value.apps.length+foundations.length}</b></span>
    <span>{word('connectors')} <b>{value.connectors.length}</b></span></span>
}
function Mark({id}:{id:Product}){
  const Icon=glyph[id]
  return <span className="xpk-icon" data-family={id}><Icon/></span>
}
function Choice({on,partial=false,children,label,change,disabled=false}:{on:boolean;partial?:boolean;children?:ReactNode;label:string;change:()=>void;disabled?:boolean}){
  return <button type="button" className="xpk-check" role="checkbox" aria-label={label} aria-checked={partial?'mixed':on}
    onClick={change} disabled={disabled}>
    <span className="xpk-box" aria-hidden="true">{disabled?<LockKeyhole/>:partial?<span/>:on&&<Check/>}</span>{children}
  </button>
}
function External({href,children}:{href:string;children:ReactNode}){
  return <a target="_blank" rel="noopener noreferrer" href={href}>{children}<ArrowUpRight/></a>
}
function Breakdown({items,t,heading,tone}:{items:string[];t:Text;heading:string;tone:string}){
  if(!items.length)return null
  return <div className="xpk-break" data-mark={tone}>
    <strong>{heading} <b>{items.length}</b></strong>
    <div>{items.map(id=><span key={id}>{t.name(id)}</span>)}</div>
  </div>
}
type Props={
  lang:string
  mode:'public'|'activation'|'owner'
  flowId?:string
  proposed?:Installed
  invalidLink?:boolean
  link?:(value:Installed)=>ReactNode
  initial?:Installed
  initialPane?:Pane
  linked?:string[]
  close:()=>void
  manage?:(id:string)=>void
  save:(chosen:Installed,pass:string)=>Promise<Notice|void>
  reload?:()=>void
}
export default function Picker({lang,mode,initial,flowId,proposed,invalidLink,link,initialPane='modules',linked=[],close,save,reload,manage}:Props){
  const title=useId(),dialog=useRef<HTMLDialogElement>(null),file=useRef<HTMLInputElement>(null)
  const body=useRef<HTMLDivElement>(null),pass=useRef<HTMLInputElement>(null),pending=useRef(false)
  const owner=mode==='owner'
  const t=labels(lang),{word,index,name,product}=t
  const [before]=useState(initial??(owner?all:baseline))
  const flows=workflowCatalog(languages[index])
  const firstFlow=flows.find(f=>f.id===flowId)
  const [chosenFlow,selectFlow]=useState(firstFlow)
  const preview=mode==='public'?proposed:undefined
  const [value,set]=useState(()=>preview??(firstFlow?combine(before,resolveSelection(forFlow(firstFlow))):before))
  const [pane,tab]=useState<Pane>(firstFlow||preview?'review':initialPane)
  const [back,remember]=useState<Pane>('modules')
  const [term,search]=useState(''),[group,filter]=useState<Product|'all'>('all')
  const [notice,tell]=useState<Notice|undefined>(invalidLink?'invalidLink':undefined),[busy,wait]=useState(false)
  const [incoming,load]=useState<Installed>()
  const diff=changes(before,value),dirty=!!(diff.added.length||diff.removed.length)
  const review=pane==='review',stale=notice==='stale'||notice==='failed'
  const move=(target:Pane,chosen:Product|'all'='all')=>{
    if(target==='review')remember(pane)
    tab(target)
    if(!review&&target!=='review'){search('');filter(chosen)}
    if(!stale)tell(undefined)
  }
  useEffect(()=>{
    const el=dialog.current!,focus=document.activeElement
    el.showModal()
    return ()=>{el.close();if(focus instanceof HTMLElement)focus.focus({preventScroll:true})}
  },[])
  useEffect(()=>{body.current?.scrollTo(0,0)},[pane,group,term,incoming])
  const pick=(next:Installed)=>{
    if(!stale)tell(undefined)
    set(next);selectFlow(undefined)
  }
  const include=(item:Selection)=>pick(combine(value,resolveSelection(item)))
  const remove=(ids:string[])=>pick({...value,apps:without(value.apps,ids)})
  const toggle=(id:string)=>value.apps.includes(id)?remove([id]):include(selection([],[id]))
  function connect(id:string){
    if(linked.includes(id))return tell('disconnect')
    return value.connectors.includes(id)?pick({...value,connectors:value.connectors.filter(c=>c!==id)}):include(selection([],[],[id]))
  }
  function exportFile(item:Selection,label:string){
    try{download(item,label);if(!stale)tell('saved')}catch{tell('failed')}
  }
  const one=(item:Selection,id:string,label=name(id))=><button type="button" className="xpk-file" title={word('file')+' · '+label}
    aria-label={word('file')+' · '+label} data-file={id} onClick={()=>exportFile(item,id)}><Download/></button>
  async function files(list:File[]){
    if(!list.length||pending.current)return
    pending.current=true
    wait(true)
    try{
      const data=await readFiles(list)
      load(data)
      tell(undefined)
    }catch{tell('invalid')}
    finally{wait(false);pending.current=false}
  }
  const applyFile=(replace:boolean)=>{
    if(!incoming)return
    const next=replace?incoming:combine(value,incoming)
    if(linked.some(id=>!next.connectors.includes(id))){tell('disconnect');return}
    const delta=changes(value,next)
    pick(next);load(undefined)
    if(!delta.added.length&&!delta.removed.length)tell('duplicate')
    else move('review')
  }
  async function confirm(){
    if(pending.current||owner&&(!dirty||!review||stale))return
    if(owner&&!pass.current?.reportValidity())return
    pending.current=true
    wait(true)
    const password=pass.current?.value??''
    if(pass.current)pass.current.value=''
    try{
      const result=await save(value,password)
      if(result)tell(result)
    }catch{tell('failed')}
    finally{pending.current=false;wait(false)}
  }
  function card(service:Service){
    const {id,source,license,docs}=service
    const included=value.connectors.includes(id),configured=linked.includes(id)
    return <article className="xpk-card xpk-service" key={id} data-addon={id} data-on={included}>
      <div className="xpk-line">
        <Choice label={service.name} on={included} disabled={configured} change={()=>connect(id)}>
          <span><small>{source?word('oss'):word('pro')}</small><strong dir="ltr">{service.name}</strong></span>
        </Choice>
        {one(selection([],[],[id]),id)}
      </div>
      <div className="xpk-info">
        <External href={docs}>{word('external')}</External>
        {source&&<External href={source}>{license}</External>}
        {owner&&before.connectors.includes(id)&&manage&&<button type="button" className="xpk-manage"
          onClick={()=>manage(id)} disabled={dirty} title={dirty?word('review'):undefined}>
          {configured?<><CircleCheck/>{word('check')}</>:<><Settings2/>{word('manage')}</>}</button>}
      </div>
    </article>
  }
  const matchesApp=(id:string)=>matches(term,id,name(id),...appPackages.find(row=>row[0]===id)??[])
  const modules=products.filter(p=>matches(term,p,product(p))||moduleApps(p).some(matchesApp))
  const available=products.filter(p=>group==='all'||group===p)
    .map(p=>({p,ids:moduleApps(p).filter(id=>matchesApp(id)||matches(term,p,product(p)))})).filter(a=>a.ids.length)
  const services=pairs.filter(p=>matches(term,p.id,p.product,...p.label,...p.metric,p.paid.name,p.open.name,p.open.license??'',word('oss'),word('pro')))
  const nothing=pane==='modules'?!modules.length:pane==='apps'?!available.length:!services.length
  const closeDialog=()=>{if(!pending.current)close()}
  return createPortal(<dialog ref={dialog} className="xpk" aria-labelledby={title} aria-busy={busy}
    dir={lang==='he'?'rtl':'ltr'} lang={lang} data-mode={mode} onCancel={e=>{e.preventDefault()
      if(busy)return
      if(incoming)load(undefined)
      else if(review)move(back)
      else closeDialog()
    }} onKeyDown={e=>{if(e.key!=='Tab')e.stopPropagation()}}>
    <div className="xpk-shell">
      <div className="xpk-heading">
        <div className="xpk-logo"><Boxes/></div>
        <div><small dir="ltr">bOS X</small><h2 id={title}>{word('title')}</h2></div>
        <Counts value={value} lang={lang}/>
        <button type="button" className="xpk-dismiss" onClick={closeDialog} disabled={busy} aria-label={word('exit')}><X/></button>
      </div>
      {!incoming&&!review&&<>
        <div className="xpk-top">
          <div className="xpk-nav">{tabs.map(([k,Icon])=>
            <button type="button" key={k} data-pick={k} aria-pressed={k===pane} onClick={()=>move(k)}>
              <Icon/>{word(k)}<span>{k==='apps'?appPackages.length:k==='modules'?products.length:serviceIds.length}</span></button>)}</div>
          <label className="xpk-search"><Search/><input autoComplete="off" type="search" value={term} onChange={e=>search(e.target.value)}
            aria-label={word('filter')} placeholder={word('filter')}/></label>
        </div>
        {pane==='modules'&&<div className="xpk-presets">
          <span>{word('profile')}</span>
          {Object.entries(profiles).map(([k,p])=>{
            const next=resolveSelection(p),active=next.apps.join()===value.apps.join()
            return <button type="button" key={k} data-preset={k} aria-pressed={active}
              onClick={()=>pick({...next,connectors:value.connectors})}>{word(k as keyof typeof profiles)}</button>
          })}
          <select className="xpk-flow" data-package-flows aria-label={word('workflow')} value="" onChange={event=>{
            const flow=flows.find(f=>f.id===event.target.value)
            if(!flow)return
            include(forFlow(flow));selectFlow(flow);move('review')
          }}>
            <option value="" disabled>{word('workflow')}</option>
            {products.map(product=><optgroup key={product} label={product}>
              {flows.filter(f=>f.product===product).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
            </optgroup>)}
          </select>
        </div>}
        {pane==='apps'&&<div className="xpk-presets">
          <select value={group} aria-label={word('any')} onChange={e=>filter(e.target.value as Product|'all')}>
            <option value="all">{word('any')}</option>
            {products.map(p=><option key={p}>{p}</option>)}
          </select>
          <span>{word('always')} · {foundations.map(name).join(' · ')}</span>
        </div>}
        {pane==='connectors'&&<p className="xpk-desc">{word('info')}</p>}
      </>}
      <div className="xpk-scroll" ref={body}>
        {incoming?<div className="xpk-review">
          <h3>{word('loaded')}</h3>
          <Counts value={incoming} lang={lang}/>
          <p>{word('protected')}</p>
          <Breakdown heading={word('apps')} items={incoming.apps} tone="plus" t={t}/>
          <Breakdown heading={word('connectors')} items={incoming.connectors} tone="plus" t={t}/>
        </div>:review?<div className="xpk-review">
          <h3>{chosenFlow?word('workflowTitle'):word('review')}</h3>
          {chosenFlow&&<div className="xpk-flow-preview" data-package-flow={chosenFlow.id}>
            <Workflow/><span><strong>{chosenFlow.name}</strong>
            <small>{resolveSelection(forFlow(chosenFlow)).apps.map(name).join(' · ')}</small></span>
            {one(forFlow(chosenFlow),'flow-'+chosenFlow.id,chosenFlow.name)}
          </div>}
          <p>{word('rights')} {word('protected')}</p>
          {!!diff.removed.length&&<p className="xpk-warning">{word('retain')}</p>}
          <Breakdown heading={word('removed')} items={diff.removed} t={t} tone="minus"/>
          <Breakdown heading={word('added')} items={diff.added} t={t} tone="plus"/>
          <Breakdown heading={word('keep')} items={[...foundations,...value.apps,...value.connectors].filter(id=>!diff.added.includes(id))} t={t} tone="current"/>
          {!!value.connectors.length&&<p>{word('info')} {word('pending')}</p>}
          {mode==='public'&&<><p>{word('handoff')}</p>{link?.(value)}</>}
        </div>:nothing?<div className="xpk-empty"><Search/><p>{word('empty')}</p>
          <button type="button" onClick={()=>{search('');filter('all')}}>{word('clear')}</button></div>:
        pane==='modules'?<div className="xpk-modules">
          {modules.map(p=>{
            const ids=moduleApps(p),n=ids.filter(id=>value.apps.includes(id)).length,on=n===ids.length,part=n>0&&!on
            return <article key={p} data-module={p} className="xpk-card xpk-bundle" data-on={n>0}>
              <div className="xpk-line">
                <Mark id={p}/>
                <div className="xpk-caption"><strong dir="ltr">{p}</strong><small>{product(p)}</small></div>
                {one(selection([p]),p)}
              </div>
              <div className="xpk-line xpk-bundle-row">
                <Choice on={on} label={p} partial={part} change={()=>on?remove(ids):include(selection([p]))}>
                  <span>{word('entire')}</span></Choice>
                <button type="button" data-inside={p} title={word('list')} onClick={()=>move('apps',p)}>
                  {word('apps')} <bdi>{n} / {ids.length}</bdi><ChevronRight/></button>
              </div>
            </article>
          })}
        </div>:pane==='apps'?available.map(({p,ids})=><div key={p} className="xpk-set">
          <div className="xpk-row-title"><Mark id={p}/><h3>{p}</h3><span>{product(p)}</span></div>
          <div className="xpk-items">{ids.map(id=>{
            const host=dependencies.get(id)
            return <div key={id} className="xpk-card xpk-line xpk-item" data-app={id} data-on={value.apps.includes(id)}>
              <Choice label={name(id)} on={value.apps.includes(id)} change={()=>toggle(id)}>
                <span>{name(id)}{host&&<small>{word('need')} · {name(host)}</small>}</span>
              </Choice>
              {one(selection([],[id]),id)}
            </div>
          })}</div>
        </div>):services.map(pair=><div className="xpk-set" key={pair.id}>
          <div className="xpk-row-title"><Mark id={pair.product}/><h3>{pair.label[index]}</h3><span>{pair.metric[index]}</span></div>
          <div className="xpk-items">{card(pair.paid)}{card(pair.open)}</div>
        </div>)}
      </div>
      {notice&&<div className="xpk-notice" role="status" data-error={!['saved','duplicate'].includes(notice)}>
        {word(notice)}{stale&&reload&&<button type="button" onClick={reload}>{word('reload')}</button>}
      </div>}
      {review&&!incoming&&owner&&<label className="xpk-password">
        <LockKeyhole/>{word('pass')}<input type="password" dir="ltr" autoComplete="current-password" ref={pass}
          maxLength={128} required disabled={busy} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void confirm()}}}/>
      </label>}
      <div className="xpk-controls">
        {incoming?<><button type="button" onClick={()=>{load(undefined);tell(undefined)}}><ArrowLeft/>{word('back')}</button>
          <span className="xpk-spacer"/>
          <button type="button" onClick={()=>applyFile(true)}>{word('replace')}</button>
          <button type="button" className="xpk-primary" disabled={total(incoming)===0} onClick={()=>applyFile(false)}><PackagePlus/>{word('added')}</button></>:
        <>
          {!review&&<><input ref={file} type="file" accept=".json,application/json" hidden multiple
            onChange={e=>{void files(Array.from(e.target.files??[]));e.target.value=''}}/>
            <button type="button" disabled={busy||stale} onClick={()=>file.current?.click()}><FileUp/>{word('load')}</button></>}
          {review&&<button type="button" disabled={busy} onClick={()=>move(back)}><ArrowLeft/>{word('back')}</button>}
          <button type="button" onClick={()=>exportFile(selection([],value.apps,value.connectors),'office')} data-export disabled={busy}>
            <Download/>{word('save')}</button>
          {!review&&dirty&&<button type="button" disabled={busy} onClick={()=>pick(before)}><Undo2/>{word('reset')}</button>}
          <span className="xpk-spacer"/>
          {review?<button type="button" data-confirm className="xpk-primary" disabled={busy||stale||owner&&!dirty} onClick={()=>void confirm()}>
            {busy?<><LoaderCircle/>{word('busy')}</>:<><CheckCheck/>{word(owner?'install':mode==='public'?'plan':'choose')}</>}</button>:
            <button type="button" className="xpk-primary" data-review disabled={busy||owner&&!dirty} onClick={()=>move('review')}>
              {word(owner?'review':'preview')}<ArrowRight/></button>}
        </>}
      </div>
    </div>
  </dialog>,document.body)
}
