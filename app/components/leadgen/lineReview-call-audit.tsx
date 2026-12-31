'use client'
import {ukText} from '../i18n/uk.ts'

import {useEffect,useRef,useState} from 'react'
import {lineReviewCallAuditPath,phoneAuditAgents,type LineReviewAuditData,type PhoneAuditAgent} from '../../lib/lineReview-call-audit'
import {useI18n} from '../i18n'
import type {Api} from './types'
import {CallTimes} from './call-times'

export function LineReviewCallAudit({apiClient,agent='lineReview'}:{apiClient:Api;agent?:PhoneAuditAgent}){
  const {locale}=useI18n()
  const text=(en:string,ru:string,he:string)=>({uk:ukText(ru),en,ru,he})[locale]
  const [report,setReport]=useState<LineReviewAuditData>()
  const [provider,setProvider]=useState<number|'busy'|'failed'>()
  const [failed,setFailed]=useState(false)
  const [revision,retry]=useState(0)
  const request=useRef<AbortController|null>(null)
  const path=lineReviewCallAuditPath+'?agent='+agent

  // The audit window closed on Dec 12 at 00:00 LA. No polling or automatic
  // carrier requests for an archived day. Live work is in Shift review.
  useEffect(()=>{
    const controller=new AbortController()
    const {signal}=controller
    void apiClient<LineReviewAuditData>(path,{signal}).then(data=>{
      if(!signal.aborted){setReport(data);setFailed(false)}
    }).catch(()=>{if(!signal.aborted)setFailed(true)})
    return ()=>{controller.abort();request.current?.abort()}
  },[apiClient,path,revision])
  async function compare(){
    request.current?.abort()
    const controller=new AbortController()
    request.current=controller
    setProvider('busy')
    try{
      const data=await apiClient<{calls:unknown[]}>(path+'&source=voicemom',{signal:controller.signal})
      if(!controller.signal.aborted)setProvider(data.calls.length)
    }catch{if(!controller.signal.aborted)setProvider('failed')}
  }
  if(!report)return <div className="live-call-state" role="status">
    {failed?<>{text('Archive unavailable.','Архив недоступен.','הארכיון אינו זמין.')}
      <button type="button" onClick={()=>{setFailed(false);retry(n=>n+1)}}>{text('Retry','Повторить','נסו שוב')}</button></>:
      text('Loading archive…','Загружаем архив…','הארכיון נטען…')}
  </div>

  const events=new Map<string,typeof report.events>()
  for(const event of report.events){
    if(['opened','browser_ready'].includes(event.step))continue
    const entries=events.get(event.id)??[]
    entries.push(event)
    events.set(event.id,entries)
  }
  const known=new Map(report.telnyx.map(call=>[call.id,call]))
  const cdr=new Map(report.gateway?.calls.filter(call=>call.extension!==phoneAuditAgents[agent].voiceMom&&call.direction!=='inbound').map(call=>[call.id,call]))
  const ids=new Set([...events.keys(),...known.keys(),...cdr.keys()])
  const rows=[...ids].map(id=>{
    const activity=events.get(id)??[]
    const crm=known.get(id)
    const ast=cdr.get(id)
    const at=activity.find(event=>event.step==='pressed')?.at??crm?.at??ast?.at??activity[0]?.at??''
    return {id,activity,crm,ast,at}
  }).sort((a,b)=>b.at.localeCompare(a.at))
  const stats=[
    [text('Call presses','Нажатия Call','לחיצות על חיוג'),report.events.filter(event=>event.step==='pressed').length],
    [text('Telnyx attempts in CRM','Попытки Telnyx в CRM','ניסיונות Telnyx ב־CRM'),report.telnyx.length],
    [text('Accepted by gateway','Шлюз принял','התקבלו בשער'),report.telnyx.filter(call=>call.gatewayAt).length],
    [text('Telnyx in Asterisk CDR','Telnyx в журнале Asterisk','Telnyx ביומן Asterisk'),report.gateway?cdr.size:'—'],
    [text('VoiceMOM in CRM / at provider','VoiceMOM в CRM / у оператора','VoiceMOM ב־CRM ואצל הספק'),report.voiceMom.length+' / '+(typeof provider==='number'?provider:'—')],
  ]
  const browserReady=report.events.find(event=>event.step==='browser_ready')
  const stage={
    pressed:text('Pressed Call','Нажал Call','בוצעה לחיצה'),sip_sent:text('Browser sent SIP','Браузер отправил SIP','נשלח SIP'),
    blocked:text('Stopped in browser','Остановлен в браузере','נעצר בדפדפן'),fallback:'VoiceMOM',crm_rejected:text('Rejected by CRM','CRM отклонила','נדחה ב־CRM'),
    opened:'',browser_ready:'',
  }
  return <section id={agent+'-audit'} className="sv-records">
    <header className="admin-table-heading">
      <h2>{phoneAuditAgents[agent].name} · {text('Dec 11, 2026','11 декабря 2026','11 בדצמבר 2026')} · LA</h2>
      <button type="button" className="lr-secondary" disabled={provider==='busy'} onClick={()=>void compare()}>
        {provider==='busy'?text('Checking…','Проверяем…','בבדיקה…'):text('Check VoiceMOM','Сверить с VoiceMOM','השוואה עם VoiceMOM')}
      </button>
    </header>
    {provider==='failed'&&<p className="live-call-state" role="alert">{text('VoiceMOM did not return a complete report.','Не удалось получить полный отчёт VoiceMOM.','לא התקבל דוח מלא מ־VoiceMOM.')}</p>}
    <div className="sv-scroll" role="region" tabIndex={0} aria-label={text('Archive totals','Итоги за день','סיכום יומי')}><table><thead><tr>{stats.map(([label])=><th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody><tr>{stats.map(([label,value])=><td key={label}><strong>{value}</strong></td>)}</tr></tbody></table></div>
    <p className="live-call-state">
      {browserReady?<>{text('Browser check-in','Контрольная отметка браузера','דיווח דפדפן')} <CallTimes at={browserReady.at}/></>:
        text('No browser check-in was saved. Button press data may be incomplete.','Нет отметки браузера. Часть нажатий могла не сохраниться.','אין דיווח מהדפדפן. ייתכן שחלק מהלחיצות לא נשמרו.')}
    </p>
    <p className="live-call-state">
      {report.gateway?<>{text('Latest Asterisk sync','Последняя выгрузка Asterisk','סנכרון אחרון עם Asterisk')} <CallTimes at={report.gateway.observedAt}/></>:
        text('No Asterisk snapshot was saved.','Выгрузка Asterisk не сохранена.','לא נשמרו נתוני Asterisk.')}
    </p>
    <p className="live-call-state">
      {text('Incoming in CRM','Входящие в CRM','נכנסות ב־CRM')} {report.incoming?.length??0} · {text('Answered','С ответом','נענו')} {report.incoming?.filter(call=>call.answeredAt).length??0}
      {' · '}{text('Transfers','Переводы','העברות')} {report.incoming?.filter(call=>call.forwardedFrom).length??0}
      {' · Asterisk '}{report.gateway?report.gateway.calls.filter(call=>call.direction==='inbound').length:'—'}
    </p>
    {rows.length>0?<div className="sv-scroll" tabIndex={0} role="region" aria-label={text('Archived attempts','Попытки за день','ניסיונות בארכיון')}><table><thead><tr>{[
      text('Time','Время','שעה'),text('Line','Линия','קו'),text('Browser','Этап в браузере','דפדפן'),text('CRM / gateway','CRM / шлюз','CRM / שער'),'Asterisk'
    ].map(label=>
      <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{rows.map(({id,activity,crm,ast,at})=>{
        const browser=activity.find(event=>event.step==='blocked')??activity.find(event=>event.step==='sip_sent')??activity.find(event=>event.step==='fallback')??activity.find(event=>event.step==='pressed')
        const rejection=activity.find(event=>event.step==='crm_rejected')
        return <tr key={id}><td><CallTimes at={at}/></td><td>{crm?.extension??ast?.extension??'—'}</td>
          <td>{browser?stage[browser.step]+(browser.code?' · '+browser.code:''):'—'}</td>
          <td>{crm?(crm.gatewayAt?(text('Gateway accepted','Шлюз принял','התקבל בשער')):(text('CRM authorized','CRM выдала разрешение','אושר ב־CRM'))):rejection?stage.crm_rejected+' · '+rejection.code:'—'}</td>
          <td>{ast?ast.outcome+(ast.talkSeconds?' · '+ast.talkSeconds+(text(' s',' сек.',' שנ׳')):'')+
            (ast.providerLeg?'':(text(' · no provider channel',' · без канала провайдера',' · ללא ערוץ ספק'))):'—'}</td></tr>
      })}</tbody></table></div>:<p className="live-call-state">{text('No outbound attempts in the archive.','В архиве нет исходящих попыток.','אין ניסיונות חיוג יוצאים בארכיון.')}</p>}
  </section>
}
