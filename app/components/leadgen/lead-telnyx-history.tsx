'use client'
import {registerLanguages} from '../i18n/uk.ts'

import { useState } from 'react'
import { Phone } from 'lucide-react'
import { telnyxPhonePath,type LeadCallSummary,type TelnyxCall } from '../../lib/telnyx'
import { tabResource } from '../../lib/tab-session'
import { api,jsonBody } from '../api'
import { useI18n } from '../i18n'
import { CallTimes } from './call-times'

const labels=registerLanguages({
  he:{inbound:'נכנסת',outbound:'יוצאת',landing:'מהאתר',callback:'הלקוח חזר',phone:'Telnyx',
    first:'ראשון',second:'שני',last:'אחרון',attempts:'ניסיונות חיוג',voicemail:'תא קולי',conversation:'שיחה',
    connected:'התקבל מענה ללא אישור שיחה',markConversation:'אישור שיחה',markVoicemail:'סימון כתא קולי',recording:'הקלטה',
    forwarding:'הועברה מאת',off_shift:'מחוץ למשמרת',no_answer:'אין מענה',busy:'תפוס',unavailable:'לא זמין'},
  en:{inbound:'Incoming',outbound:'Outgoing',landing:'From website',callback:'Customer callback',phone:'Telnyx',
    first:'First',second:'Second',last:'Latest',attempts:'Outbound attempts',voicemail:'Voicemail',conversation:'Conversation',
    connected:'Connected · outcome unconfirmed',markConversation:'Confirm conversation',markVoicemail:'Mark voicemail',recording:'Recording',
    forwarding:'Forwarded from',off_shift:'Off shift',no_answer:'No answer',busy:'Busy',unavailable:'Unavailable'},
  ru:{inbound:'Входящий',outbound:'Исходящий',landing:'С лендинга',callback:'Клиент перезвонил',phone:'Telnyx',
    first:'Первый',second:'Второй',last:'Последний',attempts:'Исходящих',voicemail:'Автоответчик',conversation:'Разговор',
    connected:'Ответ без подтверждения разговора',markConversation:'Подтвердить разговор',markVoicemail:'Отметить автоответчик',recording:'Запись',
    forwarding:'Перевод от',off_shift:'Вне смены',no_answer:'Без ответа',busy:'Занято',unavailable:'Недоступен'},
})
const otherResults=registerLanguages({
  he:{ringing:'מצלצל',answered:'בשיחה',missed:'לא נענתה',declined:'נדחתה',busy:'תפוס',unavailable:'לא זמין',failed:'נכשלה',canceled:'בוטלה'},
  en:{ringing:'Ringing',answered:'In call',missed:'Missed',declined:'Declined',busy:'Busy',unavailable:'Unavailable',failed:'Failed',canceled:'Canceled'},
  ru:{ringing:'Звонит',answered:'На линии',missed:'Пропущен',declined:'Отклонён',busy:'Занято',unavailable:'Недоступен',failed:'Ошибка',canceled:'Отменён'},
})

export function LeadCallSummaryLine({summary}:{summary?:LeadCallSummary}) {
  const {locale}=useI18n(), t=labels[locale]
  if(!summary)return null
  return <small className="desk-last-caller">{t.attempts} {summary.attempts}
    {summary.first&&' · '+t.first+' '+summary.first}
    {summary.second&&' · '+t.second+' '+summary.second}
    {summary.last&&summary.last!==(summary.second??summary.first)&&' · '+t.last+' '+summary.last}</small>
}

export function LeadTelnyxHistory({calls,actor,onChanged}:{calls?:TelnyxCall[];actor?:string;onChanged:()=>Promise<void>}) {
  const {locale}=useI18n(), lang=locale,t=labels[lang]
  const [busy,setBusy]=useState<string|null>(null),[error,setError]=useState('')
  async function classify(id:string,action:'conversation'|'voicemail'){
    if(busy)return
    setBusy(id);setError('')
    try {await api(telnyxPhonePath,{method:'POST',...jsonBody({action,id})});await onChanged()}
    catch(e){setError(e instanceof Error?e.message:'Call update failed')}
    finally{setBusy(null)}
  }
  if(!calls?.length)return null
  const outgoing=calls.filter(call=>call.direction==='outbound')
  return <div className="lg-timeline">
    {outgoing.length>0&&<p>{t.phone} · {t.attempts} {outgoing.length}</p>}
    {error&&<p role="alert">{error}</p>}
    {calls.map(call=>{
      const duration=call.answeredAt&&call.endedAt?Math.max(0,Math.floor((Date.parse(call.endedAt)-Date.parse(call.answeredAt))/1000)):0
      const state=call.outcome==='completed'?(call.voicemail?t.voicemail:call.humanConfirmed||call.direction==='inbound'?t.conversation:t.connected):otherResults[locale][call.outcome]
      const editable=actor===call.agentId&&call.direction==='outbound'&&call.outcome==='completed'&&duration>0
      return <article key={call.id}><Phone size={16} aria-hidden="true"/><div>
        <strong>{t[call.callKind??call.direction]} · {state}</strong>
        <p>{call.manager??'—'} · <bdi>{call.lineNumber}</bdi> · {Math.floor(duration/60)}:{String(duration%60).padStart(2,'0')}</p>
        <small><CallTimes at={call.offeredAt}/></small>
        {call.forwardReason&&<p>{call.forwardedFrom?t.forwarding+' '+call.forwardedFrom+' · ':''}{t[call.forwardReason]}
          {call.forwardAt&&<small><CallTimes at={call.forwardAt}/></small>}</p>}
        {Boolean(call.recording)&&<a className="lg-inline-button" href={tabResource(telnyxPhonePath+'/recordings/'+call.id)} target="_blank" rel="noopener noreferrer">{t.recording}</a>}
        {editable&&!call.humanConfirmed&&<button className="lg-inline-button" type="button" disabled={busy!==null} onClick={()=>void classify(call.id,'conversation')}>{t.markConversation}</button>}
        {editable&&!call.voicemail&&<button className="lg-inline-button" type="button" disabled={busy!==null} onClick={()=>void classify(call.id,'voicemail')}>{t.markVoicemail}</button>}
      </div></article>
    })}
  </div>
}
