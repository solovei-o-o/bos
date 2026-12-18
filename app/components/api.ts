import {readResource} from './request-cache'
import {recordResource} from '../lib/record-source'
import {assistantUrl} from '../lib/assistant-adapters'
import { requestTab, tabHeader } from '../lib/tab-session'
import type { Api } from './leadgen/types'

/** All records live on the authenticated same-origin server, never browser storage. */
export const api: Api = async <T,>(path: string, options: RequestInit = {}) => {
 if (!path.startsWith('/api/')) throw new Error('Unsupported API path.')
 const headers = new Headers(options.headers)
 const tab = await requestTab()
 if (tab) headers.set(tabHeader, tab)
 headers.set('Accept', 'application/json')
 if (options.body) headers.set('Content-Type', 'application/json')
 const response = await readResource(recordResource(assistantUrl(path)), { ...options, headers, credentials: 'same-origin', cache: 'no-store' })
 const result = await response.json().catch(() => null) as {message?:string;code?:string}|null
 if (!response.ok) { const error = new Error(result?.message || (response.status === 401 ? 'Войдите в CRM.' : 'Запрос не выполнен. Повторите попытку.')) as Error & { code?: string; status?: number }; error.code = result?.code; error.status = response.status; throw error }
 return result as T
}
export const jsonBody = (body: unknown): Pick<RequestInit, 'body' | 'headers'> => ({ body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })
