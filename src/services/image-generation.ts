import type { GeneratedImage, ImageMetadata } from './generated-images'
import type { ImageQuota } from './image-quota'

export class ImageQuotaExceededError extends Error {
  readonly code = 'USER_IMAGE_LIMIT_REACHED' as const
  constructor() { super('You have used all 3 image generations available for your account.'); this.name = 'ImageQuotaExceededError' }
}
export class ImageQuotaCommitError extends Error {
  constructor(options?: ErrorOptions) { super('Supabase did not confirm the image credit. The result was discarded and is not available as a completed generation. Retry after quota service is restored.', options); this.name = 'ImageQuotaCommitError' }
}
export class ImagePersistenceError extends Error {
  readonly image: GeneratedImage
  readonly quota: ImageQuota
  constructor(image: GeneratedImage, quota: ImageQuota, options?: ErrorOptions) { super('The image was generated and charged, but could not be saved to this conversation.', options); this.image = image; this.quota = quota; this.name = 'ImagePersistenceError' }
}

export type GenerationResult = ImageMetadata & { mimeType: string; dataBase64: string; text?: string; model: string }
export type ImageGenerationDependencies = {
  reserve(): Promise<{ allowed: boolean; reservationId?: string; quota: ImageQuota }>
  generate(input: { prompt: string; images: { mimeType: string; dataBase64: string }[]; conversationId: string; model: string; signal?: AbortSignal }): Promise<GenerationResult>
  complete(reservationId: string): Promise<ImageQuota>
  release(reservationId: string): Promise<void>
  save(image: GeneratedImage): Promise<void>
  onStatus?: (stage: 'checking_quota' | 'generating' | 'recording_credit' | 'saving_image') => void
  now?: () => number
}

export async function generateImageForConversation(input: {
  prompt: string
  references: { mimeType: string; dataBase64: string }[]
  conversationId: string
  userId: string
  messageId: string
  model: string
  signal?: AbortSignal
}, dependencies: ImageGenerationDependencies): Promise<{ image: GeneratedImage; quota: ImageQuota }> {
  dependencies.onStatus?.('checking_quota')
  const reservation = await dependencies.reserve()
  if (!reservation.allowed || !reservation.reservationId) throw new ImageQuotaExceededError()
  let generationSucceeded = false
  try {
    if (input.signal?.aborted) throw new DOMException('Generation cancelled', 'AbortError')
    dependencies.onStatus?.('generating')
    const result = await dependencies.generate({ prompt: input.prompt, images: input.references, conversationId: input.conversationId, model: input.model, signal: input.signal })
    if (input.signal?.aborted) throw new DOMException('Generation cancelled', 'AbortError')
    if (!result.dataBase64 || !['image/png', 'image/jpeg', 'image/webp'].includes(result.mimeType)) throw new Error('The image provider returned no supported image. No credit was used.')
    generationSucceeded = true
    const { durationMs, seed, mode, negativePrompt, steps, width, height } = result
    const image: GeneratedImage = { durationMs, seed, mode, negativePrompt, steps, width, height, id: crypto.randomUUID(), userId: input.userId, conversationId: input.conversationId, messageId: input.messageId, mimeType: result.mimeType, dataBase64: result.dataBase64, prompt: input.prompt, model: result.model, createdAt: (dependencies.now || Date.now)() }
    dependencies.onStatus?.('recording_credit')
    let quota: ImageQuota
    try { quota = await dependencies.complete(reservation.reservationId) }
    catch (cause) {
      // Do not expose a generated result when the lifetime counter could not
      // confirm its atomic commit. The reservation remains held until explicit
      // release or server expiry, preventing a retry from bypassing the limit.
      throw new ImageQuotaCommitError({ cause })
    }
    try { dependencies.onStatus?.('saving_image'); await dependencies.save(image) }
    catch (cause) { throw new ImagePersistenceError(image, quota, { cause }) }
    return { image: { ...image, text: result.text }, quota }
  } catch (cause) {
    if (!generationSucceeded) {
      try { await dependencies.release(reservation.reservationId) } catch { /* reservation expires automatically if release cannot reach Supabase */ }
    }
    throw cause
  }
}
