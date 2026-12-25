export type LocalImageMode = 'fast' | 'balanced' | 'quality'
export type ImageOptions = { seed?: number; negativePrompt?: string; edit?: boolean }
export const presets = { fast: 'Fast - 12 steps', balanced: 'Balanced - 20 steps', quality: 'High Quality - 30 steps' }

export function validSeed(value: string) {
  return value === '' || (/^\d{1,10}$/.test(value) && Number(value) <= 0xffffffff)
}

// Keep the subject first in CLIP's limited context. Never impose a camera,
// medium or style on an existing description.
export function professionalizeLocalImagePrompt(prompt: string): string {
  const clean = prompt.trim().replace(/\s+/g, ' ')
  const subject = clean.replace(/^(?:please\s+)?(?:generate|create|draw|render|make)(?: me)?\s+(?:(?:a|an|the)\s+)?(?:image|picture)\s+of\s+(?=\S)/i, '')
  if (/^(?:a |an )?(?:macro photograph|close-up photo) of [\w -]{1,35}$/i.test(subject)) return subject + ', subject in sharp focus'
  if (/^tonight[.!]?$/i.test(subject)) return 'Tonight, night sky, evening light'
  if (/^(?:a |an )?(?:city|skyline|village) at night[.!]?$/i.test(subject)) return subject + ', illuminated windows'
  if (/^(?:a )?portrait of [\w -]{1,32}$/i.test(subject)) return subject + ', eyes in focus'
  return subject
}
