import type { ProviderId } from './types'

export const MAX_HOME_IMAGE_BYTES = 8 * 1024 * 1024
export const MAX_HOME_ATTACHMENTS = 4
export const VISION_PROVIDERS: ProviderId[] = ['openai', 'gemini', 'claude']
export function imageProviderSupportsVision(provider: ProviderId, model = '') {
  if (!VISION_PROVIDERS.includes(provider) || !model.trim()) return false
  const id = model.trim().toLowerCase()
  if (provider === 'openai') return /^(gpt-4o|gpt-4\.1|gpt-4\.5|gpt-4-vision|o1|o3|o4)(-|$)/.test(id)
  if (provider === 'claude') return /^claude-(3|4|sonnet|opus|haiku)/.test(id)
  return /^gemini-(1\.5|2(?:\.|-|$)|3(?:\.|-|$))/.test(id)
}
export const supportedHomeDocumentExtensions = ['pdf', 'docx', 'txt', 'csv', 'xlsx', 'xls', 'pptx', 'json'] as const
export const unsupportedLegacyDocumentExtensions = ['doc', 'ppt'] as const

export function attachmentBytesLabel(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
