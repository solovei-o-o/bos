'use client'
import {Suspense,useState} from 'react'
import {Boxes,LoaderCircle,PackagePlus,RefreshCw} from 'lucide-react'
import {useI18n} from '../../i18n'
import {viewChunk} from '../space/view-chunks'
import {localSeat} from '../../../lib/server-seat'
import {labels} from './labels'

const Overlay=viewChunk(()=>import('./OfficeSetup'))
export function PackageButton({className='ym-btn',connectors=false,updated}:{className?:string;connectors?:boolean;updated?:()=>void}){
  const lang=useI18n().locale
  const {word}=labels(lang)
  const [open,show]=useState(false),[saved,done]=useState(false)
  if(!localSeat)return null
  const Icon=saved?RefreshCw:connectors?PackagePlus:Boxes
  return <>
    <button type="button" className={className} aria-haspopup="dialog" data-packages={connectors?'connectors':'apps'}
      onClick={()=>{done(false);show(true)}}><Icon size={17}/>{saved?word('finished'):connectors?word('browse'):word('title')}</button>
    {open&&<Suspense fallback={<LoaderCircle size={16}/>}>
      <Overlay {...{lang,connectors,updated}} exit={changed=>{show(false);if(changed)done(true)}}/>
    </Suspense>}
  </>
}
