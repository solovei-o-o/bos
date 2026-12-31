'use client'
import {useEffect,useState} from 'react'
import {api} from '../api'
import {productionRelease,releasePath,type ProductionRelease} from '../../lib/production-release'

export function useProductionRelease(enabled=true):ProductionRelease {
  const [release,setRelease] = useState(productionRelease)
  useEffect(()=>{
    if(!enabled)return
    const controller=new AbortController()
    let nextCheck=0
    async function refresh() {
      if(document.hidden || Date.now()<nextCheck) return
      nextCheck=Date.now()+5*60_000
      try {
        const result=await api<ProductionRelease>(releasePath,{signal:controller.signal})
        if(!controller.signal.aborted && result && Number.isSafeInteger(result.version) && result.version>0 && /^\d{4}-\d{2}-\d{2}$/.test(result.verifiedOn))setRelease(result)
      } catch { /* Keep the last verified version visible during a network failure. */ }
    }
    void refresh()
    const timer=setInterval(refresh,5*60_000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
  },[enabled])
  return release
}
