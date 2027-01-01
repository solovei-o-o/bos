import {visualRequest,identify,type Hint} from '../lib/scene-actions'
import {readResource} from './request-cache'
import {recordResource} from '../lib/record-source'
import {assistantUrl} from '../lib/assistant-adapters'
import { requestTab, tabHeader } from '../lib/tab-session'
import type { Api } from './leadgen/types'

// This local symbol is removed before the network/cache layer. It carries
// an enum only. Payloads never need to be parsed again for an animation.
const intent=Symbol()
type Tagged={ [intent]?:Hint }

/** All records live on the authenticated same-origin server, never browser storage. */
export const api: Api = async <T,>(path: string, options: RequestInit = {}) => {
 if (!path.startsWith('/api/')) throw new Error('Unsupported API path.')
 // Pair with the visible app before the asynchronous seat check. Changing
 // apps during that check cannot attach an earlier request to a later view.
 const { [intent]:hint,...init }=options as RequestInit&Tagged
 const finish=visualRequest(path,init.method,hint)
 try{
   const headers = new Headers(init.headers)
   const tab = await requestTab()
   if (tab) headers.set(tabHeader, tab)
   headers.set('Accept', 'application/json')
   if (init.body) headers.set('Content-Type', 'application/json')
   const response = await readResource(recordResource(assistantUrl(path)), { ...init, headers, credentials: 'same-origin', cache: 'no-store' })
   const result = await response.json().catch(() => null) as {message?:string;code?:string}|null
   if(typeof window!=='undefined'&&response.status===403&&result?.code?.startsWith('access_'))window.dispatchEvent(new Event('bos:access-changed'))
   if (!response.ok) { const error = new Error(result?.message || (response.status === 401 ? 'Войдите в CRM.' : 'Запрос не выполнен. Повторите попытку.')) as Error & { code?: string; status?: number }; error.code = result?.code; error.status = response.status; throw error }
   finish?.(result!==null||response.status===204)
   return result as T
 }catch(error){
   finish?.(false)
   throw error
 }
}
export const jsonBody = (body: unknown): Pick<RequestInit, 'body' | 'headers'>&Tagged => {
 const packet={body:JSON.stringify(body),headers:{'Content-Type':'application/json'}}
 // Only consult a plain data property, never a getter.
 const hint=body&&typeof body==='object'?identify(Object.getOwnPropertyDescriptor(body,'action')?.value):undefined
 return hint?{...packet,[intent]:hint}:packet
}
