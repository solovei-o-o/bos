'use client'
import {registerLanguages} from '../i18n/uk.ts'
import {useCallback,useRef,useState,type FormEvent} from 'react'
import {useLivePanel} from '../use-live-panel'
import {RefreshCw} from 'lucide-react'
import {useI18n} from '../i18n'
import {jsonBody} from '../api'
import {telnyxProviderId} from '../../lib/telnyx'
import {matchesProviderDomain,phoneProviderKinds,phoneProviderProfiles,type PhoneProviderKind} from '../../lib/phone-providers'
import type {Api} from './types'
import {Field} from './ui'
import './phone-console.css'

type Provider={id:string;name:string;kind:PhoneProviderKind;domain:string;wss:string|null;enabled:number;revision:number}
type Group={id:string;name:string;providerId:string|null;defaultDomain:string|null;revision:number}
type Line={providerId:string;extension:string;projectId:string;userId:string|null;enabled:number;revision:number;status:string;observedAt:number|null}
type Desk={providers:Provider[];groups:Group[];lines:Line[];operators:{userId:string;projectId:string;name:string}[];stats:{projectId:string;outcome:string;calls:number;seconds:number}[]}
const labels=registerLanguages({
 ru:['Телефония','Обновить','Провайдеры','Группы проектов','Линии','Статистика за 30 дней','Добавить провайдера','Название','Тип провайдера','Домен SIP','Адрес WebSocket (WSS), если подключён','Включено','Сохранить','Новый провайдер','По настройкам сервера','Добавить линию','Добавочный номер','Проект','Ответственный','Общая линия группы','Редактировать','Сохранено','Не удалось выполнить действие. Обновите данные.','На связи','Входящий / набор','Разговор','Вне сети','Нет данных АТС','Отключена','Без назначения','звонков','мин','Исход','Завершённые звонки из журнала CRM.','Статус линии поступает от АТС. Если обновлений нет 90 секунд, статус становится неизвестным.','Звонков за этот период нет.','Сначала добавьте провайдера.','Провайдер','Выберите проект','Сейчас на связи','Активные разговоры','Нет наблюдаемых линий','Последние данные АТС','Подключение данных АТС','Передайте интегратору адрес приёма и ID провайдера. Ключ настраивается на сервере.','Вернуться','Исходящий SIP приложения использует выбранную на устройстве учетную запись.'],
 en:['Telephony','Refresh','Providers','Project groups','Lines','Last 30 days','Add provider','Name','Provider type','SIP domain','WebSocket URL (WSS), if connected','Enabled','Save','New provider','Use server settings','Add line','Extension','Project','Assignee','Shared group line','Edit','Saved','Unable to complete. Refresh and try again.','Online','Ringing / dialing','In a call','Offline','No PBX data','Disabled','Unassigned','calls','min','Outcome','Completed entries from the CRM call log.','Status comes from the PBX. After 90 seconds without an update it becomes unknown.','No logged calls in this period.','Add a provider first.','Provider','Choose project','Currently online','Active conversations','No observed lines','Last PBX update','PBX telemetry','Give the collector URL and provider ID to your integrator. Configure the key on the server.','Back','Your SIP app uses the account selected on the device.'],
 he:['טלפוניה','רענון','ספקים','קבוצות פרויקטים','קווים','30 ימים אחרונים','הוספת ספק','שם','סוג ספק','דומיין SIP','כתובת WebSocket אם מחובר','פעיל','שמירה','ספק חדש','הגדרות שרת','הוספת קו','שלוחה','פרויקט','אחראי','קו קבוצתי','עריכה','נשמר','הפעולה נכשלה. רעננו ונסו שוב.','מחובר','מצלצל','בשיחה','מנותק','אין נתוני מרכזייה','מושבת','לא משויך','שיחות','דק׳','תוצאה','רשומות מיומן השיחות ב־CRM.','הנתונים מתקבלים מהמרכזייה. ללא עדכון במשך 90 שניות המצב אינו ידוע.','אין שיחות בתקופה זו.','הוסיפו תחילה ספק.','ספק','בחרו פרויקט','מחוברים כעת','שיחות פעילות','אין קווים מדווחים','עדכון אחרון','חיבור המרכזייה','העבירו למטמיע את כתובת האיסוף ומזהה הספק. המפתח מוגדר בשרת.','חזרה','אפליקציית SIP משתמשת בחשבון שנבחר במכשיר.']
})
const providerCopy=registerLanguages({
 en:{customSip:'Custom SIP provider',domainExample:'Enter a SIP domain such as',twilioDomain:'SIP Domain from the Twilio Console',twilioSetup:'Set the Voice URL for this domain in Twilio. Sign in to your SIP app with a user from the domain’s Credential List, then select this provider for the project.'},
 ru:{customSip:'Другой SIP-провайдер',domainExample:'Введите SIP-домен в формате',twilioDomain:'SIP Domain из консоли Twilio',twilioSetup:'Укажите Voice URL для этого домена в Twilio. Войдите в SIP-приложение под учётной записью из списка Credential List домена и выберите этого провайдера для проекта.'},
 he:{customSip:'ספק SIP מותאם אישית',domainExample:'יש להזין דומיין SIP בתבנית',twilioDomain:'דומיין SIP ממסוף Twilio',twilioSetup:'הגדירו ב־Twilio את ה־Voice URL של הדומיין. התחברו לאפליקציית ה־SIP עם חשבון מתוך ה־Credential List של הדומיין ובחרו בספק הזה עבור הפרויקט.'},
})
const disabledLabels=registerLanguages({
 en:{provider:'Provider disabled',extension:'Extension disabled',both:'Provider and extension disabled',edit:'Edit provider'},
 ru:{provider:'Провайдер отключён',extension:'Добавочный номер отключён',both:'Провайдер и добавочный номер отключены',edit:'Редактировать провайдера'},
 he:{provider:'הספק מושבת',extension:'השלוחה מושבתת',both:'הספק והשלוחה מושבתים',edit:'עריכת ספק'},
})
export const phoneConsolePath='/api/admin/leadgen/phone/console'
const newProvider=():Provider=>({id:crypto.randomUUID(),name:'',kind:'sip',domain:'',wss:'',enabled:1,revision:0})
export function PhoneConsole({apiClient}:{apiClient:Api}){
 const {locale,t:translate}=useI18n(),t=labels[locale]
 const read=useCallback((path:string,signal:AbortSignal)=>apiClient<Desk>(path,{signal}),[apiClient])
 const {data,error,reload:refresh}=useLivePanel(phoneConsolePath,{poll:20000,read})
 const [msg,setMsg]=useState(''),[busy,setBusy]=useState(false)
 const [provider,setProvider]=useState<Provider|null>(null),[line,setLine]=useState<Line|null>(null)
 const saving=useRef(false)
 const copy=providerCopy[locale]
 const profile=provider&&phoneProviderProfiles[provider.kind]
 const domainError=provider&&profile&&provider.domain.trim()&&!matchesProviderDomain(provider.kind,provider.domain)
  ?copy.domainExample+' '+profile.domainPlaceholder:''
 const providerLabel=(kind:PhoneProviderKind)=>kind==='sip'?copy.customSip:phoneProviderProfiles[kind].label
 function changeProviderKind(kind:PhoneProviderKind){
  if(!provider||provider.kind===kind)return
  const next=phoneProviderProfiles[kind]
  const useDefaultName=!provider.name.trim()||provider.name===phoneProviderProfiles[provider.kind].label
  setProvider({...provider,kind,domain:next.fixedDomain||'',wss:'',
   name:useDefaultName?(kind==='sip'?'':next.label):provider.name})
 }
 async function save(body:object,done?:()=>void){
  if(saving.current)return;saving.current=true;setBusy(true);setMsg('')
  try{await apiClient(phoneConsolePath,{method:'POST',...jsonBody(body)});done?.();refresh();setMsg(t[21])}
  catch{refresh();setMsg(t[22])}finally{saving.current=false;setBusy(false)}
 }
 function sendProvider(e:FormEvent){e.preventDefault();if(provider)void save({action:'provider',...provider,wss:provider.wss||'',enabled:!!provider.enabled},()=>setProvider(null))}
 const candidates=data?.operators.filter(o=>o.projectId===line?.projectId)??[]
 const unavailable=line?.userId&&!candidates.some(o=>o.userId===line.userId)
 const changedRole={uk:'Виберіть іншого менеджера',en:'Choose another assignee',ru:'Выберите другого менеджера',he:'יש לבחור נציג אחר'}[locale]
 function sendLine(e:FormEvent){
  e.preventDefault()
  if(!line||unavailable)return
  const {providerId,extension,projectId,userId,enabled,revision}=line
  void save({action:'line',providerId,extension,projectId,userId,enabled:!!enabled,revision},()=>setLine(null))
 }
 const names=(id:string)=>data?.groups.find(g=>g.id===id)?.name||id
 const providerName=(id:string)=>data?.providers.find(p=>p.id===id)?.name||id
 const statusText=(s:string)=>t[({online:23,ringing:24,in_call:25,offline:26,unknown:27,disabled:28} as Record<string,number>)[s]??27]
 function lineStatus(line:Line,provider:Provider|undefined){
  if(line.status!=='disabled')return t[11]+' · '+statusText(line.status)
  const labels=disabledLabels[locale]
  return provider?.enabled?labels.extension:line.enabled?labels.provider:labels.both
 }
 const known=data?.lines.filter(l=>!['unknown','disabled'].includes(l.status))||[]
 return <section className="phone-console" aria-label={t[0]}>
 <header><h2>{t[0]}</h2><button type="button" className="lr-secondary" onClick={()=>void refresh()}><RefreshCw size={15}/>{t[1]}</button></header>
 {error&&<p role="alert">{t[22]}</p>}{msg&&<p role="status">{msg}</p>}
 {data&&<>
 <section><h3>{t[39]} · {known.length?known.filter(l=>l.status!=='offline').length:'—'}</h3><p>{t[40]} · {known.length?known.filter(l=>l.status==='in_call').length:'—'}</p><small>{t[34]}</small></section>
 <section><h3>{t[2]}</h3>{data.providers.map(p=><article key={p.id}><div><strong>{p.name}</strong><small>{p.domain} · {providerLabel(p.kind)} · {p.enabled?t[11]:t[28]}</small></div><button type="button" onClick={()=>setProvider({...p})}>{t[20]}</button></article>)}<button type="button" onClick={()=>setProvider(newProvider())}>{t[6]}</button>
 {provider&&profile&&<form onSubmit={sendProvider}>
 <Field label={t[8]}><select value={provider.kind} onChange={e=>changeProviderKind(e.target.value as PhoneProviderKind)}>
 {phoneProviderKinds.map(kind=><option key={kind} value={kind}>{providerLabel(kind)}</option>)}
 </select></Field>
 <Field label={t[7]}><input required maxLength={120} value={provider.name} onChange={e=>setProvider({...provider,name:e.target.value})}/></Field>
 <Field label={provider.kind==='twilio'?copy.twilioDomain:t[9]}><input required readOnly={!!profile.fixedDomain} dir="ltr" autoCapitalize="none" spellCheck={false}
  ref={field=>field?.setCustomValidity(domainError)} placeholder={profile.domainPlaceholder} value={provider.domain} onChange={e=>setProvider({...provider,domain:e.target.value})}/></Field>
 {profile.supportsWss&&<Field label={t[10]}><input dir="ltr" autoCapitalize="none" spellCheck={false} placeholder="wss://sip.example.com/ws" value={provider.wss||''} onChange={e=>setProvider({...provider,wss:e.target.value})}/></Field>}
 {provider.kind==='twilio'&&<small className="phone-provider-help">{copy.twilioSetup}</small>}
 <label><input type="checkbox" checked={!!provider.enabled} onChange={e=>setProvider({...provider,enabled:Number(e.target.checked)})}/> {t[11]}</label><div><button className="lr-primary" disabled={busy}>{t[12]}</button> <button type="button" onClick={()=>setProvider(null)}>{t[45]}</button></div></form>}
 <details><summary>{t[43]}</summary><p>{t[44]}</p><code>{typeof window!=='undefined'?window.location.origin:''}/api/leadgen/phone/telemetry</code>{data.providers.map(p=><p key={p.id}>{p.name} · <code>{p.id}</code></p>)}</details></section>
 <section><h3>{t[3]}</h3>{data.groups.map(g=><form key={g.id+':'+g.revision} onSubmit={e=>{e.preventDefault();const v=String(new FormData(e.currentTarget).get('provider')||'');if(v!==(g.providerId||''))void save({action:'group',projectId:g.id,providerId:v||null,revision:g.revision})}}>
 <Field label={g.name}><select name="provider" defaultValue={g.providerId||''}><option value="">{t[14]}{g.defaultDomain?' · '+g.defaultDomain:''}</option>{data.providers.filter(p=>p.id!==telnyxProviderId&&(p.enabled||p.id===g.providerId)).map(p=><option key={p.id} value={p.id}>{p.name}{!p.enabled?' · '+t[28]:''}</option>)}</select></Field><button disabled={busy}>{t[12]}</button></form>)}<small>{t[46]}</small></section>
 <section><h3>{t[4]}</h3>{data.lines.map(l=>{const parent=data.providers.find(p=>p.id===l.providerId);return <article key={l.providerId+':'+l.extension}><div><strong>{l.extension} · {names(l.projectId)}</strong><small>{providerName(l.providerId)} · {l.userId?(data.operators.find(o=>o.userId===l.userId&&o.projectId===l.projectId)?.name||changedRole):l.enabled?t[19]:t[29]}</small><small>{lineStatus(l,parent)}{l.observedAt?' · '+new Date(l.observedAt).toLocaleTimeString(locale):''}</small></div><button type="button" onClick={()=>parent&&!parent.enabled?setProvider({...parent}):setLine({...l})}>{parent&&!parent.enabled?disabledLabels[locale].edit:t[20]}</button></article>})}
 {!data.lines.length&&<p>{t[41]}</p>}
 <button type="button" disabled={!data.providers.some(p=>p.enabled)||!data.groups.length} onClick={()=>setLine({providerId:data.providers.find(p=>p.enabled)!.id,extension:'',projectId:data.groups[0].id,userId:null,revision:0,enabled:1,status:'unknown',observedAt:null})}>{t[15]}</button>
 {line&&<form onSubmit={sendLine}><Field label={t[37]}><select disabled={!!line.revision} value={line.providerId} onChange={e=>setLine({...line,providerId:e.target.value})}>{data.providers.filter(p=>p.enabled||p.id===line.providerId).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
 <Field label={t[16]}><input required disabled={!!line.revision} inputMode="numeric" pattern="[0-9]{1,12}" value={line.extension} onChange={e=>setLine({...line,extension:e.target.value})}/></Field>
 <Field label={t[17]}><select value={line.projectId} onChange={e=>setLine({...line,projectId:e.target.value,userId:null})}>{data.groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
 <Field label={t[18]}><select value={line.userId||''} onChange={e=>setLine({...line,userId:e.target.value||null})}><option value="">{t[19]}</option>{unavailable&&<option disabled value={line.userId!}>{changedRole}</option>}{candidates.map(o=><option key={o.userId} value={o.userId}>{o.name}</option>)}</select></Field>
 <label><input type="checkbox" checked={!!line.enabled} onChange={e=>setLine({...line,enabled:Number(e.target.checked)})}/> {t[11]}</label>
 <div><button className="lr-primary" disabled={busy||!!unavailable}>{t[12]}</button> <button type="button" onClick={()=>setLine(null)}>{t[45]}</button></div></form>}</section>
 <section><h3>{t[5]}</h3><p>{t[33]}</p>{data.stats.length?data.stats.map(s=><article key={s.projectId+s.outcome}><span>{names(s.projectId)} · {translate(s.outcome)}</span><strong>{s.calls} {t[30]} · {Math.round(s.seconds/60)} {t[31]}</strong></article>):<p>{t[35]}</p>}</section>
 </>}
 </section>
}
