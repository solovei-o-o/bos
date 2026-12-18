'use client'

import {useEffect, useState} from 'react'
import {ui} from '../i18n/interface'
import {Check, ChevronDown} from 'lucide-react'
import {api, jsonBody} from '../api'
import {trafficReviewPath, type SpendChangePage, type SpendChange, type SpendState} from '../../lib/traffic-reports'
import {financeSourceName} from '../../lib/traffic-report-view'
import {EventTime, formatMoney} from './report-format'

const fields = [
  ['amountMinor','Витрати'], ['day','Дата'], ['agent','Агент'], ['project','Група'], ['source','Джерело'], ['label','Позначка'],
] as const

function display(item:SpendState, key:keyof SpendState) {
  return key==='amountMinor' ? formatMoney(item.amountMinor) : item[key] || '—'
}

function ChangeRow({item,busy,mark}:{item:SpendChange;busy:boolean;mark:()=>void}) {
  const {before,after}=item
  return <li>
    <div className="spend-change-author">
      <strong>{item.actorName}</strong>
      <span>{financeSourceName(after.project, after.source)}</span>
      <EventTime value={item.occurredAt}/>
    </div>
    <dl>
      {fields.map(([key,label])=>{
        const changed=before[key]!==after[key]
        if (!changed && key!=='amountMinor' && key!=='day' && key!=='agent') return null
        return <div key={key}><dt>{ui(label)}</dt><dd>
          {changed && <><del>{display(before,key)}</del><span aria-label={ui('Змінено на')} role="img"> → </span></>}
          <strong>{display(after,key)}</strong>
        </dd></div>
      })}
    </dl>
    {item.seen?<span className="spend-seen"><Check size={15} aria-hidden="true"/>{ui('Переглянуто')}</span>:
      <button type="button" disabled={busy} onClick={mark} data-atr="seen-spend">{ui('Позначити переглянутим')}</button>}
  </li>
}

export function DailySpendChanges({unread,refresh}:{unread:number;refresh:()=>void}) {
  const [open,setOpen]=useState(false)
  const [filter,setFilter]=useState<'all'|'unread'>('all')
  const [pages,setPages]=useState<number[]>([])
  const [version,reload]=useState(0)
  const [saved,setSaved]=useState<{key:string;page:SpendChangePage}>()
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const before=pages.at(-1)
  const path=trafficReviewPath+'?daily='+filter+(before?'&before='+before:'')
  const key=[path,version,unread].join(':')
  const page=saved?.key===key?saved.page:null
  useEffect(()=>{
    if(!open)return
    const controller=new AbortController()
    void api<SpendChangePage>(path,{signal:controller.signal}).then(page=>{
      if(!controller.signal.aborted){setSaved({key,page});setError('')}
    }).catch(e=>{if(!controller.signal.aborted)setError((e as Error).message)})
    return ()=>controller.abort()
  },[open,key,path])

  async function mark(changeId:string) {
    setBusy(true);setError('')
    try {
      await api(trafficReviewPath,{method:'POST',...jsonBody({action:'seenSpend',changeId})})
      setSaved(current=>current&&{...current,page:{...current.page,items:current.page.items
        .map(item=>item.id===changeId?{...item,seen:true}:item).filter(item=>filter!=='unread'||!item.seen)}})
      refresh()
    } catch(e) {setError((e as Error).message)}
    finally {setBusy(false)}
  }
  return <section className="atr-panel daily-changes" aria-label={ui('Зміни щоденних витрат')}>
    <header><h3>{ui('Зміни щоденних витрат')}</h3>
      <div className="atr-actions">
        <span role="status">{ui('Непереглянуті')} · {unread}</span>
        <button type="button" disabled={busy} aria-expanded={open} onClick={()=>{
          if(!open){setPages([]);setFilter(unread?'unread':'all');setSaved(undefined);setError('')}
          setOpen(!open)
        }}>{ui(open?'Згорнути':'Переглянути зміни')} <ChevronDown size={16} aria-hidden="true"/></button>
      </div>
    </header>
    {open&&<>
      <p className="traffic-hint">{ui('Зміни за всі дати. Позначка про перегляд діє лише для вас.')}</p>
      <div className="atr-actions">
        {(['unread','all'] as const).map(mode=><button type="button" key={mode} aria-pressed={filter===mode}
          disabled={busy} onClick={()=>{setFilter(mode);setPages([])}}>{ui(mode==='unread'?'Непереглянуті':'Усі зміни')}</button>)}
      </div>
      {error?<p role="alert" className="traffic-error">{error} <button type="button" onClick={()=>{setError('');reload(n=>n+1)}}>{ui('Повторити')}</button></p>:
        !page?<p role="status">{ui('Завантаження…')}</p>:
        !page.items.length?<p role="status">{ui(filter==='unread'?'Усі зміни на сторінці переглянуто.':'Збережених змін ще немає.')}</p>:
        <ul>{page.items.map(item=><ChangeRow key={item.id} item={item} busy={busy} mark={()=>void mark(item.id)}/>)}</ul>}
      <div className="atr-actions">
        {!!before&&<button type="button" disabled={busy} onClick={()=>setPages(old=>old.slice(0,-1))}>{ui('Новіші зміни')}</button>}
        {!!page?.nextBefore&&<button type="button" disabled={busy}
          onClick={()=>setPages(old=>[...old,page.nextBefore!])}>{ui('Попередні зміни')}</button>}
      </div>
    </>}
  </section>
}
