import type { UA } from 'jssip'
import type { RTCSessionEvent } from 'jssip/lib/UA'
import type { RTCSession } from 'jssip/lib/RTCSession'
import { telnyxSocketPath } from '../../lib/telnyx'
import { tabResource } from '../../lib/tab-session'

export type PhoneRoute = { registration?:'telnyx'; shiftCallId?:string; domain: string; wss: string | null; sipUri: string; extensions?: string[]; browserTarget?: string; browserSocketPath?: string; iceServers?: RTCIceServer[]; browserLogin?: {extension:string;password:string} }
export type BrowserCallEnd = 'ended' | 'canceled' | 'failed'
export type BrowserCallEvents = { live: () => void; finish: (phase: BrowserCallEnd, sipStatus?: number) => void; audioBlocked: () => void }

export type IncomingBrowserCall = {
  number: string;
  answer: (audio:HTMLAudioElement,stream:MediaStream,events:BrowserCallEvents)=>void;
  reject: (status?:486|603)=>void;
  onEnd: (callback:()=>void)=>void;
  active: ()=>boolean;
};

type SetupIssue = 'micUnsupported' | 'micBlocked' | 'micMissing' | 'micBusy' | 'micUnavailable' | 'lineTimeout' | 'lineNetwork' | 'lineRegistration'
export class BrowserCallError extends Error {
  readonly issue: SetupIssue
  readonly sipStatus?: number
  constructor(issue: SetupIssue, sipStatus?: number) { super(issue); this.issue = issue; this.sipStatus = sipStatus }
}

function crmSocket(route: PhoneRoute) {
  const prefix=route.registration==='telnyx'?telnyxSocketPath+'?':'/api/leadgen/phone/socket?'
  if (!route.browserLogin || !route.browserSocketPath?.startsWith(prefix) || window.location.protocol !== 'https:') return null
  const url = new URL(tabResource(route.browserSocketPath), window.location.origin)
  url.protocol = 'wss:'
  return url.href
}

export async function captureCallMicrophone(signal: AbortSignal): Promise<MediaStream> {
  signal.throwIfAborted()
  if (!globalThis.RTCPeerConnection || !navigator.mediaDevices?.getUserMedia) throw new BrowserCallError('micUnsupported')
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true }, video: false,
    })
  } catch (error) {
    switch ((error as { name?: string } | null)?.name) {
      case 'SecurityError': case 'NotAllowedError': case 'PermissionDeniedError': throw new BrowserCallError('micBlocked')
      case 'NotFoundError': case 'DevicesNotFoundError': case 'OverconstrainedError': throw new BrowserCallError('micMissing')
      case 'NotReadableError': case 'TrackStartError': case 'AbortError': throw new BrowserCallError('micBusy')
      default: throw new BrowserCallError('micUnavailable')
    }
  }
  const stop = () => { for (const track of stream.getTracks()) track.stop() }
  if (signal.aborted || !stream.getAudioTracks().some(track => track.readyState === 'live')) {
    stop()
    signal.throwIfAborted()
    throw new BrowserCallError('micMissing')
  }
  signal.addEventListener('abort', stop, { once: true })
  return stream
}

/** The desk keeps calls alive across navigation. Managed outbound calls authenticate on INVITE. */
export class BrowserLine {
  private ua: UA | null = null
  private session: RTCSession | null = null
  private socket = ''
  private domain = ''
  private extension = ''
  private managed = false
  private telnyx = false
  private generation = 0
  private hangupRequested = false
  private cancelConnection: (() => void) | null = null

  ready(route: PhoneRoute) {
    if (!this.ua || !this.ua.isConnected()) return false
    return (this.telnyx ? route.registration==='telnyx'&&route.browserLogin?.extension===this.extension&&this.ua.isRegistered()
      : this.managed ? route.registration!=='telnyx'&&route.browserLogin?.extension === this.extension : !route.browserLogin && this.ua.isRegistered())
      && route.wss === this.socket && route.domain === this.domain
      && (!route.extensions || route.extensions.includes(this.extension))
  }

  async connect(route: PhoneRoute, extension: string, password: string, receive?: (call:IncomingBrowserCall)=>void) {
    if (!route.wss || !/^[0-9]{1,12}$/.test(extension) || (route.extensions && !route.extensions.includes(extension))) throw Error('line unavailable')
    this.disconnect()
    const generation = this.generation
    const relay = crmSocket(route)
    if(route.registration==='telnyx'){
      if(!relay || !receive)throw new BrowserCallError('lineNetwork')
      await this.connectSocket(route,extension,password,relay,15000,generation,receive)
      return
    }
    try {
      await this.connectSocket(route, extension, password, route.wss, relay ? 4500 : 15000, generation)
    } catch (error) {
      if (!relay || generation !== this.generation || !(error instanceof BrowserCallError)
        || (error.issue !== 'lineNetwork' && error.issue !== 'lineTimeout')) throw error
      // Only retry the connection. The desk requests a fresh signed destination and dials once.
      await this.connectSocket(route, extension, password, relay, 15000, generation)
    }
  }

  private async connectSocket(route: PhoneRoute, extension: string, password: string, socketUrl: string, timeoutMs: number, generation: number, receive?: (call:IncomingBrowserCall)=>void) {
    const { UA, WebSocketInterface, debug } = await import('jssip')
    if (this.generation !== generation) throw Error('cancelled')
    debug.disable()
    const telnyx = route.registration==='telnyx'
    const ua = new UA({
      sockets: [new WebSocketInterface(socketUrl)], uri: 'sip:' + (telnyx?'telnyxweb-'+extension:route.browserLogin?'crmweb-'+extension:extension) + '@' + route.domain,
      password, register: telnyx||!route.browserLogin, ...(telnyx?{register_expires:90}:{}), session_timers: false,
    })
    this.ua = ua
    this.domain = route.domain
    this.socket = route.wss ?? ''
    this.extension = extension
    this.managed = !!route.browserLogin
    this.telnyx = telnyx
    ua.on('newRTCSession', ({ originator, session }: RTCSessionEvent) => {
      if(originator!=='remote')return
      if(!telnyx||!receive||this.session||this.generation!==generation){session.terminate({status_code:486});return}
      this.offerIncoming(route,session,generation,receive)
    })
    await new Promise<void>((resolve, reject) => {
      const readyEvent = this.managed && !telnyx ? 'connected' : 'registered'
      const finish = (error?: BrowserCallError) => {
        clearTimeout(timer)
        ua.off(readyEvent, connected)
        ua.off('registrationFailed', registrationFailed)
        ua.off('disconnected', disconnected)
        this.cancelConnection = null
        if (error) reject(error)
        else resolve()
      }
      const connected = () => finish()
      const disconnected = () => finish(new BrowserCallError('lineNetwork'))
      const registrationFailed = (event?: { response?: { status_code: number } }) =>
        finish(new BrowserCallError('lineRegistration', event?.response?.status_code))
      const timer = setTimeout(() => finish(new BrowserCallError('lineTimeout')), timeoutMs)
      this.cancelConnection = disconnected
      ua.on(readyEvent, connected)
      ua.on('registrationFailed', registrationFailed)
      ua.on('disconnected', disconnected)
      try { ua.start() } catch { disconnected() }
    }).catch(error => {
      if (this.ua === ua) {
        this.ua = null
        ua.stop()
      }
      throw error
    })
  }

  dial(route: PhoneRoute, audio: HTMLAudioElement, stream: MediaStream, events: BrowserCallEvents) {
    const target = route.browserTarget || (this.managed ? undefined : route.sipUri)
    if (!target || !this.ready(route) || !this.ua || this.session) throw Error('line unavailable')
    const generation = this.generation
    this.hangupRequested = false
    let answered = false
    let finished = false
    const finish = (phase: BrowserCallEnd, sipStatus?: number) => {
      if (finished || generation !== this.generation) return
      finished = true
      this.session = null
      audio.srcObject = null
      this.releaseManaged()
      events.finish(phase, sipStatus)
    }
    const session = this.ua.call(target, {
      pcConfig: { iceServers: route.iceServers || [] },
      mediaStream: stream,
      eventHandlers: {
        peerconnection: ({ peerconnection }) => {
          peerconnection.addEventListener('track', (event: RTCTrackEvent) => {
            if (finished || generation !== this.generation) return
            audio.srcObject = event.streams[0] || new MediaStream([event.track])
            void audio.play().catch(events.audioBlocked)
          })
        },
        confirmed: () => {
          if (finished || answered || this.hangupRequested || generation !== this.generation) return
          answered = true
          events.live()
        },
        ended: () => finish(this.hangupRequested && !answered ? 'canceled' : 'ended'),
        failed: event => {
          const status = event?.message && 'status_code' in event.message ? event.message.status_code : undefined
          // JsSIP signals a local CANCEL before answer as "failed"; the peer may acknowledge it with 487.
          if (this.hangupRequested && (event?.cause === 'Canceled' || status === 487)) {
            finish(answered ? 'ended' : 'canceled')
          } else {
            finish('failed', status)
          }
        },
      },
    })
    if (!finished && generation === this.generation && !session.isEnded()) this.session = session
  }

  private offerIncoming(route:PhoneRoute,session:RTCSession,generation:number,receive:(call:IncomingBrowserCall)=>void) {
    this.session=session
    this.hangupRequested=false
    let events:BrowserCallEvents|undefined
    let audio:HTMLAudioElement|undefined
    let ended=false
    let exited:(()=>void)|undefined
    const active=()=>!ended&&this.generation===generation&&this.session===session&&!session.isEnded()
    const finish=(phase:BrowserCallEnd)=>{
      if(ended||this.generation!==generation)return
      ended=true
      this.session=null
      if(audio)audio.srcObject=null
      events?.finish(phase)
      exited?.()
    }
    session.on('ended',()=>finish('ended'))
    session.on('failed',()=>finish(events?'failed':'canceled'))
    session.on('confirmed',()=>{if(active())events?.live()})
    session.on('peerconnection',({peerconnection})=>{
      peerconnection.addEventListener('track',event=>{
        if(!active()||!audio)return
        audio.srcObject=event.streams[0]||new MediaStream([event.track])
        void audio.play().catch(()=>events?.audioBlocked())
      })
    })
    receive({
      number:session.remote_identity?.uri?.user??'',
      active,
      onEnd:callback=>{exited=callback;if(ended)callback()},
      reject:(status=603)=>{if(active())session.terminate({status_code:status})},
      answer:(element,stream,callbacks)=>{
        if(!active())throw Error('The caller hung up.')
        audio=element;events=callbacks
        try{session.answer({mediaStream:stream,pcConfig:{iceServers:route.iceServers??[]}})}
        catch(error){events=undefined;audio=undefined;throw error}
      },
    })
  }

  tone(value:string) {
    if(!this.session||!this.session.isEstablished()||!(/^[0-9*#]$/.test(value)))return false
    try{
      this.session.sendDTMF(value)
      return true
    }catch{return false}
  }

  mute(value: boolean) {
    if (!this.session) return false
    if (value) this.session.mute({ audio: true })
    else this.session.unmute({ audio: true })
    return this.session.isMuted().audio === value
  }
  hold(value: boolean, done: () => void) {
    return value ? this.session?.hold({}, done) : this.session?.unhold({}, done)
  }
  end() {
    if (!this.session || this.session.isEnded() || this.hangupRequested) return
    this.hangupRequested = true
    try { this.session.terminate() }
    catch (error) { this.hangupRequested = false; throw error }
  }
  releaseManaged() {
    if (this.managed && !this.telnyx && !this.session) this.disconnect()
  }
  disconnect() {
    this.generation++
    this.cancelConnection?.()
    const ua = this.ua
    this.ua = null
    this.session = null
    this.managed = false
    this.telnyx = false
    ua?.stop()
  }
}
