export type Phase = 'starting' | 'listening' | 'thinking' | 'speaking' | 'reconnecting' | 'muted' | 'paused'
export type VoiceEvent = 'ready' | 'endpoint' | 'chunk' | 'done' | 'bargeIn' | 'networkLost' | 'mute' | 'pause'
export const ENDPOINTS = { fast: 800, normal: 1300, patient: 2400 }
export type Pace = keyof typeof ENDPOINTS
const active: Phase[] = ['listening', 'thinking', 'speaking', 'reconnecting']

export function nextPhase(phase: Phase, event: VoiceEvent): Phase {
  if (event === 'mute') return 'muted'
  if (event === 'pause') return 'paused'
  if (event === 'ready') return 'listening'
  if (!active.includes(phase)) return phase
  if (event === 'endpoint') return phase === 'listening' ? 'thinking' : phase
  if (event === 'chunk') return 'speaking'
  if (event === 'networkLost') return 'reconnecting'
  return 'listening'
}
/** Voice activity from mic level, measured against an adapting noise floor. */
export function createVad() {
  let floor = 0.03, since = 0, last = 0, sustained = -Infinity
  return (level: number, now: number) => {
    const voiced = level > floor * 2 + 0.04
    if (voiced) { if (!since || now - last > 200) since = now; last = now; if (now - since >= 200) sustained = now }
    floor += (level - floor) * (voiced ? 0.002 : 0.05)
    return { lastVoice: last, sustained }
  }
}
export const endpointDelay = (text: string, pace: Pace) => ENDPOINTS[pace] + (/\b(and|but|or|so|because|the|a|to|um|uh)$/i.test(text.trim().replace(/[.,!?…]+$/, '')) ? 900 : 0)
const split = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
export function isBargeIn(heard: string, reply: string, sustainedAgo: number) {
  const words = split(heard), own = new Set(split(reply))
  const fresh = words.filter(word => !own.has(word))
  if (sustainedAgo > 1200 || !fresh.length) return false
  if (words.length === 1) return /^(stop|wait|pause)$/.test(words[0])
  return fresh.length > words.length / 2
}
/** Returns complete sentences not yet spoken, and the new read position. */
export function takeSentences(text: string, from: number, final = false) {
  const rest = text.slice(from)
  const end = final ? rest.length : [...rest.matchAll(/[.!?…։](?=\s)|\n/g)].reduce((_, m) => m.index + 1, 0)
  return { chunk: rest.slice(0, end).trim(), next: from + end }
}
export const retryDelay = (attempt: number) => attempt < 3 ? 1000 * 2 ** attempt : null
