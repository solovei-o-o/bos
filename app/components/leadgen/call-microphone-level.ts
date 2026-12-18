export type CallMicrophoneLevel = {
  stream: MediaStream
  setLevel: (level: number) => void
}

export async function prepareCallMicrophoneLevel(
  stream: MediaStream,
  signal: AbortSignal,
): Promise<CallMicrophoneLevel | null> {
  signal.throwIfAborted()
  if (typeof AudioContext !== 'function') return null

  let context: AudioContext | undefined
  let destination: MediaStreamAudioDestinationNode | undefined
  const dispose = () => {
    signal.removeEventListener('abort', dispose)
    destination?.stream.getTracks().forEach(track => track.stop())
    destination = undefined
    if (context && context.state !== 'closed') void context.close().catch(() => {})
    context = undefined
  }

  try {
    const processing = context = new AudioContext()
    const microphone = processing.createMediaStreamSource(stream)
    const gain = processing.createGain()
    destination = processing.createMediaStreamDestination()
    destination.channelCount = 1
    microphone.connect(gain)
    gain.connect(destination)
    const output = destination.stream
    signal.addEventListener('abort', dispose, { once: true })

    if (processing.state !== 'running') {
      // Resume may remain pending when autoplay is blocked. Keep dialing with the raw capture in that case.
      await new Promise<void>(resolve => {
        const finish = () => {
          clearTimeout(timer)
          signal.removeEventListener('abort', finish)
          resolve()
        }
        const timer = setTimeout(finish, 400)
        signal.addEventListener('abort', finish, { once: true })
        void processing.resume().then(finish, finish)
      })
    }
    if (signal.aborted || processing.state !== 'running') {
      dispose()
      signal.throwIfAborted()
      return null
    }

    let initialized = false
    return {
      stream: output,
      setLevel(level) {
        if (!context || !Number.isFinite(level)) return
        const value = Math.min(1, Math.max(0, level))
        if (!initialized) {
          gain.gain.value = value
          initialized = true
          return
        }
        gain.gain.cancelScheduledValues(processing.currentTime)
        gain.gain.setTargetAtTime(value, processing.currentTime, 0.02)
      },
    }
  } catch {
    dispose()
    signal.throwIfAborted()
    return null
  }
}
