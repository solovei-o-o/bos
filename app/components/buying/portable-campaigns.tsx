'use client'

import {useEffect,useRef,useState,type FormEvent} from 'react'
import {ArrowUpRight,Check,ChevronRight,Code2,Link2,Pause,Play,Plus,RefreshCw} from 'lucide-react'
import {api,jsonBody} from '../api'
import {garageCampaignPath} from '../../lib/garage-campaigns'
import {useI18n} from '../i18n'
import {ui} from '../i18n/interface'
import {words} from '../../lib/journey'
import {State,useLoad,useAction,useDraftGuard} from '../team/tools'
import {useBuyerChannel,useBuyerIsOwner,useBuyerPath} from './buyer-access'
import {CampaignLink} from './garage-campaigns'
import './portable-campaigns.css'

type Link={id:string;variant?:string;name:string;target:string;sourceId:string;revision:number;archivedAt:string|null}
type Source={id:string;name:string;project:string;accepting:boolean}
type Catalog={campaigns:Link[];sources:Source[]}
type Query=ReturnType<typeof useLoad<Catalog>>

export function PortableCampaigns({sourceIds,filtered=false}:{sourceIds:string[];filtered?:boolean}){
  const path=useBuyerPath(garageCampaignPath)
  const query=useLoad<Catalog>(path,30000)
  return <section className="buyer-panel bp-campaigns" data-bos="links">
    <State query={query}/>
    {query.data&&<ManageLinks key={path} path={path} data={query.data} query={query} sourceIds={filtered?sourceIds:undefined}/>}
  </section>
}

function ManageLinks({path,data,query,sourceIds}:{path:string;data:Catalog;query:Query;sourceIds?:string[]}){
  const channel=useBuyerChannel()
  const tr=words(useI18n().locale)
  const owner=useBuyerIsOwner()
  const sources=data.sources.filter(s=>!sourceIds||sourceIds.includes(s.id))
  const campaigns=data.campaigns.filter(c=>!sourceIds||sourceIds.includes(c.sourceId))
  const params=new URLSearchParams(window.location.search)
  const [selected,setSelected]=useState(()=>params.get('editCampaign')||'')
  const [show,setShow]=useState(()=>params.get('createCampaign')==='1'||!campaigns.length)
  const [name,setName]=useState(''),[target,setTarget]=useState(''),[pick,choose]=useState('')
  const source=sources.find(s=>s.id===pick)??sources[0]
  const draft=!!(name||target)
  const action=useAction()
  const request=useRef({key:'',id:''})
  const heading=useRef<HTMLHeadingElement>(null)
  const first=useRef<HTMLInputElement>(null)
  const destination=useRef<HTMLDivElement>(null)
  useDraftGuard(draft)
  useEffect(()=>{
    if(selected)destination.current?.scrollIntoView({block:'nearest',behavior:'instant'})
    else if(params.get('createCampaign')==='1'&&show)heading.current?.scrollIntoView({block:'nearest'})
  },[selected,show,campaigns.length])
  const toggle=(open:boolean)=>{
    const url=new URL(window.location.href)
    url.searchParams.delete('editCampaign')
    if(open)url.searchParams.set('createCampaign','1')
    else url.searchParams.delete('createCampaign')
    history.replaceState(history.state,'',url)
    setShow(open);setSelected('')
    if(open)requestAnimationFrame(()=>first.current?.focus())
  }
  const toggleArchived=async(c:Link)=>{
    const archived=!c.archivedAt
    if(archived&&!window.confirm(tr('Призупинити приймання візитів і заявок за цим посиланням? Рекламу на майданчику потрібно зупинити окремо.','Приостановить приём событий? Рекламу на площадке останови отдельно.','Pause intake for this link? Pause the ad separately in the ad network.','להשהות קליטת אירועים? יש להשהות את המודעה בנפרד.')))return
    if(await action.run(()=>call({id:c.id,archived,revision:c.revision},'PATCH'),archived?
        tr('Приймання призупинено','Приём приостановлен','Intake paused','הקליטה הושהתה'):
        tr('Посилання знову активне','Ссылка активна','Link resumed','הקישור הופעל'))){
      setSelected(c.id)
    }
  }
  const call=async(body:object,method:string)=>{
    try{return await api<Catalog>(path,{method,...jsonBody(body)})}catch(e){
      const {code,status}=e as {code?:string;status?:number}
      const message=code==='invalid_landing'?
        tr('Потрібна публічна адреса HTTPS без cid, фрагмента, контактів і токенів. Дозволені UTM-мітки, lang, ref та variant.',
           'Нужна публичная ссылка HTTPS без cid, фрагмента, контактов и токенов. Допустимы метки UTM, lang, ref и variant.',
           'Use a public HTTPS address without cid, fragments, personal details or tokens. UTM tags, lang, ref and variant are allowed.',
           'נדרשת כתובת HTTPS ציבורית ללא מזהה, פרטים אישיים או מפתחות. אפשר לכלול תגיות UTM, lang, ref ו-variant.'):
        code==='bad_campaign'?tr('Перевір назву й джерело.','Проверь название и источник.','Check campaign name and source.','יש לבדוק שם ומקור.'):
        code==='domain_unavailable'?tr('Домен недоступний.','Домен недоступен.','Domain unavailable.','הדומיין אינו זמין.'):
        status===409?tr('Дані змінилися. Перевір стан посилання.','Данные изменились. Проверь ссылку.','Data changed. Review the link before retrying.','הנתונים השתנו. יש לבדוק את הקישור.'):
        status===403?tr('Немає доступу до цього джерела.','Нет доступа к источнику.','Source access required.','נדרשת גישה למקור.'):
        tr('Не вдалося зберегти. Спробуй ще раз.','Не удалось сохранить. Повтори попытку.','Save failed. Try again.','השמירה נכשלה. יש לנסות שוב.')
      throw Object.assign(new Error(message),{status})
    }
  }
  const add=async(event:FormEvent)=>{
    event.preventDefault()
    if(!source||action.busy||!name.trim()||!target.trim())return
    const values={name:name.trim(),target:target.trim(),sourceId:source.id}
    const key=JSON.stringify(values)
    if(request.current.key!==key)request.current={key,id:crypto.randomUUID()}
    let created=''
    const ok=await action.run(async()=>{
      const next=await call({...values,requestId:request.current.id},'POST')
      created=next.campaigns.find(c=>!campaigns.some(old=>old.id===c.id)&&c.name===values.name&&c.sourceId===values.sourceId)?.id??''
    },tr('Посилання створено','Ссылка создана','Link created','הקישור נוצר'))
    if(ok){
      request.current={key:'',id:''}
      setName('');setTarget('');toggle(false);setSelected(created)
    }
  }
  const tracking=(id:string)=>{
    const url=new URLSearchParams(window.location.search)
    url.set('view','traffic');url.set('campaignId',id)
    url.delete('createCampaign');url.delete('editCampaign')
    return '/buyer?'+url
  }
  return <>
    <header className="buyer-panel-heading bp-header">
      <h2 ref={heading}><Link2 size={19}/>{tr('Посилання кампаній','Ссылки кампаний','Campaign links','קישורי קמפיינים')}</h2>
      {sources.length>0&&<a className="buyer-text-action" href={'/crm?view=studio'+(channel?'&channel='+channel.id:'&personal=1')}>bOS Studio <ArrowUpRight size={14}/></a>}
      {sources.length>0&&!show&&<button type="button" className="buyer-utility buyer-primary-action" data-bos="new-link" onClick={()=>{action.clear();toggle(true)}}><Plus size={15}/>{ui('Create campaign')}</button>}
    </header>
    {sources.length>0&&show&&<form onSubmit={add} className="bp-create">
      <label>{tr('Назва кампанії','Название кампании','Campaign name','שם הקמפיין')}
        <input ref={first} name="campaignName" value={name} maxLength={110} required disabled={action.busy} onChange={e=>setName(e.target.value)} dir="auto" placeholder={channel?.name||'Campaign'}/>
      </label>
      <label>{tr('Джерело в CRM','Источник в CRM','CRM source','מקור במערכת')}
        <select name="source" value={source.id} onChange={e=>choose(e.target.value)} disabled={action.busy}>{sources.map(s=><option key={s.id} value={s.id}>{s.project} · {s.name}</option>)}</select>
      </label>
      <label className="bp-wide">{tr('Опублікований лендинг','Опубликованный лендинг','Published landing page','דף נחיתה פעיל')}
        <input name="target" type="url" inputMode="url" required placeholder="https://example.com/offer?utm_medium=paid" autoComplete="off" autoCapitalize="off" spellCheck={false}
          value={target} disabled={action.busy} maxLength={1536} dir="ltr" onChange={e=>setTarget(e.target.value)}/>
      </label>
      <p className="bp-wide">{tr('bOS додасть cid і відсутні мітки UTM. Для обліку візитів та заявок підключи сервер сайту до CRM.',
        'bOS добавит cid и недостающие UTM. Для учёта визитов и заявок подключи сервер сайта к CRM.',
        'bOS adds cid and missing UTM tags. Connect your website backend to CRM to count visits and leads.',
        'bOS יוסיף מזהה ותגי UTM חסרים. כדי לספור ביקורים ופניות, יש לחבר את שרת האתר למערכת.')}</p>
      <div className="bp-wide bp-actions">
        <button className="buyer-utility buyer-primary-action" data-bos="link-save" type="submit" disabled={action.busy||!name.trim()||!target.trim()}><Check size={16}/>{tr('Створити посилання','Создать ссылку','Create link','יצירת קישור')}</button>
        <button type="button" className="buyer-utility" disabled={action.busy} onClick={()=>{setName('');setTarget('');toggle(false);action.clear()}}>{ui('Скасувати')}</button>
      </div>
    </form>}
    {!sources.length&&<p className="buyer-empty">{tr('Немає активних джерел. Перевір фільтри або звернись до адміністратора.','Нет активных источников. Проверь фильтры или обратись к администратору.','No active sources. Check filters or contact an administrator.','אין מקורות פעילים. יש לבדוק את המסננים או לפנות למנהל.')}</p>}
    <div className="bp-notice" aria-live="polite">{action.feedback}</div>
    {campaigns.map(c=>{
      const item=sources.find(s=>c.sourceId===s.id)
      const focused=c.id===selected
      return <div className="bp-campaign" data-selected={focused} data-bos-link={c.id} ref={focused?destination:null} key={c.id}>
        <div><h3 dir="auto">{c.name}</h3><small>{item?.name} · {c.archivedAt?tr('Пауза','Пауза','Paused','הושהה'):c.variant==='studio'?'bOS Studio':item?.accepting?
          tr('Ключ джерела активний','Ключ источника активен','Source key active','מפתח המקור פעיל'):
          tr('Потрібен ключ джерела','Нужен ключ источника','Source key needed','נדרש מפתח מקור')}</small></div>
        <div className="bp-actions">
          <a className="buyer-text-action" href={tracking(c.id)}>{tr('Статистика','Статистика','Report','דוח')}<ArrowUpRight size={14}/></a>
          {c.variant==='studio'?<a className="buyer-text-action" href={'/crm?view=studio'+(channel?'&channel='+channel.id:'&personal=1')}>bOS Studio</a>:
            <button className="buyer-utility" type="button" disabled={action.busy} data-archived={!!c.archivedAt} onClick={()=>void toggleArchived(c)}>{c.archivedAt?<Play size={15}/>:<Pause size={15}/>}{c.archivedAt?tr('Відновити','Возобновить','Resume','הפעלה'):tr('Пауза','Пауза','Pause','השהיה')}</button>}
        </div>
        <div className="bp-url"><input readOnly aria-label="URL" dir="ltr" onFocus={e=>e.target.select()} value={c.target}/><CampaignLink compact url={c.target}/></div>
      </div>
    })}
    <details className="bp-details" open={!!campaigns.some(c=>c.variant!=='studio')&&!campaigns.some(c=>sources.some(s=>s.accepting&&s.id===c.sourceId))}>
      <summary><Code2 size={17}/>{tr('Як передати події з сайту','Как передать события с сайта','Send events from your website','שליחת אירועים מהאתר')}<ChevronRight size={15}/></summary>
      <p>{tr('Передавай cid з адреси оголошення разом із подіями. Ключ джерела зберігай лише на сервері сайту.','Передавай cid из адреса объявления вместе с событиями. Храни ключ источника на сервере сайта.','Send the cid from your ad URL with each event. Keep the source key on the website server.','יש לשלוח את מזהה הקישור עם כל אירוע ולשמור את המפתח רק בשרת.')}</p>
      <code dir="ltr">POST {location.origin}/v1/visits</code>
      <code dir="ltr">POST {location.origin}/v1/leads</code>
      {['localhost','127.0.0.1'].includes(location.hostname)&&<p>{tr('Локальні адреси доступні тільки на цьому комп’ютері. Для реального трафіку потрібен сервер компанії.','Локальные адреса доступны только на этом компьютере. Для трафика нужен сервер компании.','Local endpoints work on this computer only. Use a company server for live traffic.','הכתובות המקומיות זמינות במחשב זה בלבד. לתנועה אמיתית נדרש שרת החברה.')}</p>}
      <div className="bp-actions">
        {owner&&<a href="/admin?tab=integrations" className="buyer-text-action">{tr('Ключі джерел у CRM','Ключи источников в CRM','CRM source keys','מפתחות המקורות')}<ArrowUpRight size={14}/></a>}
        <button type="button" className="buyer-text-action" onClick={query.retry}><RefreshCw size={14}/>{tr('Оновити статус','Обновить статус','Refresh status','רענון')}</button>
      </div>
    </details>
  </>
}
