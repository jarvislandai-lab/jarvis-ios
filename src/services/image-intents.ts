export type ImageIntent = 'generate' | 'edit' | null

const SHORT_CREATIVE_WORDS = new Set([
  'tonight', 'night', 'sunset', 'sunrise', 'moonlight', 'moon', 'stars', 'galaxy', 'nebula', 'space', 'planet', 'aurora',
  'city', 'skyline', 'landscape', 'mountains', 'ocean', 'beach', 'island', 'forest', 'waterfall', 'desert', 'nature',
  'robot', 'portrait', 'character', 'dragon', 'castle', 'architecture', 'flowers', 'cat', 'dog', 'car', 'coffee',
  'cyberpunk', 'futuristic', 'abstract', 'surreal', 'minimalist', 'neon', 'cinematic', 'dreamscape', 'still-life',
])
const SHORT_CONVERSATION = /^(?:hi|hello|hey|thanks|thank you|yes|no|okay|ok|sure|help|stop|cancel|continue|good morning|good night|how are you|what is this)[.!\s]*$/i
const QUESTION_START = /^(?:who|what|when|where|why|how|can|could|would|should|will|is|are|do|does|did|may|might)\b/i
const EXPLANATION_START = /^(?:explain|describe|tell me|define|summarize)\b/i
const EDIT_REQUEST = /^(?:please\s+)?(?:edit|change|make|turn|remove|replace|add|enhance|improve|upscale|crop|rotate)\b/i
const EDIT_REFERENCE = /^(?:make|change|turn|remove|replace|add|enhance|improve)\s+(?:it|this|the image|the picture)\b/i
const VISUAL_SUBJECT = /\b(?:image|picture|illustration|artwork|thumbnail|logo|portrait|wallpaper|advertisement|ad|poster|banner|character|city|skyline|landscape|mountains?|ocean|beach|island|forest|waterfall|desert|robot|android|dragon|castle|architecture|flowers?|cat|dog|car|coffee|galaxy|nebula|planet|moon|stars?|sunset|sunrise|aurora|dreamscape|still.life|product|room|interior|building|village|street|ship|spaceship|tree|garden|animal|bird|person|woman|man|child|food|cake|book|shoe|jewelry|sculpture|painting)\b/i
const IMAGE_MEDIA = '(?:image|picture|photo|photograph|illustration|artwork|portrait|wallpaper|poster|banner|thumbnail|logo)'
const EXPLICIT_IMAGE_REQUEST = new RegExp(`^(?:please\\s+)?(?:create|generate|draw|render)\\s+(?:(?:me)\\s+)?(?:(?:a|an|the)\\s+)?${IMAGE_MEDIA}\\b|^(?:please\\s+)?make\\s+(?:me\\s+)?(?:(?:a|an|the)\\s+)?${IMAGE_MEDIA}\\b|^(?:please\\s+)?show\\s+me\\s+(?:(?:a|an|the)\\s+)?${IMAGE_MEDIA}\\b`, 'i')

export function parseImageIntent(prompt: string, hasImageContext: boolean): ImageIntent {
  const clean = prompt.trim().replace(/\s+/g, ' ')
  if (!clean || clean.includes('?') || SHORT_CONVERSATION.test(clean) || QUESTION_START.test(clean) || EXPLANATION_START.test(clean) || /\bhow (?:does|do|can) (?:image|picture) generation work\b/i.test(clean)) return null
  if (/^(?:debug|fix|review|summarize|read|schedule|remind|translate|compare|calculate|book|search|find|research|plan|help)\b/i.test(clean) || /\b(?:source code|typescript|javascript|python|swift code|shopping list|appointment|business plan|sales forecast)\b/i.test(clean) && !EXPLICIT_IMAGE_REQUEST.test(clean)) return null
  if (EXPLICIT_IMAGE_REQUEST.test(clean)) return 'generate'
  const creativeCommand = /^(?:please\s+)?(?:create|draw|render|generate|make)\s+(?:me\s+)?(?:a|an|the)\s+.{1,120}$/i.test(clean)
  const refersToExistingImage = /\b(?:previous|existing|attached|this|that)\s+(?:image|picture|photo)\b/i.test(clean)
  if (creativeCommand && VISUAL_SUBJECT.test(clean) && !refersToExistingImage) return 'generate'
  if (hasImageContext && (EDIT_REQUEST.test(clean) || EDIT_REFERENCE.test(clean))) return 'edit'
  if (/\b(?:generate|create|draw|render|make)\b[\s\S]{0,70}\b(?:image|picture|photo|photograph|illustration|artwork|thumbnail|logo|portrait|wallpaper|advertisement|ad|poster|banner|character)\b/i.test(clean)) return 'generate'
  if (/\b(?:generate|create|make)\b[\s\S]{0,40}\b(?:variation|another version|similar image)\b/i.test(clean)) return 'generate'
  // Modification verbs need an existing image context. Without one, phrases such as
  // “Add mountains” and “Make it cinematic” should stay conversational.
  if (!hasImageContext && EDIT_REQUEST.test(clean)) return null
  const words = clean.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || []
  if (words.length <= 8 && (words.some(word => SHORT_CREATIVE_WORDS.has(word)) || VISUAL_SUBJECT.test(clean))) return 'generate'
  return null
}

export function imageIntentNeedsContext(intent: ImageIntent, hasImageContext: boolean) {
  return intent === 'edit' && !hasImageContext
}
