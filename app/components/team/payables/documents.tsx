'use client'
import {useEffect,useState} from 'react'
import {Eye,FileCheck2,FileText,LoaderCircle,UploadCloud} from 'lucide-react'
import {maxFileBytes} from '../../../lib/messenger'
import {formats,type DocKind,type Dossier,type Support} from '../../../lib/payables'
import {requestTab,tabHeader} from '../../../lib/tab-session'
import {Modal,send,stamp,team,uid,useAction} from '../tools'
import {say as s} from '../portrait/copy'
import {files} from './copy'

const path=team+'ap-document'
const restricted=()=>s('Оберіть PDF, JPG або PNG до 5 МБ','Выберите PDF, JPG или PNG до 5 МБ','Choose PDF, JPG or PNG up to 5 MB','בחירת PDF, JPG או PNG עד 5 MB')
async function base64(file:File){
  if(!file.size||file.size>maxFileBytes||!formats.some(m=>m===file.type))throw Error(restricted())
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(String(reader.result).split(',')[1])
    reader.onerror=()=>reject(Error(restricted()))
    reader.readAsDataURL(file)
  })
}
export function Preview({file,id,close}:{file:Support;id:string;close:()=>void}){
  const [src,show]=useState(''),[failed,fail]=useState(false)
  useEffect(()=>{
    const abort=new AbortController()
    let url=''
    void (async()=>{
      const tab=await requestTab()
      const res=await fetch(path+'?'+new URLSearchParams({request:id,id:file.id}),{
        cache:'no-store',credentials:'same-origin',headers:tab?{[tabHeader]:tab}:{},signal:abort.signal,redirect:'error'})
      if(!res.ok||res.headers.get('Content-Type')?.split(';')[0]!==file.type)throw Error()
      const content=await res.blob()
      if(content.size!==file.size)throw Error()
      if(abort.signal.aborted)return
      url=URL.createObjectURL(content)
      show(url)
    })().catch(()=>{if(!abort.signal.aborted)fail(true)})
    return ()=>{abort.abort();if(url)URL.revokeObjectURL(url)}
  },[id,file.id,file.size,file.type])
  return <Modal title={file.name} onClose={close}>
    <div className="ymap-preview">
      <small>{files()[file.kind]} · {file.by} · {stamp(file.uploaded)}</small>
      {failed?<p className="ym-warning" role="alert">{s('Документ недоступний','Документ недоступен','Document unavailable','המסמך אינו זמין')}</p>:src?
        file.type==='application/pdf'?<iframe title={file.name} src={src} referrerPolicy="no-referrer"/>:
        // Only an in-memory, authenticated blob can be rendered. Never use a remote image optimizer.
        // eslint-disable-next-line @next/next/no-img-element
        <img alt={file.name} src={src}/>:<LoaderCircle size={22}/>}
      <small>SHA-256</small><code className="ymap-hash">{file.checksum}</code>
    </div>
  </Modal>
}
export function Documents({d,preview}:{d:Dossier;preview:(doc:Support)=>void}){
  const selected=[d.invoice?.invoiceFile,d.invoice?.receiptFile,d.invoice?.proof?.file]
  return d.documents.length?<section className="ym-card ymap-documents"><h3>{s('Файли','Файлы','Files','קבצים')} · {d.documents.length}</h3>
    {d.documents.map(file=><button className="ymap-document" type="button" key={file.id} onClick={()=>preview(file)}>
      {selected.includes(file.id)?<FileCheck2 size={18}/>:<FileText size={18}/>}
      <span><b>{file.name}</b><small>{files()[file.kind]} · {file.by} · {stamp(file.uploaded)}</small></span>
      <Eye size={15}/></button>)}
  </section>:null
}
export function Upload({d,kind,initial,required=false}:{d:Dossier;kind:DocKind;initial?:string|null;required?:boolean}){
  const action=useAction()
  const [pending,pick]=useState<Support>(),[selected,choose]=useState(initial??'')
  const docs=d.documents.filter(r=>r.kind===kind)
  if(pending&&!docs.some(v=>v.id===pending.id))docs.push(pending)
  const label=files()[kind]
  return <div className="ymap-upload">
    <label>{label}
      <select name={kind+'File'} aria-label={label} value={selected} required={required} onChange={e=>choose(e.target.value)}>
        <option value="">{s('Файл не вибрано','Файл не выбран','No file selected','לא נבחר קובץ')}</option>
        {docs.map(v=><option value={v.id} key={v.id}>{v.name}</option>)}
      </select>
    </label>
    <label className="ymap-picker">{action.busy?<LoaderCircle size={15}/>:<UploadCloud size={16}/>} {s('Додати','Добавить','Attach','צירוף')}
      <input type="file" accept={formats.join(',')} data-ap-kind={kind} aria-label={s('Додати файл','Добавить файл','Attach file','צירוף קובץ')+' · '+label}
        disabled={action.busy} onChange={e=>{
          const file=e.target.files?.[0]
          e.target.value=''
          if(file)void action.run(async()=>{
            const result=await send<Support>(path,{id:uid(),request:d.id,name:file.name,kind,data:await base64(file),type:file.type})
            pick(result);choose(result.id)
          })
        }}/>
    </label>
    {action.feedback}
  </div>
}
