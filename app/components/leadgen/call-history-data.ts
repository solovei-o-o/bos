import { phoneSearchDigits } from '../../lib/phone-search'
import { civilCalendar } from '../../lib/civil-calendar'
import { historyLineHeader, isTelnyxMissed, telnyxPhonePath, type TelnyxCall } from '../../lib/telnyx'
import type { ProviderCall, RecordingPage } from './recording-copy'
import type { Api } from './types'

const calendars={LA:civilCalendar(null),Kyiv:civilCalendar('Europe/Kyiv'),UTC:civilCalendar('UTC')}
type Zone=keyof typeof calendars
export type Period = { from:string; to:string; zone?:Zone }
export function initialHistoryPeriod(zone:Zone='LA',now=Date.now()):Period {
  const to=calendars[zone].date(now)
  const from=new Date(Date.parse(to)-29*86400000).toISOString().slice(0,10)
  return {from,to,zone}
}
export function historyBounds(period:Period) {
  // Unlabelled API dates retain their original UTC meaning.
  const calendar=calendars[period.zone??'UTC']
  return {since:calendar.boundary(period.from),until:calendar.boundary(period.to,1)}
}
export type Provider = 'Telnyx' | 'VoiceMOM'
export type HistoryRow = {
  key: string; at: string; provider: Provider; desk: string; projectId: string
  phone: string | null; name: string | null; agent: string | null; line: string
  inbound: boolean; missed: boolean; unseen: boolean; outcome: string
  seconds: number | null; audio: string | null; canDownload?: boolean
  incident?: {
    final?: 'no_contact' | 'unreachable' | 'unknown'
    first?: { agent: string | null; cause: 'no_contact' | 'unreachable' | 'unknown' }
    fresh?: boolean
  }
}

export function telnyxRow(c: TelnyxCall): HistoryRow {
  const missed = isTelnyxMissed(c)
  const final = c.direction === 'inbound' && c.outcome === 'unavailable'
  const transferred = c.direction === 'inbound' && c.forwardReason === 'unavailable'
  return {
    key: 'telnyx:' + c.id, provider: 'Telnyx', at: c.offeredAt, desk: c.project, projectId: c.projectId,
    phone: c.remoteNumber, name: null, agent: c.manager, line: c.lineNumber,
    inbound: c.direction === 'inbound', missed, unseen: missed && !c.seen,
    outcome: c.voicemail ? 'voicemail' : c.outcome,
    incident: final || transferred ? {
      final: final ? c.unavailableReason ?? 'unknown' : undefined,
      first: transferred ? {agent: c.forwardedFrom ?? null, cause: c.forwardUnavailableReason ?? 'unknown'} : undefined,
    } : undefined,
    seconds: c.answeredAt && c.endedAt ? Math.max(0, (Date.parse(c.endedAt) - Date.parse(c.answeredAt)) / 1000) : null,
    audio: c.recording ? telnyxPhonePath + '/recordings/' + c.id : null,
  }
}

// The supervisor feed exposes outbound extensions only. NO ANSWER is not a missed incoming call.
export function voiceRow(c: ProviderCall): HistoryRow {
  return {
    key: 'mom:' + c.id, provider: 'VoiceMOM', at: c.startedAt, desk: c.projectName, projectId: c.projectId,
    phone: c.phone, name: c.leadName, agent: c.operatorName, line: c.extension,
    inbound: false, missed: false, unseen: false, outcome: c.disposition,
    seconds: c.talkSeconds, audio: c.audioUrl,
    canDownload: c.canDownload === true && !!c.leadId && !!c.audioUrl,
  }
}

export function mergeHistory(period: Period, ...groups: HistoryRow[][]) {
  const {since,until}=historyBounds(period)
  const min=Date.parse(since),max=Date.parse(until)
  const rows = new Map<string, HistoryRow>()
  for (const group of groups) for (const row of group) {
    const at=Date.parse(row.at)
    if(at>=min&&at<max) rows.set(row.key, row)
  }
  return [...rows.values()].sort((a,b) => Date.parse(b.at) - Date.parse(a.at) || b.key.localeCompare(a.key))
}

// First poll establishes the baseline. Highlight a new affected call for one refresh,
// even when it was already visible as ringing or was answered after a transfer.
export function updateLiveHistory(period: Period, previous: HistoryRow[] | null, calls: TelnyxCall[]) {
  const rows = mergeHistory(period,previous ?? [],calls.map(telnyxRow))
  if (!previous) return rows
  const known = new Set(previous.filter(row=>row.incident).map(row=>row.key))
  return rows.map(row=>row.incident ? {...row,incident:{...row.incident,fresh:!known.has(row.key)}} : row)
}

export function matchesSearch(row: HistoryRow, query: string) {
  const text = query.trim().toLowerCase()
  if (!text) return true
  const digits=phoneSearchDigits(text)
  return [row.name, row.phone, row.agent, row.incident?.first?.agent, row.line].some(v => v?.toLowerCase().includes(text)) ||
    (!!digits && [row.phone, row.line].some(v => v?.replace(/\D/g,'').includes(digits)))
}

type TelnyxPage = { calls: TelnyxCall[]; nextBefore?: string | null; available?: boolean }
export async function historyPage(api: Api, provider: Provider, period: Period, signal: AbortSignal, cursor?: string, line?: string) {
  const {since,until}=historyBounds(period)
  if (provider === 'VoiceMOM') {
    const page = cursor || '1'
    // VoiceMOM accepts inclusive UTC dates. Keep the exact instants in mergeHistory.
    const to=new Date(Date.parse(until)-1).toISOString().slice(0,10)
    const params = new URLSearchParams({from:since.slice(0,10),to,page})
    const data = await api<RecordingPage>('/api/leadgen/supervisor/calls?' + params, {signal})
    if (data.available === false) return {rows:[],next:null,unavailable:true}
    // Date padding and permission filtering can produce an empty intermediate page.
    return {rows: data.calls.map(voiceRow), next: data.hasMore ? String(Number(page) + 1) : null}
  }
  // Unlike the live phone snapshot this view reads only the requested range.
  const before = cursor || until + '|' + '0'.repeat(32)
  const params=new URLSearchParams({view:'history',since,before})
  const data = await api<TelnyxPage>(telnyxPhonePath + '?' + params,
    {signal,headers:line?{[historyLineHeader]:line}:undefined})
  if (data.available === false) return {rows:[],next:null,unavailable:true}
  if (data.nextBefore === before) throw Error(provider)
  const next = data.nextBefore && Date.parse(data.nextBefore.split('|')[0]) >= Date.parse(since) ? data.nextBefore : null
  return {rows: data.calls.map(telnyxRow), next}
}
