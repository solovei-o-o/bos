import {useDraftField} from '../../../useDraftField'
import {useEffect,useState} from 'react'
import {Check,Copy} from 'lucide-react'
import {modelAddress} from '../../../../../engine/agents/model-address.mjs'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'

// Only identifiers safe to place in the displayed terminal command. The
// server never receives these fields. Config is applied by its operator.
export function useModelAddress(){
  const [model,identify]=useState(''),[port,listen]=useState('8081')
  const {allowedModel,allowedPort}=modelAddress(model,port,location.port)
  return {model,identify,port,listen,allowedModel,allowedPort}
}

export function ModelFields({address}:{address:ReturnType<typeof useModelAddress>}){
  const w=words(useI18n().locale)
  const {model,identify,port,listen,allowedModel,allowedPort}=address
  const name=useDraftField<HTMLInputElement>(model),number=useDraftField<HTMLInputElement>(port)
  return <>
    <div>
      <label>{w('Модель','Модель','Model','מודל')}<input data-model-id dir="ltr" spellCheck={false} autoComplete="off" maxLength={118} ref={name}
        placeholder="office-model" onChange={e=>identify(e.target.value)} aria-invalid={!!model&&!allowedModel}/></label>
      <label>{w('Порт','Порт','Port','פורט')}<input dir="ltr" inputMode="numeric" autoComplete="off" ref={number} maxLength={5} onChange={e=>listen(e.target.value)} aria-invalid={!allowedPort}/></label>
    </div>
    {(!allowedPort||!!model&&!allowedModel)&&<p role="alert">{w('Перевір ID моделі та окремий порт від 1024 до 65535.',
      'Проверь ID модели и отдельный порт от 1024 до 65535.','Check the model ID and choose a separate port from 1024 to 65535.',
      'בדקו את מזהה המודל ובחרו פורט נפרד בין 1024 ל־65535.')}</p>}
  </>
}

export function CommandLine({line}:{line:string}){
  const w=words(useI18n().locale)
  const [copied,result]=useState<boolean>()
  useEffect(()=>result(undefined),[line])
  async function copy(){
    try{await navigator.clipboard.writeText(line);result(true)}
    catch{result(false)}
  }
  return <>
    {line&&<div className="wd-code" dir="ltr"><code>{line}</code>
      <button type="button" className="wd-button" aria-label={w('Копіювати','Копировать','Copy','העתקה')} onClick={copy}>
        {copied?<Check/>:<Copy/>}</button></div>}
    {copied===false&&<p role="alert">{w('Виділи текст команди й скопіюй.','Выдели текст команды и скопируй.','Select the command and copy it.','סמנו את הפקודה והעתיקו אותה.')}</p>}
  </>
}
