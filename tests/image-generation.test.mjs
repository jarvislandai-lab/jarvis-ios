import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import 'fake-indexeddb/auto'
import { ImageQuotaCommitError, ImageQuotaExceededError, ImagePersistenceError, generateImageForConversation } from '../src/services/image-generation.ts'
import { parseImageIntent } from '../src/services/image-intents.ts'
import { deleteGeneratedImages, loadGeneratedImages, saveGeneratedImage } from '../src/services/generated-images.ts'

const quota = { limit: 3, used: 1, remaining: 2 }
const request = { prompt: 'Generate a blue robot image', references: [], conversationId: 'conversation-a', userId: 'user-a', messageId: 'assistant-a' }
const success = { mimeType: 'image/png', dataBase64: Buffer.from('real test image payload').toString('base64'), model: 'gemini-3.1-flash-image' }

test('image requests are distinguished from explanations and edits retain source intent', () => {
  assert.equal(parseImageIntent('How does image generation work?', false), null)
  assert.equal(parseImageIntent('Generate a futuristic image of JARVIS', false), 'generate')
  assert.equal(parseImageIntent('Create a professional advertisement for my product', false), 'generate')
  assert.equal(parseImageIntent('Change the car to red', true), 'edit')
  assert.equal(parseImageIntent('Make it blue', false), 'edit')
})

test('generated images persist by conversation and user and can be deleted on request', async () => {
  const image = { id: 'image-1', userId: 'user-a', conversationId: 'conversation-a', messageId: 'assistant-a', mimeType: 'image/png', dataBase64: success.dataBase64, prompt: 'A blue robot', model: 'gemini-3.1-flash-image', createdAt: 1 }
  await saveGeneratedImage(image)
  assert.equal((await loadGeneratedImages('conversation-a', 'user-a')).length, 1)
  assert.equal((await loadGeneratedImages('conversation-a', 'user-b')).length, 0)
  assert.equal((await loadGeneratedImages('conversation-b', 'user-a')).length, 0)
  await deleteGeneratedImages('conversation-a', 'user-a')
  assert.equal((await loadGeneratedImages('conversation-a', 'user-a')).length, 0)
})

test('a completed provider response consumes one reserved credit and saves the image in its conversation', async () => {
  const calls = []
  const result = await generateImageForConversation(request, {
    reserve: async () => { calls.push('reserve'); return { allowed: true, reservationId: 'reservation-1', quota } },
    generate: async input => { calls.push(['generate', input.images.length]); return success },
    complete: async id => { calls.push(['complete', id]); return { limit: 3, used: 2, remaining: 1 } },
    release: async () => calls.push('release'),
    save: async image => calls.push(['save', image.conversationId, image.userId, image.dataBase64]),
    now: () => 123,
  })
  assert.equal(result.image.conversationId, 'conversation-a')
  assert.equal(result.image.userId, 'user-a')
  assert.equal(result.image.messageId, 'assistant-a')
  assert.equal(result.quota.remaining, 1)
  assert.deepEqual(calls.map(item => Array.isArray(item) ? item[0] : item), ['reserve', 'generate', 'complete', 'save'])
})

test('failed or cancelled generation releases its reservation without consuming a credit', async () => {
  const calls = []
  await assert.rejects(generateImageForConversation(request, {
    reserve: async () => ({ allowed: true, reservationId: 'reservation-2', quota }),
    generate: async () => { calls.push('generate'); throw new Error('provider unavailable') },
    complete: async () => { calls.push('complete'); return quota },
    release: async () => calls.push('release'),
    save: async () => calls.push('save'),
  }), /provider unavailable/)
  assert.deepEqual(calls, ['generate', 'release'])
})

test('zero quota prevents the provider call', async () => {
  let called = false
  await assert.rejects(generateImageForConversation(request, {
    reserve: async () => ({ allowed: false, quota: { limit: 3, used: 3, remaining: 0 } }),
    generate: async () => { called = true; return success }, complete: async () => quota,
    release: async () => {}, save: async () => {},
  }), ImageQuotaExceededError)
  assert.equal(called, false)
})

test('a successful provider result is preserved in error details if quota commit or local persistence fails', async () => {
  await assert.rejects(generateImageForConversation(request, {
    reserve: async () => ({ allowed: true, reservationId: 'reservation-3', quota }),
    generate: async () => success,
    complete: async () => { throw new Error('network lost after request') },
    release: async () => assert.fail('a generated image must not release an uncertain commit'),
    save: async () => {},
  }), error => error instanceof ImageQuotaCommitError && error.image.dataBase64 === success.dataBase64)
  await assert.rejects(generateImageForConversation(request, {
    reserve: async () => ({ allowed: true, reservationId: 'reservation-4', quota }), generate: async () => success,
    complete: async () => quota, release: async () => {}, save: async () => { throw new Error('disk full') },
  }), error => error instanceof ImagePersistenceError && error.quota.used === quota.used)
})

test('the Supabase migration scopes quota to auth.uid and serializes concurrent reservations', async () => {
  const sql = await readFile(new URL('../supabase/migrations/202612250001_image_generation_quota.sql', import.meta.url), 'utf8')
  assert.match(sql, /v_user uuid := auth\.uid\(\)/)
  assert.match(sql, /from public\.jarvis_image_quota q where q\.user_id = v_user for update/i)
  assert.match(sql, /v_used \+ v_reserved >= v_max/)
  assert.match(sql, /status = 'completed'/)
  assert.match(sql, /status = 'released'/)
  assert.match(sql, /app_metadata.*is_admin/s)
  assert.doesNotMatch(sql, /grant .*service_role/i)
})
