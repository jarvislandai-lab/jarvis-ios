export type StoredConversationImage = { name: string; mimeType: string; dataBase64: string; recognizedText?: string }
export type StoredConversationDocument = { name: string; mimeType: string; bytes: number; text: string; truncated?: boolean }
export type StoredConversationVideo = { id: string; name: string; mimeType: string; bytes: number; duration?: number; path?: string; dataBase64?: string; thumbnail?: string }
export type StoredVideoEditPlan = { videoId: string; sourceVideoIds?: string[]; operation: 'grayscale' | 'sepia' | 'cinematic' | 'brightness' | 'contrast' | 'saturation' | 'blur' | 'sharpen' | 'vignette' | 'trim' | 'speed' | 'merge'; amount?: number; startSeconds?: number; durationSeconds?: number; speed?: number; summary: string }
export type ConversationAttachmentSet = { conversationId: string; images: StoredConversationImage[]; documents: StoredConversationDocument[]; videos?: StoredConversationVideo[]; pendingVideoPlan?: StoredVideoEditPlan; savedAt: number }

export const ATTACHMENT_IMAGE_LIMIT = 4
export const ATTACHMENT_DOCUMENT_LIMIT = 4
export const ATTACHMENT_IMAGE_BYTES_LIMIT = 8 * 1024 * 1024
export const ATTACHMENT_PER_CONVERSATION_BYTES_LIMIT = 48 * 1024 * 1024
export const ATTACHMENT_TOTAL_BYTES_LIMIT = 96 * 1024 * 1024
const DB_NAME = 'jarvis-local-attachments-v1'
const STORE_NAME = 'conversation-attachments'

const base64Bytes = (value: string) => Math.max(0, Math.floor(value.length * 3 / 4) - (value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0))
const textBytes = (value: string) => new TextEncoder().encode(value).byteLength
export function attachmentSetBytes(record: ConversationAttachmentSet) {
  return record.images.reduce((sum, image) => sum + image.dataBase64.length, 0) + record.documents.reduce((sum, file) => sum + textBytes(file.text), 0) + (record.videos || []).reduce((sum, video) => sum + (video.dataBase64 ? video.dataBase64.length : video.bytes), 0)
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('This device does not provide local attachment storage.'))
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME, { keyPath: 'conversationId' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('Could not open local attachment storage.'))
    request.onblocked = () => reject(new Error('Local attachment storage is busy. Close other JARVIS windows and try again.'))
  })
}

function requestResult<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('Local attachment storage request failed.'))
  })
}

export async function loadConversationAttachments(conversationId: string): Promise<ConversationAttachmentSet | undefined> {
  const db = await openDatabase()
  try {
    const transaction = db.transaction(STORE_NAME, 'readonly')
    return await requestResult(transaction.objectStore(STORE_NAME).get(conversationId)) as ConversationAttachmentSet | undefined
  } finally { db.close() }
}

export async function loadAllConversationAttachments(): Promise<ConversationAttachmentSet[]> {
  const db = await openDatabase()
  try { return await requestResult(db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll()) as ConversationAttachmentSet[] }
  finally { db.close() }
}

export async function saveConversationAttachments(record: ConversationAttachmentSet) {
  if (!record.conversationId) throw new Error('An attachment needs a conversation ID.')
  if (record.images.length > ATTACHMENT_IMAGE_LIMIT) throw new Error(`Keep at most ${ATTACHMENT_IMAGE_LIMIT} images in one conversation.`)
  if (record.documents.length > ATTACHMENT_DOCUMENT_LIMIT) throw new Error(`Keep at most ${ATTACHMENT_DOCUMENT_LIMIT} documents in one conversation.`)
  if ((record.videos || []).length > ATTACHMENT_DOCUMENT_LIMIT) throw new Error(`Keep at most ${ATTACHMENT_DOCUMENT_LIMIT} videos in one conversation.`)
  for (const video of record.videos || []) {
    if (!['video/mp4', 'video/quicktime'].includes(video.mimeType)) throw new Error(`Unsupported saved video type: ${video.mimeType}.`)
    if (video.bytes <= 0 || video.bytes > 40 * 1024 * 1024) throw new Error(`${video.name} must be smaller than 40 MB so it fits the existing conversation storage limit.`)
    if (!video.path && !video.dataBase64) throw new Error(`${video.name} has no persistent video data.`)
  }
  for (const image of record.images) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(image.mimeType)) throw new Error(`Unsupported saved image type: ${image.mimeType}.`)
    if (base64Bytes(image.dataBase64) > ATTACHMENT_IMAGE_BYTES_LIMIT) throw new Error(`${image.name} exceeds the 8 MB local image limit.`)
  }
  const size = attachmentSetBytes(record)
  if (size > ATTACHMENT_PER_CONVERSATION_BYTES_LIMIT) throw new Error('Attachments in this conversation exceed the 48 MB local storage limit.')
  const db = await openDatabase()
  try {
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const otherBytes = await new Promise<number>((resolve,reject)=>{
      let used=0
      const request=store.openCursor()
      request.onerror=()=>reject(new Error('Could not check attachment storage.'))
      request.onsuccess=()=>{
        const cursor=request.result
        if(!cursor)return resolve(used)
        if(cursor.key!==record.conversationId)used+=attachmentSetBytes(cursor.value)
        cursor.continue()
      }
    })
    if (otherBytes + size > ATTACHMENT_TOTAL_BYTES_LIMIT) throw new Error('Local attachment storage is full (96 MB). Delete older conversations or their attachments, then try again.')
    store.put({ ...record, savedAt: Date.now() })
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(new Error('Could not save attachments on this iPhone.'))
      transaction.onabort = () => reject(new Error('Attachment saving was cancelled.'))
    })
  } finally { db.close() }
}

export async function deleteConversationAttachments(conversationId: string) {
  const db = await openDatabase()
  try {
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).delete(conversationId)
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(new Error('Could not delete this conversation’s attachments.'))
      transaction.onabort = () => reject(new Error('Attachment deletion was cancelled.'))
    })
  } finally { db.close() }
}

export async function deleteAllConversationAttachments() {
  const db = await openDatabase()
  try {
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).clear()
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(new Error('Could not delete local attachments.'))
      transaction.onabort = () => reject(new Error('Attachment deletion was cancelled.'))
    })
  } finally { db.close() }
}

// Keep the original IndexedDB schema. Only claim an unscoped legacy row if
// exactly one pre-existing local account history identifies its owner.
export function attachmentsFor(owner:string, temporaryId?:string) {
  function key(id:string) {
    if (!owner || !id || id.includes(':')) throw new Error('Invalid attachment owner or conversation.')
    return owner+':'+id
  }
  return {
    async loadConversationAttachments(id:string) {
      if(id===temporaryId)return
      const row=await loadConversationAttachments(key(id))
      return row && {...row,conversationId:id}
    },
    async saveConversationAttachments(record:ConversationAttachmentSet) {
      if(record.conversationId===temporaryId)return
      await saveConversationAttachments({...record,conversationId:key(record.conversationId)})
    },
    async deleteConversationAttachments(id:string) {
      if(id!==temporaryId)await deleteConversationAttachments(key(id))
    },
  }
}
export async function migrateOwnedAttachments(owner:string, localIds:string[], storage:Storage) {
  if(!localIds.length)return
  const candidates=new Set(localIds.filter(id=>id && !id.includes(':')))
  const prefix='jarvis.mobile.conversations.v2.'
  for(let i=0;i<storage.length;i++){
    const key=storage.key(i)
    if(!key?.startsWith(prefix)||key===prefix+owner)continue
    const rows=JSON.parse(storage.getItem(key)||'[]')
    if(!Array.isArray(rows))return
    for(const row of rows)candidates.delete(row?.id)
  }
  const db=await openDatabase()
  try {
    const tx=db.transaction(STORE_NAME,'readwrite')
    const store=tx.objectStore(STORE_NAME)
    await new Promise<void>((resolve,reject)=>{
      tx.oncomplete=()=>resolve()
      tx.onabort=()=>reject(new Error('Legacy attachments could not be upgraded.'))
      const request=store.openKeyCursor()
      request.onsuccess=()=>{
        const cursor=request.result
        if(!cursor)return
        const id=String(cursor.key)
        if(candidates.has(id)){
          const next=owner+':'+id
          const check=store.getKey(next)
          check.onsuccess=()=>{
            if(check.result!==undefined)return
            const original=store.get(id)
            original.onsuccess=()=>{
              store.add({...original.result,conversationId:next})
              store.delete(id)
            }
          }
        }
        cursor.continue()
      }
    })
  } finally {db.close()}
}
