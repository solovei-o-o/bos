'use client'

import {registerLanguages} from '../i18n/uk.ts'
import {useEffect, useId, useRef, useState} from 'react'
import {ClipboardList, X} from 'lucide-react'
import {Popover} from 'radix-ui'
import {useI18n} from '../i18n'
import {adminBase, errorText} from '../leadgen/api'
import {LeadQuestionnaire} from '../leadgen/questionnaire'
import type {Api, QuestionnaireAnswer} from '../leadgen/types'
import {Alert} from '../leadgen/ui'
import './lead-form-popover.css'

const copy = registerLanguages({
  en: {message:'Customer’s message',loading:'Loading form answers…', empty:'No answers were submitted with this form.'},
  ru: {message:'Комментарий клиента',loading:'Загружаем ответы из формы…', empty:'В этой форме нет ответов.'},
  he: {message:'הודעת הלקוח',loading:'התשובות מהטופס נטענות…', empty:'לא נשלחו תשובות בטופס הזה.'},
})

type SourceForm={questionnaire:QuestionnaireAnswer[]|null;formComment:string|null}

function FormAnswers({leadId,apiClient}:{leadId:string; apiClient:Api}) {
  const {locale,t} = useI18n()
  const [form,setForm] = useState<SourceForm|null>(null)
  const [error,setError] = useState('')
  const [attempt,retry] = useState(0)
  useEffect(()=>{
    const controller=new AbortController()
    void apiClient<SourceForm>(adminBase+'/leads/'+encodeURIComponent(leadId)+'/questionnaire',{signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted)setForm(result)})
      .catch(cause=>{if(!controller.signal.aborted)setError(errorText(cause))})
    return ()=>controller.abort()
  },[leadId,apiClient,attempt])
  if(error)return <Alert error>{t(error)} <button type="button" className="ma-inline" onClick={()=>{setError('');retry(n=>n+1)}}>{t('Повторить')}</button></Alert>
  if(form===null)return <p className="lg-help" role="status">{copy[locale].loading}</p>
  if(!form.formComment&&!form.questionnaire?.length)return <p className="lg-help" role="status">{copy[locale].empty}</p>
  return <>
    {form.formComment&&<section className="desk-form-comment"><h3>{copy[locale].message}</h3><p dir="auto">{form.formComment}</p></section>}
    {!!form.questionnaire?.length&&<LeadQuestionnaire items={form.questionnaire}/>}
  </>
}

type Props={
  leadId:string; name:string; count:number; apiClient:Api; anchor:HTMLButtonElement|null
  onOpen:(button:HTMLButtonElement)=>void; onClose:()=>void
}
export function LeadFormPopover({leadId,name,count,apiClient,anchor,onOpen,onClose}:Props) {
  const {t,dir}=useI18n(),title=useId()
  const trigger=useRef<HTMLButtonElement>(null)
  const label=t('Открыть анкету: {0}',name)
  return <Popover.Root open={!!anchor} modal={false} onOpenChange={open=>{
    if(open){if(trigger.current)onOpen(trigger.current)}
    else onClose()
  }}>
    <Popover.Trigger asChild><button ref={trigger} type="button" className="desk-questionnaire-button" aria-label={[t('Анкета'),count || null,name].filter(Boolean).join(' ')}
      title={t('Анкета клиента')} data-record-action={label} onClick={event=>event.stopPropagation()}>
      <ClipboardList size={15} aria-hidden="true"/>{t('Анкета')}{count>0&&<>{' '}<span>{count}</span></>}
    </button></Popover.Trigger>
    {anchor&&<Popover.Portal container={anchor.closest<HTMLElement>('.manager-workspace')??undefined}>
      <Popover.Content className="desk-lead-form-popover" dir={dir} aria-labelledby={title} align="start" sideOffset={5}
        collisionPadding={8} hideWhenDetached onClick={event=>event.stopPropagation()}
        onCloseAutoFocus={event=>{
          // The next row action may have already focused its own editor.
          const focused=document.activeElement
          if(focused&&focused!==document.body&&focused!==trigger.current)event.preventDefault()
        }}
        onKeyDown={event=>{if(event.key!=='Escape')event.stopPropagation()}}>
        <header>
          <h2 id={title}>{t('Анкета клиента')} <small dir="auto">{name}</small></h2>
          <Popover.Close asChild><button type="button" className="desk-form-close" aria-label={t('Закрыть')} title={t('Закрыть')}><X size={16} aria-hidden="true"/></button></Popover.Close>
        </header>
        <div className="desk-form-answers"><FormAnswers leadId={leadId} apiClient={apiClient}/></div>
      </Popover.Content>
    </Popover.Portal>}
  </Popover.Root>
}
