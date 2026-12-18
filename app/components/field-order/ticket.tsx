'use client'
import {useRef,useState,type ReactNode} from 'react'
import {flushSync} from 'react-dom'
import {Copy,Phone} from 'lucide-react'
import type {SharedComment} from '../../lib/lead-comments'
import {ticketText,type WorkerTicket} from '../../lib/field-order'
import {garageWorkTypes} from '../../lib/garage-visit'
import {useI18n} from '../i18n'

const fields = [
  ['name','Клиент'], ['appointment','Время выезда'], ['address','Адрес объекта'],
  ['phone','Телефон'], ['workType','Вид работ'], ['description','Описание заявки'],
  ['company','Компания'], ['notes','Заметки для исполнителя'],
] as const
const manualCopy='Выделите текст и скопируйте вручную.'

export function VisitTicket({ticket,comments=[],title,children,canCall=false,showFields=true,initialManualCopy=false,onCopyDraft}:{ticket:WorkerTicket;comments?:SharedComment[];title?:string;children?:ReactNode;canCall?:boolean;showFields?:boolean;initialManualCopy?:boolean;onCopyDraft?:()=>void}) {
  const {t}=useI18n()
  const contents=ticketText(ticket,comments)
  const [feedback,setFeedback]=useState({contents,message:initialManualCopy?manualCopy:''})
  const manual=useRef<HTMLTextAreaElement>(null),copyButton=useRef<HTMLButtonElement>(null)
  const result=feedback.contents===contents?feedback.message:''
  const workTypeLabel=garageWorkTypes.find(type=>type.value===ticket.workType)?.label

  async function copy() {
    // Mobile browsers require the system clipboard request during the original tap.
    try {
      await navigator.clipboard.writeText(contents)
      setFeedback({contents,message:'Скопировано.'})
      return
    } catch { /* Embedded and older browsers may only allow selection-based copying. */ }
    flushSync(()=>setFeedback({contents,message:manualCopy}))
    const field=manual.current
    if(!field)return
    field.focus({preventScroll:true})
    field.select()
    field.setSelectionRange(0,field.value.length)
    let wroteText=false
    const writeSelection=(event:ClipboardEvent)=>{
      if(!event.clipboardData)return
      event.clipboardData.setData('text/plain',contents)
      event.preventDefault()
      wroteText=true
    }
    const doc=field.ownerDocument
    doc.addEventListener('copy',writeSelection)
    try {
      if(doc.execCommand('copy')&&wroteText){
        copyButton.current?.focus({preventScroll:true})
        setFeedback({contents,message:'Скопировано.'})
      }
    } catch { /* The full order stays selected for native Copy. */ }
    finally {doc.removeEventListener('copy',writeSelection)}
  }

  return <div className="wo-preview">
    <div className={title?"wo-ticket-actions wo-ticket-heading":"wo-ticket-actions"}>
      {title&&<h3>{title}</h3>}
      {canCall&&/^\+?\d[\d ()-]{6,22}$/.test(ticket.phone)&&<a data-record-action className="wo-contact" href={'tel:'+ticket.phone.replace(/[^+\d]/g,'')}><Phone size={16} aria-hidden="true"/>{t('Позвонить клиенту')}</a>}
      <button ref={copyButton} data-record-action type="button" className={title?"lr-primary":"lr-secondary"} onClick={()=>{void copy();onCopyDraft?.()}}>
        <Copy size={16} aria-hidden="true"/>{t(title?'Скопировать всю заявку':'Скопировать заявку')}
      </button>
    </div>
    {result&&<p role="status">{t(result)}</p>}
    {result===manualCopy&&<textarea ref={manual} className="wo-ticket wo-ticket-plain" aria-label={t('Заявка на выезд')}
      rows={8} value={contents} dir="ltr" autoFocus readOnly onFocus={e=>e.currentTarget.select()}/>}
    {children}
    {showFields&&<dl className="wo-ticket wo-ticket-fields">
        {fields.map(([key,label])=><div key={key}>
          <dt>{t(label)}</dt>
          <dd><bdi dir={key==='phone'?'ltr':'auto'}>{key==='workType'&&workTypeLabel?t(workTypeLabel):ticket[key]||'—'}</bdi></dd>
        </div>)}
      </dl>}
  </div>
}
