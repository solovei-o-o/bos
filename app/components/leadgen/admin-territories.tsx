'use client'
import {ukText} from '../i18n/uk.ts'

import { CheckCircle2,Download,History,MapPin,RotateCcw,Upload,X } from 'lucide-react'
import { useCallback,useEffect,useLayoutEffect,useRef,useState } from 'react'
import { maxZipBytes,maxZips,territoryPath,zipDiff,zipList,type Coverage,type Territory } from '../../lib/adu-territories'
import { jsonBody } from '../api'
import { useI18n } from '../i18n'
import { errorText } from './api'
import type { Api } from './types'
import { Alert,Busy } from './ui'

function download(partner:Territory){
  const body=partner.zips.join('\n')+'\n'
  const url=URL.createObjectURL(new Blob([body],{type:'text/plain;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url
  link.download=partner.name+'_'+partner.zips.length+'.txt'
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),5000)
}

function Codes({label,list,tone}:{label:string;list:string[];tone?:'bad'|'warn'|'good'}){
  if(!list.length)return null
  return <details className="az-list" data-tone={tone}>
    <summary>{label} · {list.length}</summary>
    <div dir="ltr" role="region" aria-label={label} tabIndex={0}><bdi dir="ltr">{list.join(', ')}</bdi></div>
  </details>
}

export function AdminTerritories({apiClient,onClose}:{apiClient:Api;onClose:()=>void}){
  const {locale}=useI18n()
  const l=(en:string,ru:string,he:string)=>({uk:ukText(ru),en,ru,he})[locale]
  const [state,setState]=useState<Coverage>()
  const [selected,select]=useState<string>()
  const [term,setTerm]=useState('')
  const [draft,setDraft]=useState<string|null>(null)
  const [approved,confirmEdit]=useState(false)
  const [restore,setRestore]=useState<number|null>(null)
  const [error,setError]=useState('')
  const [fileError,setFileError]=useState(false)
  const [saved,setSaved]=useState<number>()
  const [busy,setBusy]=useState(true)
  const [mustRefresh,setRefresh]=useState(false)
  const modal=useRef<HTMLDialogElement>(null)
  const file=useRef<HTMLInputElement>(null)
  const text=useRef<HTMLTextAreaElement>(null)
  const intent=useRef('')
  const reload=useCallback((signal?:AbortSignal)=>apiClient<Coverage>(territoryPath,{signal})
    .then(next=>{
      if(signal?.aborted)return
      setState(next)
      setRefresh(false)
      setRestore(null)
      setError('')
      confirmEdit(false)
      intent.current=''
    }).catch(cause=>{
      if(signal?.aborted)return
      setRefresh(true)
      setError(errorText(cause))
    }).finally(()=>{if(!signal?.aborted)setBusy(false)}),[apiClient])
  useLayoutEffect(()=>{
    const dialog=modal.current!
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  useEffect(()=>{
    const c=new AbortController()
    void reload(c.signal)
    return ()=>c.abort()
  },[reload])
  const partner=state?.partners.find(p=>p.memberId===selected)??state?.partners[0]
  const field=draft??partner?.zips.join(', ')??''
  const parsed=zipList(field)
  const diff=zipDiff(state?.partners??[],partner?.memberId??'',parsed.zips)
  const dirty=!!(diff.added.length||diff.removed.length||parsed.invalid.length)
  const canEdit=!!(partner?.available&&state?.active&&!mustRefresh)
  const valid=!!(dirty&&canEdit&&!busy&&!fileError&&parsed.zips.length&&parsed.zips.length<=maxZips
    &&!parsed.invalid.length&&!diff.conflicts.length)
  const lookup=term.trim().match(/^(\d{5})(?:-\d{4})?$/)?.[1]
  const match=lookup&&state?.partners.find(p=>p.zips.includes(lookup))
  const noPartner=l('No partner covers this ZIP','ZIP вне зон партнёров','אין שותף למיקוד זה')
  const prompt=l('Discard the unsaved ZIP list?','Отменить несохранённые изменения ZIP?','לבטל את שינויי המיקודים שלא נשמרו?')
  const discard=()=>!dirty||window.confirm(prompt)
  const close=()=>{if((!busy&&discard())||(busy&&!state))onClose()}
  function change(value:string|null,from:number|null=null){
    setFileError(false)
    setDraft(value)
    setRestore(from)
    setError('')
    setSaved(undefined)
    confirmEdit(false)
    intent.current=''
  }
  const invalidFile=l('Choose a UTF-8 TXT or CSV up to 128 KB with one ZIP column.',
    'Выберите TXT или CSV в UTF-8 до 128 КБ с одной колонкой ZIP.','יש לבחור קובץ TXT או CSV בקידוד UTF-8 עד 128 KB עם עמודת מיקוד אחת.')
  async function upload(input:File){
    if(busy||!discard())return
    confirmEdit(false)
    if(!/\.(txt|csv)$/i.test(input.name)||input.size>maxZipBytes){setFileError(true);return}
    setBusy(true)
    setError('')
    try {
      const value=new TextDecoder('utf-8',{fatal:true}).decode(await input.arrayBuffer())
      if(!value.trim())throw new Error()
      change(value)
    }catch{setFileError(true)}
    finally{setBusy(false)}
  }
  async function restoreBefore(revision:number){
    if(!partner||busy||!discard())return
    setBusy(true)
    confirmEdit(false)
    setError('')
    try{
      const previous=await apiClient<Coverage>(territoryPath+'?revision='+revision)
      const old=previous.partners.find(a=>a.memberId===partner.memberId)
      if(!old||previous.revision!==revision)throw new Error()
      change(old.zips.join(', '),revision)
      text.current?.scrollIntoView({block:'center'})
    }catch(e){setError(errorText(e))}
    finally{setBusy(false)}
  }
  async function save(){
    if(!state||!partner||!approved||!valid)return
    setBusy(true)
    setError('')
    intent.current ||= crypto.randomUUID()
    try{
      const result=await apiClient<{revision:number}>(territoryPath,{method:'POST',...jsonBody({
        revision:state.revision,partnerId:partner.memberId,zips:parsed.zips,requestId:intent.current,
        restoredFrom:restore,confirmed:true,
      })})
      change(null)
      setSaved(result.revision)
      setRefresh(true)
      await reload()
    }catch(e){
      const code=(e as {code?:string})?.code
      if(code==='adu_territory_conflict'||code==='adu_territory_overlap'){
        setRefresh(true)
        setError(l('Coverage or access changed. Reload and check your draft against the new list.',
          'Зоны или доступ изменились. Обновите данные и сверьте черновик с новым списком.',
          'הכיסוי או הגישה השתנו. יש לרענן ולבדוק את הטיוטה מול הרשימה החדשה.'))
      }else setError(errorText(e))
      confirmEdit(false)
      setBusy(false)
    }
  }
  const closeLabel=l('Close','Закрыть','סגירה')
  const version=l('Version','Версия','גרסה')
  return <dialog ref={modal} className="admin-account-editor az" aria-labelledby="adu-zone-title" onCancel={e=>{e.preventDefault();close()}}>
    <header><h2 id="adu-zone-title">{l('Group B partner ZIPs','Зоны партнёров Group B','מיקודי שותפי Group B')}</h2>
      <button type="button" className="lr-secondary admin-icon-action" aria-label={closeLabel} onClick={close} disabled={!!state&&busy}><X size={16} aria-hidden="true"/></button>
    </header>
    <section aria-busy={busy}>
      {busy&&!state&&<Busy/>}
      {saved!==undefined&&<Alert>{l('Saved future coverage','Новые зоны сохранены','נשמר הכיסוי להבא')} · {version} {saved}</Alert>}
      {error&&<Alert error>{error}</Alert>}
      {fileError&&<Alert error>{invalidFile}</Alert>}
      {mustRefresh&&<button type="button" className="lr-secondary" disabled={busy} onClick={()=>{setBusy(true);void reload()}}>
        {l('Refresh coverage','Обновить зоны','רענון כיסוי')}</button>}
      {state&&partner&&<>
        <label className="az-lookup">
          <span><MapPin size={15} aria-hidden="true"/>{l('Check a saved ZIP','Проверить ZIP','בדיקת מיקוד שמור')}</span>
          <input dir="ltr" inputMode="numeric" autoComplete="off" value={term} maxLength={10} placeholder="00000" onChange={e=>setTerm(e.target.value)}/>
          <output>{!term?<>{version} {state.revision}</>:!lookup?l('Enter 5 digits','Введите 5 цифр','יש להזין 5 ספרות')
            :match?<>{match.name}{(!match.available||!state.active)&&<> · {l('Unavailable','Недоступен','לא זמין')}</>}</>:noPartner}</output>
        </label>
        <div className="az-choice" role="group" aria-label={l('Partner','Партнёр','שותף')}>
          {state.partners.map(a=><button key={a.memberId} type="button" className="lr-secondary" disabled={busy} aria-pressed={a.memberId===partner.memberId}
            onClick={()=>{if(partner.memberId!==a.memberId&&discard()){change(null);select(a.memberId)}}}>
            <strong>{a.memberId===partner.memberId&&<CheckCircle2 size={15} aria-hidden="true"/>}{a.name}</strong><span>{a.zips.length} ZIP</span>
          </button>)}
        </div>
        {!mustRefresh&&!canEdit&&<Alert error>{l('This desk or partner is inactive. You can still view the saved list.',
          'Деск или партнёр неактивен. Сохранённый список доступен для просмотра.','הצוות או השותף אינם פעילים. ניתן לצפות ברשימה השמורה.')}</Alert>}
        <div className="az-tools">
          <button type="button" className="lr-secondary" onClick={()=>download(partner)} disabled={busy}>
            <Download size={15} aria-hidden="true"/>{l('Download saved ZIPs','Скачать текущие ZIP','הורדת מיקודים שמורים')}</button>
          <button type="button" className="lr-secondary" onClick={()=>file.current?.click()} disabled={!canEdit||busy}>
            <Upload size={15} aria-hidden="true"/>{l('Load TXT or CSV','Загрузить TXT или CSV','טעינת TXT או CSV')}</button>
          <input hidden ref={file} type="file" accept=".txt,.csv" onChange={e=>{
            const current=e.target.files?.[0]
            e.target.value=''
            if(current)void upload(current)
          }}/>
        </div>
        <label className="az-editor">{l('Full ZIP list for','Полный список ZIP для','רשימת מיקודים מלאה עבור')} {partner.name}
          <textarea dir="ltr" ref={text} rows={4} autoComplete="off" spellCheck={false} value={field} readOnly={!canEdit||busy}
            onChange={e=>change(e.target.value)}
            onPaste={e=>{
              const length=field.length-e.currentTarget.selectionEnd+e.currentTarget.selectionStart+e.clipboardData.getData('text/plain').length
              if(length>maxZipBytes){e.preventDefault();confirmEdit(false);setFileError(true)}
            }}
            maxLength={maxZipBytes} aria-describedby="az-hint"/>
        </label>
        <small id="az-hint">{l('One column. Separate 5-digit ZIPs by spaces, commas or lines. The list replaces this partner’s entire area.',
          'По 5 цифр в каждом ZIP. Разделяйте пробелом, запятой или новой строкой. Список заменит всю зону этого партнёра.',
          'עמודה אחת של מיקודים בני 5 ספרות המופרדים ברווח, פסיק או שורה. הרשימה תחליף את כל אזור השותף.')}</small>
        <div className="az-summary" role="status">
          {restore!==null&&<strong>{l('Preview of version','Предпросмотр версии','תצוגה מקדימה של גרסה')} {restore} · {partner.name}</strong>}
          {!!parsed.duplicates&&<span>{l('Duplicates ignored','Дубликаты пропущены','כפילויות שדולגו')} · {parsed.duplicates}</span>}
          {!parsed.zips.length||parsed.zips.length>maxZips?<span className="az-error">{l('Enter 1–10,000 valid ZIPs','Нужно от 1 до 10 000 корректных ZIP','נדרשים 1–10,000 מיקודים תקינים')}</span>:
            <strong>{l('Unique ZIPs','Уникальные ZIP','מיקודים ייחודיים')} · {partner.zips.length}{dirty&&<> → {parsed.zips.length}</>}</strong>}
        </div>
        <div className="az-diff">
          <Codes label={l('Invalid values','Ошибки в списке','ערכים לא תקינים')} list={parsed.invalid} tone="bad"/>
          <Codes label={l('Assigned to another partner','Уже у другого партнёра','כבר אצל שותף אחר')} list={diff.conflicts} tone="bad"/>
          <Codes label={l('Add','Добавятся','להוספה')} list={diff.added} tone="good"/>
          <Codes label={l('Remove','Уберутся','להסרה')} list={diff.removed} tone="warn"/>
        </div>
        {dirty&&<label className="az-approve">
          <input type="checkbox" checked={approved} disabled={!valid} onChange={e=>confirmEdit(e.target.checked)}/>
          <span>{l('Apply to future handoffs only. Sent jobs stay with the original partner.',
            'Применить к будущим передачам. Отправленные заявки останутся у прежнего партнёра.',
            'להחיל על העברות עתידיות בלבד. עבודות שנשלחו יישארו אצל השותף המקורי.')}</span>
        </label>}
        <footer>
          {draft!==null&&<button type="button" className="lr-secondary" disabled={busy} onClick={()=>change(null)}>
            <RotateCcw size={15} aria-hidden="true"/>{l('Reset draft','Сбросить черновик','איפוס טיוטה')}</button>}
          <button type="button" className="lr-primary" disabled={!approved||!valid} onClick={()=>void save()}>
            {l('Save ZIPs','Сохранить ZIP','שמירת מיקודים')} · {partner.name}</button>
        </footer>
        <details className="az-log">
          <summary><History size={15} aria-hidden="true"/> {l('Recent changes','Последние изменения','שינויים אחרונים')} · {state.history.length}</summary>
          {!state.history.length&&<small>{l('Original list. No edits yet.','Исходный список. Правок пока нет.','רשימה מקורית. עדיין לא נערכו שינויים.')}</small>}
          {state.history.map(h=><div key={h.revision}>
            <div><strong>{version} {h.revision} · {state.partners.find(a=>a.memberId===h.partnerId)?.name} · <bdi dir="ltr">+{h.added} −{h.removed}</bdi></strong>
              <small><time dateTime={h.at}>{new Intl.DateTimeFormat(locale,{year:'numeric',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZoneName:'short'}).format(new Date(h.at))}</time> · <bdi>{h.author||l('Owner or former admin','Владелец или бывший администратор','בעלים או מנהל לשעבר')}</bdi></small>
              {h.restoredFrom!==null&&<small>{l('Restored from version','Из версии','שוחזר מגרסה')} {h.restoredFrom}</small>}
            </div>
            {h.partnerId===partner.memberId&&<button type="button" className="lr-secondary" disabled={busy||!canEdit}
              onClick={()=>void restoreBefore(h.revision-1)}>
              {l('Preview version','Сравнить с версией','תצוגה מקדימה של גרסה')} {h.revision-1}</button>}
          </div>)}
        </details>
      </>}
    </section>
  </dialog>
}
