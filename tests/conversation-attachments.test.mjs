import test from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { deleteAllConversationAttachments, deleteConversationAttachments, loadConversationAttachments, saveConversationAttachments } from '../src/services/conversation-attachments.ts'

test.afterEach(async () => { await deleteAllConversationAttachments() })

test('attachment records persist per conversation and restore images, documents, and selected videos', async () => {
  const one = {
    conversationId: 'conversation-one',
    images: [{ name: 'receipt.jpg', mimeType: 'image/jpeg', dataBase64: 'dGVzdA==', recognizedText: 'Total 42.00' }],
    documents: [{ name: 'invoice.pdf', mimeType: 'application/pdf', bytes: 1200, text: 'Invoice total: 42.00' }],
    videos: [{ id: 'clip-one', name: 'clip.mp4', mimeType: 'video/mp4', bytes: 1024, path: 'file:///private/clip.mp4' }],
    pendingVideoPlan: { videoId: 'clip-one', sourceVideoIds: ['clip-one', 'clip-two'], operation: 'merge', summary: 'Join in timeline order.' },
    savedAt: 1,
  }
  const two = { conversationId: 'conversation-two', images: [], documents: [{ name: 'notes.txt', mimeType: 'text/plain', bytes: 32, text: 'Different conversation context' }], savedAt: 2 }
  await saveConversationAttachments(one)
  await saveConversationAttachments(two)
  assert.deepEqual((await loadConversationAttachments(one.conversationId))?.images, one.images)
  assert.deepEqual((await loadConversationAttachments(one.conversationId))?.documents, one.documents)
  assert.deepEqual((await loadConversationAttachments(one.conversationId))?.videos, one.videos)
  assert.deepEqual((await loadConversationAttachments(one.conversationId))?.pendingVideoPlan, one.pendingVideoPlan)
  assert.deepEqual((await loadConversationAttachments(two.conversationId))?.documents, two.documents)
  assert.equal((await loadConversationAttachments('missing'))?.conversationId, undefined)
})

test('video attachments enforce supported formats, a playable payload, and local size limits', async () => {
  const base = { conversationId: 'video-limits', images: [], documents: [], savedAt: 1 }
  await assert.rejects(saveConversationAttachments({ ...base, videos: [{ id: 'bad-type', name: 'clip.avi', mimeType: 'video/x-msvideo', bytes: 1024, path: 'file:///clip.avi' }] }), /Unsupported saved video type/)
  await assert.rejects(saveConversationAttachments({ ...base, videos: [{ id: 'missing', name: 'clip.mp4', mimeType: 'video/mp4', bytes: 1024 }] }), /no persistent video data/)
  await assert.rejects(saveConversationAttachments({ ...base, videos: [{ id: 'large', name: 'clip.mp4', mimeType: 'video/mp4', bytes: 41 * 1024 * 1024, path: 'file:///clip.mp4' }] }), /smaller than 40 MB/)
})

test('attachment persistence enforces image count, MIME type, and per-image size limits', async () => {
  const image = { name: 'image.jpg', mimeType: 'image/jpeg', dataBase64: 'dGVzdA==' }
  const record = { conversationId: 'limited', images: [image, image, image, image, image], documents: [], savedAt: 1 }
  await assert.rejects(saveConversationAttachments(record), /at most 4 images/)
  await assert.rejects(saveConversationAttachments({ ...record, images: [{ ...image, mimeType: 'image/heic' }] }), /Unsupported saved image type/)
  await assert.rejects(saveConversationAttachments({ ...record, images: [{ ...image, dataBase64: 'a'.repeat(12 * 1024 * 1024) }] }), /8 MB local image limit/)
})

test('users can delete one conversation attachment set or clear all persisted attachments', async () => {
  const record = { conversationId: 'delete-me', images: [], documents: [{ name: 'private.txt', mimeType: 'text/plain', bytes: 10, text: 'private content' }], savedAt: 1 }
  await saveConversationAttachments(record)
  await deleteConversationAttachments(record.conversationId)
  assert.equal(await loadConversationAttachments(record.conversationId), undefined)
  await saveConversationAttachments(record)
  await deleteAllConversationAttachments()
  assert.equal(await loadConversationAttachments(record.conversationId), undefined)
})

test('attachment storage uses fixed database identifiers and does not print stored contents', async () => {
  const source = await import('node:fs/promises').then(fs => fs.readFile(new URL('../src/services/conversation-attachments.ts', import.meta.url), 'utf8'))
  assert.match(source, /jarvis-local-attachments-v1/)
  assert.doesNotMatch(source, /console\.(?:log|debug|info|warn|error)\s*\(/)
})
