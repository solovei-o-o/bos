'use client'

import {useCallback,useEffect,useRef,useState} from 'react'

function play(context: AudioContext) {
  if (context.state !== 'running') return
  const tone = context.createOscillator(), gain = context.createGain()
  const at = context.currentTime
  tone.frequency.value = 465
  gain.gain.setValueAtTime(.075, at)
  gain.gain.exponentialRampToValueAtTime(.001, at + .26)
  tone.connect(gain)
  gain.connect(context.destination)
  tone.onended = () => { tone.disconnect(); gain.disconnect() }
  tone.start(at)
  tone.stop(at + .28)
  return () => gain.disconnect()
}

/** One context per desk, with a visible fallback for browser autoplay policies.
 * No recording permissions or carrier requests are needed for a ringtone. */
export function useRingtone(enabled: boolean, ringing: boolean) {
  const ref = useRef<AudioContext | null>(null)
  const [ready,setReady] = useState(false)
  const sample = useRef<{stop?:()=>void}>({})
  const stopSample = useCallback(() => {
    sample.current.stop?.()
    sample.current = {}
  },[])
  const arm = useCallback(async () => {
    if (!enabled || !window.AudioContext) return
    let context = ref.current
    try {
      if (!context || context.state === 'closed') {
        const next = new AudioContext()
        context = ref.current = next
        next.onstatechange = () => {
          if (next === ref.current) setReady(next.state === 'running')
        }
      }
      // Start resume() synchronously within the user's gesture. Only a
      // successful, current context may make sound after that promise settles.
      await context.resume()
      if (context !== ref.current) return
      setReady(context.state === 'running')
      if (context.state === 'running') return context
    } catch { if (context === ref.current) setReady(false) }
  },[enabled])

  const preview = useCallback(async () => {
    if (!enabled || ringing) return
    stopSample()
    const intent = sample.current
    const deadline = performance.now() + 1200
    const context = await arm()
    if (context && sample.current === intent && performance.now() < deadline) intent.stop = play(context)
  },[enabled,ringing,arm,stopSample])

  useEffect(() => {
    if (!enabled) return
    // A login or a keyboard shortcut can precede the first phone snapshot.
    if (navigator.userActivation?.hasBeenActive) void arm()
    const activate = () => { if (ref.current?.state !== 'running') void arm() }
    const gestures = ['pointerdown','keydown','touchend'] as const
    for (const event of gestures) window.addEventListener(event,activate,true)
    return () => {
      for (const event of gestures) window.removeEventListener(event,activate,true)
      stopSample()
      const context = ref.current
      ref.current = null
      if (context) { context.onstatechange = null; void context.close().catch(() => {}) }
      setReady(false)
    }
  },[enabled,arm,stopSample])

  useEffect(() => { if (ringing) { stopSample(); void arm() } },[ringing,arm,stopSample])
  useEffect(() => {
    const context = ref.current
    if (!enabled || !ringing || !ready || !context) return
    let cancel = play(context)
    const timer = window.setInterval(() => { cancel = play(context) },2400)
    return () => { clearInterval(timer); cancel?.() }
  },[enabled,ringing,ready])

  return {ready,arm,preview}
}
