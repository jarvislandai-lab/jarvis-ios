export type GeminiImageErrorCode =
  | 'USER_IMAGE_LIMIT_REACHED'
  | 'GOOGLE_RATE_LIMITED'
  | 'GOOGLE_PROJECT_QUOTA_EXHAUSTED'
  | 'GOOGLE_BILLING_REQUIRED'
  | 'GOOGLE_PERMISSION_DENIED'
  | 'GOOGLE_MODEL_UNAVAILABLE'
  | 'GOOGLE_INVALID_REQUEST'
  | 'INVALID_API_KEY'
  | 'NETWORK_ERROR'
  | 'IMAGE_RESPONSE_INVALID'
  | 'UNKNOWN_PROVIDER_ERROR'
  | 'REQUEST_CANCELLED'

export class GeminiImageProviderError extends Error {
  readonly code: GeminiImageErrorCode
  readonly modelId: string
  readonly httpStatus?: number
  readonly googleStatus?: string
  readonly googleCode?: number
  readonly retryAfterSeconds?: number
  readonly stage: string

  constructor(input: { code: GeminiImageErrorCode; message: string; modelId: string; httpStatus?: number; googleStatus?: string; googleCode?: number; retryAfterSeconds?: number; stage?: string; cause?: unknown }) {
    super(input.message, input.cause === undefined ? undefined : { cause: input.cause })
    this.name = 'GeminiImageProviderError'
    this.code = input.code
    this.modelId = input.modelId
    this.httpStatus = input.httpStatus
    this.googleStatus = input.googleStatus
    this.googleCode = input.googleCode
    this.retryAfterSeconds = input.retryAfterSeconds
    this.stage = input.stage || 'image_generation'
  }
}

type NativeError = { code?: unknown; message?: unknown }
const userMessages: Record<GeminiImageErrorCode, string> = {
  USER_IMAGE_LIMIT_REACHED: 'You have used all 3 image generations available for your account.',
  GOOGLE_RATE_LIMITED: 'Google temporarily rate limited image generation. Wait before you try again.',
  GOOGLE_PROJECT_QUOTA_EXHAUSTED: 'The Google project image-generation quota is exhausted. Check the project quota and billing settings.',
  GOOGLE_BILLING_REQUIRED: 'Google requires billing or an eligible image-generation plan for this project.',
  GOOGLE_PERMISSION_DENIED: 'Google denied image-generation access for this project or API key.',
  GOOGLE_MODEL_UNAVAILABLE: 'The selected Gemini image model is unavailable to this API key or project.',
  GOOGLE_INVALID_REQUEST: 'Gemini rejected this image request. Check the prompt, reference-image format, and selected model.',
  INVALID_API_KEY: 'Google rejected the saved Gemini API key. Update it in JARVIS Settings.',
  NETWORK_ERROR: 'Gemini could not be reached. Check the network and try again.',
  IMAGE_RESPONSE_INVALID: 'Gemini did not return a valid image. No image credit was completed.',
  UNKNOWN_PROVIDER_ERROR: 'Gemini image generation failed. No image was returned.',
  REQUEST_CANCELLED: 'Image generation was cancelled. No image was returned.',
}

export function mapNativeGeminiImageError(cause: unknown, modelId: string): GeminiImageProviderError {
  if (cause instanceof GeminiImageProviderError) return cause
  const native = (cause && typeof cause === 'object' ? cause : {}) as NativeError
  const raw = typeof native.message === 'string' ? native.message : ''
  const codeFromMessage = raw.match(/^\[([A-Z_]+)\]/)?.[1]
  const nativeCode = native.code === 'KEY_MISSING' ? 'INVALID_API_KEY' : typeof native.code === 'string' ? native.code : codeFromMessage
  const code = nativeCode && nativeCode in userMessages ? nativeCode as GeminiImageErrorCode : undefined
  const httpStatus = raw.match(/\bHTTP\s+(\d{3})\b/i)?.[1]
  const googleStatus = raw.match(/Google status:\s*([A-Z_]+)/i)?.[1]
  const googleCode = raw.match(/Google code:\s*(\d{3,})/i)?.[1]
  const retry = raw.match(/Retry-After:\s*(\d+(?:\.\d+)?)\s*s/i)?.[1]
  const resolvedCode = code || (/AbortError|cancelled/i.test(raw) ? 'REQUEST_CANCELLED' : /URLError|network|timed out|could not be reached/i.test(raw) ? 'NETWORK_ERROR' : 'UNKNOWN_PROVIDER_ERROR')
  const detail = raw.replace(/^\[[A-Z_]+\]\s*/, '').trim()
  const base = userMessages[resolvedCode]
  const retrySeconds = retry ? Number(retry) : undefined
  const suffix = [httpStatus ? `HTTP ${httpStatus}` : '', googleStatus ? `Google status ${googleStatus}` : '', googleCode ? `Google code ${googleCode}` : '', retrySeconds !== undefined ? `Retry after ${retrySeconds}s` : ''].filter(Boolean).join(' · ')
  return new GeminiImageProviderError({ code: resolvedCode, modelId, httpStatus: httpStatus ? Number(httpStatus) : undefined, googleStatus, googleCode: googleCode ? Number(googleCode) : undefined, retryAfterSeconds: retrySeconds, message: `${base}${suffix ? ` (${suffix})` : ''}${detail ? ` ${detail}` : ''}`, cause })
}
