// Only public, allow-listed preferences go in the address. No account data.
;(()=>{
 const one=(s,p=document)=>p.querySelector(s)
 const all=(s,p=document)=>[...p.querySelectorAll(s)]
 const panels=all('[data-place]')
 const menus=all('header details')
 function close(except){
   for(const node of menus)if(node!==except)node.open=false
 }
 document.addEventListener('keydown',e=>{
   if(e.key==='Escape'){
     const current=menus.find(node=>node.open)
     if(current){close();one('summary',current).focus()}
   }
 })
 document.addEventListener('click',e=>close(e.target.closest('header a')?null:e.target.closest('header details')))
 document.addEventListener('focusin',e=>close(e.target.closest('header details')))
 for(const link of all('[data-process-link]'))link.hidden=false
 const walkthrough=one('#workflows')
 if(walkthrough){
   const parts=all('[data-part]',walkthrough),pages=all('[data-process]',walkthrough)
   function choose(part){
     for(const button of parts)button.setAttribute('aria-pressed',String(button===part))
     for(const page of pages)page.hidden=page.dataset.process!==part.dataset.part
   }
   for(const button of parts)button.addEventListener('click',()=>choose(button))
   for(const page of pages){
     const select=one('select',page)
     const update=()=>{for(const panel of all('[data-walk]',page))panel.hidden=!!select&&panel.dataset.walk!==select.value}
     if(select)select.addEventListener('change',update)
     update()
   }
   for(const flow of all('[data-walk]',walkthrough)){
     const checkboxes=all('input',flow)
     function progress(){
       const done=checkboxes.filter(el=>el.checked).length
       one('progress',flow).value=done
       one('output',flow).textContent=done+' / '+checkboxes.length
       flow.dataset.done=String(done===checkboxes.length)
     }
     function reset(){for(const el of checkboxes)el.checked=false;progress()}
     flow.addEventListener('change',progress)
     one('[data-restart]',flow).addEventListener('click',reset)
     reset()
   }
   walkthrough.hidden=false
   const section=()=>{
     const hash=['#products','#workflows','#tour'].includes(location.hash)?location.hash:''
     for(const link of all('[data-lang]'))link.hash=hash
   }
   section()
   addEventListener('hashchange',section)
   if(location.hash==='#workflows')walkthrough.scrollIntoView()
 }
 if(!panels.length)return
 const join=one('#join')
 let previous=''
 function show(){
   let [where,chip,model]=location.hash.slice(1).split('/')
   if(where==='team'||where==='join'){for(const a of all('[data-lang]'))a.hash='join';join.open=true;join.scrollIntoView({block:'center'});one('summary',join).focus();return}
   const group=panels.filter(p=>p.dataset.place===where)
   const panel=group.find(p=>p.dataset.chip===chip)||group[0]||panels[0]
   where=panel.dataset.place;chip=panel.dataset.chip
   const rows=all('[data-model]',panel)
   const chosen=rows.find(node=>node.dataset.model===model)||rows[0]
   model=chosen.dataset.model
   for(const p of panels)p.hidden=p!==panel
   for(const node of rows)node.setAttribute('aria-pressed',String(node===chosen))
   for(const node of all('[data-for]',panel))node.hidden=node.dataset.for!==model
   for(const a of all('[data-go]')){
     if(a.dataset.go===where)a.setAttribute('aria-current','location')
     else a.removeAttribute('aria-current')
   }
   previous=where+'/'+chip+'/'+model
   for(const a of all('[data-lang]'))a.hash=previous
 }
 function select(hash){
   history.replaceState(null,'',location.pathname+'#'+hash)
   show()
 }
 for(const p of panels){
   for(const b of all('[data-model]',p))b.onclick=()=>select(p.dataset.place+'/'+p.dataset.chip+'/'+b.dataset.model)
   for(const b of all('[data-choice]',p))b.onclick=()=>{
     select(p.dataset.place+'/'+b.dataset.choice+'/'+previous.split('/')[2])
     one('.pick:not([hidden]) [data-choice][aria-pressed=true]').focus({preventScroll:true})
   }
 }
 try{
   const t=JSON.parse(sessionStorage.getItem('bos.x.order.v1'))?.at
   if(Number.isSafeInteger(t)&&Date.now()>=t&&Date.now()-t<21600000)one('.resume').hidden=false
 }catch{}
 window.addEventListener('hashchange',show)
 show()
})()
