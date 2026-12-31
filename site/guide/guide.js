'use strict'
document.querySelector('.lang select')?.addEventListener('change',e=>{
  const key=e.target.value
  if(!['uk','en','he','ru'].includes(key))return
  const rest=location.pathname.split('/guide/')[1]||''
  if(/^(?:[a-z-]+\/)?$/.test(rest))location.assign((key==='uk'?'':'/'+key)+'/guide/'+rest)
})
document.querySelector('.copy')?.addEventListener('click',async e=>{
  const b=e.currentTarget,source=document.querySelector('#request'),out=document.querySelector('[role=status]')
  try{
    await navigator.clipboard.writeText(source.textContent)
    out.textContent=b.dataset.ok
  }catch{
    const selection=window.getSelection(),range=document.createRange()
    range.selectNodeContents(source)
    selection.removeAllRanges()
    selection.addRange(range)
    out.textContent=b.dataset.fail
  }
})
