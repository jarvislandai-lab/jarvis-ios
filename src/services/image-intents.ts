export type ImageIntent = 'generate' | 'edit' | null

export function parseImageIntent(prompt: string, hasImageContext: boolean): ImageIntent {
  const clean = prompt.trim()
  if (!clean || /\bhow (?:does|do|can) (?:image|picture) generation work\b/i.test(clean)) return null
  if (/\b(?:generate|create|draw|render|make)\b[\s\S]{0,70}\b(?:image|picture|illustration|artwork|thumbnail|logo|portrait|wallpaper|advertisement|ad|poster|banner|character)\b/i.test(clean)) return 'generate'
  if (/\b(?:generate|create|make)\b[\s\S]{0,40}\b(?:variation|another version|similar image)\b/i.test(clean)) return 'generate'
  if (/^(?:please\s+)?(?:edit|change|make|turn|remove|replace|add|enhance|improve|upscale|crop|rotate)\b/i.test(clean)) return 'edit'
  if (/^(?:make|change|turn|remove|replace|add|enhance|improve)\s+(?:it|this|the image|the picture)\b/i.test(clean)) return 'edit'
  return null
}

export function imageIntentNeedsContext(intent: ImageIntent, hasImageContext: boolean) {
  return intent === 'edit' && !hasImageContext
}
