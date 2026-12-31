'use client'
import {useSettings} from './device-store'
import {ukText} from '../i18n/uk.ts'
import {useEffect,useState} from 'react'
export const accentNames={
  onyx:{uk:ukText('Оникс и золото'), ru:'Оникс и золото',en:'Onyx & gold',he:'אוניקס וזהב'},
  graphite:{uk:ukText('Графит'), ru:'Графит',en:'Graphite',he:'גרפיט'},
  champagne:{uk:ukText('Шампань'), ru:'Шампань',en:'Champagne',he:'שמפניה'},
  ocean:{uk:ukText('Океан'), ru:'Океан',en:'Ocean',he:'אוקיינוס'},
  sage:{uk:ukText('Шалфей'), ru:'Шалфей',en:'Sage',he:'מרווה'},
} as const
export type Accent=keyof typeof accentNames
export type SalesStyle={accent:Accent;classic:boolean}
const defaults:Record<'onyx'|'ocean',SalesStyle>={
  onyx:{accent:'onyx',classic:false},
  ocean:{accent:'ocean',classic:false},
}
export function useSalesStyle(reviewPreview:boolean,defaultAccent:keyof typeof defaults) {
  const settings=useSettings()
  const initial=defaults[defaultAccent]
  const [style,setStyle]=useState<SalesStyle>(initial)
  useEffect(()=>{
    function read(){
      try {
        const value=JSON.parse(settings.get('sales')||'null')
        setStyle(value&&Object.hasOwn(accentNames,value.accent)?{accent:value.accent,classic:reviewPreview&&value.classic===true}:initial)
      }catch{setStyle(initial)}
    }
    read()
    return settings.watch('sales',read)
  },[settings,reviewPreview,initial])
  function update(next:SalesStyle){
    const value={accent:next.accent,classic:reviewPreview&&next.classic}
    setStyle(value)
    void settings.save('sales',JSON.stringify(value))
  }
  return [reviewPreview||!style.classic?style:{...style,classic:false},update] as const
}
