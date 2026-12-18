import {createRoot} from 'react-dom/client'
import {config as configureValidation} from 'zod/v4/core'
// Both the local workspace and the disposable web demo disallow eval.
configureValidation({jitless:true})
const root=createRoot(document.getElementById('root')!)
if(location.pathname==='/crm'&&location.search==='?join'){
  const token=location.hash.slice(1)
  history.replaceState(null,'','/crm?join')
  void import('./components/team/Join').then(({default:Join})=>root.render(<Join token={token}/>))
}else if(location.pathname==='/tour'){
  void import('./components/service/Tour').then(({default:Tour})=>root.render(<Tour/>))
}else if(/^\/work-order\/?$/.test(location.pathname)||(/^\/client\/?$/.test(location.pathname)&&location.hash.startsWith('#hnd_'))){
  const job=location.pathname.startsWith('/work-order')
  const credential=location.hash.slice(1)
  history.replaceState(null,'',location.pathname+location.search)
  void import('./components/service/Dispatch').then(({default:Dispatch})=>root.render(<Dispatch job={job} credential={credential}/>))
}else if(/^\/(visit|client)\/?$/.test(location.pathname)){
  const join=new URLSearchParams(location.hash.slice(1)).get('join')??''
  if(location.hash)history.replaceState(null,'',location.pathname+location.search)
  void import('./components/service/Guest').then(({default:Guest})=>root.render(<Guest invite={join}/>))
}else{
  void import('./components/leadgen/entry').then(({LeadgenApp})=>root.render(<LeadgenApp/>))
}
