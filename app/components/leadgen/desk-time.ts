import { clientZone } from '../../lib/callback-time'
import { localeMetadata, type Locale } from '../i18n/core'

const zones = [
  {timeZone:'Europe/Kyiv', label:{uk:'Київ',en:'Kyiv',ru:'Киев',he:'קייב'}},
  {timeZone:clientZone, label:{uk:'Лос-Анджелес',en:'Los Angeles',ru:'Лос-Анджелес',he:'לוס אנג׳לס'}},
] as const

function createFormatters(includeYear: boolean) {
  return zones.map(({timeZone,label})=>({
    timeZone,
    label,
    formats:Object.fromEntries(Object.entries(localeMetadata).map(([locale,{format}])=>[
      locale,new Intl.DateTimeFormat(format,{
        timeZone,month:'short',day:'numeric',year:includeYear?'numeric':undefined,
        hour:'2-digit',minute:'2-digit',hourCycle:'h23',
      }),
    ])),
  }))
}

const shortFormatters = createFormatters(false)
const fullFormatters = createFormatters(true)

// The admin date filters use calendar days in Los Angeles, independent of the device zone.
const deskClock = shortFormatters.find(item=>item.timeZone===clientZone)!
export function formatDeskTime(at: string, locale: Locale) {
  const instant=new Date(at)
  return Number.isFinite(instant.getTime()) ? deskClock.formats[locale].format(instant)+' LA' : '—'
}

export function formatCallTimes(at: string, locale: Locale, includeYear = false) {
  const instant=new Date(at)
  if(!Number.isFinite(instant.getTime()))return []
  return (includeYear?fullFormatters:shortFormatters).map(({timeZone,label,formats})=>({
    timeZone,label:label[locale],value:formats[locale].format(instant),
  }))
}
