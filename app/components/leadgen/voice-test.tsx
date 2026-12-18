'use client'
import {ukText} from '../i18n/uk.ts'
import {Headphones} from 'lucide-react'
import {useI18n} from '../i18n'
import {callCopy} from './call-copy'
import type {PhoneRoute} from './browser-line'
import {usePhoneDock} from './call-window'
import {jsonBody} from '../api'
import type {Api} from './types'

export function VoiceTest({apiClient,projectId}:{apiClient:Api;projectId:string}){
 const dock=usePhoneDock(),{locale}=useI18n(),w=callCopy[locale]
 function test(){
  dock.echo(mode=>apiClient<PhoneRoute>('/api/leadgen/phone/test',{method:'POST',...jsonBody({projectId,mode})}))
 }
 const label={uk:ukText('Проверить звук'), en:'Test audio',ru:'Проверить звук',he:'בדיקת קול'}[locale]
 return <div className="project-phone-actions">
  <button type="button" className="crm-echo-launch" aria-label={w.test} title={w.hint} disabled={dock.busy} onClick={()=>void test()}><Headphones size={16} aria-hidden="true"/><span>{label}</span><bdi className="project-phone-extension">333</bdi></button>
 </div>
}
