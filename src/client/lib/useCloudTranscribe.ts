import { useCallback, useEffect, useRef, useState } from 'react'
import { getToken } from './api'

/**
 * The opt-in cloud dictation path.
 *
 * On-device Moonshine is the default because a worker's voice never leaves the
 * phone, but some sites are noisy or the phone is too slow, so the field screen
 * also offers this: record one clip, post the raw bytes to the server, and let
 * the server ask OpenAI to transcribe it. The API key stays server-side.
 *
 * Unlike the live, sentence-by-sentence device transcriber this is a batch
 * record-then-send, so the interaction is "tap to record, tap to send".
 */

/** MediaRecorder has no "record forever" guard, so a runaway clip is capped. */
const MAX_CLIP_MS = 5 * 60 * 1000

function describeError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return 'Microphone access was blocked. Allow the microphone for this site and try again.'
    }
    if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
      return 'No usable microphone was found on this device.'
    }
  }
  return 'Recording could not start. Check your microphone and connection, then try again.'
}

/** The first container the browser will encode, in the order the API prefers. */
function pickMimeType(): string {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type
  }
  return ''
}

function filenameFor(mime: string): string {
  if (mime.includes('mp4')) return 'field-note.mp4'
  if (mime.includes('ogg')) return 'field-note.ogg'
  return 'field-note.webm'
}

export interface CloudTranscribe {
  /** False when the browser lacks the recording APIs this needs. */
  supported: boolean
  /** True while a clip is being captured. */
  recording: boolean
  /** True while the recorded clip is uploading and being transcribed. */
  busy: boolean
  /** A human-readable reason the last attempt failed, if any. */
  error: string | null
  /** Start a clip, or stop and send it if already recording. */
  toggle: () => void
  /** Stop and send the current clip, if any. */
  stop: () => void
}

export function useCloudTranscribe(onText: (text: string) => void): CloudTranscribe {
  const onTextRef = useRef(onText)
  onTextRef.current = onText

  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const capTimerRef = useRef<number | null>(null)
  const [recording, setRecording] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const supported =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof MediaRecorder !== 'undefined'

  const releaseStream = useCallback(() => {
    const stream = streamRef.current
    streamRef.current = null
    stream?.getTracks().forEach((track) => track.stop())
  }, [])

  const clearCap = useCallback(() => {
    if (capTimerRef.current !== null) {
      window.clearTimeout(capTimerRef.current)
      capTimerRef.current = null
    }
  }, [])

  const upload = useCallback(async (blob: Blob, mime: string) => {
    setBusy(true)
    setError(null)
    try {
      const token = getToken()
      const query = `filename=${encodeURIComponent(filenameFor(mime))}&contentType=${encodeURIComponent(mime)}`
      const res = await fetch(`/api/inspections/transcribe?${query}`, {
        method: 'POST',
        headers: {
          'Content-Type': mime || 'audio/webm',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: blob
      })
      const text = await res.text()
      const data = text ? (JSON.parse(text) as { text?: string; error?: string }) : {}
      if (!res.ok) throw new Error(data.error ?? `Transcription failed (${res.status})`)
      const transcript = (data.text ?? '').trim()
      if (!transcript) throw new Error('No speech was recognised — try again, a little closer to the mic.')
      onTextRef.current(transcript)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transcription failed. Try again.')
    } finally {
      setBusy(false)
    }
  }, [])

  const stop = useCallback(() => {
    clearCap()
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    setRecording(false)
  }, [clearCap])

  const start = useCallback(async () => {
    if (!supported) {
      setError('Recording is not supported in this browser.')
      return
    }
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, autoGainControl: true, noiseSuppression: true }
      })
      streamRef.current = stream

      const mime = pickMimeType()
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
      chunksRef.current = []
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data)
      }
      recorder.onstop = () => {
        clearCap()
        const type = recorder.mimeType || mime || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type })
        chunksRef.current = []
        releaseStream()
        recorderRef.current = null
        if (blob.size > 0) void upload(blob, type)
      }
      recorder.onerror = () => {
        clearCap()
        releaseStream()
        recorderRef.current = null
        setRecording(false)
        setError('Recording stopped unexpectedly. Try again.')
      }

      recorderRef.current = recorder
      recorder.start()
      setRecording(true)
      capTimerRef.current = window.setTimeout(stop, MAX_CLIP_MS)
    } catch (err) {
      releaseStream()
      setError(describeError(err))
    }
  }, [supported, clearCap, releaseStream, upload, stop])

  const toggle = useCallback(() => {
    if (recording) stop()
    else if (!busy) void start()
  }, [recording, busy, start, stop])

  // Never leave the microphone hot when the sheet unmounts.
  useEffect(
    () => () => {
      clearCap()
      const recorder = recorderRef.current
      if (recorder && recorder.state !== 'inactive') recorder.stop()
      releaseStream()
    },
    [clearCap, releaseStream]
  )

  return { supported, recording, busy, error, toggle, stop }
}
