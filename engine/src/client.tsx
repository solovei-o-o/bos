import type {ReactElement} from 'react'
import {readChunk} from './lib/view-loader'
import './components/service/start-retry.css'
import {createRoot} from 'react-dom/client'
import {config as configureValidation} from 'zod/v4/core'
// Both the local workspace and the disposable web demo disallow eval.
configureValidation({jitless:true})
const root=createRoot(document.getElementById('root')!)
// Once a guest or invite fragment is removed, a reload would lose it.
// Retry only the code import. Mount the access flow once after success.
function entry(load:()=>Promise<ReactElement>){
  let pending=false
  async function start(){
    if(pending)return
    pending=true
    const page=await readChunk(load)
    pending=false
    if(page)return root.render(page)
    const lang=navigator.language.split('-')[0]
    const [label,action]=lang==='uk'?['Не вдалося завантажити сторінку','Повторити']:lang==='ru'?
      ['Не удалось загрузить страницу','Повторить']:lang==='he'?['הדף לא נטען','ניסיון נוסף']:['This page did not load','Try again']
    root.render(<main className="bos-start-retry" dir={lang==='he'?'rtl':'ltr'}>
      <strong dir="ltr">bOS</strong><p role="alert">{label}</p>
      <button type="button" data-resume-load onClick={()=>void start()}>{action}</button>
    </main>)
  }
  void start()
}
if(location.pathname==='/crm'&&location.search==='?join'){
  const token=location.hash.slice(1)
  history.replaceState(null,'','/crm?join')
  entry(()=>import('./components/team/Join').then(({default:Join})=><Join token={token}/>))
}else if(location.pathname==='/tour'){
  entry(()=>import('./components/service/Tour').then(({default:Tour})=><Tour/>))
}else if(/^\/work-order\/?$/.test(location.pathname)||(/^\/client\/?$/.test(location.pathname)&&location.hash.startsWith('#hnd_'))){
  const job=location.pathname.startsWith('/work-order')
  const credential=location.hash.slice(1)
  history.replaceState(null,'',location.pathname+location.search)
  entry(()=>import('./components/service/Dispatch').then(({default:Dispatch})=><Dispatch job={job} credential={credential}/>))
}else if(/^\/(visit|client)\/?$/.test(location.pathname)){
  const join=new URLSearchParams(location.hash.slice(1)).get('join')??''
  if(location.hash)history.replaceState(null,'',location.pathname+location.search)
  entry(()=>import('./components/service/Guest').then(({default:Guest})=><Guest invite={join}/>))
}else{
  entry(()=>import('./components/leadgen/entry').then(({LeadgenApp})=><LeadgenApp/>))
}
