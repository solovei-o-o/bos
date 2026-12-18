'use client'
import { createContext, useContext, useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { MaintenanceNotice } from './maintenance-notice'
import { ChevronDown, Languages } from 'lucide-react'
import { currentLocale, defaultLocale, isLocale, localeMetadata, localePreferenceKey, preferenceLocale, translate, type Locale } from './core'
export { currentLocale, localeFormat, tr, translate, localeMetadata, type Locale } from './core'

type LanguageContext = { locale: Locale; setLocale: (locale: Locale) => void; t: (source: string, ...values: Array<string | number>) => string; dir: 'rtl' | 'ltr' }
const Context = createContext<LanguageContext>({locale:defaultLocale,setLocale:()=>undefined,t:(source,...values)=>translate(defaultLocale,source,...values),dir:localeMetadata[defaultLocale].dir})
const changeEvent='bos:language'
function subscribe(change:()=>void){
 window.addEventListener(changeEvent,change)
 return ()=>window.removeEventListener(changeEvent,change)
}
function applyLocale(next:Locale){
 const root=document.documentElement
 if(root.lang===next&&root.dir===localeMetadata[next].dir)return
 root.lang=next
 root.dir=localeMetadata[next].dir
 window.dispatchEvent(new Event(changeEvent))
}
function setLocale(next:Locale){
 if(!isLocale(next))return
 try { localStorage.setItem(localePreferenceKey,next) } catch { /* Continue in this tab. */ }
 applyLocale(next)
}
export function I18nProvider({children, showMaintenanceNotice = false}: {children: ReactNode; showMaintenanceNotice?: boolean}) {
 const locale=useSyncExternalStore(subscribe,currentLocale,()=>defaultLocale)
 useLayoutEffect(()=>{
  let saved:string|null=null
  try { saved=localStorage.getItem(localePreferenceKey) } catch {}
  applyLocale(preferenceLocale(saved))
 },[])
 const value=useMemo<LanguageContext>(()=>({locale,setLocale,t:(source,...values)=>translate(locale,source,...values),dir:localeMetadata[locale].dir}),[locale])
 return <Context.Provider value={value}><div className="lux-locale-root" lang={locale} dir={value.dir}>{showMaintenanceNotice&&<MaintenanceNotice locale={locale}/>}{children}</div></Context.Provider>
}
export function useI18n() { return useContext(Context) }
export function LanguageSwitcher({className=''}: {className?:string}) {
 const {locale,setLocale,t}=useI18n()
 return <label className={`lux-language ${className}`}><Languages size={17} aria-hidden="true"/><span className="lg-sr-only">{t('Язык интерфейса')}</span><select aria-label={t('Язык интерфейса')} value={locale} onChange={event=>{if(isLocale(event.target.value))setLocale(event.target.value)}}><option value="uk">Українська</option><option value="ru">Русский</option><option value="he">עברית</option><option value="en">English</option></select><ChevronDown size={14} aria-hidden="true"/></label>
}
