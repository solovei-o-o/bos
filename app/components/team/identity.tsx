'use client'
import {surfaceTitle} from '../../lib/surface-release'
import {Languages} from 'lucide-react'
import {ui} from '../i18n/interface'
import {localeMetadata,type Locale} from '../i18n'

import {Wordmark} from '../wordmark'
export {Wordmark}

export type BrandInfo={company:string,demo?:boolean,brand:{tone:string,mark:string,revision:number}}
export function Brand({home,info}:{home:()=>void;info?:BrandInfo}){
  const demo=info?.demo&&info.company.endsWith(' · DEMO')
  if(info)return <button type="button" className="ym-brand bos-brand" data-bos="company" onClick={home} title={info.company+' · bOS Core'} aria-label={info.company+' · bOS Core'}>
    <i aria-hidden>{info.brand.mark||[...info.company][0]?.toLocaleUpperCase()}</i>
    <bdi><strong dir="auto">{demo?info.company.slice(0,-7):info.company}</strong><small className="ax-release" dir="ltr">{surfaceTitle}{demo?' · DEMO':''}</small></bdi>
  </button>
  return <button type="button" className="ym-brand" onClick={home} title={'Workspace '+surfaceTitle} aria-label="Workspace bOS"><Wordmark/></button>
}

export function Language({locale,disabled=false,onChange}:{locale:Locale;disabled?:boolean;onChange:(value:Locale)=>void}){
  return <label className="ya-locale" title={ui('Мова інтерфейсу')}>
    <Languages size={16}/><bdi>{locale.toUpperCase()}</bdi>
    <select value={locale} disabled={disabled} aria-label={ui('Мова інтерфейсу')} onChange={e=>onChange(e.target.value as Locale)}>
      {(['uk','ru','he','en'] as const).map(code=><option key={code} value={code}>{localeMetadata[code].label}</option>)}
    </select>
  </label>
}
