'use client'

import {registerLanguages} from '../i18n/uk.ts'
import {useEffect, useState} from 'react'
import {Send} from 'lucide-react'
import type {AduPartnerPreview, AduPartnerSend} from '../../lib/adu-partner'
import {useI18n} from '../i18n'
import type {Api} from './types'

const labels = registerLanguages({
  en: {save:'Save information', send:'Send to partner', enter:'Enter the property ZIP to find the partner.',
    checking:'Checking ZIP…', noPartner:'This ZIP is outside the partner territories.', selected:'Partner',
    unavailable:'The partner’s account is unavailable.', finish:'Save the required information with status Qualified before sending.',
    calendar:'Schedule the meeting in the partner’s Google Calendar, then send the lead.',
    sent:'Sent to', legacy:'Review this previous assignment before sending it.', locked:'An existing order needs review.',
    error:'Could not check the ZIP.', retry:'Retry'},
  ru: {save:'Сохранить информацию', send:'Отправить партнёру', enter:'Введите ZIP объекта, чтобы определить партнёра.',
    checking:'Проверяем ZIP…', noPartner:'Этот ZIP вне зоны партнёров.', selected:'Партнёр',
    unavailable:'Учётка партнёра недоступна.', finish:'Сохраните обязательные данные со статусом Qualified перед отправкой.',
    calendar:'Назначьте встречу в Google Календаре партнёра, затем отправьте заявку.',
    sent:'Отправлено партнёру', legacy:'Проверьте предыдущее назначение перед отправкой.', locked:'Существующий заказ требует проверки.',
    error:'Не удалось проверить ZIP.', retry:'Повторить'},
  he: {save:'שמירת מידע', send:'שליחה לשותף', enter:'הזינו את מיקוד הנכס כדי למצוא את השותף.',
    checking:'המיקוד בבדיקה…', noPartner:'המיקוד מחוץ לאזורי השותפים.', selected:'שותף',
    unavailable:'חשבון השותף אינו זמין.', finish:'שמרו את פרטי החובה בסטטוס Qualified לפני השליחה.',
    calendar:'קבעו פגישה ביומן Google של השותף, ואז שלחו את הליד.',
    sent:'נשלח לשותף', legacy:'בדקו את השיוך הקודם לפני השליחה.', locked:'ההזמנה הקיימת דורשת בדיקה.',
    error:'לא ניתן לבדוק את המיקוד.', retry:'לנסות שוב'},
})

export type AduPartnerControls = {apiClient: Api; path: string; onSend: (input:AduPartnerSend)=>Promise<unknown>}
export function useAduPartnerLabels(){return labels[useI18n().locale]}

export function AduPartnerActions({apiClient,path,onSend,zip,revision,dirty,busy}: AduPartnerControls & {
  zip:string; revision:number; dirty:boolean; busy:boolean
}) {
  const words=useAduPartnerLabels()
  const [retry,setRetry]=useState(0)
  const [status,setStatus]=useState<{key:string; data:AduPartnerPreview|null}>()
  const trimmed=zip.trim()
  const valid=/^\d{5}(?:-\d{4})?$/.test(trimmed)
  const key=JSON.stringify([path,trimmed,revision,retry])
  useEffect(()=>{
    if(!valid)return
    const controller=new AbortController()
    const request=setTimeout(()=>{
      void apiClient<AduPartnerPreview>(path+'/partner-routing?'+new URLSearchParams({zip:trimmed}),{signal:controller.signal})
        .then(data=>{if(!controller.signal.aborted)setStatus({key,data})})
        .catch(()=>{if(!controller.signal.aborted)setStatus({key,data:null})})
    },180)
    return ()=>{clearTimeout(request);controller.abort()}
  },[apiClient,path,trimmed,key,valid])
  const current=valid&&status?.key===key?status:undefined
  const result=current?.data
  const canSend=!dirty&&!busy&&result?.state==='ready'&&result.partner&&result.zip
  return <div className="lg-spaced">
    <div className="lg-help" role="status">
      {!valid ? words.enter : !current ? words.checking : !result ? <>{words.error} <button type="button" className="lg-inline-button" onClick={()=>setRetry(n=>n+1)}>{words.retry}</button></>
        : result.state==='sent' ? <>{words.sent} <strong>{result.partner?.name}</strong> · <bdi>{result.zip}</bdi></>
        : result.partner ? <>{words.selected} <strong>{result.partner.name}</strong> · <bdi>{result.zip}</bdi>
          {result.state==='locked' ? <p>{words.locked}</p> : !result.available ? <p>{words.unavailable}</p>
            : result.state==='legacy' ? <p>{words.legacy}</p> : <p>{dirty||result.state==='draft'?words.finish:words.calendar}</p>}</>
        : words.noPartner}
    </div>
    {result?.state!=='sent' && <button type="button" className="lr-secondary" disabled={!canSend}
      onClick={()=>{if(result?.zip&&result.partner&&canSend)void onSend({revision,zip:result.zip,partnerId:result.partner.id})}}>
      <Send size={16} aria-hidden="true"/>{words.send}
    </button>}
  </div>
}
