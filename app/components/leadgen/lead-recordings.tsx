import { useEffect, useState } from 'react'
import { Headphones, RefreshCw } from 'lucide-react'
import { useI18n } from '../i18n'
import { callDisposition, recordingCopy, talkDuration, type RecordingPage } from './recording-copy'
import { RecordingPlayer } from './recording-player'
import type { Api } from './types'
import { CallTimes, formatCallTimes } from './call-times'

export function LeadRecordings({ leadId, base, apiClient }: { leadId: string; base: string; apiClient: Api }) {
  const { locale } = useI18n()
  const words = recordingCopy[locale]
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ data?: RecordingPage; page: number; revision: number; providerDown?: boolean } | null>(null)
  const current = result?.page === page && result.revision === revision ? result : null

  useEffect(() => {
    const controller = new AbortController()
    const path = base + '/leads/' + encodeURIComponent(leadId) + '/recordings?page=' + page
    apiClient<RecordingPage>(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ data, page, revision })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ page, revision,providerDown:error?.code==='recording_provider_unavailable' })
    })
    return () => controller.abort()
  }, [apiClient, base, leadId, page, revision])

  if (current?.data?.available === false) return null
  const data = current?.data
  return <section className="lead-recordings" aria-label={words.heading} aria-busy={!current}>
    <header>
      <h3><Headphones size={17} aria-hidden="true"/>{words.heading}</h3>
      <button className="lg-inline-button" type="button" disabled={!current} onClick={() => setRevision(value => value + 1)}>
        <RefreshCw size={14} aria-hidden="true"/>{words.refresh}
      </button>
    </header>
    {!current ? <p role="status">{words.loading}</p> : !data ? <p role="alert">{current.providerDown?words.partial:words.listFailed}</p>
      : data.calls.length === 0 ? <p>{data.hasMore?words.nextAudio:page>1?words.moreAudio:words.empty}</p>
      : <ul>{data.calls.map(call => <li key={call.id}>
          <div>
            <strong><CallTimes at={call.startedAt} includeYear/></strong>
            <small>{call.id.startsWith('telnyx.')?'Telnyx':'VoiceMOM'} · {call.operatorName && <><bdi>{call.operatorName}</bdi> · </>}{words.line} <bdi>{call.extension}</bdi></small>
          </div>
          <span>{callDisposition(call.disposition, locale)}{call.talkSeconds > 0 && <> · <bdi>{talkDuration(call.talkSeconds)}</bdi></>}</span>
          {call.audioUrl && <RecordingPlayer audioPath={call.audioUrl} label={formatCallTimes(call.startedAt,locale,true).map(t=>t.label+' '+t.value).join(', ')}/>}
        </li>)}</ul>}
    {data?.partial&&<p role="status">{words.partial}</p>}
    {(page > 1 || data?.hasMore) && <nav aria-label={words.pages}>
      <button className="lg-inline-button" type="button" disabled={page <= 1 || !current} onClick={() => setPage(value => value - 1)}>{words.previous}</button>
      <span>{page}</span>
      <button className="lg-inline-button" type="button" disabled={!data?.hasMore} onClick={() => setPage(value => value + 1)}>{words.next}</button>
    </nav>}
  </section>
}
