import {useEffect,useRef,useState} from 'react'
import {prefix} from '../logic.mjs'
import {defaults,examplesFor,downloadFor,horizon,quoteTTL,scenarios} from '../prices.mjs'

import {models} from '../../../engine/runtime/x/catalog.mjs'
const hash=(address=location.hash)=>/^#cost\/(uk|en|he|ru)(?:\/(auto|trial|work|month))?(?:\/(28))?(?:\/(35b|9b|4b))?$/.exec(address)
export const priceRoute=hash()

async function loadPrices(stop,model){
  const res=await fetch(prefix+(model==='35b'?'market.json':'market-'+model+'.json'),{cache:'no-store',credentials:'omit',
    redirect:'error',referrerPolicy:'no-referrer',signal:stop})
  if(!res.ok)throw Error('Missing prices')
  const data=await res.json()
  if(!Array.isArray(data?.offers)||data.offers.length>8||!Number.isSafeInteger(data.at)||
    !Number.isSafeInteger(data.now)||data.now<data.at-5000||data.now-data.at>quoteTTL*1000+10000||
    !Array.isArray(data.additional??[])||(data.additional?.length??0)>24||
    !data.offers.concat(data.additional??[]).every(g=>g&&typeof g.gpu==='string'&&typeof g.region==='string'&&
      g.hourly>0&&g.ram>=models[model].vram*1000&&[g.ram,g.hourly,g.storage,g.down,g.up,g.ends].every(x=>Number.isFinite(x)&&x>=0)))
    throw Error('Invalid prices')
  return {...data,received:Date.now()}
}

export function useCosts(lang,allowed,checkout,model='35b',onModel){
  const [shown,show]=useState(!!priceRoute&&allowed)
  const [inputs,setInputs]=useState({...defaults,model,down:downloadFor(model),...horizon(!!priceRoute?.[3],defaults.work),scenario:priceRoute?.[2]||defaults.scenario})
  const [selection,pick]=useState(null)
  const [wider,expand]=useState(null)
  const [prices,setMarket]=useState(null)
  const market=prices?.model===model?prices:null
  const [tick,request]=useState(0)
  const [pending,wait]=useState(false)
  const [clock,now]=useState(Date.now)
  const trigger=useRef(null)
  const visible=shown&&allowed
  const needed=allowed&&(visible||checkout)
  const url=()=>location.pathname+'#cost/'+lang+(inputs.scenario===defaults.scenario&&!inputs.weeks&&model==='35b'?'':'/'+inputs.scenario)+(inputs.weeks?'/28':'')+(model==='35b'?'':'/'+model)
  const update=delta=>{
    setInputs(old=>({...old,...delta}))
    if(delta.scenario||'weeks' in delta){pick(null);expand(null)}
  }
  function selectModel(id){
    if(model===id||!Object.hasOwn(models,id))return
    pick(null);expand(null);setMarket(null)
    update({model:id,down:downloadFor(id),idle:null})
    onModel?.(id)
  }
  const browse=value=>{expand(value);pick(null)}
  const reload=()=>request(n=>n+1)
  const at=market?.received?market.now+Math.max(0,clock-market.received):clock
  const expired=!!market&&!market.example&&at-market.at>quoteTTL*1000
  useEffect(()=>{
    if(!allowed)show(false)
    function navigate(event){
      const link=hash(new URL(event.newURL).hash)
      if(link&&allowed){
        const scenario=link[2]||defaults.scenario
        selectModel(link[4]||'35b')
        if(scenarios.includes(scenario))update({scenario,...horizon(!!link[3],defaults.work)})
        show(true)
      }else show(false)
    }
    window.addEventListener('hashchange',navigate)
    return ()=>window.removeEventListener('hashchange',navigate)
  },[allowed,model])
  useEffect(()=>{
    if(visible)history.replaceState(null,'',url())
  },[visible,lang,inputs.scenario,inputs.weeks,model])
  useEffect(()=>{
    if(!visible)return
    window.scrollTo(0,0)
    document.getElementById('estimate-heading')?.focus({preventScroll:true})
    return ()=>{
      trigger.current?.focus({preventScroll:true})
      trigger.current?.scrollIntoView({block:'nearest'})
    }
  },[visible])
  useEffect(()=>{
    if(!needed){
      if(!market?.received)return
      const delay=quoteTTL*1000-(market.now-market.at)-(Date.now()-market.received)
      const expire=setTimeout(()=>now(Date.now()),Math.max(0,delay)+10)
      return ()=>clearTimeout(expire)
    }
    // Keep quotes stationary while reading. New offers only replace them
    // on entering the viewer, on checkout or after an explicit refresh.
    let stopped=false
    const controller=new AbortController()
    const timeout=setTimeout(()=>controller.abort(),10500)
    const timer=setInterval(()=>now(Date.now()),10000)
    wait(true)
    void loadPrices(controller.signal,model).catch(()=>({...examplesFor(model),example:true})).then(value=>{
      clearTimeout(timeout)
      if(!stopped){now(Date.now());setMarket({...value,model});wait(false)}
    })
    return ()=>{stopped=true;clearInterval(timer);clearTimeout(timeout);controller.abort()}
  },[needed,checkout,tick,model])
  function open(){
    if(!allowed)return
    if(!hash())history.pushState(null,'',url())
    show(true)
    if(needed&&(expired||market?.example))reload()
  }
  function close(){
    history.replaceState(null,'',location.pathname+(lang==='uk'?'':'#'+lang))
    show(false)
  }
  return {visible,market,model,selectModel,pending,inputs,update,selection,pick,wider,browse,at,expired,reload,open,close,trigger}
}
