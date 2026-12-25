import type { LocalImageMode } from './local-image-prompt'

export type ImageMetadata = { durationMs?: number; seed?: number; mode?: LocalImageMode; negativePrompt?: string; steps?: number; width?: number; height?: number }
export type GeneratedImage = ImageMetadata & { id: string; userId: string; conversationId: string; messageId: string; mimeType: string; dataBase64: string; prompt: string; model: string; text?: string; createdAt: number }

const DB_NAME = 'jarvis-generated-images-v1'
const STORE = 'images'
const PER_IMAGE_LIMIT = 12 * 1024 * 1024
const TOTAL_LIMIT = 96 * 1024 * 1024
const bytes = (image: GeneratedImage) => image.dataBase64.length

function database(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('This device does not provide local image storage.'))
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 3)
    request.onblocked = () => reject(new Error('Close other JARVIS windows to upgrade image storage.'))
    request.onupgradeneeded = () => {
      const store=request.result.objectStoreNames.contains(STORE)?request.transaction!.objectStore(STORE):request.result.createObjectStore(STORE,{keyPath:'id'})
      if(!store.indexNames.contains('owner'))store.createIndex('owner','userId')
      if(!store.indexNames.contains('chat'))store.createIndex('chat',['userId','conversationId'])
      store.createIndex('recent',['userId','createdAt'])
    }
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
    const used=await new Promise<number>((resolve,reject)=>{
      let total=0
      const request=store.openCursor()
      request.onerror=()=>reject(new Error('Could not check generated image storage.'))
      request.onsuccess=()=>{
        const cursor=request.result
        if(!cursor)return resolve(total)
        if(cursor.key!==image.id)total+=bytes(cursor.value)
        else if(cursor.value.userId!==image.userId)return reject(new Error('Image owner mismatch.'))
        cursor.continue()
      }
    })
    if (used + bytes(image) > TOTAL_LIMIT) { tx.abort(); throw new Error('Generated image storage is full (96 MB). Remove old conversations or images first.') }
    store.put(image)
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(new Error('Could not save the generated image locally.')); tx.onabort = () => reject(new Error('Generated image save was cancelled.')) })
  } finally { db.close() }
}

export async function loadGeneratedImages(conversationId: string, userId: string): Promise<GeneratedImage[]> {
  const db = await database()
  try {
    const all = await new Promise<GeneratedImage[]>((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).index('chat').getAll([userId,conversationId])
      request.onsuccess = () => resolve(request.result as GeneratedImage[])
      request.onerror = () => reject(new Error('Could not load generated images.'))
    })
    return all.filter(item => item.conversationId === conversationId && item.userId === userId).sort((a,b)=>a.createdAt-b.createdAt)
  } finally { db.close() }
}

export async function loadGeneratedImagesForUser(userId: string): Promise<GeneratedImage[]> {
  const db = await database()
  try {
    const all = await new Promise<GeneratedImage[]>((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).index('owner').getAll(userId)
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
      const request=userId
        ? conversationId ? store.index('chat').openKeyCursor([userId,conversationId]) : store.index('owner').openKeyCursor(userId)
        : store.openCursor()
      request.onsuccess=()=>{
        const cursor=request.result
        if(!cursor)return
        if(userId || (cursor as IDBCursorWithValue).value.conversationId===conversationId)store.delete(cursor.primaryKey)
        cursor.continue()
      }
    }
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(new Error('Could not delete generated images.')); tx.onabort = () => reject(new Error('Image deletion was cancelled.')) })
  } finally { db.close() }
}

export async function recentImages(userId:string, offset=0, limit=8) {
  const db=await database()
  try {
    const store=db.transaction(STORE,'readonly').objectStore(STORE)
    const range=IDBKeyRange.bound([userId,0],[userId,Number.MAX_SAFE_INTEGER])
    const recent=store.index('recent')
    return await new Promise<{total:number;images:GeneratedImage[]}>((resolve,reject)=>{
      const count=recent.count(range)
      const images:GeneratedImage[]=[]
      const request=recent.openCursor(range,'prev')
      let skip=offset
      count.onerror=request.onerror=()=>reject(new Error('Could not read the image library.'))
      request.onsuccess=()=>{
        const cursor=request.result
        if(cursor && skip>0){cursor.advance(skip);skip=0;return}
        if(cursor)images.push(cursor.value)
        if(cursor && images.length<limit)cursor.continue()
        else resolve({total:count.result,images})
      }
    })
  } finally { db.close() }
}
