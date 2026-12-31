import {Suspense,useState} from 'react'
import {createPortal} from 'react-dom'
import {Workflow} from 'lucide-react'
import {useI18n} from '../../../i18n'
import {words} from '../../../../lib/journey'
import {viewChunk} from '../view-chunks'
import type {FlowProps} from './Workflows'

const Panel=viewChunk(()=>import('./Workflows'))

export function FlowOverlay(props:FlowProps&{close:()=>void}){
  return createPortal(<Suspense><Panel {...props}/></Suspense>,document.body)
}

export function FlowButton(props:FlowProps){
  const [shown,open]=useState(false)
  const w=words(useI18n().locale)
  const label=w('Робочі процеси','Рабочие процессы','Workflows','תהליכי עבודה')
  return <>
    <button className={props.current?'orb-flow':'wd-button'} type="button" aria-label={label} aria-haspopup="dialog"
      title={label} data-open-workflows data-workflow-guide={props.initial} aria-expanded={shown} onClick={()=>open(true)}>
      <Workflow aria-hidden/>{!props.current&&label}
    </button>
    {shown&&<FlowOverlay {...props} close={()=>open(false)}/>}
  </>
}
