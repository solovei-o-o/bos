import type {ComponentProps} from 'react'
import {useI18n} from '../../../i18n'
import {TaskAction} from './TaskAction'
import './webdesk.css'

export default function QuickTask(props:ComponentProps<typeof TaskAction>){
  return <div dir={useI18n().dir} className="wd-shell wd-action-host"><TaskAction {...props}/></div>
}
