import { callbackInstants, clientWall, clientZone, nextWallDay } from '../../lib/callback-time.ts'
import { localeFormat, type Locale } from '../i18n/core.ts'

export const shiftBase = '/api/leadgen/shifts/'
export const dispositions = ['booked', 'callback', 'not_qualified', 'no_answer', 'hang_up', 'wrong_number'] as const
export type Disposition = (typeof dispositions)[number]
export type AgentState = 'available' | 'on_call' | 'wrap_up' | 'break' | 'lunch' | 'away' | 'offline'
export type CallState = 'offered' | 'answered' | 'ended' | 'rona' | 'busy' | 'overflow' | 'failed'
  | 'voicemail' | 'unrouted' | 'missed' | 'unavailable' | 'declined' | 'canceled' | 'pending_cdr'
export type Direction = 'inbound' | 'outbound'
export type Project = { id: string; name: string }
export type Agent = { userId: string; name: string }
export type Shift = {
  id: string
  projectId: string
  state: AgentState
  startedAt: string
  stateSince: string
  autoAway: boolean
  plannedEnd?: string | null
  dueAt?: string | null
}
export type Attendance = {
  projects: Project[]
  shift: Shift | null
  activeOutboundCallId?: string | null
  serverTime: string
}
export type Metrics = {
  offered: number
  answered: number
  rona: number
  busyOverflow: number
  booked: number
  outboundCalls: number
  outboundAnswered: number
  outboundBooked: number
}
export type LiveRow = Agent &
  Metrics & {
    projectId: string
    shiftId: string
    state: AgentState
    stateSince: string
    startedAt: string
    alerts: ('long_break' | 'auto_away')[]
  }
export type ReportRow = Agent &
  Metrics & {
    outsideOutbound: number
    outsideInbound: number
    outsideConfirmed: number
    outsideBooked: number
    crmConfirmed: number
    voicemail: number
    unavailable: number
    pendingCdr: number
    missed: number
    transfers: number
    unrouted: number
    telnyxLegs: number
    voiceMomLegs: number
    otherLegs: number
    clockedSeconds: number
    workedSeconds: number
    breakSeconds: number
    lunchSeconds: number
    answerRate: number | null
    bookingRate: number | null
    outboundBookingRate: number | null
  }
export type CallRow = Agent & {
  id: string
  projectId: string
  direction: Direction
  state: CallState
  line: string | null
  provider: 'telnyx' | 'voicemom' | 'pbx'
  forwarded: 'sent' | 'received' | null
  confirmed: 0 | 1
  shiftId: string | null
  offeredAt: string
  answeredAt: string | null
  endedAt: string | null
  ringSeconds: number | null
  disposition: Disposition | null
  audioUrl?: string | null
  verifiedAnswered?: boolean | null
}
export type Coverage = { state: 'observed' | 'unverified'; lastEventAt: string | null }
export type Directory = { projects: Project[]; agents: Agent[]; serverTime: string; inboundCoverage?: Coverage }
export type Wallboard = {
  projects: Project[]
  agents: LiveRow[]
  roster?: Agent[]
  serverTime: string
  inboundCoverage?: Coverage
  timeZone?: string
}
export type Report = Directory & { callScope: 'shift' | 'all'; telnyxConfigured: boolean; rows: ReportRow[]; from: string; to: string; activity?: {day: string; outbound: number; answered: number}[] }
export type ShiftLogRow = Agent & {
  id: string; projectId: string; startedAt: string; endedAt: string | null; state: AgentState;
  revision:number; plannedStart:string|null; plannedEnd:string|null; dueAt:string|null; observedEnd:string|null;
  autoClosed:number; pending:number; unscheduled:number; reviewedAt:string|null; changes:number
}
export type AttendanceHistory = Directory & { rows: ShiftLogRow[]; page: number; hasMore: boolean }
export type History = Directory & { rows: CallRow[]; page: number; hasMore: boolean }

export function duration(seconds: number | null) {
  if (seconds === null || !Number.isFinite(seconds)) return '—'
  const total = Math.max(0, Math.floor(seconds))
  return [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}
const dateFormatters = new Map<Locale, Intl.DateTimeFormat>()
export function deskDate(locale: Locale, value: string | null) {
  if (!value) return '—'
  let formatter = dateFormatters.get(locale)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(localeFormat(locale), {
      timeZone: clientZone,
      timeZoneName: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    })
    dateFormatters.set(locale, formatter)
  }
  return formatter.format(new Date(value))
}
export const inboundResults=['missed','answered','busyOverflow','lineOffline','unrouted'] as const
export function initialFilters(now: Date | number = Date.now()) {
  const today = clientWall(now).slice(0, 10)
  const start = new Date(today + 'T00:00:00Z')
  start.setUTCDate(start.getUTCDate() - 6)
  return {
    projectId: '',
    userId: '',
    direction: '',
    inboundResult: '',
    disposition: '',
    attendance: '',
    from: start.toISOString().slice(0, 10),
    to: today
  }
}
export type Filters = ReturnType<typeof initialFilters>
export function queryString(filters: Filters) {
  const from = callbackInstants(filters.from + 'T00:00:00')[0]
  const to = callbackInstants(nextWallDay(filters.to + 'T00:00:00'))[0]
  const params = new URLSearchParams({ from, to })
  for (const name of ['projectId', 'userId', 'direction', 'inboundResult', 'disposition', 'attendance'] as const)
    if (filters[name]) params.set(name, filters[name])
  return params.toString()
}
