import type { RTCSession } from 'jssip/lib/RTCSession'
import type { RTCSessionEvent } from "jssip/lib/UA"

export type ListenRoute = { wss: string; domain: string; target: string; password: string; iceServers?: RTCIceServer[] }
type Callbacks = { connected: () => void; stopped: (failed: boolean) => void; audioBlocked: () => void }

export async function listenToBridge(route: ListenRoute, audio: HTMLAudioElement, signal: AbortSignal, events: Callbacks) {
  signal.throwIfAborted()
  const { UA, WebSocketInterface } = await import('jssip')
  signal.throwIfAborted()
  const ua = new UA({
    sockets: [new WebSocketInterface(route.wss)], uri: 'sip:crm-listener@' + route.domain, password: route.password,
    register: false, session_timers: false,
  })
  let session: RTCSession | undefined
  let connected = false
  let confirmed = false
  let peer:RTCPeerConnection | undefined
  let stopped = false
  const timeout = setTimeout(() => stop(true), 15000)
  function cleanup() {
    if (stopped) return false
    stopped = true
    clearTimeout(timeout)
    signal.removeEventListener('abort', cleanup)
    if (session && !session.isEnded()) session.terminate()
    ua.stop()
    audio.srcObject = null
    return true
  }
  function mediaReady() {
    if (stopped || connected || !confirmed || peer?.connectionState!=='connected' || !audio.srcObject) return
    connected = true
    clearTimeout(timeout)
    events.connected()
  }
  function stop(failed: boolean) {
    if (cleanup()) events.stopped(failed)
  }
  signal.addEventListener('abort', cleanup, { once: true })
  ua.on('disconnected', () => stop(!connected))
  ua.on('newRTCSession', ({originator,session:incoming}:RTCSessionEvent) => {
    if (originator === 'remote') incoming.terminate({status_code:486})
  })
  ua.once('connected', () => {
    if (stopped) return
    try {
      session = ua.call(route.target, {
        mediaStream: new MediaStream(),
        mediaConstraints: { audio: false, video: false },
        pcConfig: { iceServers: route.iceServers ?? [] },
        eventHandlers: {
          peerconnection: ({peerconnection}) => {
            peer = peerconnection
            peerconnection.addEventListener('connectionstatechange', () => {
              if (peerconnection.connectionState==='failed') stop(true)
              else mediaReady()
            })
            peerconnection.addTransceiver('audio', { direction:'recvonly' })
            peerconnection.addEventListener('track', (event: RTCTrackEvent) => {
              if (stopped) return
              audio.srcObject = event.streams[0] ?? new MediaStream([event.track])
              mediaReady()
              void audio.play().catch(() => { if (!stopped) events.audioBlocked() })
            })
          },
          sdp: event => {
            // Asterisk interprets 0.0.0.0 as a hold request. Keep port 9 and ICE
            // candidates intact, with a loopback fallback that cannot carry media.
            if (event.originator==='local' && event.type==='offer' && /(?:^|\n)m=audio 9 /.test(event.sdp)
              && /(?:^|\n)a=ice-ufrag:/.test(event.sdp)) {
              event.sdp = event.sdp.replace(/^c=IN IP4 0[.]0[.]0[.]0(?=\r?$)/gm,'c=IN IP4 127.0.0.1')
            }
          },
          confirmed: () => {
            confirmed = true
            mediaReady()
          },
          failed: () => stop(!connected),
          ended: () => stop(!connected),
        },
      })
    } catch { stop(true) }
  })
  try { ua.start() } catch { stop(true) }
}
