import {useRef,useState} from 'react'
import {Download,FileCheck2} from 'lucide-react'
import {hex,prefix} from '../logic.mjs'
import {CopyText} from './frame.jsx'

const names={'darwin-arm64':'Mac · Apple silicon','linux-x64':'Ubuntu · x86-64','linux-arm64':'Ubuntu · ARM64'}
function suggested(){
  if(/Mac/.test(navigator.platform))return 'darwin-arm64'
  return /arm|aarch/i.test(navigator.platform)?'linux-arm64':'linux-x64'
}

function Instructions({chosen,t}){
  const picker=useRef(null)
  const [check,status]=useState(null)
  const mac=chosen.host==='darwin-arm64'
  const start='bash "Open bOS.command"'
  // Only process a bounded file of the right size, locally. Never keep
  // its name, contents or digest in storage or send them to a server.
  async function verify(e){
    const file=e.target.files?.[0]
    e.target.value=''
    if(!file||check==='reading')return
    if(file.size!==chosen.bytes||file.size>96*2**20)return status('wrongFile')
    status('reading')
    try{
      const data=await file.arrayBuffer()
      const digest=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',data)))
      status(digest===chosen.sha?'checkedFile':'wrongFile')
    }catch{status('readFailed')}
  }
  return <div className="kit-guide">
    <p>{t('verifyHere')}</p>
    <input ref={picker} type="file" accept=".gz,.tgz,application/gzip" hidden onChange={verify} aria-label={t('verifyFile')}/>
    <button className="copy pick-file" type="button" disabled={check==='reading'} onClick={()=>picker.current.click()}>
      <FileCheck2/>{t('verifyFile')}
    </button>
    <div role="status" className={'file-result '+(check??'')}>{check&&t(check)}</div>
    {(!check||check==='checkedFile')&&<>
      <p>{t(mac?'onMac':'onLinux')}</p>
      <code className="command" dir="ltr">{start}</code>
      <CopyText t={t} value={start} label={t('copyLaunch')}/>
      <p>{t('localOwner')}</p>
      <p>{t('carry')}</p>
      <code className="command" dir="ltr">{start} --prepare</code>
    </>}
    <p dir="ltr">SHA-256 · {chosen.file}</p>
    <code dir="ltr">{chosen.sha}</code>
  </div>
}

export function Local({kits,t,model,choose}){
  const [id,select]=useState(suggested)
  const info=useRef(null)
  const hosts=kits.filter(item=>item.model===model)
  const chosen=hosts.find(item=>item.host===id)??hosts[0]
  return <section className="stack local-kit">
    <div className="kit-choice">
      <label className="field">{t('device')}
        <select id="device" dir="ltr" value={chosen.host} onChange={e=>{info.current.open=false;select(e.target.value)}}>
          {hosts.map(k=><option key={k.host} value={k.host}>{names[k.host]}</option>)}
        </select>
      </label>
      <label className="field">{t('edition')}
        <select id="edition" dir="ltr" value={model} onChange={e=>{info.current.open=false;choose(e.target.value)}}>
          {[...new Set(kits.map(k=>k.model))].map(k=><option key={k} value={k}>Qwen {k.toUpperCase()}</option>)}
        </select>
      </label>
    </div>
    <p className="note" aria-live="polite">{t(model==='9b'?'largePack':'firstPack')}</p>
    <a className="cta" download={chosen.file} href={prefix+'kit/'+chosen.sha+'.tar.gz'} onClick={()=>{info.current.open=true}}>
      <Download/>{t('pack')} · {Math.ceil(chosen.bytes/1000000)} {t('mb')}
    </a>
    <details ref={info}>
      <summary>{t('unpack')}</summary>
      <Instructions key={chosen.sha} chosen={chosen} t={t}/>
    </details>
  </section>
}
