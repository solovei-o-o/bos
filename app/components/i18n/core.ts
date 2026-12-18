import { ukText } from './uk.ts'
import { fieldOrderMessages } from '../field-order/messages.ts'
import { authMessages } from '../auth/messages.ts'
import { messages } from './messages.ts'
import { roleMessages } from './role-messages.ts'
import { guideProductivityMessages } from './productivity-guide-messages.ts'
import { roleProductivityMessages } from './productivity-role-messages.ts'
import { managerProductivityMessages } from './productivity-manager-messages.ts'
import { operationsMessages } from './operations-messages.ts'
import { integrationMessages } from './integration-messages.ts'

export const productMessages = {...messages,...fieldOrderMessages,...authMessages,...roleMessages,...roleProductivityMessages,...managerProductivityMessages,...guideProductivityMessages,...operationsMessages,...integrationMessages,'Текущие':{en:'Open',he:'פעילות'},'Финансовый менеджер':{en:'Finance manager',he:'מנהל כספים'}} as Record<string,{en:string;he:string}>

export type Locale = 'uk' | 'he' | 'ru' | 'en'
export const defaultLocale:Locale='uk'
export const localePreferenceKey = 'leadgen.locale.v1'
export const localeMetadata = {uk:{label:'Українська',format:'uk-UA',dir:'ltr'},he:{label:'עברית',format:'he-IL',dir:'rtl'},ru:{label:'Русский',format:'ru-RU',dir:'ltr'},en:{label:'English',format:'en-US',dir:'ltr'}} as const
export function isLocale(value: unknown): value is Locale { return value === 'uk' || value === 'he' || value === 'ru' || value === 'en' }
export function preferenceLocale(saved: string | null | undefined): Locale {
 return isLocale(saved) ? saved : defaultLocale
}
export function currentLocale(): Locale {
 return preferenceLocale(typeof document === 'undefined' ? null : document.documentElement.lang)
}
export function localeFormat(locale: Locale = currentLocale()) { return localeMetadata[locale].format }
export function formatLeadCount(locale: Locale, count: number): string {
 const number = count.toLocaleString(localeFormat(locale))
 if (locale === 'uk') {
  const form = new Intl.PluralRules('uk').select(count)
  return `${number} ${form==='one'?'заявка':form==='few'?'заявки':'заявок'}`
 }
 if (locale === 'he') return count === 1 ? 'ליד אחד' : `${number} לידים`
 if (locale === 'ru') {
  const form = new Intl.PluralRules('ru').select(count)
  return `${number} ${form === 'one' ? 'лид' : form === 'few' ? 'лида' : 'лидов'}`
 }
 return `${number} ${count === 1 ? 'lead' : 'leads'}`
}
export function translate(locale: Locale, source: string, ...values: Array<string | number>): string {
 const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(source)!
 const key = match[2], entry = productMessages[key]
 const result = locale === 'uk' ? ukText(key) : locale === 'ru' ? key : entry?.[locale] || entry?.en || key
 return match[1] + result.replace(/\{(\d+)\}/g, (token,index) => Number(index) < values.length ? String(values[Number(index)]) : token) + match[3]
}
/** Utility formatting follows the mounted provider's root language. */
export function tr(source: string, ...values: Array<string | number>) { return translate(currentLocale(),source,...values) }
