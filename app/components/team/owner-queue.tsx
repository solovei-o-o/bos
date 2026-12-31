'use client'
import {useState,type FormEvent} from 'react'
import {MessageCirclePlus,RefreshCw,Settings2} from 'lucide-react'
import {assistantPath,assistantChat} from '../../lib/assistant'
import {manualQueueHint,pausedQueue,requestLabels,type OwnerInstruction,type OwnerSettings} from '../../lib/owner-request'
import {api,jsonBody} from '../api'
import {ownerReviewPath} from '../dot/request'
import {ui} from '../i18n/interface'
import {useAstra} from './companion'
import {State,clockText,dateText,openLink,send,useAction,useDraftGuard,useLoad} from './tools'

const config=assistantPath+'?operation=configure'
const notices={
  dot_settings_changed:'Налаштування вже змінилися на іншому пристрої. Скопіюйте потрібний текст і завантажте поточну версію.',
  dot_cancel_changed:'Доручення вже змінилося. Оновіть список.',
}
function explain(err:unknown):never{
  const code=(err as {code?:string})?.code
  if(code==='dot_settings_changed'||code==='dot_cancel_changed')throw new Error(notices[code])
  throw err
}

function Preferences({current}:{current:OwnerSettings}){
  const action=useAction()
  const {query:{data}}=useAstra()
  const [edited,edit]=useState<OwnerSettings>()
  const initial=current.configured?current:{...current,name:data?.pilot.name??'Astra'}
  const value=edited??initial
  const stale=current.revision!==value.revision
  const set=(change:Partial<OwnerSettings>)=>{edit({...value,...change});action.clear()}
  useDraftGuard(!!edited)
  async function save(e:FormEvent){
    e.preventDefault()
    if(!edited||action.busy||stale)return
    const {name,language,enabled,instructions,revision}=edited
    await action.run(async()=>{
      await api(config,{method:'PUT',...jsonBody({name,language,enabled,instructions,revision})}).catch(explain)
      edit(undefined)
    },'Налаштування асистента збережено')
  }
  return <details className="ym-card oq-settings">
    <summary className="ym-row"><Settings2 size={17}/>{ui('Черга та інструкції')}</summary>
    <form data-owner-settings onSubmit={save} className="ym-stack">
      <fieldset className="ym-stack" disabled={action.busy}>
        <div className="oq-pair">
          <label>{ui('Ім’я для доручень')}<input name="name" dir="auto" value={value.name} maxLength={80} required
            onChange={e=>set({name:e.target.value})}/></label>
          <label>{ui('Мова відповідей')}<select name="language" value={value.language}
            onChange={e=>set({language:e.target.value as OwnerSettings['language']})}>
            <option value="uk">Українська</option><option value="en">English</option>
            <option value="ru">Русский</option><option value="he">עברית</option>
          </select></label>
        </div>
        <label>{ui('Інструкції для доручень')}<textarea dir="auto" name="instructions" value={value.instructions}
          rows={7} maxLength={6000} required onChange={e=>set({instructions:e.target.value})}/></label>
        <label className="ym-checkbox"><input name="enabled" type="checkbox" checked={value.enabled}
          onChange={e=>set({enabled:e.target.checked})}/>{ui('Приймати нові доручення')}</label>
        {stale?<p role="alert" className="ym-warning">{ui(notices.dot_settings_changed)}</p>:action.feedback}
        <div className="ym-row ym-wrap">
          <button className="ym-btn ym-primary" disabled={stale||!edited||!value.name.trim()||!value.instructions.trim()}>{ui('Зберегти')}</button>
          {edited&&<button type="button" className="ym-btn" onClick={()=>{edit(undefined);action.clear()}}>
            {ui(stale?'Завантажити поточну версію':'Скасувати')}</button>}
        </div>
      </fieldset>
    </form>
  </details>
}

function Request({row}:{row:OwnerInstruction}){
  const action=useAction()
  const decision=row.result&&ownerReviewPath(row.result)
  const withdraw=()=>action.run(()=>send(assistantPath+'?operation=withdraw',{id:row.id}).catch(explain),'Доручення відкликано')
  return <details className="oq-row" data-owner-item={row.id}>
    <summary>
      <span><strong dir="auto">{row.title}</strong><small><time dateTime={row.createdAt}>{dateText(row.createdAt,true)} · {clockText(row.createdAt)}</time></small></span>
      <b data-request-state={row.status}>{ui(requestLabels[row.status])}</b>
    </summary>
    <div className="ym-stack">
      {row.prompt&&<p data-instruction-text dir="auto">{row.prompt}</p>}
      {row.prompt&&row.prompt.length<=4000&&row.status==='queued'&&
        <button type="button" className="ym-btn" data-owner-draft
          title={ui('Текст відкриється у приватному вікні Mac для перевірки. Стан черги залишиться без змін.')}>{ui('Відкрити чернетку в CORE')}</button>}
      {row.result&&<p dir="auto" className="oq-result">{row.result}</p>}
      {row.failureReason&&<p dir="auto" className="ym-warning">{row.failureReason}</p>}
      {decision&&<button className="ym-btn" type="button" onClick={()=>openLink(decision)}>{ui('Переглянути')}</button>}
      {row.status==='queued'&&<button type="button" disabled={action.busy} className="ym-btn" onClick={withdraw}>
        {ui('Відкликати доручення')}</button>}
      {action.feedback}
    </div>
  </details>
}

export function OwnerQueue(){
  const [status,select]=useState('')
  const settings=useLoad<OwnerSettings>(config,30000)
  const list=useLoad<{requests:OwnerInstruction[]}>(assistantPath+'?operation=delegated&limit=100'+(status?'&status='+status:''),15000)
  const rows=list.data?.requests
  return <section className="ym-stack" data-owner-queue>
    <State query={settings}/>
    {settings.data&&<>
      <div className="ym-card ym-between ym-wrap oq-intro">
        <p>{ui(settings.data.enabled?manualQueueHint:pausedQueue)}</p>
        <button className="ym-btn ym-primary" type="button" disabled={!settings.data.enabled||!!settings.error}
          data-new-instruction onClick={()=>openLink(assistantChat+'&focus=delegate')}>
          <MessageCirclePlus size={17}/>{ui('Створити у чаті')}</button>
      </div>
      <Preferences current={settings.data}/>
    </>}
    <div className="ym-card ym-stack">
      <header className="ym-between ym-wrap">
        <h2>{ui('Історія доручень')}</h2>
        <div className="ym-row">
          <select aria-label={ui('Статус')} value={status} onChange={e=>select(e.target.value)}>
            <option value="">{ui('Усі доручення')}</option>
            {Object.entries(requestLabels).map(([key,label])=><option value={key} key={key}>{ui(label)}</option>)}
          </select>
          <button type="button" aria-label={ui('Оновити')} className="ym-icon" onClick={()=>{list.retry();settings.retry()}}><RefreshCw size={16}/></button>
        </div>
      </header>
      <State query={list}/>
      {rows?.length===0&&<p>{ui('Доручень поки немає')}</p>}
      {rows?.map(row=><Request key={row.id} row={row}/>)}
      {rows?.length===100&&<small>{ui('Показано останні 100 доручень')}</small>}
    </div>
  </section>
}
