/**
 * Cloud transcription for field notes.
 *
 * The field screen dictates on-device through Moonshine by default, so a
 * worker's voice never leaves the phone. This is the opt-in alternative the
 * spec asks for: the phone records a clip, posts the bytes here, and the server
 * forwards them to OpenAI's transcription API and hands the text back. Keeping
 * the call server-side means the API key never reaches the browser.
 *
 * The model is whatever `TRANSCRIBE_MODEL` names (`gpt-4o-transcribe` by
 * default, `whisper-1` if a workspace prefers it). With no key configured the
 * on-device option still works; only this cloud path goes dark.
 */

import { env } from './env'
import { HttpError } from './lib/http'

const ENDPOINT = 'https://api.openai.com/v1/audio/transcriptions'
/** A generous ceiling: a long site note, slow to upload and slow to transcribe. */
const TIMEOUT_MS = 120_000

/** Whether the server holds the key the cloud option needs. */
export function cloudTranscriptionReady(): boolean {
  return env.OPENAI_API_KEY !== ''
}

/**
 * Send one audio clip to OpenAI and return its transcript.
 *
 * `bytes` is the raw recording; `filename` and `contentType` carry what the
 * recorder produced (webm/ogg/mp4), which the API uses to decode it.
 */
export async function transcribeAudio(
  bytes: Uint8Array,
  filename: string,
  contentType: string
): Promise<string> {
  if (!cloudTranscriptionReady()) {
    throw new HttpError(503, 'Cloud transcription is not configured on this server.')
  }

  const form = new FormData()
  // Re-wrap in a fresh view so the Blob part is typed against a plain ArrayBuffer
  // (a Buffer from the request is a Uint8Array<ArrayBufferLike>).
  form.append('file', new Blob([new Uint8Array(bytes)], { type: contentType }), filename)
  form.append('model', env.TRANSCRIBE_MODEL)

  let res: Response
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'network error'
    throw new HttpError(502, `The transcription service could not be reached (${detail}).`)
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    console.warn(`[cppi] transcription failed: HTTP ${res.status} ${detail.slice(0, 300)}`)
    throw new HttpError(502, 'Transcription failed. Try again, or dictate on the device instead.')
  }

  const data = (await res.json()) as { text?: string }
  return (data.text ?? '').trim()
}
