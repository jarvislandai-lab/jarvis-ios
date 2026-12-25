import { Capacitor, registerPlugin } from '@capacitor/core'

export type NativeVideoOperation = 'grayscale' | 'sepia' | 'cinematic' | 'brightness' | 'contrast' | 'saturation' | 'blur' | 'sharpen' | 'vignette' | 'trim' | 'speed' | 'merge'
export type NativeVideoEditPlan = { operation: NativeVideoOperation; amount?: number; startSeconds?: number; durationSeconds?: number; speed?: number; summary: string }
export type NativeVideoInfo = { duration: number; width: number; height: number; hasAudio: boolean }
export type NativeVideoOutput = { uri: string; duration: number; mimeType: 'video/mp4'; bytes: number; operation: NativeVideoOperation }

const registeredOperations: NativeVideoOperation[] = ['grayscale', 'sepia', 'cinematic', 'brightness', 'contrast', 'saturation', 'blur', 'sharpen', 'vignette', 'trim', 'speed', 'merge']

interface JarvisVideoNativePlugin {
  inspect(input: { sourceUrl: string }): Promise<NativeVideoInfo>
  edit(input: { sourceUrl: string; sourceUrls?: string[]; conversationId: string; operation: NativeVideoOperation; amount?: number; startSeconds?: number; durationSeconds?: number; speed?: number }): Promise<NativeVideoOutput>
  cancel(input: { conversationId: string }): Promise<void>
  addListener(eventName: 'renderProgress', listenerFunc: (event: { conversationId: string; progress: number; status: 'rendering' | 'verifying' }) => void): Promise<{ remove(): Promise<void> }>
}
const NativeVideoPlugin = registerPlugin<JarvisVideoNativePlugin>('JarvisVideo')

export function validateAIEditPlan(response: string): NativeVideoEditPlan {
  const clean = response.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/u, '')
  const value = JSON.parse(clean) as Record<string, unknown>
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !['operation', 'amount', 'startSeconds', 'durationSeconds', 'speed', 'summary'].includes(key))) throw new Error('The AI edit plan contains unsupported fields.')
  const operation = value.operation
  if (typeof operation !== 'string' || !registeredOperations.includes(operation as NativeVideoOperation)) throw new Error('The AI proposed an edit that is not registered by the iPhone video engine.')
  const numeric = (key: string, fallback?: number) => {
    const item = value[key]
    if (item === undefined && fallback !== undefined) return fallback
    if (typeof item !== 'number' || !Number.isFinite(item)) throw new Error(`The AI edit plan has an invalid ${key} value.`)
    return item
  }
  const plan: NativeVideoEditPlan = { operation: operation as NativeVideoOperation, summary: typeof value.summary === 'string' && value.summary.length <= 220 ? value.summary : 'Render the validated requested edit.' }
  if (value.amount !== undefined) plan.amount = numeric('amount')
  if (value.startSeconds !== undefined) plan.startSeconds = numeric('startSeconds')
  if (value.durationSeconds !== undefined) plan.durationSeconds = numeric('durationSeconds')
  if (value.speed !== undefined) plan.speed = numeric('speed')
  if (plan.operation === 'trim' && ((plan.startSeconds || 0) < 0 || (plan.durationSeconds !== undefined && plan.durationSeconds <= 0))) throw new Error('The trim range must be a positive time range.')
  if (plan.operation === 'speed' && ((plan.speed ?? 1) < 0.25 || (plan.speed ?? 1) > 4)) throw new Error('Playback speed must be between 0.25× and 4×.')
  if (plan.operation === 'brightness' && ((plan.amount ?? 0) < -1 || (plan.amount ?? 0) > 1)) throw new Error('Brightness must be between -1 and 1.')
  if (plan.operation === 'contrast' && ((plan.amount ?? 1) < 0.1 || (plan.amount ?? 1) > 3)) throw new Error('Contrast must be between 0.1 and 3.')
  if (plan.operation === 'saturation' && ((plan.amount ?? 1) < 0 || (plan.amount ?? 1) > 3)) throw new Error('Saturation must be between 0 and 3.')
  if (['blur', 'sharpen'].includes(plan.operation) && ((plan.amount ?? 1) < 0.1 || (plan.amount ?? 1) > 10)) throw new Error('The filter amount is outside the supported range.')
  if (plan.operation === 'vignette' && ((plan.amount ?? 1) < 0.1 || (plan.amount ?? 1) > 3)) throw new Error('Vignette strength is outside the supported range.')
  if (plan.operation === 'trim' && plan.startSeconds === undefined) throw new Error('A trim plan needs a start time.')
  if (plan.operation === 'speed' && plan.speed === undefined) throw new Error('A speed plan needs a playback speed.')
  return plan
}

export async function planNativeVideoEdit(input: {
  generate: (request: { system: string; prompt: string; signal?: AbortSignal }) => Promise<string>
  userRequest: string
  metadata: NativeVideoInfo | NativeVideoInfo[]
  context: string
  signal?: AbortSignal
}): Promise<NativeVideoEditPlan> {
  const metadata = Array.isArray(input.metadata) ? input.metadata : [input.metadata]
  if (metadata.some(item => ![item.duration, item.width, item.height].every(value => Number.isFinite(value) && value > 0))) throw new Error('The source video metadata is invalid; no edit plan was created.')
  const response = await input.generate({
    system: 'You plan edits for the registered JARVIS native iOS video engine. Return only one JSON object with keys operation, amount, startSeconds, durationSeconds, speed, summary. Allowed operations: grayscale, sepia, cinematic, brightness, contrast, saturation, blur, sharpen, vignette, trim, speed, merge. Merge is allowed only when at least two clips are attached and uses their displayed order. Never output code, commands, extra fields, or unsupported operations. Use trim startSeconds and durationSeconds only when requested; use speed between 0.25 and 4. For filters choose safe values: brightness -1..1; contrast 0.1..3; saturation 0..3; blur/sharpen 0.1..10; vignette 0.1..3. If the request needs a capability outside this list, return {"operation":"unsupported","summary":"This edit is not available on iPhone yet."}.',
    prompt: `Source video metadata (truth from iOS inspection): ${JSON.stringify(metadata)}\nPrior conversation/edit context: ${input.context.slice(-5000)}\nUser's latest edit request: ${input.userRequest}\nFor trim, source duration is ${metadata[0].duration} seconds. Return JSON only.`,
    signal: input.signal,
  })
  const plan = validateAIEditPlan(response)
  if (plan.operation === 'merge' && metadata.length < 2) throw new Error('Merging requires at least two video clips in this conversation.')
  if (plan.operation === 'trim' && ((plan.startSeconds ?? 0) >= metadata[0].duration || (plan.startSeconds ?? 0) + (plan.durationSeconds ?? metadata[0].duration) > metadata[0].duration + 0.05)) throw new Error('The AI trim range exceeds the actual video duration. No export was started.')
  return plan
}

export function parseNativeVideoEditRequest(text: string): NativeVideoEditPlan | undefined {
  const value = text.toLocaleLowerCase()
  if (/\b(?:merge|combine|join)\b/.test(value)) return { operation: 'merge', summary: 'Join the attached clips in their current timeline order.' }
  if (/\b(?:black\s*and\s*white|grayscale|greyscale|monochrome)\b/.test(value)) return { operation: 'grayscale', summary: 'Convert the video to black and white.' }
  if (/\bsepia\b/.test(value)) return { operation: 'sepia', summary: 'Apply a sepia color filter.' }
  if (/\bcinematic\b/.test(value)) return { operation: 'cinematic', summary: 'Apply a restrained cinematic color grade.' }
  if (/\b(?:brighter|increase brightness|brighten)\b/.test(value)) return { operation: 'brightness', amount: 0.12, summary: 'Increase brightness slightly.' }
  if (/\b(?:darker|decrease brightness|darken)\b/.test(value)) return { operation: 'brightness', amount: -0.12, summary: 'Decrease brightness slightly.' }
  if (/\b(?:increase|boost) contrast\b/.test(value)) return { operation: 'contrast', amount: 1.2, summary: 'Increase contrast.' }
  if (/\b(?:desaturate|less saturated)\b/.test(value)) return { operation: 'saturation', amount: 0.65, summary: 'Reduce saturation.' }
  if (/\b(?:blur|soften)\b/.test(value)) return { operation: 'blur', amount: 2, summary: 'Apply a light blur.' }
  if (/\b(?:sharpen|make it sharper)\b/.test(value)) return { operation: 'sharpen', amount: 0.8, summary: 'Sharpen the video.' }
  if (/\bvignette\b/.test(value)) return { operation: 'vignette', amount: 1, summary: 'Add a vignette.' }
  const first = value.match(/\b(?:remove|cut|trim)\s+the\s+first\s+(\d+(?:\.\d+)?)\s+seconds?\b/)
  if (first) return { operation: 'trim', startSeconds: Number(first[1]), summary: `Remove the first ${Number(first[1])} seconds.` }
  const speed = value.match(/\b(?:make it|make the video|speed it)\s+(faster|slower)\b/)
  if (speed) return { operation: 'speed', speed: speed[1] === 'faster' ? 1.5 : 0.75, summary: `Change playback speed to ${speed[1] === 'faster' ? '1.5×' : '0.75×'}.` }
  return undefined
}

export async function inspectNativeVideo(sourceUrl: string) {
  if (!Capacitor.isNativePlatform()) throw new Error('Video rendering is currently available only in the native iOS app.')
  return NativeVideoPlugin.inspect({ sourceUrl })
}

export async function editNativeVideo(sourceUrl: string, conversationId: string, plan: NativeVideoEditPlan, signal?: AbortSignal, onProgress?: (progress: number, status: 'rendering' | 'verifying') => void, sourceUrls?: string[]) {
  if (!Capacitor.isNativePlatform()) throw new Error('Video rendering is currently available only in the native iOS app.')
  if (signal?.aborted) throw new DOMException('Video render cancelled', 'AbortError')
  const handle = onProgress ? await NativeVideoPlugin.addListener('renderProgress', event => { if (event.conversationId === conversationId) onProgress(Math.max(0, Math.min(1, event.progress)), event.status) }) : undefined
  const abort = () => { void NativeVideoPlugin.cancel({ conversationId }) }
  signal?.addEventListener('abort', abort, { once: true })
  try {
    const result = await NativeVideoPlugin.edit({ sourceUrl, sourceUrls, conversationId, operation: plan.operation, amount: plan.amount, startSeconds: plan.startSeconds, durationSeconds: plan.durationSeconds, speed: plan.speed })
    if (!result.uri || result.bytes <= 0 || result.duration <= 0 || result.mimeType !== 'video/mp4') throw new Error('iOS returned an export that failed basic file verification.')
    return result
  } finally { signal?.removeEventListener('abort', abort); await handle?.remove() }
}
