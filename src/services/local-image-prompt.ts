export type LocalImageMode = 'fast' | 'balanced' | 'quality'
export type ImageOptions = { seed?: number; negativePrompt?: string; edit?: boolean }
export const presets = { fast: 'Fast - 12 steps', balanced: 'Balanced - 20 steps', quality: 'High Quality - 30 steps' }

export function validSeed(value: string) {
  return value === '' || (/^\d{1,10}$/.test(value) && Number(value) <= 0xffffffff)
}

// Keep the user's subject first in CLIP's limited context. Only add concise
// composition hints when a short prompt leaves the image underspecified.
export function professionalizeLocalImagePrompt(prompt: string): string {
  const clean = prompt.trim().replace(/\s+/g, ' ')
  const subject = clean.replace(/^(?:please\s+)?(?:generate|create|draw|render|make)(?: me)?\s+(?:(?:a|an|the)\s+)?(?:image|picture)\s+of\s+(?=\S)/i, '')
  if (!subject) return ''
  if (/^tonight[.!]?$/i.test(subject)) return 'A cinematic evening city street after dusk, warm window lights against a deep blue sky, a clear focal point, natural reflections, balanced composition, realistic detail.'
  if (/^(?:a |an )?(?:macro photograph|close-up photo) of [\w -]{1,35}$/i.test(subject)) return subject + ', subject in sharp focus, clean background'
  if (/^(?:a |an )?(?:city|skyline|village) at night[.!]?$/i.test(subject)) return subject + ', illuminated windows, clear skyline, atmospheric depth'
  if (/^(?:a )?portrait of [\w -]{1,32}$/i.test(subject)) return subject + ', eyes in focus, natural proportions, soft directional light'
  if (subject.split(/\s+/).length > 24) return subject

  const lower = subject.toLocaleLowerCase()
  if (/\b(?:car|automobile|vehicle|lamborghini|ferrari|porsche|motorcycle)\b/.test(lower)) {
    return `${subject}, clear hero angle, accurate proportions, controlled reflections, deliberate scene lighting`
  }
  if (/\b(?:house|home|mansion|building|architecture|villa|interior|room)\b/.test(lower)) {
    return `${subject}, clear architectural silhouette, balanced perspective, believable materials, intentional lighting`
  }
  if (/\b(?:portrait|person|woman|man|child|dog|cat|face)\b/.test(lower)) {
    return `${subject}, clear focal subject, natural proportions, sharp eyes, soft directional light`
  }
  if (/\b(?:landscape|mountain|lake|forest|beach|ocean|city|skyline|village)\b/.test(lower)) {
    return `${subject}, layered foreground and background, atmospheric depth, balanced composition, readable focal point`
  }
  if (/\b(?:logo|icon|poster|banner|cover|graphic)\b/.test(lower)) {
    return `${subject}, clean silhouette, strong visual hierarchy, balanced spacing, crisp readable details`
  }
  return subject.split(/\s+/).length <= 10
    ? `${subject}, clear focal subject, balanced composition, intentional lighting, coherent detail`
    : subject
}
