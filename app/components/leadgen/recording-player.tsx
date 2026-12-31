'use client'

import { useEffect, useRef, useState } from 'react'
import { Download, Play } from 'lucide-react'
import { requestTab, tabHeader } from '../../lib/tab-session'
import {recordResource} from '../../lib/record-source'
import { useI18n } from '../i18n'
import { recordingCopy } from './recording-copy'
import './recording-player.css'

type Props = { audioPath: string; label?: string; download?: boolean; playbackOnly?: boolean }
type State = 'idle' | 'loading' | 'ready' | 'denied' | 'missing' | 'failed' | 'expired'
const playbackEvent = 'crm:recording-play'

export function RecordingPlayer(props: Props) {
  return <Player key={props.audioPath} {...props}/>
}

function Player({ audioPath, label, download = false, playbackOnly = false }: Props) {
  const { locale } = useI18n()
  const words = recordingCopy[locale]
  const [state, setState] = useState<State>('idle')
  const audio = useRef<HTMLAudioElement>(null)
  const controller = useRef<AbortController | null>(null)
  const blobUrl = useRef('')
  const description = [words.listen, label].filter(Boolean).join(' · ')

  useEffect(() => {
    const media = audio.current
    function stopOtherRecording(event: Event) {
      if ((event as CustomEvent).detail !== media) media?.pause()
    }
    window.addEventListener(playbackEvent, stopOtherRecording)
    return () => {
      window.removeEventListener(playbackEvent, stopOtherRecording)
      controller.current?.abort()
      media?.pause()
      if (blobUrl.current) URL.revokeObjectURL(blobUrl.current)
    }
  }, [])

  function saveFile() {
    const link = document.createElement('a')
    link.href = blobUrl.current
    link.download = 'call-recording.wav'
    link.click()
  }

  async function listen(save = false) {
    if (controller.current || !audio.current) return
    const aborter = new AbortController()
    controller.current = aborter
    setState('loading')
    try {
      const url = new URL(audioPath, location.origin)
      if (url.origin !== location.origin || !url.pathname.startsWith('/api/leadgen/')) throw Error('Invalid recording')
      const headers = new Headers({ Accept: 'audio/wav, audio/x-wav' })
      const tab = await requestTab()
      if (tab) headers.set(tabHeader, tab)
      const response = await fetch(url.searchParams.has('ymRecords')?url:recordResource(url.pathname+url.search), {
        headers, signal: aborter.signal, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      })
      if (!response.ok) {
        if (aborter.signal.aborted) return
        if (response.status === 401 || response.status === 403) setState('denied')
        else if (response.status === 404) setState('missing')
        else if (response.status === 410) setState('expired')
        else setState('failed')
        return
      }
      const blob = await response.blob()
      if (aborter.signal.aborted || !audio.current) return
      if (!blob.size || !blob.type.startsWith('audio/')) throw Error('Invalid recording')
      if (blobUrl.current) URL.revokeObjectURL(blobUrl.current)
      blobUrl.current = URL.createObjectURL(blob)
      audio.current.src = blobUrl.current
      setState('ready')
      if (save) { saveFile(); return }
      // Some mobile browsers require another tap on the native play control.
      await audio.current.play().catch((error: Error) => {
        if (!aborter.signal.aborted && error.name === 'NotSupportedError') setState('failed')
      })
    } catch {
      if (!aborter.signal.aborted) setState('failed')
    } finally {
      controller.current = null
    }
  }

  const error = state === 'denied' || state === 'missing' || state === 'failed' || state === 'expired'
  return <div className="recording-player">
    <audio ref={audio} controls controlsList={playbackOnly ? 'nodownload' : undefined} hidden={state !== 'ready'} preload="none" aria-label={description}
      onPlay={event => window.dispatchEvent(new CustomEvent(playbackEvent, { detail: event.currentTarget }))}
      onError={() => setState('failed')}/>
    {(state === 'idle' || state === 'loading' || state === 'failed') &&
      <button type="button" className="recording-listen" onClick={() => void listen()} disabled={state === 'loading'}
        aria-label={state === 'idle' ? description : undefined}>
        <Play size={14} aria-hidden="true"/>{state === 'loading' ? words.loading : state === 'failed' ? words.retry : words.listen}
      </button>}
    {download && state !== 'denied' && state !== 'missing' && state !== 'expired' &&
      <button type="button" className="recording-listen" disabled={state === 'loading'}
        aria-label={[words.download, label].filter(Boolean).join(' · ')}
        onClick={() => { if (state === 'ready') saveFile(); else void listen(true) }}>
        <Download size={14} aria-hidden="true"/>{words.download}
      </button>}
    {error && <span role="status">{words[state]}</span>}
  </div>
}
