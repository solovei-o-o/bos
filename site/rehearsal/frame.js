// No browser or system credentials. Only the parent can select the
// disposable role. All office requests stay within this tab.
function store(){
  const data=new Map()
  return {key:n=>Array.from(data.keys())[n]??null,get length(){return data.size},
    getItem:k=>data.get(String(k))??null,setItem:(k,v)=>data.set(String(k),String(v)),
    removeItem:k=>data.delete(String(k)),clear:()=>data.clear()}
}
for(const k of ['localStorage','sessionStorage'])Object.defineProperty(window,k,{value:store()})
for(const k of ['serviceWorker','credentials','locks'])Object.defineProperty(navigator,k,{value:undefined})
Object.defineProperty(window,'indexedDB',{value:undefined})
Object.defineProperty(document,'cookie',{get:()=>'',set:()=>{}})
let channel,sequence=0
const active=new Map()
const disabled=()=>channel?.postMessage({op:'disabled'})
const navigate=path=>!window.dispatchEvent(new CustomEvent('ym:open',{detail:path,cancelable:true}))
window.open=()=>{disabled();return null}
document.addEventListener('click',e=>{
  const a=e.target.closest?.('a[href]')
  if(!a||a.href.startsWith('blob:')&&a.hasAttribute('download'))return
  const link=new URL(a.href)
  if(link.origin===location.origin&&link.hash&&link.pathname===location.pathname)return
  if(e.defaultPrevented)return
  e.preventDefault()
  if(link.origin===location.origin&&/^\/(crm|buyer|admin|core|owner|manager|access|tech|operations)\/?$/.test(link.pathname)){
    if(navigate(link.pathname+link.search))return
  }
  disabled()
})
window.fetch=async function(input,init={}){
  const r=new Request(input,init),url=new URL(r.url)
  if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))return new Response(null,{status:403})
  const id=++sequence,headers={}
  for(const key of ['content-type','accept','x-bos-if-current','x-astra-panel','x-garage-call','x-ym-history-line']){
    if(r.headers.has(key))headers[key]=r.headers.get(key)
  }
  const data={id,op:'api',path:url.pathname+url.search,method:r.method,headers,body:r.body?await r.text():null}
  return new Promise((resolve,reject)=>{
    const cancel=()=>{active.delete(id);channel.postMessage({op:'cancel',id});reject(new DOMException('Aborted','AbortError'))}
    if(r.signal.aborted)return cancel()
    r.signal.addEventListener('abort',cancel,{once:true})
    active.set(id,m=>{
      r.signal.removeEventListener('abort',cancel)
      active.delete(id)
      if(m.status>=500)window.dispatchEvent(new CustomEvent('bos-demo-error',{detail:{path:url.pathname,status:m.status}}))
      if(m.status===403&&m.text?.includes('demo_scope'))disabled()
      resolve(new Response([204,205,304].includes(m.status)?null:m.text??null,{status:m.status,headers:m.headers}))
    })
    channel.postMessage(data)
  })
}
function prepare(e){
  if(channel||e.source!==parent||e.origin!==location.origin||!e.ports[0]||e.data?.op!=='seat')return
  window.removeEventListener('message',prepare)
  const {lang,path}=e.data
  channel=e.ports[0]
  channel.onmessage=({data})=>{
    if(data.op==='refresh')window.dispatchEvent(new Event('bos-refresh'))
    else if(data.op==='goto'){
      if(!navigate(data.path))channel.postMessage({op:'busy'})
    }else active.get(data.id)?.(data)
  }
  document.documentElement.lang=lang
  document.documentElement.dir=lang==='he'?'rtl':'ltr'
  localStorage.setItem('leadgen.locale.v1',lang)
  history.replaceState(null,'',path)
  const update=()=>channel.postMessage({op:'route',view:new URL(location.href).searchParams.get('view')})
  for(const key of ['replaceState','pushState']){
    const fn=history[key].bind(history)
    history[key]=(...args)=>{fn(...args);update()}
  }
  addEventListener('popstate',update)
  const watch=new MutationObserver(()=>{
    if(document.querySelector('.ym.ya[data-page],.bs-guest,[data-bs=message],.bs-customer')){
      watch.disconnect()
      channel.postMessage({op:'ready'})
    }
  })
  watch.observe(document.getElementById('root'),{childList:true,subtree:true})
  import('/demo/assets/BOS_ENTRY_FILE').catch(()=>channel.postMessage({op:'failed'}))
}
window.addEventListener('message',prepare)
if(window.parent!==window)parent.postMessage({op:'frame'},location.origin)
else location.replace('/demo/')
