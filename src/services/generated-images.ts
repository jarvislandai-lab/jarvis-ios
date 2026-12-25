import type { LocalImageMode } from './local-image-prompt'

export type ImageMetadata = { durationMs?: number; seed?: number; mode?: LocalImageMode; negativePrompt?: string; steps?: number; width?: number; height?: number }
export type GeneratedImage = ImageMetadata & { id: string; userId: string; conversationId: string; messageId: string; mimeType: string; dataBase64: string; prompt: string; model: string; text?: string; createdAt: number }

const DB_NAME = 'jarvis-generated-images-v1'
const STORE = 'images'
const PER_IMAGE_LIMIT = 12 * 1024 * 1024
const TOTAL_LIMIT = 96 * 1024 * 1024
const bytes = (image: GeneratedImage) => new TextEncoder().encode(image.dataBase64).byteLength

function database(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('This device does not provide local image storage.'))
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('Could not open generated image storage.'))
  })
}

export async function saveGeneratedImage(image: GeneratedImage) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(image.mimeType)) throw new Error('Gemini returned an unsupported image format.')
  if (!image.dataBase64 || bytes(image) > PER_IMAGE_LIMIT) throw new Error('The generated image is empty or larger than the 12 MB local limit.')
  const db = await database()
  try {
    const tx = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    const existing = await new Promise<GeneratedImage[]>((resolve, reject) => {
      const request = store.getAll()
      request.onsuccess = () => resolve(request.result as GeneratedImage[])
      request.onerror = () => reject(new Error('Could not check generated image storage.'))
    })
    const used = existing.reduce((sum, item) => sum + bytes(item), 0)
    if (used + bytes(image) > TOTAL_LIMIT) { tx.abort(); throw new Error('Generated image storage is full (96 MB). Remove old conversations or images first.') }
    store.put(image)
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(new Error('Could not save the generated image locally.')); tx.onabort = () => reject(new Error('Generated image save was cancelled.')) })
  } finally { db.close() }
}

export async function loadGeneratedImages(conversationId: string, userId: string): Promise<GeneratedImage[]> {
  const db = await database()
  try {
    const all = await new Promise<GeneratedImage[]>((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll()
      request.onsuccess = () => resolve(request.result as GeneratedImage[])
      request.onerror = () => reject(new Error('Could not load generated images.'))
    })
    return all.filter(item => item.conversationId === conversationId && item.userId === userId)
  } finally { db.close() }
}

export async function loadGeneratedImagesForUser(userId: string): Promise<GeneratedImage[]> {
  const db = await database()
  try {
    const all = await new Promise<GeneratedImage[]>((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll()
      request.onsuccess = () => resolve(request.result as GeneratedImage[])
      request.onerror = () => reject(new Error('Could not load generated images.'))
    })
    return all.filter(item => item.userId === userId).sort((a, b) => b.createdAt - a.createdAt)
  } finally { db.close() }
}

export async function deleteGeneratedImages(conversationId?: string, userId?: string) {
  const db = await database()
  try {
    const tx = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    if (!conversationId && !userId) store.clear()
    else {
      const all = await new Promise<GeneratedImage[]>((resolve, reject) => { const request = store.getAll(); request.onsuccess = () => resolve(request.result as GeneratedImage[]); request.onerror = () => reject(new Error('Could not list generated images.')) })
      all.filter(image => (!conversationId || image.conversationId === conversationId) && (!userId || image.userId === userId)).forEach(image => store.delete(image.id))
    }
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(new Error('Could not delete generated images.')); tx.onabort = () => reject(new Error('Image deletion was cancelled.')) })
  } finally { db.close() }
}
