import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import 'fake-indexeddb/auto'
import { ImageQuotaCommitError, ImageQuotaExceededError, ImagePersistenceError, generateImageForConversation } from '../src/services/image-generation.ts'
import { parseImageIntent } from '../src/services/image-intents.ts'
import { professionalizeLocalImagePrompt } from '../src/services/local-image-prompt.ts'
import { routeConversationIntent } from '../src/services/intent-router.ts'
import { deleteGeneratedImages, loadGeneratedImages, saveGeneratedImage } from '../src/services/generated-images.ts'
import { GEMINI_IMAGE_MODEL_ID } from '../src/services/image-model.ts'

const quota = { limit: 3, used: 1, remaining: 2 }
const request = { prompt: 'Generate a blue robot image', references: [], conversationId: 'conversation-a', userId: 'user-a', messageId: 'assistant-a', model: GEMINI_IMAGE_MODEL_ID }
const success = { mimeType: 'image/png', dataBase64: Buffer.from('real test image payload').toString('base64'), model: 'gemini-3.1-flash-image' }

test('image creation phrases win over edit context and ordinary conversation', () => {
  assert.equal(parseImageIntent('How does image generation work?', false), null)
  assert.equal(parseImageIntent('Tonight', false), 'generate')
  assert.equal(parseImageIntent('A beautiful city at night', false), 'generate')
  assert.equal(parseImageIntent('Create a futuristic robot', false), 'generate')
  assert.equal(parseImageIntent('Cyberpunk', false), 'generate')
  assert.equal(parseImageIntent('How are you?', false), null)
  assert.equal(parseImageIntent('Thanks', false), null)
  assert.equal(parseImageIntent('Generate a futuristic image of JARVIS', false), 'generate')
  assert.equal(parseImageIntent('Create a professional advertisement for my product', false), 'generate')
  assert.equal(parseImageIntent('Create an image of a Lamborghini', true), 'generate')
  assert.equal(parseImageIntent('Generate a photo of a modern house', false), 'generate')
  assert.equal(parseImageIntent('Make me a picture of a red sports car', true), 'generate')
  assert.equal(parseImageIntent('Draw a futuristic city', true), 'generate')
  assert.equal(parseImageIntent('Show me a picture of a mountain lake', true), 'generate')
  assert.equal(parseImageIntent('Change the car to red', true), 'edit')
  assert.equal(parseImageIntent('Make it blue', true), 'edit')
  assert.equal(parseImageIntent('Make it cinematic', true), 'edit')
  assert.equal(parseImageIntent('Change the lighting', true), 'edit')
  assert.equal(parseImageIntent('Make it cinematic', false), null)
  assert.equal(parseImageIntent('Add mountains', false), null)
  assert.match(professionalizeLocalImagePrompt('Tonight'), /^A cinematic evening city street after dusk/i)
  assert.equal(routeConversationIntent('Tonight').kind, 'IMAGE_GENERATION')
  assert.equal(routeConversationIntent('A beautiful city at night').kind, 'IMAGE_GENERATION')
  assert.equal(routeConversationIntent('Explain why cities use street lights').kind, 'CHAT')
  assert.equal(routeConversationIntent('Make it cinematic', { hasImageContext: true }).kind, 'IMAGE_EDIT')
})

test('chat submission keeps new image requests on the local image path and stores the returned PNG', async () => {
  const app = await readFile(new URL('../src/IOSApp.tsx', import.meta.url), 'utf8')
  assert.match(app, /const useGemini = requestedImageProvider === 'gemini'/)
  assert.match(app, /const imageWorkflowIntent = routedIntent\.kind === 'IMAGE_GENERATION' \|\| routedIntent\.kind === 'IMAGE_EDIT'/)
  assert.match(app, /const useVideoEditWorkflow = shouldRunVideoEditWorkflow\(routedIntent, !!editPlan \|\| videoEditIntent\)/)
  assert.match(app, /generate: input => useGemini \? generateGeminiImage\(input\) : generateLocalImage\(/)
  assert.match(app, /const saveImage = async \(image: GeneratedImage\) => \{\s*if\(!base.temporary\) await saveGeneratedImage\(image\)/)
  assert.match(app, /persistImageAnswer\(result\.image, result\.image\.text\?\.trim\(\) \|\| 'Here is the image generated for this conversation\.'/)
})

test('short local prompts gain professional detail without replacing the requested subject', () => {
  const result = professionalizeLocalImagePrompt('A beautiful city at night')
  assert.match(result, /^A beautiful city at night, layered foreground and background/)
  assert.match(professionalizeLocalImagePrompt('Create an image of a Lamborghini outside a modern house'), /^a Lamborghini outside a modern house, clear hero angle/)
  assert.match(professionalizeLocalImagePrompt('Generate an image of a city at night'), /^a city at night, illuminated windows/)
  assert.match(professionalizeLocalImagePrompt('Tonight'), /warm window lights against a deep blue sky/)
  const detailed = 'Flat ink illustration of a rose, from above, diffuse light, no shadows'
  assert.equal(professionalizeLocalImagePrompt(detailed), detailed)
  assert.equal(professionalizeLocalImagePrompt('A detailed image prompt with more than twenty four words already includes enough instructions to guide composition and lighting while preserving the user requested style and intended subject without extra generic filler'), 'A detailed image prompt with more than twenty four words already includes enough instructions to guide composition and lighting while preserving the user requested style and intended subject without extra generic filler')
  assert.equal(professionalizeLocalImagePrompt('  '), '')
})

test('Gemini image model is explicit and unsupported models are rejected rather than substituted', async () => {
  assert.equal(GEMINI_IMAGE_MODEL_ID, 'gemini-3.1-flash-image')
  const { requireGeminiImageModel } = await import('../src/services/image-model.ts')
  assert.doesNotThrow(() => requireGeminiImageModel(GEMINI_IMAGE_MODEL_ID))
  assert.throws(() => requireGeminiImageModel('gemini-text-model'), /not supported by this JARVIS build/)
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
    generate: async input => { calls.push(['generate', input.images.length, input.model]); return success },
    complete: async id => { calls.push(['complete', id]); return { limit: 3, used: 2, remaining: 1 } },
    release: async () => calls.push('release'),
    save: async image => calls.push(['save', image.conversationId, image.userId, image.dataBase64]),
    now: () => 123,
  })
  assert.equal(result.image.conversationId, 'conversation-a')
  assert.equal(result.image.userId, 'user-a')
  assert.equal(result.image.messageId, 'assistant-a')
  assert.equal(result.quota.remaining, 1)
  assert.equal(calls.find(Array.isArray)[2], GEMINI_IMAGE_MODEL_ID)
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

test('a cancellation before provider completion never completes the reserved credit', async () => {
  const controller = new AbortController()
  controller.abort()
  const calls = []
  await assert.rejects(generateImageForConversation({ ...request, signal: controller.signal }, {
    reserve: async () => { calls.push('reserve'); return { allowed: true, reservationId: 'reservation-cancelled', quota } },
    generate: async () => { calls.push('generate'); return success },
    complete: async () => { calls.push('complete'); return quota },
    release: async () => { calls.push('release') },
    save: async () => { calls.push('save') },
  }), { name: 'AbortError' })
  assert.deepEqual(calls, ['reserve', 'release'])
})

test('image edits send the selected prior image as a provider reference', async () => {
  const reference = { mimeType: 'image/webp', dataBase64: Buffer.from('reference image bytes').toString('base64') }
  let received
  await generateImageForConversation({ ...request, references: [reference] }, {
    reserve: async () => ({ allowed: true, reservationId: 'reservation-edit', quota }),
    generate: async input => { received = input; return success },
    complete: async () => ({ limit: 3, used: 2, remaining: 1 }),
    release: async () => {},
    save: async () => {},
  })
  assert.deepEqual(received.images, [reference])
  assert.equal(received.model, GEMINI_IMAGE_MODEL_ID)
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

test('uncertain quota commit hides the generated result; confirmed charge with local persistence failure is recoverable', async () => {
  let savedAfterUncertainCommit = false
  await assert.rejects(generateImageForConversation(request, {
    reserve: async () => ({ allowed: true, reservationId: 'reservation-3', quota }),
    generate: async () => success,
    complete: async () => { throw new Error('network lost after request') },
    release: async () => assert.fail('a generated image must not release an uncertain commit'),
    save: async () => { savedAfterUncertainCommit = true },
  }), error => error instanceof ImageQuotaCommitError && !('image' in error))
  assert.equal(savedAfterUncertainCommit, false)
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

test('local output keeps the native PNG, seed, timing and mode across reload', async () => {
  const metadata = { mode:'balanced', seed:0, negativePrompt:'blur', steps:4, width:1024, height:1024, durationMs:9500 }
  const model = 'dreamshaper-xl-lightning-6bit'
  const result = await generateImageForConversation({...request,model,conversationId:'local-reload'}, {
    reserve: async () => ({allowed:true,reservationId:'reserved',quota}),
    generate: async () => ({...success,model,...metadata}),
    complete: async () => quota,
    release: async () => assert.fail('successful generation released'),
    save: saveGeneratedImage,
  })
  const [stored] = await loadGeneratedImages('local-reload',request.userId)
  assert.equal(stored.id,result.image.id)
  assert.equal(stored.dataBase64,success.dataBase64)
  for (const [key,value] of Object.entries(metadata)) assert.equal(stored[key],value)
  await deleteGeneratedImages('local-reload',request.userId)
})

test('cancelled native result cannot consume credit after returning to JavaScript', async () => {
  const controller = new AbortController()
  let released = false
  await assert.rejects(generateImageForConversation({...request,signal:controller.signal}, {
    reserve: async () => ({allowed:true,reservationId:'reservation',quota}),
    generate: async () => { controller.abort(); return success },
    complete: async () => assert.fail('cancelled generation charged'),
    release: async () => { released = true },
    save: async () => assert.fail('cancelled generation saved'),
  }), {name:'AbortError'})
  assert.equal(released,true)
})
