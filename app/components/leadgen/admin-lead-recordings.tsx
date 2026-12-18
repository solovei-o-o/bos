'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Headphones, RefreshCw, X } from 'lucide-react'
import { useI18n } from '../i18n'
import { callDisposition, recordingCopy, talkDuration, type ProviderCall } from './recording-copy'
import { CallTimes } from './call-times'
import { RecordingScope } from './recording-scope'
import { RecordingPlayer } from './recording-player'
import type { Api } from './types'
import './lead-recordings-dialog.css'

type Props = {
  name: string
  leadId: string
  apiClient: Api
  onClose: () => void
  endpoint?: string
  allowDownload?: boolean
  inspectAccess?: boolean
  timeZone?: string
}

type Page = {
  calls: Pick<ProviderCall, 'id' | 'startedAt' | 'disposition' | 'talkSeconds' | 'audioUrl'>[]
  hasMore: boolean
  partial?: boolean
  available?: boolean
}

export function AdminLeadRecordings({ name, leadId, apiClient, onClose, endpoint, inspectAccess = false, allowDownload = true, timeZone }: Props) {
  const { locale } = useI18n()
  const words = recordingCopy[locale]
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ data?: Page; path: string; revision: number; providerDown?: boolean; denied?: boolean }>()
  const url = endpoint ?? '/api/leadgen/leads/' + encodeURIComponent(leadId) + '/recordings'
  const path = url + (url.includes('?') ? '&' : '?') + 'page=' + page
  const current = result?.path === path && result.revision === revision ? result : undefined
  const data = current?.data
  const calls = data?.calls.filter(call => call.audioUrl) ?? []
  const formatter = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone })
  const reload = () => setRevision(value => value + 1)
  const empty = data?.available === false ? words.notLinked : data?.hasMore ? words.nextAudio :
    page > 1 ? words.moreAudio : words.nothingReady
  const message = current?.providerDown ? words.partial : current?.denied ? words.denied : words.listFailed

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    apiClient<Page>(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ data, path, revision })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ path, revision,
        providerDown:error?.code==='recording_provider_unavailable',denied:error?.status===403||error?.status===401 })
    })
    return () => controller.abort()
  }, [apiClient, path, revision])

  return <dialog className="lead-recordings-dialog" ref={dialog} aria-labelledby={id} onClose={onClose}>
    <header>
      <div><h2 id={id}><Headphones size={18} aria-hidden="true"/>{words.heading}</h2><p dir="auto">{name}</p></div>
      <div className="lead-recording-actions">
      <button type="button" title={words.refresh} aria-label={words.refresh} disabled={!current} onClick={reload}><RefreshCw size={16} aria-hidden="true"/></button>
      <button type="button" aria-label={words.close} onClick={() => dialog.current?.close()}><X size={17} aria-hidden="true"/></button>
      </div>
    </header>
    <div className="lead-recording-body">
    {!current ? <p role="status">{words.loading}</p> : !data
      ? <p role="alert">{message}{' '}<button type="button" onClick={reload}>{words.retry}</button></p>
      : calls.length === 0 ? <p role="status">{empty}</p>
      : <ul>{calls.map(call => {
        const started = formatter.format(new Date(call.startedAt))
        const provider=call.id.startsWith('telnyx.')?'Telnyx':'VoiceMOM'
        return <li key={call.id}>
          <div><strong>{timeZone?<time dateTime={call.startedAt}>{started}</time>:<CallTimes at={call.startedAt} includeYear/>}</strong>
            <small><bdi>{provider}</bdi> · {callDisposition(call.disposition, locale)} · {talkDuration(call.talkSeconds)}</small>
          </div>
          <RecordingPlayer audioPath={call.audioUrl!} label={provider+' · '+started} download={allowDownload} playbackOnly={!allowDownload}/>
        </li>
      })}</ul>}
    {data?.partial && <p role="status">{words.partial}{' '}<button type="button" onClick={reload}>{words.retry}</button></p>}
    {inspectAccess&&<RecordingScope leadId={leadId} apiClient={apiClient}/>}
    </div>
    {(page > 1 || data?.hasMore) && <nav aria-label={words.pages}>
      <button type="button" disabled={page === 1 || !current} onClick={() => setPage(p => p - 1)}>{words.previous}</button>
      <span>{page}</span>
      <button type="button" disabled={!data?.hasMore} onClick={() => setPage(p => p + 1)}>{words.next}</button>
    </nav>}
  </dialog>
}
