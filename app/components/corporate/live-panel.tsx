'use client'
import {useI18n} from '../i18n'
import {launchText} from './launch-copy'
export {useLivePanel} from '../use-live-panel'

export function PanelState({error,reload}:{error:boolean;reload:()=>void}){
  const {locale}=useI18n();
  return <p role={error?'alert':'status'}>{launchText(locale,error?'error':'loading')} {error&&<button type="button" onClick={reload}>{launchText(locale,'retry')}</button>}</p>;
}
