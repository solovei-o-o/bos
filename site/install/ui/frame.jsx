import {createRoot} from 'react-dom/client'
import {useEffect,useRef,useState} from 'react'
import {BookOpen,Globe,ChevronDown,X,Copy,Check,ArrowRight,ArrowUpRight,Eye,EyeOff,KeyRound,LoaderCircle} from 'lucide-react'
import {languages,phrases} from './words.mjs'

export function Jump({href,children,external=true}){
  return <a className="jump" href={href} target={external?'_blank':undefined} rel="noreferrer">{children}<ArrowUpRight aria-hidden="true"/></a>
}
export function CopyText({value,t,label=t('copy')}){
  const [copied,mark]=useState(false),[manual,setManual]=useState(false)
  useEffect(()=>{
    if(!copied)return
    const id=setTimeout(()=>mark(false),2400)
    return ()=>clearTimeout(id)
  },[copied])
  if(manual)return <input aria-label={label} autoFocus readOnly dir="ltr" value={value} onFocus={e=>e.target.select()}/>
  return <button type="button" className="copy" onClick={async()=>{
    try{await navigator.clipboard.writeText(value);mark(true)}catch{setManual(true)}
  }}>{copied?<Check/>:<Copy/>}{copied?t('copied'):label}</button>
}
export function Secret({t,id,children,icon=true,...props}){
  const [show,reveal]=useState(false)
  return <div className="field">{children}<div className="secret">
    {icon&&<KeyRound aria-hidden="true"/>}
    <input id={id} dir="ltr" type={show?'text':'password'} required autoComplete="off" autoCorrect="off" spellCheck={false} autoCapitalize="none" {...props}/>
    <button className="eye" type="button" aria-label={t(show?'hide':'reveal')} aria-pressed={show} aria-controls={id} onClick={()=>reveal(v=>!v)}>
      {show?<EyeOff/>:<Eye/>}
    </button>
  </div></div>
}
export function Primary({children,busy=false,disabled,...props}){
  return <button className="cta" type="submit" disabled={busy||disabled} aria-busy={busy} {...props}>
    {children}{busy?<LoaderCircle className="spin"/>:<ArrowRight className="arrow"/>}
  </button>
}
export function Warning({message}){
  return message?<p className="warning" role="alert">{message}</p>:null
}
export function Rates({t,value,onChange,available=['9b','4b','vast']}){
  return <label className="field">{t('type')}<select value={value} onChange={e=>onChange(e.target.value)}>
    {available.map(id=><option key={id} value={id}>
      {id==='web'?t('web'):id==='vast'?t('detached'):t('onVPS')+' · Qwen '+id.toUpperCase()}</option>)}
  </select></label>
}
export function Terms({t,checked,set}){
  return <label className="terms">
    <input type="checkbox" required checked={checked} onChange={e=>set(e.target.checked)}/>
    <span>{t('terms')} <a href="https://letsencrypt.org/repository/" target="_blank" rel="noreferrer">Let’s Encrypt</a> {t('certificate')}</span>
  </label>
}
const cards={
  '4B':'Qwen3.5-4B','9B':'Qwen3.5-9B','35B':'Qwen3.6-35B-A3B'
}
function GuideExtra({lang,t,source}){
  return <>
    <Jump href={(lang==='uk'?'/':'/'+lang+'/')+'cloud/'}>{t('offline')}</Jump>
    <details className="more-info">
      <summary>{t('modelInfo')}</summary>
      <p>{t('variant')}</p>
      <div className="cards-link" dir="ltr">
        {Object.entries(cards).map(([label,id])=><Jump key={id}
          href={'https://huggingface.co/HauhauCS/'+id+'-Uncensored-HauhauCS-Aggressive'}>Qwen {label}</Jump>)}
      </div>
      {source&&<>
        <p>{t('developers')}</p>
        <a className="jump dev-file" download="bOS-X.bundle" href={'./'+source.file}>
          {t('downloadCode')} · {Math.ceil(source.bytes/1000000)} {t('mb')}<ArrowUpRight aria-hidden="true"/>
        </a>
        <code dir="ltr">SHA-256 · {source.sha}</code>
        <code dir="ltr">git clone -b main bOS-X.bundle bOS-X</code>
      </>}
    </details>
  </>
}

export function mount(Component,{privateOffice=false,source=null}={}){
  const internal=privateOffice
  function Main(){
    const initial=location.hash.match(/^#(?:[a-f0-9]{64}\/)?(uk|en|ru|he)(?:\/(?:4b|9b|35b))?$/)?.[1]
    const [lang,change]=useState(initial||document.documentElement.lang||'uk')
    const {t,err,n}=phrases(lang)
    useEffect(()=>{
      if(internal)return
      function followPriceLanguage(event){
        const tag=/^#cost\/(uk|en|he|ru)(?:\/(trial|work|month))?(?:\/28)?(?:\/(?:35b|9b|4b))?$/.exec(new URL(event.newURL).hash)
        const apps=/^#apps\/(uk|en|he|ru)(?:\/(?:flow|add|set)\/[^/]*)?$/.exec(new URL(event.newURL).hash)
        if(tag||apps)change((tag??apps)[1])
      }
      window.addEventListener('hashchange',followPriceLanguage)
      return ()=>window.removeEventListener('hashchange',followPriceLanguage)
    },[])
    const dialog=useRef(null)
    const [localHelp,forLocal]=useState(false)
    function help(){
      forLocal(!internal&&location.hash.startsWith('#local/'))
      dialog.current?.showModal()
    }
    useEffect(()=>{
      document.documentElement.lang=lang
      document.documentElement.dir=lang==='he'?'rtl':'ltr'
      document.title='bOS X · '+(internal?t('identity'):t('title')+' '+t('ai'))
      if(!internal&&!/^#(?:own|local|cpu|cost|cloud)\//.test(location.hash))history.replaceState(null,'',location.pathname+(lang==='uk'?'':'#'+lang))
    },[lang])
    return <>
      <header>
        <a className="brand" dir="ltr" href={internal?undefined:lang==='uk'?'/':'/'+lang+'/'}><span>bOS <b>X</b></span></a>
        <nav><button className="help" type="button" onClick={help} aria-haspopup="dialog"><BookOpen/>{t('help')}</button>
          <label className="language"><Globe/><span>{languages[lang]}</span><ChevronDown/>
            <select aria-label={t('language')} value={lang} onChange={e=>change(e.target.value)}>
              {['Українська','English','Русский','עברית'].map((l,i)=><option key={l} value={Object.keys(languages)[i]}>{l}</option>)}
            </select>
          </label>
        </nav>
      </header>
      <main>
        <div className="art" aria-hidden="true"><img src="./office-x.webp" alt="" fetchPriority="high"/></div>
        <Component {...{lang,n,t,err}}/>
      </main>
      <dialog ref={dialog} aria-labelledby="help-title">
        <h2 id="help-title">{t('help')} <button type="button" aria-label={t('close')} onClick={()=>dialog.current?.close()}><X/></button></h2>
        <ol>{(localHelp?['localSelect','verifyHere','localStart','localOwner']:['detail1','detail2','detail3','detail4'])
          .map(k=><li key={k}>{t(k)}</li>)}</ol>
        {!localHelp&&<p>{t('recover')} <code dir="ltr">sudo bos-x-link</code></p>}
        {!internal&&<GuideExtra lang={lang} t={t} source={source}/>}
      </dialog>
    </>
  }
  createRoot(document.getElementById('root')).render(<Main/>)
}
