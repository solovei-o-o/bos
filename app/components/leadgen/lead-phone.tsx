'use client'
import {registerLanguages} from '../i18n/uk.ts'
import {useEffect,useCallback,useState} from 'react'
import {useLivePanel} from '../use-live-panel'
import {callCopy} from './call-copy'
import {usePrimaryLeadPhone} from './telnyx-phone'
import {usePhoneDock} from './call-window'
import {VoiceTest} from './voice-test'
import './project-phone.css'
import {Phone} from 'lucide-react'
import type {PhoneRoute} from './browser-line'
import {useI18n} from '../i18n'
import {jsonBody} from '../api'
import {Alert} from './ui'
import type {Api} from './types'

const en={section:'Project phone',softphone:'Open SIP phone',softHint:'Sign in to your project extension in a SIP app such as MicroSIP. Your device opens the call there.',
 manual:'Save the outcome below after the call. CRM recording is unavailable.',unconfigured:'Phone service is not configured for this project.',
 blocked:'Calling is unavailable for this lead.',check:'Checking calling access…',retry:'Check again',browser:'Call in this browser',
 browserHint:'Connect your own project extension. Closing this lead disconnects it.',extension:'SIP extension',password:'SIP password',
 connect:'Connect extension',connecting:'Connecting…',ready:'Phone connected',dial:'Call lead',dialing:'Dialing…',live:'Call connected',hang:'End call',
 disconnect:'Disconnect extension',failure:'Could not connect or complete the call. Check your extension, microphone and provider connection.',
 ended:'Call ended',inactive:'Claim an unassigned lead before calling.',unsupported:'This browser does not support microphone calls.'}
const copy=registerLanguages({en,ru:{section:'Телефон проекта',softphone:'Открыть SIP-телефон',softHint:'Войдите под своим номером проекта в SIP-приложении, например MicroSIP. Устройство откроет звонок там.',
 manual:'После звонка сохраните результат ниже. Запись разговора в CRM недоступна.',unconfigured:'Для этого проекта телефония ещё не настроена.',
 blocked:'Для этого лида звонок недоступен.',check:'Проверяем доступ к звонкам…',retry:'Проверить ещё раз',browser:'Позвонить из браузера',
 browserHint:'Подключите свой добавочный номер. Закрытие карточки отключит его.',extension:'Добавочный номер SIP',password:'Пароль SIP',connect:'Подключить номер',
 connecting:'Подключаем…',ready:'Телефон подключён',dial:'Позвонить лиду',dialing:'Набор номера…',live:'Разговор идёт',hang:'Завершить звонок',
 disconnect:'Отключить номер',failure:'Не удалось подключиться или завершить звонок. Проверьте добавочный номер, микрофон и связь с провайдером.',
 ended:'Звонок завершён',inactive:'Сначала возьмите свободный лид в работу.',unsupported:'Этот браузер не поддерживает звонки через микрофон.'},
 he:{section:'טלפון הפרויקט',softphone:'פתיחת טלפון SIP',softHint:'התחברו לשלוחת הפרויקט באפליקציית SIP כגון MicroSIP. המכשיר יפתח בה את השיחה.',
 manual:'בסיום השיחה יש לשמור תוצאה בהמשך. הקלטה ב־CRM אינה זמינה.',unconfigured:'שירות הטלפון טרם הוגדר לפרויקט.',blocked:'אי אפשר להתקשר לליד זה.',
 check:'בודקים הרשאת חיוג…',retry:'בדיקה חוזרת',browser:'חיוג בדפדפן',browserHint:'חברו את שלוחת הפרויקט שלכם. סגירת הרשומה תנתק אותה.',
 extension:'שלוחת SIP',password:'סיסמת SIP',connect:'חיבור שלוחה',connecting:'מתחבר…',ready:'הטלפון מחובר',dial:'חיוג לליד',dialing:'מחייג…',
 live:'השיחה מחוברת',hang:'סיום שיחה',disconnect:'ניתוק שלוחה',failure:'לא ניתן להתחבר או להשלים את השיחה. בדקו את השלוחה, המיקרופון והחיבור לספק.',
 ended:'השיחה הסתיימה',inactive:'לפני החיוג יש לקחת לטיפול ליד שלא שויך.',unsupported:'דפדפן זה אינו תומך בשיחות עם מיקרופון.'}})
const blockedRoutes=registerLanguages({
 en:{provider_disabled:'The project’s SIP provider is disabled.',extensions_disabled:'The project’s extensions are disabled.',extension_unassigned:'No enabled extension is assigned or shared with you.'},
 ru:{provider_disabled:'SIP-провайдер проекта отключён.',extensions_disabled:'Добавочные номера проекта отключены.',extension_unassigned:'Для вас нет включённого личного или общего добавочного номера.'},
 he:{provider_disabled:'ספק ה־SIP של הפרויקט מושבת.',extensions_disabled:'השלוחות של הפרויקט מושבתות.',extension_unassigned:'אין שלוחה פעילה המשויכת אליך או משותפת איתך.'},
})
type RouteBlock=keyof typeof blockedRoutes.en
type Route={enabled:true;extensions?:string[];domain:string;wss:string|null;sipUri:string}|{enabled:false;reason:'unconfigured'|'ineligible'|RouteBlock}
const setupText=registerLanguages({
 en:{title:'Project calling setup',soft:'SIP app',web:'Browser',yes:'configured',no:'not configured',empty:'No active project in this view.',error:'The calling setup could not be loaded.',
  tip:'Check that your extension is registered in your SIP app. For browser calls, connect your extension in the lead’s Calls tab.',
  test:'Test line · 333',testHint:'Select your project extension in the SIP app before testing. If the app stays closed, open it and dial 333.'},
 ru:{title:'Настройка звонков по проектам',soft:'SIP-приложение',web:'Браузер',yes:'настроено',no:'не настроено',empty:'Нет активных проектов в этой выборке.',error:'Не удалось загрузить настройки звонков.',
  tip:'Проверьте регистрацию своей линии в SIP-приложении. Для звонка из браузера подключите добавочный номер во вкладке «Звонки» в карточке лида.',
  test:'Проверить линию · 333',testHint:'Перед тестом выберите свою линию проекта в SIP-приложении. Если приложение не открылось, наберите в нём 333.'},
 he:{title:'הגדרות חיוג לפי פרויקט',soft:'אפליקציית SIP',web:'דפדפן',yes:'הוגדר',no:'טרם הוגדר',empty:'אין פרויקטים פעילים בתצוגה זו.',error:'לא ניתן לטעון את הגדרות החיוג.',
  tip:'בדקו ששלוחתכם רשומה באפליקציית ה־SIP. לחיוג מהדפדפן, חברו את השלוחה בלשונית השיחות בכרטיס הליד.',
  test:'בדיקת קו · 333',testHint:'לפני הבדיקה בחרו את שלוחת הפרויקט באפליקציית ה־SIP. אם האפליקציה נשארה סגורה, פתחו אותה וחייגו 333.'},
})
type ProjectSetup={id:string;name:string;reason?:RouteBlock;softphoneConfigured:boolean;browserConfigured:boolean;testNumber:'333'|null;extensions?:string[]}
export function ProjectPhoneStatus({apiClient,projectId}:{apiClient:Api;projectId:string}) {
 const {locale}=useI18n(),labels=setupText[locale],t=copy[locale]
 const read=useCallback((path:string,signal:AbortSignal)=>apiClient<{projects:ProjectSetup[]}>(path,{signal}),[apiClient])
 const {data,error,reload}=useLivePanel('/api/leadgen/phone/status',{read,poll:0})
 const projects=data?.projects
 const visible=projects?.filter(p=>!projectId||projectId===p.id)
 return <section className="project-phone" aria-label={labels.title} aria-busy={!projects&&!error}>
  {error?<div className="project-phone-state"><Alert error>{labels.error} <button type="button" onClick={reload}>{t.retry}</button></Alert></div>
   :!visible?<p className="project-phone-state" role="status">{t.check}</p>:!visible.length?<p className="project-phone-state">{labels.empty}</p>
   :<ul className="project-phone-lines">{visible.map(p=><li key={p.id}>
      <div className="project-phone-identity"><Phone size={17} aria-hidden="true"/><div><strong dir="auto">{p.name}</strong>
       {p.testNumber==='333'&&<span>VoiceMOM</span>}
       {!!p.extensions?.length&&<span>{t.extension} · <bdi>{p.extensions.join(', ')}</bdi></span>}
      </div></div>
      {p.reason?<small className="project-phone-unavailable">{blockedRoutes[locale][p.reason]}</small>:p.testNumber==='333'?<VoiceTest key={p.id} apiClient={apiClient} projectId={p.id}/>:
       <small className="project-phone-unavailable">{labels.soft} · {p.softphoneConfigured?labels.yes:labels.no} / {labels.web} · {p.browserConfigured?labels.yes:labels.no}</small>}
   </li>)}</ul>}
 </section>
}
type LeadPhoneProps={leadId:string;projectId?:string;contactName:string;url:string;apiClient:Api;active:boolean;canCall:boolean;eligible:boolean;compact?:boolean}
export function LeadPhone({leadId,projectId,contactName,url,apiClient,active,canCall,eligible,compact=false}:LeadPhoneProps) {
 const {locale}=useI18n(),t=copy[locale]
 const dock=usePhoneDock()
 if(canCall&&leadId.startsWith('sales-practice/')){
  const button=<button type="button" className="lr-primary" disabled={dock.busy} title={callCopy[locale].training} onClick={()=>dock.practice(leadId,contactName)}><Phone size={16} aria-hidden="true"/>{callCopy[locale].demo}</button>
  return compact?button:<section className="lg-form-body">{button}<small>{callCopy[locale].training}</small></section>
 }
 if(!canCall||!eligible){
  const reason=canCall?t.blocked:t.inactive
  return compact?<small>{reason}</small>:<section className="lg-form-body"><h3>{t.section}</h3><p>{reason}</p><p className="lg-help">{t.manual}</p></section>
 }
 return <PhoneSession key={url} leadId={leadId} projectId={projectId} contactName={contactName} url={url} apiClient={apiClient} active={active} compact={compact}/>
}
function PhoneSession({leadId,projectId,contactName,url,apiClient,active,compact}:Omit<LeadPhoneProps,'canCall'|'eligible'>) {
 const {locale}=useI18n(),t=copy[locale]
 const dock=usePhoneDock(),telnyx=usePrimaryLeadPhone(projectId)
 const [route,setRoute]=useState<Route|null>(null),[fetchError,setFetchError]=useState(false),[check,setCheck]=useState(0)
 useEffect(()=>{
  if(!active)return
  const ctl=new AbortController()
  apiClient<Route>(url,{signal:ctl.signal}).then(value=>{
   if(!ctl.signal.aborted){setRoute(value);setFetchError(false)}
  }).catch(()=>{if(!ctl.signal.aborted){setRoute(null);setFetchError(true)}})
  return()=>ctl.abort()
 },[url,apiClient,active,check])
 const voiceMomReady=route?.enabled===true
 function dial(){
  if(telnyx.primary){telnyx.open({leadId,projectId,number:contactName});return}
  dock.dial(leadId,contactName,(mode,attemptId)=>apiClient<PhoneRoute>(url,{method:'POST',keepalive:mode==='softphone',...jsonBody({mode,attemptId})}))
 }
 return <section className={compact?'lead-page-phone':'lg-form-body'} aria-label={t.section}>{!compact&&<h3>{t.section}</h3>}
  {voiceMomReady||telnyx.primary?
   <button type="button" className="lr-primary" disabled={dock.busy||telnyx.loading} onClick={dial}>
    <Phone size={16} aria-hidden="true"/>{t.dial}
   </button>:null}
  {voiceMomReady&&!telnyx.primary&&!!route.extensions?.length&&<small>{t.extension} · {route.extensions.join(', ')}</small>}
  {!voiceMomReady&&!telnyx.primary&&(fetchError?<Alert error>{t.failure} <button type="button" onClick={()=>setCheck(v=>v+1)}>{t.retry}</button></Alert>:
   !route?<p>{t.check}</p>:<p>{route.reason==='unconfigured'?t.unconfigured:route.reason==='ineligible'?t.blocked:blockedRoutes[locale][route.reason]}</p>)}
  {!compact&&<p className="lg-help">{t.manual}</p>}
 </section>
}
