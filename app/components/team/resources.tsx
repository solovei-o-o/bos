'use client'
import Playbook from './playbook'
import {useState} from 'react'
import {ArrowUpRight} from 'lucide-react'
import type {Page} from '../../lib/team-navigation'
import type {Workflow as WorkflowId,Shortcut} from '../../analytics/model'
import type {readPreferences,readUsabilitySummary} from '../../analytics/service'
import {ui} from '../i18n/interface'
import {api,jsonBody} from '../api'
import {dateText,refresh as refreshApp,State,useAction,useDraftGuard,useLoad} from './tools'

type Preferences=Awaited<ReturnType<typeof readPreferences>>
type Summary=Awaited<ReturnType<typeof readUsabilitySummary>>
const personal='/api/usability/me'
const routes={planning:'plan',goals:'core-goals',handoffs:'core-handoffs'} as const

function ProcessSettings({value,pages}:{value:Preferences;pages:Page[]}){
  const action=useAction()
  const [shortcut,choose]=useState<Shortcut>(value.shortcut)
  const [enabled,toggle]=useState(value.state==='on')
  const destination=(id:WorkflowId)=>pages.find(p=>p.id===routes[id])
  const recommended=value.recommended&&destination(value.recommended)
  const dirty=enabled!==(value.state==='on')||shortcut!==value.shortcut
  useDraftGuard(dirty)
  function update(reset=false){
    if((reset||(!enabled&&value.state==='on'))&&!window.confirm(ui('Видалити мою історію процесів?')))return
    void action.run(()=>api(personal,{method:'PUT',...jsonBody({shortcut,consent:enabled,reset})}),
      reset?ui('Історію очищено.'):ui('Налаштування збережено.'))
  }
  return <form className="ym-card ym-form" onSubmit={e=>{e.preventDefault();update()}}>
    <h2>{ui('Мої налаштування процесів')}</h2>
    <label>{ui('Швидкий перехід')}
      <select value={shortcut} disabled={action.busy} onChange={e=>choose(e.target.value as Shortcut)}>
        <option value="automatic">{ui('Автоматично')}</option>
        {(Object.keys(routes) as WorkflowId[]).map(key=>{
          const page=destination(key)
          return page?<option key={key} value={key}>{ui(page.name)}</option>:null
        })}
        <option value="hidden">{ui('Приховати')}</option>
        {shortcut!=='hidden'&&shortcut!=='automatic'&&!destination(shortcut)&&<option disabled value={shortcut}>{ui('Недоступно')}</option>}
      </select>
    </label>
    {recommended&&<a className="ym-link" href={recommended.href}>{ui(recommended.name)} <ArrowUpRight size={16}/></a>}
    {value.tip&&destination(value.tip.workflow)&&<p className="ym-muted">{ui(value.tip.action)}</p>}
    <label className="ym-checkbox">
      <input type="checkbox" disabled={action.busy} checked={enabled} onChange={e=>toggle(e.target.checked)} aria-describedby="ya-privacy"/>
      {ui('Дозволяю облік результатів збереження')}
    </label>
    <p className="ym-muted" id="ya-privacy">{ui('Протягом {0} днів зберігаємо дату, псевдонім, процес і кількість успішних та невдалих спроб. Власник бачить зведення для груп від 5 людей. Вимкнення стирає ваші лічильники.',value.days)}</p>
    <div className="ym-row">
      <button className="ym-btn ym-primary" disabled={action.busy||!dirty}>{ui('Зберегти')}</button>
      <button type="button" className="ym-btn" disabled={action.busy||dirty||value.state!=='on'} onClick={()=>update(true)}>{ui('Очистити мою історію')}</button>
    </div>
    {action.feedback}
  </form>
}

function ProcessSummary(){
  const query=useLoad<Summary>('/api/usability/summary'),summary=query.data
  return <section className="ym-card ym-stack">
    <div className="ym-between"><h2>{ui('Зведення команди')}</h2>
      <button type="button" className="ym-link" onClick={query.retry}>{ui('Оновити')}</button></div>
    <State query={query}/>
    {summary&&<>
      <small>{dateText(summary.from)} – {dateText(summary.to)} · UTC</small>
      {summary.tasks&&<p>{ui('Завершено завдань · {0} з {1}',summary.tasks.done,summary.tasks.total)}</p>}
      {!summary.workflows.length&&<p className="ym-muted">{ui('Зведення з’явиться після добровільної участі щонайменше {0} людей в одному процесі.',summary.minimumGroup)}</p>}
      {summary.workflows.map(row=><article key={row.workflow}>
        <h3>{ui({planning:'Завдання',goals:'Цілі',handoffs:'Передача доручень'}[row.workflow])} · {row.completionPercent??'—'}%</h3>
        <p>{ui('Збережено · {0} із {1} спроб',row.saved,row.attempts)}</p>
        <small>{ui('Помилки полів · {0}   Конфлікти · {1}   Збої · {2}',row.invalid,row.conflict,row.unavailable)}</small>
        {row.next&&<p>{ui(row.next)}</p>}
        {row.experiment&&<p className="ym-muted">{ui(row.experiment.question)}</p>}
      </article>)}
      <small>{ui('Кожна спроба збереження рахується окремо.')}</small>
    </>}
  </section>
}

import {useI18n} from '../i18n'
import {words} from '../../lib/journey'
import {BookOpen,ScrollText,ShieldCheck,PenLine,Check,Building2} from 'lucide-react'

const documentFields=['principles','charter','policies'] as const
type Company={company:string;owner:boolean;at:string;revision:number}&Record<typeof documentFields[number],string>
function CompanyDocuments({source,refresh}:{source:Company;refresh:()=>void}){
  const {locale}=useI18n()
  const tr=words(locale)
  const fields={
    principles:tr('Принципи','Принципы','Principles','עקרונות'),
    charter:tr('Хартія','Хартия','Charter','אמנה'),
    policies:tr('Політики','Политики','Policies','מדיניות')}
  const [selected,select]=useState<typeof documentFields[number]>('principles')
  const [draft,edit]=useState<Company>()
  const action=useAction(()=>{refresh();refreshApp()})
  const modified=!!draft&&(['company',...documentFields] as const).some(key=>draft[key]!==source[key])
  useDraftGuard(modified)
  const icons=[BookOpen,ScrollText,ShieldCheck]
  const value=draft??source
  const changed=!!draft&&draft.revision!==source.revision
  function cancel(){
    if(!modified||confirm(tr('Скасувати зміни?','Отменить изменения?','Discard changes?','לבטל את השינויים?')))edit(undefined)
  }
  async function update(){
    if(!modified||changed||!draft?.company.trim())return
    const saved=await action.run(()=>api('/api/bos/company',{method:'POST',...jsonBody(draft)}),tr('Документи оновлено.','Документы обновлены.','Documents saved.','המסמכים נשמרו.'))
    if(saved)edit(undefined)
  }
  return <section className="ym-card ym-stack bos-company" aria-labelledby="bos-name">
    <div className="ym-row" style={{justifyContent:'space-between',flexWrap:'wrap'}}>
      <div style={{minWidth:0}}>
        <div className="ym-row"><Building2 size={18}/><h2 id="bos-name" style={{overflowWrap:'anywhere',margin:0}}>{source.company}</h2></div>
        <p className="ym-muted" style={{marginBlock:'6px 0'}}>{tr('Версія','Версия','Version','גרסה')} {source.revision} · {new Date(source.at).toLocaleDateString(locale)}</p>
      </div>
      {source.owner&&!draft&&<button type="button" className="ym-btn" onClick={()=>{edit(source);action.clear()}} data-bos="edit"><PenLine size={16}/>{tr('Редагувати','Изменить','Edit','עריכה')}</button>}
    </div>
    {draft&&<label className="ym-form">{tr('Компанія','Компания','Company','חברה')}
      <input maxLength={100} value={draft.company} onChange={e=>edit({...draft,company:e.target.value})} disabled={action.busy}/></label>}
    <div className="ym-row" style={{flexWrap:'wrap'}}>
      {documentFields.map((k,i)=>{const Icon=icons[i]
        return <button key={k} type="button" data-bos={k} className={'ym-btn'+(k===selected?' ym-primary':'')} aria-pressed={k===selected} onClick={()=>select(k)}><Icon size={16}/>{fields[k]}{draft&&draft[k]!==source[k]?' •':''}</button>})}
    </div>
    {draft?<div className="ym-form">
      <label>{fields[selected]}<textarea key={selected} rows={9} dir="auto" maxLength={8000} value={draft[selected]} autoComplete="off"
        onChange={e=>edit({...draft,[selected]:e.target.value})} disabled={action.busy} style={{minHeight:'11rem',lineHeight:1.6,resize:'vertical'}}/></label>
      {changed&&<p role="alert" className="ym-warning">{tr('Версія змінилася. Скопіюй власні зміни перед закриттям.','Версия изменилась. Скопируй текст перед закрытием.','New version available. Copy your changes before closing.','גרסה חדשה זמינה. יש להעתיק את השינויים לפני הסגירה.')}</p>}
      <div className="ym-row" style={{flexWrap:'wrap'}}>
        <button className="ym-btn ym-primary" data-bos="save" onClick={()=>void update()} disabled={!modified||changed||action.busy||draft.company.trim().length<2}><Check size={16}/>{tr('Зберегти','Сохранить','Save','שמירה')}</button>
        <button className="ym-btn" onClick={cancel} disabled={action.busy}>{tr('Скасувати','Отмена','Cancel','ביטול')}</button>
      </div>
    </div>:value[selected]?<article dir="auto" data-bos="document" style={{maxWidth:'76ch',whiteSpace:'pre-wrap',overflowWrap:'anywhere',lineHeight:1.7}}>{value[selected]}</article>:
      <p className="ym-muted">{tr('Власник ще не додав цей документ.','Владелец ещё не добавил этот документ.','The owner has not added this document yet.','המסמך טרם נוסף על ידי הבעלים.')}</p>}
    {action.feedback}
  </section>
}
export default function Resources({pages,owner}:{pages:Page[];owner:boolean}){
  const query=useLoad<Preferences>(personal)
  const company=useLoad<Company>('/api/bos/company',30000)
  return <div className="ym-stack">
    <Playbook/>
    <State query={company}/>
    {company.data&&<CompanyDocuments source={company.data} refresh={company.retry}/>}
    <State query={query}/>
    <div className="ya-resource-grid">
      {query.data&&<ProcessSettings key={query.data.state+query.data.shortcut} value={query.data} pages={pages}/>}
      {owner&&query.data?.owner&&<ProcessSummary/>}
    </div>
  </div>
}
