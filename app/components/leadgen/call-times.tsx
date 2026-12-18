'use client'

import { useI18n } from '../i18n'
import { formatCallTimes } from './desk-time'

export { formatCallTimes, formatDeskTime } from './desk-time'

export function CallTimes({at,includeYear}:{at:string;includeYear?:boolean}) {
  const {locale}=useI18n()
  const times=formatCallTimes(at,locale,includeYear)
  if(!times.length)return <>—</>
  return <span className="call-times">
    {times.map(({timeZone,label,value},index)=><time key={timeZone} dateTime={at}>
      {index>0&&<br/>}{label} · <bdi>{value}</bdi>
    </time>)}
  </span>
}
