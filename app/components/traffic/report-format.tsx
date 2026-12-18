import {localizedDate} from '../i18n/interface'
import {financeTimeZone} from '../../lib/traffic-report-view'

const usd = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'})
export const formatMoney = (minor:number) => usd.format(minor/100)
const reportTime=localizedDate({timeZone:financeTimeZone,month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
export function EventTime({value}:{value:string}){
  return <time dateTime={value}>{reportTime.format(new Date(value))} LA</time>
}
