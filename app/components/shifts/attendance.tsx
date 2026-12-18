'use client'
import { useEffect, useRef, useState } from 'react'
import { Clock3, RefreshCw } from 'lucide-react'
import { useI18n } from '../i18n'
import type { Api } from '../leadgen/types'
import { Busy } from '../leadgen/ui'
import { usePhoneDock } from '../leadgen/call-window'
import { shiftWords } from './copy'
import { controlWords } from './control-copy'
import { shiftBase, deskDate, type Attendance } from './model'
import { useShiftResource } from './resource'
import './shifts.css'

type Change =
  | { action: 'start'; projectId: string }
  | { action: 'end' | 'ready' | 'break' | 'lunch' | 'away'; shiftId: string }
export function AgentAttendance({ apiClient }: { apiClient: Api }) {
  const { locale } = useI18n(),
    w = shiftWords[locale]
  const dock = usePhoneDock()
  const { result, refresh, replace } = useShiftResource<Attendance>(apiClient, shiftBase + 'me', true)
  const [chosen, setChosen] = useState(''),
    [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<'actionError' | 'conflict' | 'denied' | null>(null)
  const writing = useRef(false),
    receipt = useRef<{ key: string; id: string } | null>(null)
  useEffect(() => {
    function changed() {
      void refresh()
    }
    window.addEventListener('crm:shift-changed', changed)
    return () => window.removeEventListener('crm:shift-changed', changed)
  }, [refresh])
  async function submit(change: Change) {
    if (writing.current) return
    writing.current = true
    setBusy(true)
    setMessage(null)
    const key = JSON.stringify(change)
    if (receipt.current?.key !== key) receipt.current = { key, id: crypto.randomUUID() }
    try {
      const next = await apiClient<Attendance>(shiftBase + 'action', {
        method: 'POST',
        body: JSON.stringify({ ...change, requestId: receipt.current.id })
      })
      replace(next)
      receipt.current = null
      window.dispatchEvent(new Event('crm:shift-changed'))
    } catch (err) {
      const status = (err as { status?: number })?.status
      setMessage(status === 403 ? 'denied' : status === 409 || status === 404 ? 'conflict' : 'actionError')
      if (status && status < 500) {
        receipt.current = null
        await refresh()
      }
    } finally {
      writing.current = false
      setBusy(false)
    }
  }
  async function finishOutbound(callId: string) {
    if (writing.current || dock.busy || !window.confirm(w.confirmFinish)) return
    writing.current = true
    setBusy(true)
    setMessage(null)
    try {
      await apiClient(shiftBase + 'outbound-sync', {
        method: 'POST',
        body: JSON.stringify({ callId, action: 'finish' })
      })
      await refresh()
      window.dispatchEvent(new Event('crm:shift-changed'))
    } catch {
      setMessage('actionError')
      await refresh()
    } finally {
      writing.current = false
      setBusy(false)
    }
  }
  const data = result?.data,
    shift = data?.shift
  const recoveryCallId = data?.activeOutboundCallId
  const projectId = data?.projects.find((p) => p.id === chosen)?.id || data?.projects[0]?.id || ''
  const deskName = (id: string) => data?.projects.find((p) => p.id === id)?.name || '—'
  const locked = busy || shift?.state === 'on_call' || Boolean(recoveryCallId)
  return (
    <section className="shift-attendance" aria-label={w.shift}>
      <div className="shift-bar">
        <h2>
          <Clock3 size={17} aria-hidden="true" />
          {w.shift}
        </h2>
        {!result ? (
          <Busy />
        ) : !data ? (
          <div role="alert">
            {result.status === 403 ? w.denied : w.unavailable}{' '}
            <button type="button" onClick={() => void refresh()}>
              <RefreshCw size={14} />
              {w.refresh}
            </button>
          </div>
        ) : (
          <>
            <span className="shift-state" data-state={shift?.state || 'offline'} role="status">
              {w[shift?.state || 'offline']}
            </span>
            {shift ? (
              <>
                <bdi>{deskName(shift.projectId)}</bdi>
                <small>
                  {w.started} <time dateTime={shift.startedAt}>{deskDate(locale, shift.startedAt)}</time>
                </small>
                {shift.plannedEnd&&<small>
                  {controlWords[locale].planned} · {controlWords[locale].end}{' '}
                  <time dateTime={shift.plannedEnd}>{deskDate(locale,shift.plannedEnd)}</time>
                </small>}
                <div className="shift-actions">
                  {(['ready', 'break', 'lunch', 'away', 'end'] as const).map((action) => (
                    <button
                      type="button"
                      key={action}
                      disabled={locked || (action === 'ready' ? 'available' : action) === shift.state}
                      onClick={() => void submit({ action, shiftId: shift.id })}
                    >
                      {w[action]}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                {data.projects.length > 1 ? (
                  <label className="shift-desk">
                    {w.desk}
                    <select
                      aria-label={w.desk}
                      value={projectId}
                      disabled={busy}
                      onChange={(e) => setChosen(e.target.value)}
                    >
                      {data.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <bdi>{data.projects[0]?.name || w.emptyDesk}</bdi>
                )}
                <button
                  type="button"
                  className="shift-start"
                  disabled={!projectId || locked}
                  onClick={() => void submit({ action: 'start', projectId })}
                >
                  {w.start}
                </button>
              </>
            )}
          </>
        )}
      </div>
      {shift?.state === 'on_call' && recoveryCallId && !dock.busy && (
        <button type="button" disabled={busy} onClick={() => void finishOutbound(recoveryCallId)}>
          {w.finishOrphan}
        </button>
      )}
      {shift?.autoAway && (
        <p className="shift-warning" role="status">
          {w.auto_away}
        </p>
      )}
      {message && (
        <p className="shift-warning" role="alert">
          {w[message]}
        </p>
      )}
    </section>
  )
}
