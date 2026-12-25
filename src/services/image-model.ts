/**
 * Image output model used by the native Gemini Interactions API.
 * Google image generation docs: https://ai.google.dev/gemini-api/docs/image-generation
 */
export const GEMINI_IMAGE_MODEL_ID = 'gemini-3.1-flash-image' as const

export function isSupportedGeminiImageModel(model: string): model is typeof GEMINI_IMAGE_MODEL_ID {
  return model === GEMINI_IMAGE_MODEL_ID
}

export function requireGeminiImageModel(model: string): asserts model is typeof GEMINI_IMAGE_MODEL_ID {
  if (!isSupportedGeminiImageModel(model)) throw new Error(`Gemini image model "${model}" is not supported by this JARVIS build.`)
}
